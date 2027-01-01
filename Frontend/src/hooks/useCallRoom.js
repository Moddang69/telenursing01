import { useEffect, useRef } from 'react';
import { useCallSession } from './useCallSession.js';
import { useCallTimer } from './useCallTimer.js';
import { useAgoraCall } from './useAgoraCall.js';
import { peerView } from '../components/video/callCopy.js';
import { playCue, unlockAudio } from '../utils/audioCue.js';

const HERE = ['live', 'camOff', 'bothOff'];
const AWAY = ['grace', 'graceOver', 'paused'];

/** useCallRoom — รวมสถานะห้อง (Socket) + สื่อ (Agora) + เสียงแจ้งเตือน ใช้ร่วมทั้งสองฝั่ง */
export function useCallRoom(appointmentId, role) {
  const session = useCallSession(appointmentId);
  const live = useCallTimer(session.snapshot);
  const ended = live?.status === 'ENDED';
  const media = useAgoraCall({
    appointmentId,
    active: session.phase === 'joined' && !ended,
    onPeerLost: session.reportLost,
  });
  session.rtcRef.current = media.rtcConnected;
  const offlineMs = session.offlineSince ? Date.now() - session.offlineSince : null;
  const view = peerView({ role, live, remote: media.remote, offlineMs });

  const peerState = live?.[role === 'nurse' ? 'patient' : 'nurse']?.state;
  const { phase, reportConnected } = session;
  useEffect(() => {
    if (phase === 'joined' && media.remote.joined && (!live?.everConnected || peerState === 'DROPPED')) reportConnected();
  }, [phase, media.remote.joined, live?.everConnected, peerState, reportConnected]);

  useEffect(() => { unlockAudio(); }, []);
  const heard = useRef('joining');
  useEffect(() => {
    // หน่วงเล็กน้อยกันเสียงรัวตอนสถานะกำลังเปลี่ยน
    const t = setTimeout(() => {
      const before = heard.current;
      if (HERE.includes(view.kind)) {
        if (AWAY.includes(before)) playCue('back');
        else if (!HERE.includes(before)) playCue('join');
        else if (view.kind !== 'live' && before === 'live') playCue('camoff');
      } else if (AWAY.includes(view.kind) && !AWAY.includes(before)) playCue('drop');
      if (HERE.includes(view.kind) || AWAY.includes(view.kind) || view.kind === 'waiting') heard.current = view.kind;
    }, 1500);
    return () => clearTimeout(t);
  }, [view.kind]);

  return { session, media, live, view, ended };
}

export default useCallRoom;
