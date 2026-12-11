let sharedAudioCtx: AudioContext | null = null;

function getAudioContext(): AudioContext | null {
  if (typeof window === "undefined") return null;
  try {
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext })
        .webkitAudioContext;
    if (!AudioCtx) return null;
    if (!sharedAudioCtx) {
      sharedAudioCtx = new AudioCtx();
    }
    if (sharedAudioCtx.state === "suspended") {
      void sharedAudioCtx.resume();
    }
    return sharedAudioCtx;
  } catch {
    return null;
  }
}

function playTone(
  ctx: AudioContext,
  freq: number,
  startOffset: number,
  duration: number,
  gainPeak = 0.08,
): void {
  const now = ctx.currentTime + startOffset;
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  osc.type = "sine";
  osc.frequency.setValueAtTime(freq, now);
  gain.gain.setValueAtTime(0.0001, now);
  gain.gain.exponentialRampToValueAtTime(gainPeak, now + 0.015);
  gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);
  osc.connect(gain);
  gain.connect(ctx.destination);
  osc.start(now);
  osc.stop(now + duration + 0.02);
}

export function playPosDetectSound(enabled: boolean): void {
  if (!enabled) return;
  try {
    const ctx = getAudioContext();
    if (!ctx) return;
    playTone(ctx, 880, 0, 0.08, 0.06);
  } catch {
    // Ignore Web Audio failures
  }
}

export function playPosApproveSound(enabled: boolean): void {
  if (!enabled) return;
  try {
    const ctx = getAudioContext();
    if (!ctx) return;
    playTone(ctx, 987.77, 0, 0.09, 0.08);
    playTone(ctx, 1318.51, 0.085, 0.16, 0.09);
  } catch {
    // Ignore Web Audio failures
  }
}

export function playPosErrorSound(enabled: boolean): void {
  if (!enabled) return;
  try {
    const ctx = getAudioContext();
    if (!ctx) return;
    playTone(ctx, 310, 0, 0.11, 0.08);
    playTone(ctx, 230, 0.12, 0.16, 0.08);
  } catch {
    // Ignore Web Audio failures
  }
}

export function triggerPosHaptic(
  kind: "detect" | "approve" | "error",
  enabled: boolean,
): void {
  if (!enabled || typeof navigator === "undefined" || !navigator.vibrate) {
    return;
  }
  try {
    if (kind === "detect") navigator.vibrate(25);
    else if (kind === "approve") navigator.vibrate([30, 40, 75]);
    else navigator.vibrate([80, 40, 80]);
  } catch {
    // Ignore unsupported vibration
  }
}
