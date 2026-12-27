// Pivot — audio studio: 10-band EQ, preamp, stereo width, reverb, volume leveller,
// fades and playback speed. The Web Audio graph is only built once the user turns
// the studio on, so by default the page's audio path is left untouched.
(() => {
  'use strict';
  const PV = globalThis.PV;

  const FREQS = [32, 64, 125, 250, 500, 1000, 2000, 4000, 8000, 16000];
  const EQ_PRESETS = {
    flat: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0],
    'bass boost': [7, 6, 4, 2, 0, 0, 0, 0, 0, 0],
    'treble boost': [0, 0, 0, 0, 0, 1, 2, 4, 5, 6],
    vocal: [-3, -2, -1, 1, 3, 4, 4, 2, 0, -1],
    rock: [5, 4, 2, 0, -1, -1, 1, 3, 4, 5],
    electronic: [6, 5, 1, 0, -2, 1, 1, 3, 5, 6],
    acoustic: [3, 3, 2, 1, 1, 1, 2, 3, 2, 1],
    'late night': [4, 3, 1, 0, -1, -2, -3, -4, -5, -6],
  };
  // One-tap moods. Each is just a bundle of ordinary settings.
  const MOODS = {
    studio: { speed: 1, lockPitch: true, reverb: 0, width: 1, eqPreset: 'flat', eq: EQ_PRESETS.flat },
    'slowed + reverb': { speed: 0.85, lockPitch: false, reverb: 0.35, width: 1.15 },
    'sped up': { speed: 1.2, lockPitch: false, reverb: 0, width: 1 },
    'concert hall': { speed: 1, lockPitch: true, reverb: 0.45, width: 1.4 },
    wide: { speed: 1, lockPitch: true, reverb: 0.08, width: 1.7 },
  };

  let ctx = null;
  let graph = null;

  const makeImpulse = (context, seconds = 2.6, decay = 2.4) => {
    const rate = context.sampleRate;
    const len = Math.floor(rate * seconds);
    const buf = context.createBuffer(2, len, rate);
    for (let ch = 0; ch < 2; ch++) {
      const data = buf.getChannelData(ch);
      for (let i = 0; i < len; i++) {
        data[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, decay);
      }
    }
    return buf;
  };

  const build = (video) => {
    const AC = globalThis.AudioContext || globalThis.webkitAudioContext;
    ctx = ctx || new AC({ latencyHint: 'playback' });

    // Every node is created and wired before the media element is captured, so a
    // failure here cannot leave the player silent.
    const input = ctx.createGain();
    input.channelCount = 2;
    input.channelCountMode = 'explicit';
    input.channelInterpretation = 'speakers';
    const preamp = ctx.createGain();
    const bands = FREQS.map((f, i) => {
      const b = ctx.createBiquadFilter();
      b.type = i === 0 ? 'lowshelf' : i === FREQS.length - 1 ? 'highshelf' : 'peaking';
      b.frequency.value = f;
      b.Q.value = 1.1;
      return b;
    });
    // stereo width as a mid/side matrix
    const split = ctx.createChannelSplitter(2);
    const merge = ctx.createChannelMerger(2);
    const ll = ctx.createGain();
    const lr = ctx.createGain();
    const rl = ctx.createGain();
    const rr = ctx.createGain();
    // reverb send
    const dry = ctx.createGain();
    const wet = ctx.createGain();
    const convolver = ctx.createConvolver();
    convolver.buffer = makeImpulse(ctx);
    // leveller with a bypass
    const mix = ctx.createGain();
    const comp = ctx.createDynamicsCompressor();
    comp.threshold.value = -26;
    comp.knee.value = 28;
    comp.ratio.value = 4;
    comp.attack.value = 0.004;
    comp.release.value = 0.25;
    const compOut = ctx.createGain();
    const bypass = ctx.createGain();
    const fade = ctx.createGain();
    const analyser = ctx.createAnalyser();
    analyser.fftSize = 256;
    analyser.smoothingTimeConstant = 0.82;

    input.connect(preamp);
    let node = preamp;
    for (const b of bands) {
      node.connect(b);
      node = b;
    }
    node.connect(split);
    split.connect(ll, 0);
    split.connect(lr, 0);
    split.connect(rl, 1);
    split.connect(rr, 1);
    ll.connect(merge, 0, 0);
    rl.connect(merge, 0, 0);
    lr.connect(merge, 0, 1);
    rr.connect(merge, 0, 1);
    merge.connect(dry);
    merge.connect(convolver);
    convolver.connect(wet);
    dry.connect(mix);
    wet.connect(mix);
    mix.connect(comp);
    comp.connect(compOut);
    mix.connect(bypass);
    compOut.connect(fade);
    bypass.connect(fade);
    fade.connect(analyser);
    analyser.connect(ctx.destination);

    const source = ctx.createMediaElementSource(video);
    source.connect(input);

    return { video, preamp, bands, ll, lr, rl, rr, dry, wet, compOut, bypass, fade, analyser };
  };

  const ensure = () => {
    const video = PV.video();
    if (!video) return false;
    if (graph && graph.video === video) return true;
    try {
      graph = build(video);
      PV.audio.error = null;
      resume();
      return true;
    } catch (e) {
      graph = null;
      // Usually another extension already owns this player's audio.
      PV.audio.error = 'Another extension is already processing this player’s audio. Turn its audio features off, reload, and try again.';
      console.warn('[Pivot] audio graph', e);
      return false;
    }
  };

  const resume = () => {
    if (ctx && ctx.state === 'suspended') ctx.resume().catch(() => {});
  };

  const ramp = (param, value) => {
    param.setTargetAtTime(value, ctx.currentTime, 0.03);
  };

  const apply = () => {
    const s = PV.settings;
    const video = PV.video();
    // Speed works without the graph: it is a property of the media element.
    if (video) {
      const speed = s.audio ? s.speed : 1;
      if (Math.abs(video.playbackRate - speed) > 0.001) video.playbackRate = speed;
      video.preservesPitch = s.audio ? !!s.lockPitch : true;
    }
    if (!s.audio && !graph) return;
    if (s.audio && !ensure()) return;
    if (!graph) return;
    const on = s.audio;
    ramp(graph.preamp.gain, on ? Math.pow(10, s.preamp / 20) : 1);
    graph.bands.forEach((b, i) => ramp(b.gain, on ? s.eq[i] || 0 : 0));
    const w = on ? s.width : 1;
    ramp(graph.ll.gain, (1 + w) / 2);
    ramp(graph.rr.gain, (1 + w) / 2);
    ramp(graph.lr.gain, (1 - w) / 2);
    ramp(graph.rl.gain, (1 - w) / 2);
    const rv = on ? s.reverb : 0;
    ramp(graph.wet.gain, rv);
    ramp(graph.dry.gain, 1 - rv * 0.35);
    const level = on && s.normalize;
    ramp(graph.compOut.gain, level ? 1.35 : 0);
    ramp(graph.bypass.gain, level ? 0 : 1);
  };

  // Fades: ease in at the start of a track and out before it ends.
  const fadeTick = (video) => {
    if (!graph || !ctx) return;
    const secs = PV.settings.audio ? PV.settings.fade : 0;
    let g = 1;
    const { pos, dur } = PV.time();
    if (secs > 0 && dur > secs * 3) {
      const left = dur - pos;
      if (pos < secs) g = Math.max(0.02, pos / secs);
      else if (left < secs) g = Math.max(0.02, left / secs);
    }
    graph.fade.gain.setTargetAtTime(g, ctx.currentTime, 0.08);
  };

  PV.audio = {
    FREQS,
    EQ_PRESETS,
    MOODS,
    error: null,
    get active() {
      return !!graph && PV.settings.audio;
    },
    get analyser() {
      return graph ? graph.analyser : null;
    },
    apply,
    start() {
      PV.on('settings', (patch) => {
        const keys = ['audio', 'eq', 'preamp', 'speed', 'lockPitch', 'reverb', 'width', 'normalize', 'fade'];
        if (keys.some((k) => k in patch)) PV.safe('audio.apply', apply);
      });
      PV.on('video', () => PV.safe('audio.apply', apply));
      PV.on('video:play', () => {
        resume();
        PV.safe('audio.apply', apply);
      });
      // YouTube Music resets the rate when a new track loads.
      PV.on('video:loadeddata', () => PV.safe('audio.apply', apply));
      PV.on('video:ratechange', (v) => {
        if (PV.settings.audio && Math.abs(v.playbackRate - PV.settings.speed) > 0.001) v.playbackRate = PV.settings.speed;
      });
      PV.on('video:timeupdate', (v) => PV.safe('audio.fade', () => fadeTick(v)));
      document.addEventListener('pointerdown', resume, true);
      document.addEventListener('keydown', resume, true);
      if (PV.settings.audio) PV.safe('audio.apply', apply);
    },
  };
})();
