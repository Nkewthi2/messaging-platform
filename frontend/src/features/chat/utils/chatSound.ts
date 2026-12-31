const SEND_SOUND_KEY = "convo_send_sound_enabled";
let audioContext: AudioContext | null = null;

export function isSendSoundEnabled(): boolean {
  try {
    if (typeof window === "undefined") return true;
    const v = localStorage.getItem(SEND_SOUND_KEY);
    return v === null ? true : v === "true";
  } catch {
    return true;
  }
}

export function setSendSoundEnabled(enabled: boolean): void {
  try {
    if (typeof window !== "undefined") {
      localStorage.setItem(SEND_SOUND_KEY, enabled ? "true" : "false");
    }
  } catch {
    // Ignore storage errors
  }
}

function getAudioContext(): AudioContext | null {
  if (typeof window === "undefined") return null;
  const Ctx =
    window.AudioContext ||
    (window as unknown as { webkitAudioContext?: typeof AudioContext })
      .webkitAudioContext;
  if (!Ctx) return null;

  if (!audioContext) {
    audioContext = new Ctx();
  }
  return audioContext;
}

/**
 * Plays a short, soft rising "pop" sound when sending a message
 * using the Web Audio API (no external audio assets required).
 */
export function playSendMessageSound(): void {
  if (!isSendSoundEnabled()) return;
  try {
    const ctx = getAudioContext();
    if (!ctx) return;

    if (ctx.state === "suspended") {
      void ctx.resume();
    }

    const now = ctx.currentTime;
    const oscillator = ctx.createOscillator();
    const gainNode = ctx.createGain();

    oscillator.type = "sine";
    oscillator.frequency.setValueAtTime(440, now);
    oscillator.frequency.exponentialRampToValueAtTime(880, now + 0.075);

    gainNode.gain.setValueAtTime(0.001, now);
    gainNode.gain.linearRampToValueAtTime(0.12, now + 0.01);
    gainNode.gain.exponentialRampToValueAtTime(0.001, now + 0.09);

    oscillator.connect(gainNode);
    gainNode.connect(ctx.destination);

    oscillator.start(now);
    oscillator.stop(now + 0.095);
  } catch {
    // Ignore audio errors (e.g., restricted browser environment)
  }
}
