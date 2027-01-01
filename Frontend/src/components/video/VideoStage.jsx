import React, { useState, useCallback, useRef, useEffect } from 'react';
import { useVideoLayout } from '../../hooks/useVideoLayout.js';
import {
  CameraIcon,
  CameraOffIcon,
  MicIcon,
  MicOffIcon,
  ChatIcon,
  PhoneOffIcon,
  PipIcon,
  SplitIcon,
  FullscreenIcon,
  ExitFullscreenIcon,
  MinusIcon,
  PlusIcon,
  ClipboardIcon,
} from './VideoIcons.jsx';
import './VideoStage.css';

/**
 * VideoStage — พื้นที่แสดงวิดีโอคอล (ใช้ร่วมกันทั้งผู้ป่วยและพยาบาล)
 * สลับรูปแบบด้วย CSS ล้วน: container ของภาพ 2 ฝั่งอยู่ที่เดิมตลอด (ไม่ถูกสร้างใหม่)
 * เพราะ Agora เล่นวิดีโอลงใน element ที่ผูกกับ ref — ถ้าย้าย/สร้างใหม่ ภาพจะหาย
 *
 * @param call         ค่าที่ได้จาก useAgoraCall (remoteRef, localRef, cameraOn)
 * @param remoteLabel  ชื่อที่แสดงบนภาพคู่สนทนา
 * @param children     overlay (กำลังรอ/ข้อผิดพลาด ฯลฯ) วางทับพื้นที่วิดีโอ
 * @param controls     ปุ่มควบคุมวิดีโอคอล (กล้อง, ไมค์, แชท, วางสาย) - แสดงในโหมดเต็มจอ
 * @param panel        แผงลอย (แบบสอบถาม/แชท) - แสดงในโหมดเต็มจอ (โหมดปกติให้หน้าที่เรียกใช้วางแผงเอง แล้วใช้ onFullscreenChange เพื่อสลับ)
 * @param onFullscreenChange  เรียกเมื่อเข้า/ออกโหมดเต็มจอ (true/false)
 */
export default function VideoStage({ call, remoteLabel = 'คู่สนทนา', children, controls, panel, onFullscreenChange, remoteCover, remoteSpeaking, remoteMuted }) {
  const { layout, size, setLayout, growSelf, shrinkSelf, canGrow, canShrink } = useVideoLayout();
  const [isFullscreen, setIsFullscreen] = useState(false);
  const stageRef = useRef(null);

  const toggleFullscreen = useCallback(() => {
    const el = stageRef.current;
    if (!el) return;
    if (!document.fullscreenElement) {
      el.requestFullscreen?.().catch((err) => {
        console.log(`Fullscreen error: ${err.message}`);
      });
    } else {
      document.exitFullscreen?.();
    }
  }, []);

  useEffect(() => {
    const handleChange = () => {
      const fs = document.fullscreenElement === stageRef.current;
      setIsFullscreen(fs);
      onFullscreenChange?.(fs);
    };
    document.addEventListener('fullscreenchange', handleChange);
    return () => document.removeEventListener('fullscreenchange', handleChange);
  }, [onFullscreenChange]);

  return (
    <div ref={stageRef} className={`vs-stage vs-${layout} vs-size-${size}`}>
      <div className={`vs-tile vs-tile-remote ${remoteSpeaking ? 'speaking' : ''}`}>
        <div className="vs-video" ref={call.remoteRef} />
        {remoteCover}
        <span className="vs-label">{remoteLabel}</span>
        {remoteMuted && (
          <span className="call-mic-badge"><MicOffIcon size={14} /> ปิดไมค์</span>
        )}
      </div>

      <div className="vs-tile vs-tile-local">
        <div className="vs-video" ref={call.localRef} />
        {!call.cameraOn && (
          <div className="vs-cam-off" role="status">
            <CameraOffIcon size={32} />
            <span>กล้องของคุณปิดอยู่</span>
          </div>
        )}
        {!call.micOn && (
          <div className="vs-mic-off" role="status" title="ไมค์ของคุณปิดอยู่">
            <MicOffIcon size={16} />
            <span className="vs-mic-off-text">ไมค์ปิดอยู่</span>
          </div>
        )}
        <span className="vs-label">คุณ</span>
      </div>

      <div className="vs-toolbar" role="group" aria-label="รูปแบบหน้าจอวิดีโอ">
        <button
          type="button"
          className={layout === 'pip' ? 'active' : ''}
          aria-pressed={layout === 'pip'}
          onClick={() => setLayout('pip')}
          title="คู่สนทนาใหญ่ วิดีโอของฉันเล็ก"
        >
          <PipIcon size={20} />
          <span className="vs-btn-text"> คู่สนทนาใหญ่</span>
        </button>
        <button
          type="button"
          className={layout === 'split' ? 'active' : ''}
          aria-pressed={layout === 'split'}
          onClick={() => setLayout('split')}
          title="หน้าจอคู่ ขนาดเท่ากัน (บน-ล่าง)"
        >
          <SplitIcon size={20} />
          <span className="vs-btn-text"> หน้าจอคู่</span>
        </button>
        {!isFullscreen && (
          <button
            type="button"
            onClick={toggleFullscreen}
            title="โหมดเต็มจอ"
          >
            <FullscreenIcon size={20} />
            <span className="vs-btn-text"> เต็มจอ</span>
          </button>
        )}

        {layout === 'pip' && (
          <span className="vs-size-ctl" role="group" aria-label="ขนาดวิดีโอของฉัน">
            <button type="button" aria-label="ย่อวิดีโอของฉัน" title="ย่อวิดีโอของฉัน" disabled={!canShrink} onClick={shrinkSelf}>
              <MinusIcon size={16} />
            </button>
            <button type="button" aria-label="ขยายวิดีโอของฉัน" title="ขยายวิดีโอของฉัน" disabled={!canGrow} onClick={growSelf}>
              <PlusIcon size={16} />
            </button>
          </span>
        )}
      </div>

      {/* ปุ่มควบคุมในโหมดเต็มจอ */}
      {isFullscreen && (
        <div className="vs-controls-fullscreen">
          <button
            type="button"
            className="vs-exit-fullscreen-btn"
            onClick={toggleFullscreen}
            title="ออกจากโหมดเต็มจอ"
          >
            <ExitFullscreenIcon size={20} />
            <span className="vs-btn-text"> ออกจากเต็มจอ</span>
          </button>
          {controls}
        </div>
      )}

      {/* แผงลอยในโหมดเต็มจอ */}
      {isFullscreen && panel && (
        <div className="vs-panel-fullscreen">
          {panel}
        </div>
      )}

      {children}
    </div>
  );
}
