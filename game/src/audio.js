// Crestline Courier — synthesised sound, no audio files. A two-oscillator engine
// whose note follows the throttle, wind noise that grows with speed, and short
// blips for rings, pickups, touchdowns and warnings. Everything is built with
// the Web Audio API at runtime.

export function createAudio() {
  const audio = {
    ctx: null,
    master: null,
    engineOsc1: null,
    engineOsc2: null,
    engineGain: null,
    engineFilter: null,
    windGain: null,
    windFilter: null,
    muted: false,
    started: false,
  };

  function ensureContext() {
    if (audio.ctx) return;
    const Ctx = window.AudioContext || window.webkitAudioContext;
    if (!Ctx) return;
    audio.ctx = new Ctx();
    audio.master = audio.ctx.createGain();
    audio.master.gain.value = 0.5;
    audio.master.connect(audio.ctx.destination);

    // Engine: a sawtooth plus a detuned square, through a low-pass.
    audio.engineFilter = audio.ctx.createBiquadFilter();
    audio.engineFilter.type = 'lowpass';
    audio.engineFilter.frequency.value = 420;
    audio.engineFilter.Q.value = 1.2;
    audio.engineGain = audio.ctx.createGain();
    audio.engineGain.gain.value = 0;
    audio.engineOsc1 = audio.ctx.createOscillator();
    audio.engineOsc1.type = 'sawtooth';
    audio.engineOsc1.frequency.value = 52;
    audio.engineOsc2 = audio.ctx.createOscillator();
    audio.engineOsc2.type = 'square';
    audio.engineOsc2.frequency.value = 26;
    const osc2Gain = audio.ctx.createGain();
    osc2Gain.gain.value = 0.4;
    audio.engineOsc1.connect(audio.engineFilter);
    audio.engineOsc2.connect(osc2Gain);
    osc2Gain.connect(audio.engineFilter);
    audio.engineFilter.connect(audio.engineGain);
    audio.engineGain.connect(audio.master);
    audio.engineOsc1.start();
    audio.engineOsc2.start();

    // Wind: looped noise through a band-pass.
    const len = audio.ctx.sampleRate * 2;
    const buffer = audio.ctx.createBuffer(1, len, audio.ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
    const noise = audio.ctx.createBufferSource();
    noise.buffer = buffer;
    noise.loop = true;
    audio.windFilter = audio.ctx.createBiquadFilter();
    audio.windFilter.type = 'bandpass';
    audio.windFilter.frequency.value = 700;
    audio.windFilter.Q.value = 0.6;
    audio.windGain = audio.ctx.createGain();
    audio.windGain.gain.value = 0;
    noise.connect(audio.windFilter);
    audio.windFilter.connect(audio.windGain);
    audio.windGain.connect(audio.master);
    noise.start();
  }

  audio.start = () => {
    ensureContext();
    if (!audio.ctx) return;
    if (audio.ctx.state === 'suspended') audio.ctx.resume();
    audio.started = true;
  };

  audio.update = (throttle, speed, engineOut) => {
    if (!audio.ctx || !audio.started) return;
    const t = audio.ctx.currentTime;
    const rpm = engineOut ? 0.12 : 0.25 + throttle * 0.75;
    audio.engineOsc1.frequency.setTargetAtTime(46 + rpm * 62, t, 0.08);
    audio.engineOsc2.frequency.setTargetAtTime(23 + rpm * 31, t, 0.08);
    audio.engineFilter.frequency.setTargetAtTime(300 + rpm * 900, t, 0.1);
    audio.engineGain.gain.setTargetAtTime(audio.muted ? 0 : 0.05 + rpm * 0.075, t, 0.1);
    const wind = Math.min(1, speed / 90);
    audio.windGain.gain.setTargetAtTime(audio.muted ? 0 : wind * wind * 0.12, t, 0.15);
    audio.windFilter.frequency.setTargetAtTime(500 + wind * 900, t, 0.15);
  };

  audio.blip = (freq, dur, type, vol) => {
    if (!audio.ctx || !audio.started || audio.muted) return;
    const t = audio.ctx.currentTime;
    const osc = audio.ctx.createOscillator();
    const gain = audio.ctx.createGain();
    osc.type = type || 'sine';
    osc.frequency.value = freq;
    gain.gain.setValueAtTime(vol || 0.22, t);
    gain.gain.exponentialRampToValueAtTime(0.001, t + dur);
    osc.connect(gain);
    gain.connect(audio.master);
    osc.start(t);
    osc.stop(t + dur + 0.02);
  };

  audio.ring = () => { audio.blip(880, 0.16, 'sine', 0.28); setTimeout(() => audio.blip(1318, 0.22, 'sine', 0.24), 70); };
  audio.pickup = () => { audio.blip(523, 0.12, 'triangle', 0.25); setTimeout(() => audio.blip(784, 0.18, 'triangle', 0.25), 80); };
  audio.thud = () => { audio.blip(70, 0.3, 'sine', 0.5); };
  audio.alarm = () => { audio.blip(220, 0.25, 'square', 0.12); };
  audio.fanfare = () => {
    [523, 659, 784, 1046].forEach((f, i) => setTimeout(() => audio.blip(f, 0.3, 'triangle', 0.25), i * 110));
  };

  audio.toggleMute = () => {
    audio.muted = !audio.muted;
    return audio.muted;
  };

  return audio;
}
