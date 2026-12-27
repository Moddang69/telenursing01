import React, { useState, useEffect } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext.jsx';
import { useAgoraCall } from '../../hooks/useAgoraCall.js';
import { useChatUnread } from '../../hooks/useChatUnread.js';
import { nurseService } from '../../services/nurseService.js';
import videoCallService from '../../services/videoCallService.js';
import { VIDEO_CALL_STATE } from '../../constants/statuses.js';
import { mapsUrl } from '../../utils/geolocation.js';
import ChatPanel from '../../components/common/ChatPanel.jsx';
import VideoStage from '../../components/video/VideoStage.jsx';
import ConfirmDialog from '../../components/common/ConfirmDialog.jsx';
import CallTimer from '../../components/video/CallTimer.jsx';
import {
  CameraIcon,
  CameraOffIcon,
  MicIcon,
  MicOffIcon,
  ChatIcon,
  PhoneOffIcon,
  ClipboardIcon,
} from '../../components/video/VideoIcons.jsx';
import './NurseVideoConsultationPage.css';
import { Video, MessageCircle, MapPin, AlertTriangle, X } from 'lucide-react';

// ตัวแปลง Key ภาษาอังกฤษเป็นข้อความภาษาไทย
const symptomMap = {
  dry_mouth: 'ปากแห้ง / กระหายน้ำมาก',
  frequent_urination: 'ปัสสาวะบ่อย',
  numbness: 'มือ/เท้าชา',
  slow_healing_wound: 'แผลหายช้า',
  dizziness: 'เวียนหัว / หน้ามืด',
  none: 'ไม่มีอาการผิดปกติ',
  other: 'อื่นๆ',
};

const stateLabel = {
  WAITING_FOR_NURSE: 'กำลังรอผู้ป่วยเข้าร่วม...',
  NURSE_JOINED: 'กำลังเชื่อมต่อ...',
  CONNECTING: 'ผู้ป่วยเข้าห้องแล้ว กำลังเชื่อมต่อ...',
  CONNECTED: 'เชื่อมต่อสำเร็จ',
  RECONNECTING: 'กำลังเชื่อมต่อใหม่...',
  DISCONNECTED: 'การเชื่อมต่อขาดหาย — รอผู้ป่วยกลับเข้าห้อง',
  CALL_ENDED: 'สิ้นสุดการสนทนา',
};

const INFO_TITLE = 'แบบสอบถามก่อนพบพยาบาล และบันทึกการปรึกษา';

// ฟังก์ชันสำหรับแปลงอาร์เรย์ของอาการให้ออกมาเป็น String ภาษาไทย
const getSymptomText = (symptoms, otherSymptom) => {
  if (!symptoms || symptoms.length === 0) return 'ไม่ระบุ';
  return symptoms
    .map((s) => (s === 'other' && otherSymptom ? `อื่นๆ (${otherSymptom})` : symptomMap[s] || s))
    .join(', ');
};

