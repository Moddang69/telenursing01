import { useState, useEffect, useRef, useCallback } from 'react';
import AgoraRTC from 'agora-rtc-sdk-ng';
import videoCallService from '../services/videoCallService.js';

const BAD_QUALITY = 4; // Agora: 1 ดีมาก … 6 ขาด, 0 ยังไม่ทราบ
const SPEAK_LEVEL = 0.04;
const NO_REMOTE = { joined: false, audio: false, video: false, speaking: false };

function friendlyError(err) {
  const msg = String(err?.message || err?.code || '');
  if (/permission|notallowed|denied/i.test(msg)) return 'กรุณาอนุญาตการใช้กล้องและไมโครโฟนในเบราว์เซอร์';
  return err?.message || 'ไม่สามารถเริ่มวิดีโอคอลได้ กรุณาลองใหม่อีกครั้ง';
}

// จำการปิดกล้อง/ไมค์ไว้ข้าม Refresh (กันเสียง/ภาพเปิดเองโดยไม่ตั้งใจ)
const readPref = (key) => { try { return sessionStorage.getItem(key) !== 'off'; } catch (_) { return true; } };
const savePref = (key, on) => { try { sessionStorage.setItem(key, on ? 'on' : 'off'); } catch (_) { /* ignore */ } };

// ฟังระดับเสียง "ภายในเครื่อง" จากสำเนา track (ไม่ส่งออก) เพื่อเตือนเมื่อพูดขณะปิดไมค์
function watchLocalVoice(track, onVoice) {
  const AudioCtx = window.AudioContext || window.webkitAudioContext;
  if (!AudioCtx) return () => {};
  const copy = track.getMediaStreamTrack().clone();
  copy.enabled = true;
  const ctx = new AudioCtx();
  ctx.resume?.().catch(() => {});
  const analyser = ctx.createAnalyser();
  analyser.fftSize = 512;
  ctx.createMediaStreamSource(new MediaStream([copy])).connect(analyser);
  const data = new Float32Array(analyser.fftSize);
  let loud = 0;
  const timer = setInterval(() => {
    analyser.getFloatTimeDomainData(data);
    const rms = Math.sqrt(data.reduce((sum, v) => sum + v * v, 0) / data.length);
    loud = rms > SPEAK_LEVEL ? loud + 1 : 0;
    if (loud >= 3) onVoice();
  }, 200);
  return () => {
    clearInterval(timer);
    copy.stop();
    ctx.close?.().catch(() => {});
  };
}

/**
 * useAgoraCall — ภาพ/เสียงด้วย Agora RTC เท่านั้น (สถานะห้องอยู่ที่ useCallSession)
 * active = เข้าห้องแล้วและยังไม่จบ/ไม่ได้กดออก
 */
