let audioCtx: AudioContext | null = null;

function getContext(): AudioContext | null {
  if (typeof window === 'undefined') return null;
  const AudioContextCtor =
    window.AudioContext ||
    (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!AudioContextCtor) return null;
  if (!audioCtx) {
    audioCtx = new AudioContextCtor();
  }
  if (audioCtx.state === 'suspended') {
    audioCtx.resume().catch(() => {});
  }
  return audioCtx;
}

export function playSoftClick(enabled: boolean): void {
  if (!enabled) return;
  const ctx = getContext();
  if (!ctx) return;
  try {
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(520, now);
    osc.frequency.exponentialRampToValueAtTime(240, now + 0.045);
    gain.gain.setValueAtTime(0.06, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.05);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.055);
  } catch {
    // Ignore audio errors when blocked by browser autoplay policy
  }
}

export function playPassportStamp(enabled: boolean): void {
  if (!enabled) return;
  const ctx = getContext();
  if (!ctx) return;
  try {
    const now = ctx.currentTime;
    // Low tactile thud + warm two-tone chime
    const thud = ctx.createOscillator();
    const thudGain = ctx.createGain();
    thud.type = 'sine';
    thud.frequency.setValueAtTime(160, now);
    thud.frequency.exponentialRampToValueAtTime(55, now + 0.11);
    thudGain.gain.setValueAtTime(0.14, now);
    thudGain.gain.exponentialRampToValueAtTime(0.001, now + 0.12);
    thud.connect(thudGain);
    thudGain.connect(ctx.destination);
    thud.start(now);
    thud.stop(now + 0.13);

    const chime1 = ctx.createOscillator();
    const g1 = ctx.createGain();
    chime1.type = 'sine';
    chime1.frequency.setValueAtTime(587.33, now + 0.04); // D5
    g1.gain.setValueAtTime(0.06, now + 0.04);
    g1.gain.exponentialRampToValueAtTime(0.001, now + 0.28);
    chime1.connect(g1);
    g1.connect(ctx.destination);
    chime1.start(now + 0.04);
    chime1.stop(now + 0.3);

    const chime2 = ctx.createOscillator();
    const g2 = ctx.createGain();
    chime2.type = 'sine';
    chime2.frequency.setValueAtTime(880, now + 0.12); // A5
    g2.gain.setValueAtTime(0.06, now + 0.12);
    g2.gain.exponentialRampToValueAtTime(0.001, now + 0.42);
    chime2.connect(g2);
    g2.connect(ctx.destination);
    chime2.start(now + 0.12);
    chime2.stop(now + 0.44);
  } catch {
    // Ignore audio errors
  }
}
