import test from 'node:test';
import assert from 'node:assert/strict';
import {
  BURST_GAIN,
  ERUPTION_GAIN,
  FOOTSTEP_GAIN,
  SOUND_EFFECT_URLS,
  Soundscape,
  burstDistanceGain,
  eruptionDistanceGain,
} from '../src/soundscape.js';

class FakeAudioSource {
  constructor() {
    this.playbackRate = { value: 1 };
    this.loop = false;
    this.stopped = false;
  }

  connect() {}
  start() { this.started = true; }
  stop() { this.stopped = true; }
  disconnect() {}
}

class FakeAudioContext {
  constructor() {
    this.state = 'running';
    this.destination = {};
    this.sources = [];
    this.gainNodes = [];
  }

  createBufferSource() {
    const source = new FakeAudioSource();
    this.sources.push(source);
    return source;
  }

  createGain() {
    const gainNode = { gain: { value: 1 }, connect() {}, disconnect() {} };
    this.gainNodes.push(gainNode);
    return gainNode;
  }
}

function createSoundscape() {
  const context = new FakeAudioContext();
  const buffers = Object.fromEntries(
    ['eruption', 'burst', 'wind', 'walk', 'run'].map((name) => [name, { duration: 12 }]),
  );
  return { audio: new Soundscape(context, buffers), context };
}

test('wind loops independently and fades without resetting on resume', () => {
  const { audio, context } = createSoundscape();
  audio.startWind();
  const wind = audio.clips.get('wind');
  assert.equal(wind.loop, true);
  assert.equal(wind.gainNode.gain.value, 1);

  audio.updateWind(1, 0);
  assert.equal(wind.gainNode.gain.value, 0.5);
  audio.startWind();
  assert.equal(audio.clips.get('wind'), wind, 'resume keeps the existing loop');
  assert.equal(wind.gainNode.gain.value, 0.5, 'resume does not undo the fade');
  audio.updateWind(1, 0);
  assert.equal(wind.gainNode.gain.value, 0);
  audio.updateWind(1, 1, true);
  assert.equal(wind.gainNode.gain.value, 1, 'touchdown restores normal volume');
  assert.equal(context.sources.length, 1);
});

test('walk and run footsteps are exclusive grounded loops at 18.75 percent gain', () => {
  const { audio } = createSoundscape();
  audio.updateFootsteps(true, false);
  const walk = audio.clips.get('walk');
  assert.equal(walk.loop, true);
  assert.equal(walk.gainNode.gain.value, FOOTSTEP_GAIN);
  assert.equal(FOOTSTEP_GAIN, 0.1875);
  assert.equal(audio.clips.has('run'), false);

  audio.updateFootsteps(true, true);
  assert.equal(walk.source.stopped, true);
  assert.equal(audio.clips.has('walk'), false);
  const run = audio.clips.get('run');
  assert.equal(run.loop, true);
  assert.equal(run.gainNode.gain.value, 0.1875);

  audio.updateFootsteps(false, false);
  assert.equal(run.source.stopped, true);
  assert.equal(audio.clips.has('walk'), false);
  assert.equal(audio.clips.has('run'), false);
});

test('eruption gain falls with listener distance and can be stopped', () => {
  const { audio } = createSoundscape();
  const clip = audio.playEruption({ distance: 0, playbackRate: 0.5 });
  assert.equal(ERUPTION_GAIN, 1.5);
  assert.equal(clip.gainNode.gain.value, 1.5, 'close eruption is 50% louder');
  assert.equal(clip.source.playbackRate.value, 0.5);
  audio.setEruptionDistance(40);
  assert.equal(clip.gainNode.gain.value, 0.75);
  audio.setEruptionDistance(80);
  assert.ok(clip.gainNode.gain.value < 0.75);
  assert.ok(eruptionDistanceGain(100) < eruptionDistanceGain(10));
  assert.equal(eruptionDistanceGain(-10), 1.5);
  audio.stop('eruption');
  assert.equal(clip.source.stopped, true);
  assert.equal(audio.clips.has('eruption'), false);
});

test('sandworm burst plays at mouth emergence with distance attenuation', () => {
  const { audio, context } = createSoundscape();
  assert.equal(SOUND_EFFECT_URLS.burst, '/assets/sandworm_burst.wav');
  const clip = audio.playSandwormBurst({ distance: 40 });
  assert.equal(clip.name, 'burst');
  assert.equal(clip.source.started, true);
  assert.equal(clip.gainNode.gain.value, 2);
  assert.equal(BURST_GAIN, 4);
  assert.equal(burstDistanceGain(0), 4);
  assert.equal(burstDistanceGain(80), 4 / 3);
  audio.playEruption();
  audio.reset();
  assert.equal(clip.source.stopped, true, 'reset cancels an active mouth-burst sound');
  assert.equal(audio.clips.has('burst'), false);
  assert.equal(context.sources.length, 2);
});

test('natural sound completion releases the channel without stopping it', () => {
  const { audio } = createSoundscape();
  const clip = audio.play('eruption');
  clip.source.onended();
  assert.equal(audio.clips.has('eruption'), false);
  assert.equal(clip.source.stopped, false);
});
