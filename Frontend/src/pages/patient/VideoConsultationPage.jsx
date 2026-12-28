import React, { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext.jsx';
import { useAgoraCall } from '../../hooks/useAgoraCall.js';
import { useChatUnread } from '../../hooks/useChatUnread.js';
import { VIDEO_CALL_STATE } from '../../constants/statuses.js';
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
import videoCallService from '../../services/videoCallService.js';
import satisfactionService from '../../services/satisfactionService.js';
import './VideoConsultationPage.css';
import { Video, AlertTriangle, X, MessageCircle, Star, Send, CheckCircle } from 'lucide-react';

const stateLabel = {
  WAITING_FOR_NURSE: 'กำลังรอพยาบาล...',
  NURSE_JOINED: 'พยาบาลเข้าร่วมแล้ว กำลังเชื่อมต่อ...',
  CONNECTING: 'กำลังเชื่อมต่อ...',
  CONNECTED: 'เชื่อมต่อสำเร็จ',
  RECONNECTING: 'กำลังเชื่อมต่อใหม่...',
  DISCONNECTED: 'การเชื่อมต่อขาดหาย',
  CALL_ENDED: 'สิ้นสุดการสนทนา',
};

export default function VideoConsultationPage() {
  const navigate = useNavigate();
  const { user } = useAuth();
  const [showChat, setShowChat] = useState(false);
  const [appointment, setAppointment] = useState(null);
  const appointmentId = appointment?.id || null;
  const [lookupDone, setLookupDone] = useState(false);
  const [lookupError, setLookupError] = useState('');
  const [ending, setEnding] = useState(false);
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
      .then((apt) => setAppointment(apt))
      .catch((e) => setLookupError(e?.message || 'ไม่สามารถตรวจสอบนัดหมายได้'))
      .finally(() => setLookupDone(true));
  }, []);

  const call = useAgoraCall({ appointmentId });
  const chatUnread = useChatUnread({ patientId: user?.roleRefId, userId: user?.id, onChatPage: showChat });

  // Auto-show review form when call ends
  useEffect(() => {
    if (call.state === VIDEO_CALL_STATE.CALL_ENDED && !reviewSubmitted) {
      setShowReview(true);
    }
  }, [call.state, reviewSubmitted]);

  const handleEndCall = async () => {
    setEnding(true);
    try {
      await call.endCall();
    } finally {
      setEnding(false);
    }
  };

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
        <button className="btn-primary btn-large" onClick={() => navigate('/patient/home')}>
          กลับสู่หน้าหลัก
        </button>
      </div>
    );
  }

  // วางสายก่อนพยาบาลเข้า/ก่อนได้คุยกัน: นัดหมายยังไม่เสร็จสิ้น เข้าร่วมใหม่ได้
  if (call.leftEarly) {
    return (
      <div className="state-page">
        <h1>ออกจากห้องวิดีโอคอลแล้ว</h1>
        <p>การปรึกษายังไม่เริ่ม (พยาบาลยังไม่ได้เข้าร่วม) นัดหมายของท่านยังไม่เสร็จสิ้น ท่านสามารถเข้าร่วมวิดีโอคอลใหม่ได้</p>
        <button className="btn-primary btn-large" onClick={call.rejoin}>
          <Video size={20} aria-hidden="true" /> เข้าร่วมวิดีโอคอลอีกครั้ง
        </button>
        <button className="btn-secondary" onClick={() => navigate('/patient/home')}>
          กลับสู่หน้าหลัก
        </button>
      </div>
    );
  }

  if (call.state === VIDEO_CALL_STATE.CALL_ENDED) {
    if (reviewSubmitted) {
      return (
        <div className="state-page">
          <div className="review-success-box">
            <CheckCircle size={64} className="review-success-icon" />
            <h1>ขอบคุณสำหรับคะแนนของคุณ!</h1>
            <p>ความคิดเห็นของคุณมีค่าต่อการปรับปรุงบริการของเรา</p>
            <button className="btn-primary btn-large" onClick={() => navigate('/patient/home')}>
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
        <p>ขอบคุณที่ใช้บริการ ท่านสามารถดูสรุปผลได้ที่หน้าประวัติการปรึกษา</p>
        <button className="btn-primary btn-large" onClick={() => navigate('/patient/home')}>
          กลับสู่หน้าหลัก
        </button>
      </div>
    );
  }

  const showWaiting = call.state === VIDEO_CALL_STATE.WAITING_FOR_NURSE;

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
      <button className={`control-btn ${!call.micOn ? 'off' : ''}`} onClick={call.toggleMic} aria-label={call.micOn ? 'ปิดไมค์' : 'เปิดไมค์'}>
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
      <button className="control-btn danger" onClick={handleEndCall} disabled={ending} aria-label="วางสาย">
        <PhoneOffIcon size={24} />
        <span className="control-btn-text">วางสาย</span>
      </button>
    </>
  );

  // แผงแชท — ใช้ทั้งโหมดปกติ (video-chat-overlay) และโหมดเต็มจอ (ส่งเข้า VideoStage → แสดงในกรอบเต็มจอ)
  const chatPanel = showChat && (
    <div className="patient-chat-panel">
      <div className="patient-chat-head">
        <span><MessageCircle size={18} aria-hidden="true" /> แชทกับพยาบาล</span>
        <button type="button" className="patient-chat-close" aria-label="ปิดแชท" onClick={() => setShowChat(false)}><X size={20} aria-hidden="true" /></button>
      </div>
      <ChatPanel patientId={user?.roleRefId} currentRole="patient" />
    </div>
  );

  return (
    <div className="video-page">
      <div className="video-status-bar" aria-live="polite">
        <span className={`video-state-dot state-${call.state.toLowerCase()}`} aria-hidden="true" />
        {stateLabel[call.state]}
      </div>

      <VideoStage call={call} remoteLabel="พยาบาล" controls={videoControls} panel={chatPanel || null} onFullscreenChange={setIsFullscreen}>
        {call.error ? (
          <div className="agora-overlay">
            <div className="wait-timeout-box">
              <p className="call-error-text"><AlertTriangle size={18} aria-hidden="true" /> {call.error}</p>
              <button className="btn-secondary" onClick={() => navigate('/patient/home')}>
                กลับสู่หน้าหลัก
              </button>
            </div>
          </div>
        ) : (
          showWaiting && (
            <div className="agora-overlay">
              <div className="waiting-room-box">
                <div className="spinner-lg" aria-hidden="true" />
                <p>กำลังรอพยาบาลเข้าร่วม... ({call.waitSeconds} วินาที)</p>
                {call.waitTimedOut && (
                  <div className="wait-timeout-box">
                    <p>การรอใช้เวลานานกว่าที่คาด ท่านสามารถ:</p>
                    <button className="btn-secondary" onClick={() => setShowChat(true)}>
                      ติดต่อพยาบาล
                    </button>
                    {reschedulePending ? (
                      <p>ส่งคำขอเลื่อนนัดแล้ว — รอพยาบาลตอบรับ</p>
                    ) : !canRequestReschedule && (
                      <p>เลยเวลานัดหรือเริ่มขั้นตอนนัดแล้ว จึงขอเลื่อนในระบบไม่ได้ กรุณาติดต่อพยาบาล</p>
                    )}
                    <button className="btn-secondary" onClick={() => navigate('/patient/home')}>
                      {canRequestReschedule ? 'ไปหน้าหลักเพื่อขอเลื่อนนัด' : 'กลับสู่หน้าหลัก'}
                    </button>
                  </div>
                )}
              </div>
            </div>
          )
        )}

        {call.mediaWarning && <div className="agora-warning">{call.mediaWarning}</div>}

        <CallTimer appointmentId={appointmentId} role="patient" active connected={call.wasConnected} />
      </VideoStage>

      {showChat && !isFullscreen && <div className="video-chat-overlay">{chatPanel}</div>}

      <div className="video-controls">
        {videoControls}
      </div>
    </div>
  );
}