export function useAgoraCall({ appointmentId, active, onPeerLost }) {
  const micKey = `call-mic:${appointmentId}`;
  const camKey = `call-cam:${appointmentId}`;
  const [cameraOn, setCameraOn] = useState(true);
  const [micOn, setMicOn] = useState(true);
  const [error, setError] = useState('');
  const [mediaWarning, setMediaWarning] = useState('');
  const [remote, setRemote] = useState(NO_REMOTE);
  const [net, setNet] = useState({ local: false, remote: false }); // true = สัญญาณอ่อน
  const [reconnecting, setReconnecting] = useState(false);
  const [rtcConnected, setRtcConnected] = useState(false);
  const [speakingWhileMuted, setSpeakingWhileMuted] = useState(false);

  const localRef = useRef(null);
  const remoteRef = useRef(null);
  const ctxRef = useRef({});
  const micOnRef = useRef(true);
  const lostRef = useRef(onPeerLost);
  lostRef.current = onPeerLost;

  useEffect(() => {
    if (!appointmentId || !active) return undefined;
    const ctx = { client: null, mic: null, cam: null };
    ctxRef.current = ctx;
    let dead = false;
    let stopVoice = () => {};
    let hintTimer = 0;
    const uids = new Set();
    const bad = { local: 0, remote: 0 };
    setError('');
    setMediaWarning('');
    setRemote(NO_REMOTE);
    setNet({ local: false, remote: false });
    setReconnecting(false);
    setRtcConnected(false);

    const teardown = async () => {
      stopVoice();
      clearTimeout(hintTimer);
      ctx.mic?.close();
      ctx.cam?.close();
      ctx.mic = null;
      ctx.cam = null;
      const client = ctx.client;
      ctx.client = null;
      if (client) {
        client.removeAllListeners();
        await client.leave().catch(() => {});
      }
    };

    (async () => {
      try {
        AgoraRTC.setLogLevel(3);
        const cred = await videoCallService.getAgoraToken(appointmentId);
        if (dead) return;

        const wantMic = readPref(micKey);
        const wantCam = readPref(camKey);
        micOnRef.current = wantMic;
        const warnings = [];
        try { ctx.mic = await AgoraRTC.createMicrophoneAudioTrack(); } catch (_) { warnings.push('ไมโครโฟน'); }
        if (wantCam) {
          try { ctx.cam = await AgoraRTC.createCameraVideoTrack(); } catch (_) { warnings.push('กล้อง'); }
        }
        if (dead) { await teardown(); return; }
        if (warnings.length) {
          setMediaWarning(`ไม่สามารถใช้${warnings.join('และ')}ได้ กรุณาอนุญาตสิทธิ์ในเบราว์เซอร์ (ท่านยังรับชม/รับฟังอีกฝั่งได้)`);
        }
        setMicOn(!!ctx.mic && wantMic);
        setCameraOn(!!ctx.cam);
        if (ctx.mic) {
          if (!wantMic) await ctx.mic.setMuted(true);
          stopVoice = watchLocalVoice(ctx.mic, () => {
            if (micOnRef.current) return;
            setSpeakingWhileMuted(true);
            clearTimeout(hintTimer);
            hintTimer = setTimeout(() => setSpeakingWhileMuted(false), 4000);
          });
        }
        if (ctx.cam && localRef.current) ctx.cam.play(localRef.current);

        const client = AgoraRTC.createClient({ mode: 'rtc', codec: 'vp8' });
        ctx.client = client;
        const patch = (p) => setRemote((r) => ({ ...r, ...p }));

        client.on('user-joined', (user) => { uids.add(user.uid); patch({ joined: true }); });
        client.on('user-left', (user) => {
          uids.delete(user.uid);
          if (uids.size) return;
          setRemote(NO_REMOTE);
          lostRef.current?.();
        });
        client.on('user-published', async (user, type) => {
          try {
            await client.subscribe(user, type);
            if (type === 'video') user.videoTrack?.play(remoteRef.current);
            else user.audioTrack?.play();
            patch({ [type]: true });
          } catch (e) {
            console.error('Agora subscribe failed:', e);
          }
        });
        // ปิดกล้อง (setEnabled) และปิดไมค์ (setMuted) ของอีกฝั่งมาทาง user-unpublished
        client.on('user-unpublished', (user, type) => patch({ [type]: false, ...(type === 'audio' ? { speaking: false } : {}) }));

        client.enableAudioVolumeIndicator();
        client.on('volume-indicator', (list) => patch({ speaking: list.some((v) => uids.has(v.uid) && v.level > 5) }));

        client.on('network-quality', (q) => {
          const theirs = Object.values(client.getRemoteNetworkQuality())[0];
          bad.local = Math.max(q.uplinkNetworkQuality, q.downlinkNetworkQuality) >= BAD_QUALITY ? bad.local + 1 : 0;
          bad.remote = (theirs?.uplinkNetworkQuality || 0) >= BAD_QUALITY ? bad.remote + 1 : 0;
          setNet({ local: bad.local >= 2, remote: bad.remote >= 2 });
        });
        client.on('connection-state-change', (cur) => {
          setReconnecting(cur === 'RECONNECTING');
          setRtcConnected(cur === 'CONNECTED');
        });
        client.on('token-privilege-will-expire', async () => {
          try {
            await client.renewToken((await videoCallService.getAgoraToken(appointmentId)).token);
          } catch (e) {
            console.error('Renew Agora token failed:', e);
          }
        });

        await client.join(cred.appId, cred.channel, cred.token, cred.uid || null);
        if (dead) { await teardown(); return; }
        const tracks = [ctx.mic, ctx.cam].filter(Boolean);
        if (tracks.length) await client.publish(tracks);
        if (dead) await teardown();
      } catch (err) {
        if (dead) return;
        console.error('Agora call failed:', err);
        setError(friendlyError(err));
        await teardown();
      }
    })();

    return () => {
      dead = true;
      setRtcConnected(false);
      teardown();
    };
  }, [appointmentId, active, micKey, camKey]);

  const toggleMic = useCallback(async () => {
    const track = ctxRef.current.mic;
    if (!track) return;
    const next = !micOnRef.current;
    await track.setMuted(!next);
    micOnRef.current = next;
    savePref(micKey, next);
    setMicOn(next);
    setSpeakingWhileMuted(false);
  }, [micKey]);

  const toggleCamera = useCallback(async () => {
    const ctx = ctxRef.current;
    try {
      if (ctx.cam) {
        const next = !ctx.cam.enabled;
        await ctx.cam.setEnabled(next);
        savePref(camKey, next);
        setCameraOn(next);
        return;
      }
      // ยังไม่มี track (เข้าห้องแบบปิดกล้อง) → สร้างตอนเปิดครั้งแรก
      const cam = await AgoraRTC.createCameraVideoTrack();
      if (!ctx.client) { cam.close(); return; }
      ctx.cam = cam;
      cam.play(localRef.current);
      await ctx.client.publish(cam);
      savePref(camKey, true);
      setCameraOn(true);
    } catch (_) {
      setMediaWarning('ไม่สามารถใช้กล้องได้ กรุณาอนุญาตสิทธิ์ในเบราว์เซอร์');
    }
  }, [camKey]);

  return {
    localRef, remoteRef, cameraOn, micOn, toggleCamera, toggleMic,
    error, mediaWarning, remote, net, reconnecting, rtcConnected, speakingWhileMuted,
  };
}

export default useAgoraCall;
