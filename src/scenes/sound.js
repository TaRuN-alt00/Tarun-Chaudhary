/**
 * Sound. It is on from the start, and soft. Most browsers keep a page silent until the visitor has clicked, tapped or
 * pressed a key, so the music is only downloaded once it can be heard. It is one file, whose first seconds are fetched
 * on their own, so that it is there while the page is still loading. Its speed follows the page: slow where the visitor stands still, faster the closer they get and the faster they scroll. Everything
 * else is made on the spot with oscillators and noise. It all goes quiet when the tab is hidden.
 */
// Any track works here. Silence at its ends is cut and the end is folded into the beginning, so it loops.
const THEME = './audio/theme.mp3';
const FOLD = 2;
/** The first bytes of the track, about eleven seconds. They play until the rest is here. */
const PRELUDE = 160000;
/** The track opens very quietly. The first time it is joined this many seconds in, so it can be heard at once. */
const JOIN = 2.5;
/** How long the one takes to hand over to the other, in seconds */
const BLEND = 0.4;
/** How loud the music is among the other sounds */
const MUSIC = 0.62;
/** How loud everything together is, from 0 to 1 */
const VOLUME = 0.3;

export function createSound() {
  let context;
  let master;
  let noise;
  let on = false;
  let playing = false;
  let nextTick = 0;
  let nextBeat = 0;
  const mood = { tick: 0, beat: 0, dread: 0, pace: 1, rush: 0 };
  const layers = {};

  function start() {
    context = new AudioContext();
    master = context.createGain();
    master.gain.value = 0;
    const limiter = context.createDynamicsCompressor();
    master.connect(limiter).connect(context.destination);

    const length = context.sampleRate * 2;
    noise = context.createBuffer(1, length, context.sampleRate);
    const data = noise.getChannelData(0);
    for (let i = 0; i < length; i += 1) data[i] = Math.random() * 2 - 1;

    // The music sits behind a filter that opens as the case gets worse.
    layers.dark = context.createBiquadFilter();
    layers.dark.type = 'lowpass';
    layers.dark.frequency.value = 2600;
    layers.dark.Q.value = 0.4;
    layers.music = context.createGain();
    layers.music.gain.value = 0;
    layers.dark.connect(layers.music).connect(master);
  }

  /** Where the silence at the beginning of a track ends, and where the one at its end begins, in samples */
  function edges(track) {
    const step = Math.round(track.sampleRate * 0.05);
    const first = track.getChannelData(0);
    const loud = (at) => {
      for (let i = at; i < at + step && i < first.length; i += 7) if (Math.abs(first[i]) > 0.004) return true;
      return false;
    };
    let from = 0;
    let to = first.length;
    while (from < to - step && !loud(from)) from += step;
    while (to > from + step && !loud(to - step)) to -= step;
    return [from, to];
  }

  /** Cuts the silence off both ends and crossfades the last two seconds into the first two. */
  function makeLoop(track) {
    const rate = track.sampleRate;
    const [from, to] = edges(track);
    const fold = Math.min(Math.round(FOLD * rate), Math.floor((to - from) / 4));
    const length = to - from - fold;
    const loop = context.createBuffer(track.numberOfChannels, length, rate);
    for (let c = 0; c < track.numberOfChannels; c += 1) {
      const source = track.getChannelData(c);
      const target = loop.getChannelData(c);
      target.set(source.subarray(from, from + length));
      for (let i = 0; i < fold; i += 1) {
        const mix = i / fold;
        target[i] = source[from + i] * mix + source[from + length + i] * (1 - mix);
      }
    }
    return loop;
  }

  async function fetchTrack(options) {
    const response = await fetch(THEME, { priority: 'low', ...options });
    if (!response.ok) throw new Error(`The music answered ${response.status}`);
    return { status: response.status, track: await context.decodeAudioData(await response.arrayBuffer()) };
  }
  function run(buffer, offset, loop) {
    const source = context.createBufferSource();
    const level = context.createGain();
    source.buffer = buffer;
    source.loop = loop;
    source.connect(level).connect(layers.dark);
    source.start(0, offset);
    // While the loading screen is up nobody calls render(), so the music is turned up here.
    if (!layers.heard) layers.music.gain.setTargetAtTime(MUSIC, context.currentTime, 0.1);
    layers.heard = true;
    return { source, fade: level.gain };
  }

  let first;
  function fetchPrelude() {
    first ??= fetchTrack({ headers: { Range: `bytes=0-${PRELUDE - 1}` } });
    return first;
  }
  /** Plays the first seconds. Returns how to leave them, or nothing when they cannot be had on their own. */
  async function playPrelude() {
    const { status, track } = await fetchPrelude();
    if (status !== 206) return { track };
    const from = edges(track)[0] / track.sampleRate + JOIN;
    const length = track.duration - from;
    const start = context.currentTime;
    const { source, fade } = run(track, from, false);
    // On a very slow line it runs out before the rest has come.
    fade.setValueAtTime(1, start + length - 1);
    fade.linearRampToValueAtTime(0, start + length);
    return {
      /** Fades out and says how far into the track it has come, in seconds. */
      leave(time) {
        const now = context.currentTime;
        if (now < start + length - 1) {
          fade.cancelScheduledValues(now);
          fade.setValueAtTime(1, now);
          fade.linearRampToValueAtTime(0, now + time);
          source.stop(now + time);
        }
        return JOIN + Math.min(now - start, length);
      },
    };
  }

  async function playTheme() {
    try {
      const prelude = await playPrelude().catch(() => null);
      let track = prelude?.track;
      if (!track) {
        // The film goes first.
        await window.opening.fetched;
        track = (await fetchTrack()).track;
      }
      const loop = makeLoop(track);
      // It goes on at the very point the first seconds have reached.
      const { source, fade } = run(loop, (prelude?.leave?.(BLEND) ?? JOIN) % loop.duration, true);
      fade.setValueAtTime(0, context.currentTime);
      fade.linearRampToValueAtTime(1, context.currentTime + BLEND);
      layers.speed = source.playbackRate;
    } catch (error) {
      console.warn('The music could not be loaded. The effects still play.', error);
    }
  }

  function hit({ at = context.currentTime, frequency = 100, to = frequency, type = 'sine', gain = 0.3, attack = 0.002, decay = 0.2 }) {
    const voice = context.createOscillator();
    const level = context.createGain();
    voice.type = type;
    voice.frequency.setValueAtTime(frequency, at);
    voice.frequency.exponentialRampToValueAtTime(to, at + decay);
    level.gain.setValueAtTime(0.0001, at);
    level.gain.exponentialRampToValueAtTime(gain, at + attack);
    level.gain.exponentialRampToValueAtTime(0.0001, at + attack + decay);
    voice.connect(level).connect(master);
    voice.start(at);
    voice.stop(at + attack + decay + 0.05);
  }
  function hiss({ at = context.currentTime, frequency = 3000, q = 1, gain = 0.2, decay = 0.08, type = 'bandpass' }) {
    const source = context.createBufferSource();
    source.buffer = noise;
    const filter = context.createBiquadFilter();
    filter.type = type;
    filter.frequency.value = frequency;
    filter.Q.value = q;
    const level = context.createGain();
    level.gain.setValueAtTime(gain, at);
    level.gain.exponentialRampToValueAtTime(0.0001, at + decay);
    source.connect(filter).connect(level).connect(master);
    source.start(at, Math.random());
    source.stop(at + decay + 0.05);
  }

  const cues = {
    pluck(step = 0) {
      const root = [146.8, 138.6, 155.6, 130.8, 123.5][step % 5];
      hit({ frequency: root, type: 'triangle', gain: 0.22, decay: 1.1 });
      hit({ frequency: root * 2.01, type: 'sine', gain: 0.07, decay: 0.7 });
      hiss({ frequency: 1800, gain: 0.05, decay: 0.03 });
    },
    flash() {
      hiss({ frequency: 2200, q: 0.5, gain: 0.34, decay: 0.16 });
      hit({ frequency: 90, to: 45, gain: 0.3, decay: 0.2 });
      hit({ at: context.currentTime + 0.12, frequency: 2400, to: 7800, gain: 0.012, attack: 0.5, decay: 1.2 });
    },
    burn(heat) { hiss({ frequency: 1400 + Math.random() * 4200, q: 4, gain: 0.05 + heat * 0.12, decay: 0.02 + Math.random() * 0.05 }); },
    open() {
      hit({ frequency: 1900, type: 'square', gain: 0.03, decay: 0.03 });
      hit({ frequency: 392, to: 388, gain: 0.07, decay: 1.8 });
      hit({ frequency: 1174, to: 1170, gain: 0.025, decay: 1.4 });
    },
    stamp() {
      hit({ frequency: 120, to: 38, gain: 0.8, decay: 0.32 });
      hiss({ frequency: 600, q: 0.6, gain: 0.35, decay: 0.09 });
    },
    /** Torn paper slapped onto stone */
    paper() {
      hiss({ frequency: 2600, q: 0.6, gain: 0.3, decay: 0.07 });
      hiss({ at: context.currentTime + 0.03, frequency: 900, q: 0.8, gain: 0.22, decay: 0.09 });
      hit({ frequency: 150, to: 70, gain: 0.25, decay: 0.09 });
    },
    /** A weighted piece set down on a wooden board */
    piece() {
      hit({ frequency: 310, to: 170, type: 'triangle', gain: 0.4, decay: 0.07 });
      hit({ frequency: 96, to: 60, gain: 0.45, decay: 0.16 });
      hiss({ frequency: 1500, q: 1.4, gain: 0.14, decay: 0.03 });
    },
    /** One key of a typewriter */
    key() {
      hiss({ frequency: 2300 + Math.random() * 1200, q: 2, gain: 0.12, decay: 0.022 });
      hit({ frequency: 210 + Math.random() * 60, to: 110, type: 'triangle', gain: 0.07, decay: 0.03 });
    },
  };

  function fade(level, time) {
    master.gain.cancelScheduledValues(context.currentTime);
    master.gain.setTargetAtTime(level, context.currentTime, time);
    nextTick = 0;
    nextBeat = 0;
  }

  document.addEventListener('visibilitychange', () => {
    if (!context || !on) return;
    if (document.hidden) context.suspend();
    else context.resume();
  });

  return {
    mood,
    get on() { return on; },
    /** Returns false while the browser still refuses. */
    async play() {
      if (!context) start();
      const patience = new Promise((resolve) => { setTimeout(resolve, 400); });
      if (context.state !== 'running') await Promise.race([context.resume(), patience]).catch(() => {});
      if (context.state !== 'running') return false;
      if (!on) {
        on = true;
        if (!playing) playTheme();
        playing = true;
        fade(VOLUME, 0.3);
      }
      return true;
    },
    /** Has the first seconds ready for somebody who is about to be asked for a tap. */
    prepare() {
      if (!context) start();
      fetchPrelude().catch(() => {});
    },
    stop() {
      on = false;
      fade(0, 0.12);
    },
    cue(name, value) { if (on && !document.hidden) cues[name](value); },
    render() {
      if (!on || document.hidden) return;
      const now = context.currentTime;
      layers.dark.frequency.setTargetAtTime(2600 + mood.dread * 9000, now, 0.5);
      layers.music.gain.setTargetAtTime(layers.heard ? MUSIC + mood.dread * 0.2 : 0, now, 0.8);
      // A few percent either way is a different tension. More than that would sound like a broken tape.
      layers.speed?.setTargetAtTime(Math.min(1.12, Math.max(0.88, mood.pace + mood.rush * 0.06)), now, 0.7);
      mood.rush *= 0.97;
      if (mood.tick > 0.02 && now >= nextTick) {
        this.tock = !this.tock;
        hiss({ frequency: this.tock ? 3900 : 3200, q: 9, gain: 0.30 * mood.tick, decay: 0.022 });
        hit({ frequency: this.tock ? 2100 : 1750, gain: 0.03 * mood.tick, decay: 0.03 });
        nextTick = now + 0.5;
      }
      if (mood.beat > 0.02 && now >= nextBeat) {
        hit({ frequency: 62, to: 36, gain: 0.55 * mood.beat, decay: 0.16 });
        hit({ at: now + 0.21, frequency: 54, to: 32, gain: 0.4 * mood.beat, decay: 0.18 });
        nextBeat = now + 1.15 - 0.55 * mood.beat;
      }
    },
  };
}
