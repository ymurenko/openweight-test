export const SOUND_EFFECT_URLS = Object.freeze({
  eruption: '/assets/sandworm_eruption.wav',
  burst: '/assets/sandworm_burst.wav',
  wind: '/assets/wind_ambiance.wav',
  walk: '/assets/footsteps_walk_loop.wav',
  run: '/assets/footsteps_run_loop.wav',
});

// Footsteps are half of their previous 0.375 gain (one quarter of the original
// 0.75). Eruption and burst gains are allowed above unity so their louder mixes
// are not silently clamped.
export const FOOTSTEP_GAIN = 0.75 * 0.5 * 0.5;
export const ERUPTION_GAIN = 1.5;
export const BURST_GAIN = 4;
export const WIND_FADE_DURATION = 2;
const ERUPTION_REFERENCE_DISTANCE = 40;

// The player is the listener. Inverse-distance falloff keeps close eruptions
// prominent while distant attacks become quieter without cutting them off.
export function eruptionDistanceGain(distance) {
  const safeDistance = Number.isFinite(distance) ? Math.max(0, distance) : 0;
  return ERUPTION_GAIN / (1 + safeDistance / ERUPTION_REFERENCE_DISTANCE);
}

export function burstDistanceGain(distance) {
  const safeDistance = Number.isFinite(distance) ? Math.max(0, distance) : 0;
  return BURST_GAIN / (1 + safeDistance / ERUPTION_REFERENCE_DISTANCE);
}

function disconnectClip(clip) {
  try { clip.source.disconnect(); } catch { /* It may never have connected. */ }
  try { clip.gainNode.disconnect(); } catch { /* It may never have connected. */ }
}

// Independent channels let wind, footsteps, and an eruption overlap with one
// another and with the ornithopter's separate exclusive audio player.
export class Soundscape {
  constructor(context, buffers = {}) {
    this.context = context;
    this.buffers = buffers;
    this.clips = new Map();
  }

  async unlock() {
    if (this.context.state === 'suspended') await this.context.resume();
  }

  async suspend() {
    if (this.context.state === 'running') await this.context.suspend();
  }

  play(name, { loop = false, playbackRate = 1, gain = 1 } = {}) {
    this.stop(name);
    const buffer = this.buffers[name];
    if (!buffer || this.context.state === 'closed') return null;
    try {
      const source = this.context.createBufferSource();
      const gainNode = this.context.createGain();
      source.buffer = buffer;
      source.loop = loop;
      source.playbackRate.value = playbackRate;
      gainNode.gain.value = gain;
      source.connect(gainNode);
      gainNode.connect(this.context.destination);
      const clip = { name, source, gainNode, buffer, loop };
      source.onended = () => {
        if (this.clips.get(name) !== clip) return;
        this.clips.delete(name);
        disconnectClip(clip);
      };
      this.clips.set(name, clip);
      source.start();
      return clip;
    } catch {
      this.stop(name);
      return null;
    }
  }

  stop(name) {
    const clip = this.clips.get(name);
    if (!clip) return;
    this.clips.delete(name);
    clip.source.onended = null;
    try { clip.source.stop(); } catch { /* It may already have ended. */ }
    disconnectClip(clip);
  }

  setGain(name, value) {
    const clip = this.clips.get(name);
    if (!clip || !Number.isFinite(value)) return;
    // Only the eruption and mouth burst may exceed unity; other channels
    // retain their caps.
    const maximum = name === 'eruption' || name === 'burst' ? Infinity : 1;
    clip.gainNode.gain.value = Math.max(0, Math.min(maximum, value));
  }

  startWind() {
    // Do not restart or reset the gain on resume: a paused takeoff must retain
    // its current fade position.
    if (!this.clips.has('wind')) this.play('wind', { loop: true, gain: 1 });
  }

  updateWind(dt, target, immediate = false) {
    const clip = this.clips.get('wind');
    if (!clip) return;
    target = Math.max(0, Math.min(1, target));
    if (immediate) {
      this.setGain('wind', target);
      return;
    }
    const current = clip.gainNode.gain.value;
    const step = Math.max(0, dt) / WIND_FADE_DURATION;
    const next = target > current
      ? Math.min(target, current + step)
      : Math.max(target, current - step);
    this.setGain('wind', next);
  }

  updateFootsteps(moving, running) {
    const desired = moving ? (running ? 'run' : 'walk') : null;
    for (const name of ['walk', 'run']) {
      if (name !== desired) this.stop(name);
    }
    if (!desired) return;
    if (!this.clips.has(desired)) {
      this.play(desired, { loop: true, gain: FOOTSTEP_GAIN });
    } else {
      this.setGain(desired, FOOTSTEP_GAIN);
    }
  }

  stopFootsteps() {
    this.stop('walk');
    this.stop('run');
  }

  playEruption({ distance = 0, playbackRate = 1 } = {}) {
    const clip = this.play('eruption', { playbackRate, gain: ERUPTION_GAIN });
    this.setEruptionDistance(distance);
    return clip;
  }

  setEruptionDistance(distance) {
    this.setGain('eruption', eruptionDistanceGain(distance));
  }

  playSandwormBurst({ distance = 0 } = {}) {
    const clip = this.play('burst', { gain: BURST_GAIN });
    this.setGain('burst', burstDistanceGain(distance));
    return clip;
  }

  reset() {
    this.stop('eruption');
    this.stop('burst');
    this.stopFootsteps();
    this.setGain('wind', 1);
  }
}

export async function loadSoundscape({
  fetchImpl = globalThis.fetch,
  AudioContextClass = globalThis.AudioContext || globalThis.webkitAudioContext,
} = {}) {
  if (!fetchImpl || !AudioContextClass) return null;
  const context = new AudioContextClass();
  const entries = await Promise.all(Object.entries(SOUND_EFFECT_URLS).map(
    async ([name, url]) => {
      try {
        const response = await fetchImpl(url);
        if (!response.ok) throw new Error(`HTTP ${response.status}`);
        const data = await response.arrayBuffer();
        const buffer = await context.decodeAudioData(data);
        return [name, buffer];
      } catch (error) {
        console.warn(`Sound effect ${name} could not be loaded; continuing without it.`, error);
        return null;
      }
    },
  ));
  const buffers = Object.fromEntries(entries.filter(Boolean));
  if (!Object.keys(buffers).length) {
    await context.close?.();
    return null;
  }
  return new Soundscape(context, buffers);
}