export default function NurseVideoConsultationPage() {
  const { patientId } = useParams();
  const navigate = useNavigate();
  const { user } = useAuth();
  const [patient, setPatient] = useState(null);
  const [preConsult, setPreConsult] = useState(null);
  const [note, setNote] = useState(''); // เก็บไว้ที่หน้านี้ ปิด/เปิดแผงแล้วข้อความไม่หาย
  const [panel, setPanel] = useState(null); // null | 'info' | 'chat'
  const [appointmentId, setAppointmentId] = useState(null);
  const [lookupDone, setLookupDone] = useState(false);
  const [finishing, setFinishing] = useState(false);
  const [leaving, setLeaving] = useState(false);
  const [isFullscreen, setIsFullscreen] = useState(false); // โหมดเต็มจอ: แผงลอยในจอ / โหมดปกติ: แผงอยู่ข้างหรือใต้วิดีโอ

  useEffect(() => {
    nurseService.getPatientDetail(patientId).then(setPatient);
    nurseService.getPreConsultAnswers(patientId).then(setPreConsult);
  }, [patientId]);

  // หานัดหมายของผู้ป่วยรายนี้ที่ผูกกับพยาบาลคนนี้ → ใช้เป็นห้อง Agora (ตรงกับที่ฝั่งผู้ป่วยเลือก)
  useEffect(() => {
    videoCallService
      .findJoinableAppointment(patientId)
      .then((apt) => setAppointmentId(apt?.id || null))
      .catch(() => {})
      .finally(() => setLookupDone(true));
  }, [patientId]);

  // กลับเข้าห้องอีกครั้ง → เติมบันทึกที่เคยบันทึกไว้
  // ไม่มีนัดที่เข้าห้องได้แล้ว → หานัดที่คุยกันแล้วแต่ยังค้างอยู่ เพื่อให้ปิดได้
  const [unclosedId, setUnclosedId] = useState(null);
  const [hadConsult, setHadConsult] = useState(false); // เซิร์ฟเวอร์บันทึกว่าเคยคุยกันแล้ว
  const [confirmClose, setConfirmClose] = useState(false);
  const [closing, setClosing] = useState(false);
  const [closeError, setCloseError] = useState('');

  useEffect(() => {
    if (!lookupDone || appointmentId) return;
    videoCallService
      .findUnclosedAppointment(patientId)
      .then((apt) => setUnclosedId(apt?.id || null))
      .catch(() => {});
  }, [lookupDone, appointmentId, patientId]);

  const closableId = appointmentId || unclosedId;

  useEffect(() => {
    if (!closableId) return;
    videoCallService
      .getSession(closableId)
      .then((session) => {
        setNote((current) => current || session?.consultationNote || '');
        setHadConsult(!!session?.connectedAt && session.state !== 'CALL_ENDED');
      })
      .catch(() => {}); // ยังไม่มี session = ยังไม่มีบันทึก
  }, [closableId]);

  const call = useAgoraCall({ appointmentId });
  const consultStarted = call.wasConnected || call.peerHungUp;
  const chatUnread = useChatUnread({ patientId, userId: user?.id, onChatPage: panel === 'chat' });

  const remoteEnded = call.state === VIDEO_CALL_STATE.CALL_ENDED && !finishing;
  const showWaiting = call.state === VIDEO_CALL_STATE.WAITING_FOR_NURSE;

  // ผู้ป่วยวางสายหลังคุยกันแล้ว → เปิดแผงบันทึกการปรึกษาให้อัตโนมัติ เพื่อให้พยาบาลบันทึกก่อนออก
  useEffect(() => {
    if (remoteEnded || call.peerHungUp) setPanel('info');
  }, [remoteEnded, call.peerHungUp]);

  // ปิดการปรึกษาเองได้เมื่อเคยคุยกันแล้ว และตอนนี้ผู้ป่วยไม่อยู่ในสาย
  const patientAway =
    call.peerHungUp ||
    call.leftEarly ||
    [VIDEO_CALL_STATE.WAITING_FOR_NURSE, VIDEO_CALL_STATE.DISCONNECTED].includes(call.state);
  const canClose =
    !!closableId && (call.wasConnected || call.peerHungUp || call.leftAfterConnect || hadConsult) && patientAway;

  const askClose = () => {
    setCloseError('');
    document.exitFullscreen?.().catch(() => {}); // กล่องยืนยันอยู่นอกกรอบวิดีโอ
    setConfirmClose(true);
  };

  const handleCloseConsultation = async () => {
    setClosing(true);
    setFinishing(true);
    const res = await videoCallService.closeConsultation(closableId, note || undefined);
    if (res?.ok) {
      navigate(`/nurse/patients/${patientId}`);
      return;
    }
    setCloseError(res?.message || 'ปิดการปรึกษาไม่สำเร็จ กรุณาลองใหม่');
    setFinishing(false);
    setClosing(false);
    setConfirmClose(false);
  };

  const closeControls = canClose && (
    <>
      <button type="button" className="btn-secondary" onClick={askClose} disabled={closing}>
        ปิดการปรึกษา
      </button>
      {closeError && <p className="call-error-text" role="alert">{closeError}</p>}
    </>
  );

  const closeDialog = confirmClose && (
    <ConfirmDialog
      title="ปิดการปรึกษา" tone="danger" confirmLabel="ยืนยันปิดการปรึกษา" busy={closing}
      onCancel={() => setConfirmClose(false)} onConfirm={handleCloseConsultation}
    >
      <p>ใช้เมื่อผู้ป่วยไม่กลับเข้าห้อง นัดหมายจะเป็น “เสร็จสิ้น” และกลับเข้าห้องไม่ได้อีก</p>
    </ConfirmDialog>
  );

  const togglePanel = (name) => setPanel((p) => (p === name ? null : name));

  // พยาบาลกดปุ่มวางสาย
  //  - คุยกันแล้ว: บันทึก Note ลง Backend → กลับหน้าผู้ป่วย (นัดหมาย "เสร็จสิ้น" เมื่อผู้ป่วยวางสายด้วย)
  //  - ผู้ป่วยยังไม่เข้า/ยังไม่เคยคุยกัน: แค่ออกจากห้อง นัดหมายยังไม่เสร็จสิ้น และเข้าร่วมใหม่ได้
  const handleEndCall = async () => {
    if (!consultStarted) {
      setLeaving(true);
      try {
        await call.endCall(note || undefined);
      } finally {
        setLeaving(false);
      }
      return;
    }
    setFinishing(true);
    if (appointmentId) {
      await videoCallService.endSession(appointmentId, note || undefined, true).catch(() => {});
    }
    await call.endCall(note || undefined);
    navigate(`/nurse/patients/${patientId}`);
  };

  // การปรึกษาสิ้นสุดแล้ว: ยังต้องให้พยาบาลบันทึก Note ได้ก่อนออกจากหน้า
  const handleSaveAndLeave = async () => {
    setFinishing(true);
    if (appointmentId) {
      await videoCallService.endSession(appointmentId, note || undefined, true).catch(() => {});
    }
    navigate(`/nurse/patients/${patientId}`);
  };

  // วางสายก่อนผู้ป่วยเข้า: นัดหมายยังไม่เสร็จสิ้น เข้าร่วมใหม่ได้
  if (call.leftEarly && call.state !== VIDEO_CALL_STATE.CALL_ENDED) {
    return (
      <div className="nurse-video-left">
        <h1>ออกจากห้องวิดีโอคอลแล้ว</h1>
        <p>
          {call.leftAfterConnect
            ? 'การปรึกษาจะสิ้นสุดเมื่อทั้งสองฝั่งกดวางสาย ท่านยังกลับเข้าห้องได้'
            : 'ยังไม่ได้เริ่มการปรึกษากับผู้ป่วย (ผู้ป่วยยังไม่ได้เข้าร่วม) นัดหมายยังไม่เสร็จสิ้น ท่านสามารถเข้าร่วมวิดีโอคอลใหม่ได้'}
        </p>
        <button className="btn-primary btn-large" onClick={call.rejoin}>
          <Video size={20} aria-hidden="true" /> เข้าร่วมวิดีโอคอลอีกครั้ง
        </button>
        <button className="btn-secondary" onClick={() => navigate(`/nurse/patients/${patientId}`)}>
          กลับหน้าผู้ป่วย
        </button>
        {closeControls}
        {closeDialog}
      </div>
    );
  }

  const hasCoords = preConsult?.gpsCoordinates?.lat != null && preConsult?.gpsCoordinates?.lng != null;

  // เนื้อหาแผงลอย - ใช้ทั้งโหมดปกติและโหมดเต็มจอ
  const panelContent = panel && (
    <div className="nurse-video-panel-content">
      <div className="nurse-video-panel-head">
        <span>{panel === 'info' ? INFO_TITLE : <><MessageCircle size={18} aria-hidden="true" /> แชทกับผู้ป่วย</>}</span>
        <button
          type="button"
          className="nurse-video-panel-close"
          aria-label="ปิดแผง"
          onClick={() => setPanel(null)}
        >
          <X size={20} aria-hidden="true" />
        </button>
      </div>

      <div className="nurse-video-panel-body">
        {panel === 'info' && (
          <>
            {patient && (
              <>
                <h3>{patient.name}</h3>
                <p>HN: {patient.hn}</p>
              </>
            )}

            <h4>แบบสอบถามก่อนพบพยาบาล</h4>
            {preConsult ? (
              <ul className="preconsult-list">
                <li>
                  <strong>ตำแหน่ง:</strong> {preConsult.location}
                  {hasCoords && (
                    <>
                      {' '}
                      <a
                        href={mapsUrl(preConsult.gpsCoordinates.lat, preConsult.gpsCoordinates.lng)}
                        target="_blank"
                        rel="noopener noreferrer"
                      >
                        <MapPin size={16} aria-hidden="true" /> เปิดแผนที่
                      </a>
                    </>
                  )}
                </li>
                <li><strong>เบอร์ฉุกเฉิน:</strong> {preConsult.emergencyContact}</li>
                <li><strong>น้ำตาลล่าสุด:</strong> {preConsult.latestGlucose}</li>
                <li><strong>ความดันล่าสุด:</strong> {preConsult.latestBP}</li>
                <li><strong>ระดับความเจ็บปวด:</strong> {preConsult.painLevel}/10</li>
                <li><strong>อาการ:</strong> {getSymptomText(preConsult.symptoms, preConsult.otherSymptom)}</li>
              </ul>
            ) : (
              <p>ผู้ป่วยยังไม่ได้กรอกแบบสอบถาม</p>
            )}

            <h4>บันทึกการปรึกษา (Consultation Note)</h4>
            <textarea
              className="form-input textarea"
              placeholder="บันทึกการประเมิน/คำแนะนำ (ห้ามระบุการวินิจฉัยโรคโดยอัตโนมัติ)"
              value={note}
              onChange={(e) => setNote(e.target.value)}
            />
          </>
        )}

        {panel === 'chat' && <ChatPanel patientId={patientId} currentRole="nurse" />}
      </div>
    </div>
  );

  // ปุ่มควบคุมวิดีโอคอล - ใช้ทั้งโหมดปกติและโหมดเต็มจอ
  const videoControls = (
    <>
      <button
        className={`control-btn ${!call.cameraOn ? 'off' : ''}`}
        onClick={call.toggleCamera}
        aria-label={call.cameraOn ? 'ปิดกล้อง' : 'เปิดกล้อง'}
      >
        {call.cameraOn ? <CameraIcon size={24} /> : <CameraOffIcon size={24} />}
        <span className="control-btn-text">{call.cameraOn ? 'กล้อง' : 'ปิดกล้อง'}</span>
      </button>
      <button
        className={`control-btn ${!call.micOn ? 'off' : ''}`}
        onClick={call.toggleMic}
        aria-label={call.micOn ? 'ปิดไมค์' : 'เปิดไมค์'}
      >
        {call.micOn ? <MicIcon size={24} /> : <MicOffIcon size={24} />}
        <span className="control-btn-text">{call.micOn ? 'ไมค์' : 'ปิดไมค์'}</span>
      </button>
      <button
        className={`control-btn ${panel === 'info' ? 'active' : ''}`}
        onClick={() => togglePanel('info')}
        aria-expanded={panel === 'info'}
        aria-label={INFO_TITLE}
        title={INFO_TITLE}
      >
        <ClipboardIcon size={24} />
        <span className="control-btn-text">แบบสอบถาม/บันทึก</span>
      </button>
      <button
        className={`control-btn control-btn-badge ${panel === 'chat' ? 'active' : ''}`}
        onClick={() => togglePanel('chat')}
        aria-expanded={panel === 'chat'}
        aria-label={chatUnread > 0 ? `แชท (${chatUnread} ข้อความที่ยังไม่ได้อ่าน)` : 'แชท'}
      >
        <ChatIcon size={24} />
        <span className="control-btn-text">แชท</span>
        {chatUnread > 0 && panel !== 'chat' && (
          <span className="control-badge">{chatUnread > 99 ? '99+' : chatUnread}</span>
        )}
      </button>
      <button className="control-btn danger" onClick={handleEndCall} disabled={finishing || leaving}>
        <PhoneOffIcon size={24} />
        <span className="control-btn-text">{consultStarted ? 'จบการปรึกษา' : 'ออกจากห้อง'}</span>
      </button>
    </>
  );

  return (
    <div className="nurse-video-page">
      <div className="nurse-video-main">
        <div className="video-status-bar-nurse" aria-live="polite">
          {patient?.name ? `${patient.name} — ` : ''}
          {stateLabel[call.state]}
        </div>

        <VideoStage call={call} remoteLabel={patient?.name || 'ผู้ป่วย'} controls={videoControls} panel={panelContent} onFullscreenChange={setIsFullscreen}>
          {lookupDone && !appointmentId && unclosedId ? (
            <div className="agora-overlay">
              <div>
                <p className="call-error-text">มีการปรึกษาที่ยังไม่ปิด และเลยเวลาเข้าห้องแล้ว</p>
                <button type="button" className="btn-secondary" onClick={() => setPanel('info')}>
                  เปิดบันทึกการปรึกษา
                </button>
                {closeControls}
              </div>
            </div>
          ) : lookupDone && !appointmentId ? (
            <div className="agora-overlay">
              <p className="call-error-text"><AlertTriangle size={18} aria-hidden="true" /> ไม่พบนัดหมายของผู้ป่วยรายนี้ที่เข้าห้องได้ตอนนี้ กรุณาสร้างนัดหมายก่อนเริ่มวิดีโอคอล</p>
            </div>
          ) : call.error ? (
            <div className="agora-overlay">
              <p className="call-error-text"><AlertTriangle size={18} aria-hidden="true" /> {call.error}</p>
            </div>
          ) : remoteEnded ? (
            <div className="agora-overlay">
              <div>
                <p>การปรึกษาสิ้นสุดแล้ว</p>
                <p className="video-mock-note">บันทึกการปรึกษาในแผงที่เปิดอยู่ แล้วกด “บันทึกและกลับ”</p>
                <button className="btn-primary" onClick={handleSaveAndLeave}>
                  บันทึกและกลับ
                </button>
              </div>
            </div>
          ) : call.peerHungUp ? (
            <div className="agora-overlay">
              <div>
                <p>ผู้ป่วยวางสายแล้ว</p>
                <p className="video-mock-note">บันทึกการปรึกษา แล้วกด “จบการปรึกษา” หรือรอผู้ป่วยกลับเข้าห้อง</p>
                <button className="btn-primary" onClick={handleEndCall} disabled={finishing}>
                  จบการปรึกษา
                </button>
                {closeControls}
              </div>
            </div>
          ) : (
            showWaiting && (
              <div className="agora-overlay">
                <div>
                  <p>กำลังรอผู้ป่วยเข้าร่วม... ({call.waitSeconds} วินาที)</p>
                  {closeControls}
                </div>
              </div>
            )
          )}

          {call.mediaWarning && <div className="agora-warning">{call.mediaWarning}</div>}

          <CallTimer
            appointmentId={appointmentId}
            role="nurse"
            active={call.state !== VIDEO_CALL_STATE.CALL_ENDED}
            connected={call.wasConnected}
          />
        </VideoStage>

        <div className="video-controls">
          {videoControls}
          {/* สถานะ "การเชื่อมต่อขาดหาย" ไม่มี overlay จึงวางปุ่มไว้กับแถบควบคุม */}
          {call.state === VIDEO_CALL_STATE.DISCONNECTED && !call.peerHungUp && closeControls}
        </div>
      </div>

      {/* โหมดปกติ (ไม่เต็มจอ): แผงแบบสอบถาม/บันทึก/แชท อยู่ด้านข้าง (จอกว้าง) หรือใต้วิดีโอ (จอแคบ) */}
      {!isFullscreen && panelContent && (
        <aside className="nurse-video-docked" aria-label={panel === 'info' ? INFO_TITLE : 'แชทกับผู้ป่วย'}>
          {panelContent}
        </aside>
      )}

      {closeDialog}
    </div>
  );
}
