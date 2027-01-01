// เสียงแจ้งเตือนเบาๆ สร้างด้วย Web Audio (ไม่ต้องมีไฟล์เสียง)
const TONES = { join: [523, 659], back: [523, 784], camoff: [440], drop: [392, 294] };
let ctx = null;

function context() {
  const AudioCtx = window.AudioContext || window.webkitAudioContext;
  if (!ctx && AudioCtx) ctx = new AudioCtx();
  ctx?.resume?.().catch(() => {});
  return ctx;
}

// เบราว์เซอร์ให้เล่นเสียงหลังผู้ใช้แตะหน้าจอแล้วเท่านั้น
export function unlockAudio() {
  window.addEventListener('pointerdown', context, { once: true });
}

export function playCue(type) {
  const audio = context();
  if (!audio || audio.state !== 'running') return;
  (TONES[type] || []).forEach((freq, i) => {
    const osc = audio.createOscillator();
    const gain = audio.createGain();
    const t = audio.currentTime + i * 0.18;
    osc.frequency.value = freq;
    gain.gain.setValueAtTime(0.0001, t);
    gain.gain.exponentialRampToValueAtTime(0.08, t + 0.03);
    gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.16);
    osc.connect(gain).connect(audio.destination);
    osc.start(t);
    osc.stop(t + 0.17);
  });
}
