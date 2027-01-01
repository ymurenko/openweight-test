export const ORNITHOPTER_AUDIO_URLS = Object.freeze({
  start: '/assets/ornithopter_start.wav',
  flight: '/assets/ornithopter_flight.wav',
  landing: '/assets/ornithopter_landing.wav',
});

// The flight recording is much hotter than the transition portions of the
// startup and landing recordings. Attenuate only that clip in Web Audio; the
// source files and their playback rates remain unchanged.
const DEFAULT_GAIN = Object.freeze({ flight: 0.5 });
export const ORNITHOPTER_AUDIO_REFERENCE_DISTANCE = 24;

// Unity gain at the default camera distance. Closer views are louder and distant
// views fall off smoothly without the excessive boost of a pure inverse curve.
export function ornithopterDistanceGain(distance) {
  const safeDistance = Number.isFinite(distance)
    ? Math.max(0, distance)
    : ORNITHOPTER_AUDIO_REFERENCE_DISTANCE;
  return 2 * ORNITHOPTER_AUDIO_REFERENCE_DISTANCE
    / (safeDistance + ORNITHOPTER_AUDIO_REFERENCE_DISTANCE);
}

// One source is active at a time. The vehicle supplies the clip names and the
// browser supplies the decoded buffers; keeping playback here makes the
// no-overlap rule independent of the animation state machine.
export class OrnithopterAudio {
  constructor(context, buffers = {}) {
    this.context = context;
    this.buffers = buffers;
    this.current = null;
    this.distanceGain = 1;
  }

  async unlock() {
    if (this.context.state === 'suspended') await this.context.resume();
  }

  async suspend() {
    if (this.context.state === 'running') await this.context.suspend();
  }

  play(name, { loop = false, playbackRate = 1, gain = DEFAULT_GAIN[name] ?? 1 } = {}) {
    this.stop();
    const buffer = this.buffers[name];
    if (!buffer || this.context.state === 'closed') return false;
    try {
      const source = this.context.createBufferSource();
      const gainNode = this.context.createGain();
      source.buffer = buffer;
      source.loop = loop;
      source.playbackRate.value = playbackRate;
      gainNode.gain.value = gain * this.distanceGain;
      source.connect(gainNode);
      gainNode.connect(this.context.destination);
      const clip = {
        name,
        source,
        gainNode,
        baseGain: gain,
        buffer,
        loop,
        rate: playbackRate,
        startedAt: this.context.currentTime,
        offset: 0,
      };
      source.onended = () => {
        if (this.current === clip) this.current = null;
      };
      this.current = clip;
      source.start();
      return true;
    } catch {
      this.stop();
      return false;
    }
  }

  setDistance(distance) {
    this.distanceGain = ornithopterDistanceGain(distance);
    const clip = this.current;
    if (clip) clip.gainNode.gain.value = clip.baseGain * this.distanceGain;
  }

  stop() {
    const clip = this.current;
    if (!clip) return;
    const elapsed = this.elapsed;
    const finished = !clip.loop && elapsed >= clip.buffer.duration - 1e-9;
    this.current = null;
    clip.source.onended = null;
    // A natural clip ending is not a cut-off. In particular, do not call
    // stop() on the startup source when handing off to the flight loop.
    if (!finished) {
      try { clip.source.stop(); } catch { /* The source may already have ended. */ }
    }
    try { clip.source.disconnect(); } catch { /* It may never have connected. */ }
    try { clip.gainNode.disconnect(); } catch { /* It may never have connected. */ }
  }

  // Let the current flight loop reach its natural end instead of cutting it.
  finishLoop() {
    const clip = this.current;
    if (!clip || clip.name !== 'flight') return false;
    clip.loop = false;
    clip.source.loop = false;
    return true;
  }

  setPlaybackRate(rate) {
    const clip = this.current;
    if (!clip || !Number.isFinite(rate) || rate <= 0 || clip.rate === rate) return;
    const elapsed = this.elapsed;
    clip.offset = clip.loop
      ? elapsed % clip.buffer.duration
      : Math.min(elapsed, clip.buffer.duration);
    clip.startedAt = this.context.currentTime;
    clip.rate = rate;
    clip.source.playbackRate.value = rate;
  }

  get elapsed() {
    const clip = this.current;
    if (!clip) return 0;
    return clip.offset + Math.max(0, this.context.currentTime - clip.startedAt) * clip.rate;
  }

  get currentTime() {
    const clip = this.current;
    if (!clip) return 0;
    const elapsed = this.elapsed;
    return clip.loop ? elapsed % clip.buffer.duration : Math.min(elapsed, clip.buffer.duration);
  }

  get loopIndex() {
    const clip = this.current;
    if (!clip || !clip.loop) return 0;
    return Math.floor(this.elapsed / clip.buffer.duration);
  }

  isPlaying(name) {
    const clip = this.current;
    if (!clip || clip.name !== name || this.context.state === 'closed') return false;
    if (!clip.loop && this.elapsed >= clip.buffer.duration - 1e-9) {
      this.stop();
      return false;
    }
    return true;
  }
}

// Audio is optional so a missing or unsupported clip cannot prevent the
// aircraft from being flown. The browser still gets every available clip.
export async function loadOrnithopterAudio({
  fetchImpl = globalThis.fetch,
  AudioContextClass = globalThis.AudioContext || globalThis.webkitAudioContext,
} = {}) {
  if (!fetchImpl || !AudioContextClass) return null;
  const context = new AudioContextClass();
  const entries = await Promise.all(Object.entries(ORNITHOPTER_AUDIO_URLS).map(
    async ([name, url]) => {
      try {
        const response = await fetchImpl(url);
        if (!response.ok) throw new Error(`HTTP ${response.status}`);
        const data = await response.arrayBuffer();
        const buffer = await context.decodeAudioData(data);
        return [name, buffer];
      } catch (error) {
        console.warn(`Ornithopter audio ${name} could not be loaded; continuing without it.`, error);
        return null;
      }
    },
  ));
  const buffers = Object.fromEntries(entries.filter(Boolean));
  if (!Object.keys(buffers).length) {
    await context.close?.();
    return null;
  }
  return new OrnithopterAudio(context, buffers);
}
