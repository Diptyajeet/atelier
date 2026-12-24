/**
 * Two small sounds, made here with filtered noise and short tones. Off until
 * the visitor turns them on.
 */
let context: AudioContext | null = null;
let noise: AudioBuffer | null = null;
let ticking: ReturnType<typeof setInterval> | null = null;
let next = 0;

export const soundOn = () => context !== null && context.state === "running" && ticking !== null;

function burst(at: number, frequency: number, length: number, level: number) {
  if (!context || !noise) return;
  const source = context.createBufferSource();
  source.buffer = noise;
  const band = context.createBiquadFilter();
  band.type = "bandpass";
  band.frequency.value = frequency;
  band.Q.value = 9;
  const gain = context.createGain();
  gain.gain.setValueAtTime(level, at);
  gain.gain.exponentialRampToValueAtTime(0.0001, at + length);
  source.connect(band).connect(gain).connect(context.destination);
  source.start(at, Math.random() * 0.3, length + 0.02);
}

/** Must be called from a click, as browsers require. */
export async function setSound(on: boolean): Promise<boolean> {
  if (!on) {
    if (ticking) clearInterval(ticking);
    ticking = null;
    await context?.suspend();
    return false;
  }
  context ??= new AudioContext();
  await context.resume();
  if (!noise) {
    noise = context.createBuffer(1, context.sampleRate / 2, context.sampleRate);
    const data = noise.getChannelData(0);
    for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
  }
  next = context.currentTime + 0.05;
  ticking ??= setInterval(() => {
    if (!context || document.hidden) {
      next = (context?.currentTime ?? 0) + 0.05;
      return;
    }
    // Five beats a second, a little different on each side like a real escapement.
    while (next < context.currentTime + 0.3) {
      const side = Math.round(next * 5) % 2;
      burst(next, side ? 5200 : 4600, 0.018, 0.05);
      burst(next + 0.011, side ? 3100 : 2800, 0.022, 0.035);
      next += 0.2;
    }
  }, 100);
  return true;
}

/** A part seating in its place. */
export function clickSound(delay = 0.42) {
  if (!soundOn() || !context) return;
  const at = context.currentTime + delay;
  burst(at, 2400, 0.03, 0.22);
  burst(at + 0.035, 1300, 0.05, 0.14);
}
