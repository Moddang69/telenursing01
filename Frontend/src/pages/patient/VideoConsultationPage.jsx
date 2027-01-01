import React, { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext.jsx';
import { useCallRoom } from '../../hooks/useCallRoom.js';
import { PeerCover, AutoEndNotice, NetworkBanner, MutedHint, Announcer } from '../../components/video/CallStatus.jsx';
import { CallAway, CallNotServed } from '../../components/video/CallScreens.jsx';
import { mmss, isAutoEnded } from '../../components/video/callCopy.js';
import { useChatUnread } from '../../hooks/useChatUnread.js';
import ChatPanel from '../../components/common/ChatPanel.jsx';
import VideoStage from '../../components/video/VideoStage.jsx';
import CallTimer from '../../components/video/CallTimer.jsx';
import {
  CameraIcon,
  CameraOffIcon,
  MicIcon,
  MicOffIcon,
  ChatIcon,
  PhoneOffIcon,
} from '../../components/video/VideoIcons.jsx';
import { ROUTES } from '../../constants/routes.js';
import videoCallService from '../../services/videoCallService.js';
import satisfactionService from '../../services/satisfactionService.js';
import './VideoConsultationPage.css';
import { AlertTriangle, X, MessageCircle, Star, Send, CheckCircle } from 'lucide-react';

export default function VideoConsultationPage() {
  const navigate = useNavigate();
  const { user } = useAuth();
  const [showChat, setShowChat] = useState(false);
  const [appointment, setAppointment] = useState(null);
  const appointmentId = appointment?.id || null;
  const isCaregiver = user?.role === 'caregiver';
  const home = isCaregiver ? ROUTES.CAREGIVER_HOME : '/patient/home';
  const [patientId, setPatientId] = useState(null); // ผู้ป่วยของห้องนี้ (ใช้กับแชท)
  const [autoClosed, setAutoClosed] = useState(null);
  const [lookupDone, setLookupDone] = useState(false);
  const [lookupError, setLookupError] = useState('');
  const [isFullscreen, setIsFullscreen] = useState(false); // แชทต้องวาดภายในกรอบเต็มจอ จึงจะมองเห็นตอนเต็มจอ

  // Review/rating state
  const [showReview, setShowReview] = useState(false);
  const [reviewRating, setReviewRating] = useState(0);
  const [reviewHover, setReviewHover] = useState(0);
  const [reviewComment, setReviewComment] = useState('');
  const [reviewTags, setReviewTags] = useState([]);
  const [reviewSubmitting, setReviewSubmitting] = useState(false);
  const [reviewSubmitted, setReviewSubmitted] = useState(false);
  const [reviewError, setReviewError] = useState('');

  const ratingLabels = {
    1: 'ควรปรับปรุงอย่างยิ่ง',
    2: 'ควรปรับปรุง',
    3: 'พอใช้',
    4: 'ดี',
    5: 'ดีมาก',
  };

  const lowRatingTags = ['ภาพ/เสียงไม่ชัด', 'รอนาน', 'สื่อสารไม่เข้าใจ'];

  const toggleReviewTag = (tag) => {
    setReviewTags((prev) =>
      prev.includes(tag) ? prev.filter((t) => t !== tag) : [...prev, tag]
    );
  };

  const submitReview = async () => {
    if (!appointmentId) return;
    setReviewSubmitting(true);
    setReviewError('');
    try {
      const fullComment = reviewTags.length > 0
        ? (reviewComment ? `${reviewComment}\n(${reviewTags.join(', ')})` : reviewTags.join(', '))
        : reviewComment;
      await satisfactionService.submitRating(appointmentId, reviewRating, fullComment);
      setReviewSubmitted(true);
    } catch (err) {
      setReviewError(err.response?.data?.message || 'เกิดข้อผิดพลาดในการส่งคะแนน');
    } finally {
      setReviewSubmitting(false);
    }
  };

  const skipReview = () => {
    setShowReview(false);
  };

  // หานัดหมายที่เข้าห้องได้ตอนนี้ (กฎเดียวกับฝั่งพยาบาล → ได้ห้อง Agora เดียวกัน)
  useEffect(() => {
    videoCallService
      .findJoinableAppointment()
      .then(async (apt) => {
        setPatientId(await videoCallService.getCallPatientId());
        if (!apt) setAutoClosed((await videoCallService.findRecentAutoClosed())?.autoClose || null);
        setAppointment(apt);
      })
      .catch((e) => setLookupError(e?.message || 'ไม่สามารถตรวจสอบนัดหมายได้'))
      .finally(() => setLookupDone(true));
  }, []);

  const { session, media: call, live, view, ended } = useCallRoom(appointmentId, 'patient');
  const chatUnread = useChatUnread({ patientId, userId: user?.id, onChatPage: showChat });

  // Auto-show review form when call ends
  useEffect(() => {
    if (ended && !isAutoEnded(live) && live?.durationMs != null && !reviewSubmitted) setShowReview(true);
  }, [ended, reviewSubmitted]);

  if ((ended && isAutoEnded(live)) || autoClosed) {
    return <CallNotServed reason={live?.endReason || autoClosed.reason} role="patient" homeLabel="กลับสู่หน้าหลัก" onHome={() => navigate(home)} />;
  }

  if (!lookupDone) {
    return (
      <div className="state-page">
        <div className="spinner-lg" aria-hidden="true" />
        <p>กำลังตรวจสอบนัดหมาย...</p>
      </div>
    );
  }

  if (!appointmentId) {
    return (
      <div className="state-page">
        <h1>ไม่พบนัดหมายที่เข้าร่วมได้</h1>
        <p>{lookupError || 'ท่านยังไม่มีนัดหมายที่ถึงเวลา กรุณาตรวจสอบหน้านัดหมาย'}</p>
        <button className="btn-primary btn-large" onClick={() => navigate(home)}>
          กลับสู่หน้าหลัก
        </button>
      </div>
    );
  }

  if (ended) {
    if (reviewSubmitted) {
      return (
        <div className="state-page">
          <div className="review-success-box">
            <CheckCircle size={64} className="review-success-icon" />
            <h1>ขอบคุณสำหรับคะแนนของคุณ!</h1>
            <p>ความคิดเห็นของคุณมีค่าต่อการปรับปรุงบริการของเรา</p>
            <button className="btn-primary btn-large" onClick={() => navigate(home)}>
              กลับสู่หน้าหลัก
            </button>
          </div>
        </div>
      );
    }

    if (showReview) {
      return (
        <div className="state-page">
          <div className="review-container">
            <button className="review-close-btn" onClick={skipReview} aria-label="ปิด">
              <X size={24} />
            </button>
            <h1>ให้คะแนนความพึงพอใจ</h1>
            <p className="review-subtitle">กรุณาให้คะแนนการให้บริการของพยาบาล</p>
            {live.durationMs != null && <p className="call-summary-time">{`เวลาปรึกษารวม ${mmss(live.durationMs)}`}</p>}

            {reviewError && <div className="review-error">{reviewError}</div>}

            <div className="review-rating-section">
              <label>คะแนนความพึงพอใจ</label>
              <div className="review-star-rating">
                {[1, 2, 3, 4, 5].map((star) => (
                  <Star
                    key={star}
                    size={48}
                    className={`review-star ${star <= (reviewHover || reviewRating) ? 'filled' : ''}`}
                    onMouseEnter={() => setReviewHover(star)}
                    onMouseLeave={() => setReviewHover(0)}
                    onClick={() => setReviewRating(star)}
                  />
                ))}
              </div>
              {reviewRating > 0 && (
                <div className="review-rating-label">{ratingLabels[reviewRating]}</div>
              )}
            </div>

            {reviewRating > 0 && reviewRating <= 3 && (
              <div className="review-tags-section">
                <label>ปัญหาที่พบ (เลือกได้มากกว่า 1 ข้อ)</label>
                <div className="review-tags">
                  {lowRatingTags.map((tag) => (
                    <button
                      key={tag}
                      type="button"
                      className={`review-tag ${reviewTags.includes(tag) ? 'selected' : ''}`}
                      onClick={() => toggleReviewTag(tag)}
                    >
                      {tag}
                    </button>
                  ))}
                </div>
              </div>
            )}

            <div className="review-comment-section">
              <label>แสดงความคิดเห็น (ไม่บังคับ)</label>
              <textarea
                value={reviewComment}
                onChange={(e) => setReviewComment(e.target.value)}
                placeholder="แชร์ประสบการณ์ของคุณกับเรา..."
                rows={4}
                maxLength={500}
              />
              <div className="review-char-count">{reviewComment.length}/500</div>
            </div>

            <div className="review-button-group">
              <button
                className="btn-secondary"
                onClick={skipReview}
                disabled={reviewSubmitting}
              >
                ข้าม
              </button>
              <button
                className="btn-primary"
                onClick={submitReview}
                disabled={reviewSubmitting || reviewRating === 0}
              >
                <Send size={18} />
                {reviewSubmitting ? 'กำลังส่ง...' : 'ส่งคะแนน'}
              </button>
            </div>
          </div>
        </div>
      );
    }

    return (
      <div className="state-page">
        <h1>สิ้นสุดการปรึกษาแล้ว</h1>
        {live.durationMs != null && <p className="call-summary-time">{`เวลาปรึกษารวม ${mmss(live.durationMs)}`}</p>}
        <p>ขอบคุณที่ใช้บริการ ท่านสามารถดูสรุปผลได้ที่หน้าประวัติการปรึกษา</p>
        <button className="btn-primary btn-large" onClick={() => navigate(home)}>
          กลับสู่หน้าหลัก
        </button>
      </div>
    );
  }

  if (['left', 'inUse', 'takenOver', 'refused'].includes(session.phase)) {
    return (
      <CallAway phase={session.phase} message={session.error} onRejoin={session.join} homeLabel="กลับสู่หน้าหลัก" onHome={() => navigate(home)}>
        <AutoEndNotice role="patient" live={live} />
      </CallAway>
    );
  }

  // ขอเลื่อนนัดได้เฉพาะสถานะ SCHEDULED และก่อนถึง dueDateTime (กฎเดียวกับ Backend)
  const reschedulePending = appointment?.rescheduleRequest?.status === 'PENDING';
  const canRequestReschedule =
    appointment?.status === 'SCHEDULED' &&
    !reschedulePending &&
    new Date(appointment.dueDateTime).getTime() > Date.now();

  // ปุ่มควบคุมวิดีโอคอล - ใช้ทั้งโหมดปกติและโหมดเต็มจอ
  const videoControls = (
    <>
      <button className={`control-btn ${!call.cameraOn ? 'off' : ''}`} onClick={call.toggleCamera} aria-label={call.cameraOn ? 'ปิดกล้อง' : 'เปิดกล้อง'}>
        {call.cameraOn ? <CameraIcon size={24} /> : <CameraOffIcon size={24} />}
        <span className="control-btn-text">{call.cameraOn ? 'กล้อง' : 'ปิดกล้อง'}</span>
      </button>
      <button className={`control-btn ${!call.micOn ? 'off' : ''}`} onClick={call.toggleMic} aria-label={call.micOn ? 'ปิดไมค์' : 'เปิดไมค์'} title="ปิดไมค์แล้วเสียงจะไม่ถูกส่งออก แต่ไฟรูปไมค์บนแท็บยังติดอยู่">
        {call.micOn ? <MicIcon size={24} /> : <MicOffIcon size={24} />}
        <span className="control-btn-text">{call.micOn ? 'ไมค์' : 'ปิดไมค์'}</span>
      </button>
      <button
        className={`control-btn control-btn-badge ${showChat ? 'active' : ''}`}
        onClick={() => setShowChat((s) => !s)}
        aria-expanded={showChat}
        aria-label={chatUnread > 0 && !showChat ? `แชท (${chatUnread} ข้อความที่ยังไม่ได้อ่าน)` : 'แชท'}
      >
        <ChatIcon size={24} />
        <span className="control-btn-text">แชท</span>
        {chatUnread > 0 && !showChat && <span className="control-badge">{chatUnread > 99 ? '99+' : chatUnread}</span>}
      </button>
      <button className="control-btn danger" onClick={session.leave} aria-label="ออกจากห้องชั่วคราว">
        <PhoneOffIcon size={24} />
        <span className="control-btn-text">ออกจากห้อง</span>
      </button>
    </>
  );

  // แผงแชท — ใช้ทั้งโหมดปกติ (video-chat-overlay) และโหมดเต็มจอ (ส่งเข้า VideoStage → แสดงในกรอบเต็มจอ)
  const chatPanel = showChat && (
    <div className="patient-chat-panel">
      <div className="patient-chat-head">
        <span><MessageCircle size={18} aria-hidden="true" /> แชทในการปรึกษา</span>
        <button type="button" className="patient-chat-close" aria-label="ปิดแชท" onClick={() => setShowChat(false)}><X size={20} aria-hidden="true" /></button>
      </div>
      <ChatPanel patientId={patientId} currentRole={isCaregiver ? 'caregiver' : 'patient'} />
    </div>
  );

  return (
    <div className="video-page">
      <Announcer view={view} remote={call.remote} />
      <div className="video-status-bar">{view.title}</div>
      <NetworkBanner net={call.net} reconnecting={call.reconnecting} cameraOn={call.cameraOn} onAudioOnly={call.toggleCamera} />

      <div className="video-content">
        <VideoStage
          call={call}
          remoteLabel="พยาบาล"
          controls={videoControls}
          panel={chatPanel || null}
          onFullscreenChange={setIsFullscreen}
          remoteSpeaking={call.remote.speaking}
          remoteMuted={view.kind === 'live' && !call.remote.audio}
          remoteCover={
            <PeerCover view={view} live={live} role="patient" speaking={call.remote.speaking} onChat={() => setShowChat(true)}>
              {view.kind === 'graceOver' && (
                <button className="btn-primary" onClick={() => navigate(home)}>กลับหน้าแรก</button>
              )}
              {view.kind === 'waiting' && !live.everConnected && !isCaregiver && canRequestReschedule && (
                <button className="btn-secondary" onClick={() => navigate(home)}>ไปหน้าหลักเพื่อขอเลื่อนนัด</button>
              )}
            </PeerCover>
          }
        >
          {(call.error || session.error) && (
            <div className="agora-warning" role="alert"><AlertTriangle size={18} aria-hidden="true" /> {call.error || session.error}</div>
          )}
          {call.mediaWarning && <div className="agora-warning">{call.mediaWarning}</div>}
          <MutedHint show={call.speakingWhileMuted} onUnmute={call.toggleMic} />
          <CallTimer live={live} role="patient" />
        </VideoStage>

        {showChat && !isFullscreen && (
          <aside className="video-side-chat" aria-label="แชทในการปรึกษา">
            {chatPanel}
          </aside>
        )}
      </div>

      <div className="video-controls">
        {videoControls}
      </div>
    </div>
  );
}
