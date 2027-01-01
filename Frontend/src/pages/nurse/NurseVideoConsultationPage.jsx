import React, { useState, useEffect } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext.jsx';
import { useCallRoom } from '../../hooks/useCallRoom.js';
import { PeerCover, AutoEndNotice, NetworkBanner, MutedHint, Announcer, NurseFollowUp } from '../../components/video/CallStatus.jsx';
import { CallAway, CallNotServed, PreCallGate } from '../../components/video/CallScreens.jsx';
import PendingReviews from '../../components/nurse/PendingReviews.jsx';
import { mmss, isAutoEnded } from '../../components/video/callCopy.js';
import { useChatUnread } from '../../hooks/useChatUnread.js';
import { nurseService } from '../../services/nurseService.js';
import videoCallService from '../../services/videoCallService.js';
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
import { MessageCircle, MapPin, AlertTriangle, X } from 'lucide-react';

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
  const [passedGate, setPassedGate] = useState(''); // id นัดที่ตรวจอุปกรณ์แล้ว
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

  // ไม่มีนัดที่เข้าห้องได้แล้ว → หานัดที่คุยกันแล้วแต่ยังค้างอยู่ เพื่อให้ปิดได้
  const [unclosedId, setUnclosedId] = useState(null);
  const [confirmEnd, setConfirmEnd] = useState(false);
  const [endError, setEndError] = useState('');
  const [autoClosed, setAutoClosed] = useState(null);

  useEffect(() => {
    if (!lookupDone || appointmentId) return;
    videoCallService
      .findUnclosedAppointment(patientId)
      .then(async (apt) => {
        setUnclosedId(apt?.id || null);
        if (!apt) setAutoClosed((await videoCallService.findRecentAutoClosed(patientId))?.autoClose || null);
      })
      .catch(() => {});
  }, [lookupDone, appointmentId, patientId]);

  // นัดที่เข้าห้องได้ หรือนัดที่คุยแล้วแต่ยังไม่จบ
  const roomId = appointmentId || unclosedId;

  useEffect(() => {
    if (!roomId) return;
    videoCallService
      .getSession(roomId)
      .then((s) => setNote((current) => current || s?.consultationNote || ''))
      .catch(() => {}); // ยังไม่มี session = ยังไม่มีบันทึก
  }, [roomId]);

  // ตรวจอุปกรณ์ครั้งเดียวต่อแท็บ — Refresh ระหว่างคอลกลับเข้าห้องได้ทันที
  const gateKey = `call-gate:${roomId}`;
  const gateDone = !!roomId && (passedGate === roomId || sessionStorage.getItem(gateKey) === '1');
  const enterRoom = () => { sessionStorage.setItem(gateKey, '1'); setPassedGate(roomId); };

  const { session, media: call, live, view, ended } = useCallRoom(gateDone ? roomId : null, 'nurse');
  const chatUnread = useChatUnread({ patientId, userId: user?.id, onChatPage: panel === 'chat' });
  // ผู้ป่วยกดออกหลังคุยกันแล้ว หรือจบการปรึกษา → เปิดแผงบันทึกให้
  useEffect(() => {
    if (ended || view.kind === 'paused') setPanel('info');
  }, [ended, view.kind]);
  const patientPage = () => navigate(`/nurse/patients/${patientId}`);

  const askEnd = () => {
    setEndError('');
    document.exitFullscreen?.().catch(() => {}); // กล่องยืนยันอยู่นอกกรอบวิดีโอ
    setConfirmEnd(true);
  };

  const handleEnd = async () => {
    setFinishing(true);
    const res = await session.end(note || undefined);
    if (!res.ok) setEndError(res.message);
    setFinishing(false);
    setConfirmEnd(false);
  };

  const handleSaveAndLeave = async () => {
    setFinishing(true);
    await videoCallService.endSession(roomId, note || undefined, true).catch(() => {});
    patientPage();
  };

  const endDialog = confirmEnd && (
    <ConfirmDialog
      title="จบการปรึกษา" tone="danger" confirmLabel="ยืนยันจบการปรึกษา" busy={finishing}
      onCancel={() => setConfirmEnd(false)} onConfirm={handleEnd}
    >
      <p>เมื่อจบแล้ว ทั้งสองฝั่งจะออกจากห้องและกลับเข้ามาอีกไม่ได้</p>
    </ConfirmDialog>
  );

  const togglePanel = (name) => setPanel((p) => (p === name ? null : name));

  // ผู้ป่วยหลุดแล้วไม่กลับ → ยืนยันผลได้จากหน้านี้เลย
  if ((ended && live.endReason === 'PATIENT_DISCONNECTED') || (!roomId && autoClosed?.reason === 'PATIENT_DISCONNECTED')) {
    return (
      <div className="state-page">
        <h1>ปิดห้องแล้ว: ผู้ป่วยออกจากห้องหรือหลุด</h1>
        <PendingReviews />
        <button className="btn-secondary" onClick={patientPage}>กลับหน้าผู้ป่วย</button>
      </div>
    );
  }

  if (autoClosed && !roomId) {
    return <CallNotServed reason={autoClosed.reason} role="nurse" homeLabel="กลับหน้าผู้ป่วย" onHome={patientPage} />;
  }

  if (ended && isAutoEnded(live)) {
    const talked = live.durationMs != null; // เคยคุยกันแล้วจึงบันทึกได้
    return (
      <CallNotServed reason={live.endReason} role="nurse" homeLabel={talked ? 'บันทึกและกลับหน้าผู้ป่วย' : 'กลับหน้าผู้ป่วย'} onHome={talked ? handleSaveAndLeave : patientPage}>
        {talked && <textarea aria-label="บันทึกการปรึกษา" className="form-input textarea" value={note} onChange={(e) => setNote(e.target.value)} />}
      </CallNotServed>
    );
  }

  if (lookupDone && roomId && !gateDone) return <PreCallGate onEnter={enterRoom} />;

  if (ended) {
    return (
      <div className="state-page">
        <h1>สิ้นสุดการปรึกษาแล้ว</h1>
        {live.durationMs != null && <p className="call-summary-time">{`เวลาปรึกษารวม ${mmss(live.durationMs)}`}</p>}
        <label htmlFor="end-note">บันทึกการปรึกษา</label>
        <textarea id="end-note" className="form-input textarea" value={note} onChange={(e) => setNote(e.target.value)} />
        <button className="btn-primary btn-large" onClick={handleSaveAndLeave} disabled={finishing}>บันทึกและกลับหน้าผู้ป่วย</button>
      </div>
    );
  }

  if (['left', 'inUse', 'takenOver', 'refused'].includes(session.phase)) {
    return (
      <CallAway phase={session.phase} message={session.error} onRejoin={session.join} homeLabel="กลับหน้าผู้ป่วย" onHome={patientPage}>
        {session.phase === 'left' && <button type="button" className="btn-danger" onClick={askEnd}>จบการปรึกษา</button>}
        <AutoEndNotice role="nurse" live={live} />
        {endError && <p role="alert">{endError}</p>}
        {endDialog}
      </CallAway>
    );
  }

  const hasCoords = preConsult?.gpsCoordinates?.lat != null && preConsult?.gpsCoordinates?.lng != null;

  // เนื้อหาแผงลอย - ใช้ทั้งโหมดปกติและโหมดเต็มจอ
  const panelContent = panel && (
    <div className="nurse-video-panel-content">
      <div className="nurse-video-panel-head">
        <span>{panel === 'info' ? INFO_TITLE : <><MessageCircle size={18} aria-hidden="true" /> แชทในการปรึกษา</>}</span>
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
      <button className="control-btn" onClick={session.leave}>
        <PhoneOffIcon size={24} />
        <span className="control-btn-text">ออกชั่วคราว</span>
      </button>
      {live?.everConnected && (
        <button className="control-btn danger" onClick={askEnd} disabled={finishing}>
          <PhoneOffIcon size={24} />
          <span className="control-btn-text">จบการปรึกษา</span>
        </button>
      )}
    </>
  );

  return (
    <div className="nurse-video-page">
      <div className="nurse-video-main">
        <Announcer view={view} remote={call.remote} />
        <div className="video-status-bar-nurse">
          {patient?.name ? `${patient.name} — ` : ''}
          {view.title}
          {live?.patient.state === 'IN' && live.patient.actor === 'caregiver' && <strong> · ผู้ดูแลเข้าร่วมแทนผู้ป่วย</strong>}
        </div>
        <NetworkBanner net={call.net} reconnecting={call.reconnecting} cameraOn={call.cameraOn} onAudioOnly={call.toggleCamera} />

        <VideoStage
          call={call}
          remoteLabel={patient?.name || 'ผู้ป่วย'}
          controls={videoControls}
          panel={panelContent}
          onFullscreenChange={setIsFullscreen}
          remoteSpeaking={call.remote.speaking}
          remoteMuted={view.kind === 'live' && !call.remote.audio}
          remoteCover={roomId && (
            <PeerCover view={view} live={live} role="nurse" speaking={call.remote.speaking} onChat={() => setPanel('chat')}>
              {live && (
                <NurseFollowUp view={view} live={live} session={session} phone={preConsult?.emergencyContact || patient?.phone} onChat={() => setPanel('chat')} onEnd={askEnd} />
              )}
            </PeerCover>
          )}
        >
          {lookupDone && !roomId && (
            <div className="agora-overlay">
              <p className="call-error-text"><AlertTriangle size={18} aria-hidden="true" /> ไม่พบนัดหมายของผู้ป่วยรายนี้ที่เข้าห้องได้ตอนนี้ กรุณาสร้างนัดหมายก่อนเริ่มวิดีโอคอล</p>
            </div>
          )}
          {(call.error || session.error || endError) && (
            <div className="agora-warning" role="alert"><AlertTriangle size={18} aria-hidden="true" /> {call.error || session.error || endError}</div>
          )}
          {call.mediaWarning && <div className="agora-warning">{call.mediaWarning}</div>}
          <MutedHint show={call.speakingWhileMuted} onUnmute={call.toggleMic} />
          <CallTimer live={live} role="nurse" onExtend={session.extend} />
        </VideoStage>

        <div className="video-controls">
          {videoControls}
        </div>
      </div>

      {/* โหมดปกติ (ไม่เต็มจอ): แผงแบบสอบถาม/บันทึก/แชท อยู่ด้านข้าง (จอกว้าง) หรือใต้วิดีโอ (จอแคบ) */}
      {!isFullscreen && panelContent && (
        <aside className="nurse-video-docked" aria-label={panel === 'info' ? INFO_TITLE : 'แชทในการปรึกษา'}>
          {panelContent}
        </aside>
      )}

      {endDialog}
    </div>
  );
}
