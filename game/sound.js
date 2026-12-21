// =====================================================================
// SONIDO: efectos generados al vuelo, sin archivos de audio
// =====================================================================
let audio = null;
let muted = false;

const context = () => {
    if (!audio) audio = new (window.AudioContext || window.webkitAudioContext)();
    if (audio.state === 'suspended') audio.resume();
    return audio;
};

const tone = (freq, at, length, { type = 'triangle', gain = 0.12, to = freq } = {}) => {
    const ctx = context(), t = ctx.currentTime + at;
    const osc = ctx.createOscillator(), vol = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, t);
    osc.frequency.exponentialRampToValueAtTime(to, t + length);
    vol.gain.setValueAtTime(0.0001, t);
    vol.gain.exponentialRampToValueAtTime(gain, t + 0.015);
    vol.gain.exponentialRampToValueAtTime(0.0001, t + length);
    osc.connect(vol).connect(ctx.destination);
    osc.start(t);
    osc.stop(t + length + 0.02);
};

const swish = () => {
    const ctx = context(), length = 0.09;
    const buffer = ctx.createBuffer(1, ctx.sampleRate * length, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < data.length; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / data.length) ** 2;
    const src = ctx.createBufferSource(), filter = ctx.createBiquadFilter(), vol = ctx.createGain();
    src.buffer = buffer;
    filter.type = 'bandpass';
    filter.frequency.value = 2200;
    vol.gain.value = 0.35;
    src.connect(filter).connect(vol).connect(ctx.destination);
    src.start();
};

const EFFECTS = {
    card:   swish,
    turn:   () => { tone(660, 0, 0.18); tone(880, 0.1, 0.25); },
    win:    () => [523, 659, 784].forEach((f, i) => tone(f, i * 0.08, 0.22)),
    lose:   () => tone(300, 0, 0.25, { to: 200, gain: 0.07 }),
    beast:  () => tone(110, 0, 0.9, { type: 'sawtooth', to: 45, gain: 0.14 }),
    power:  () => { tone(392, 0, 0.2, { type: 'square', gain: 0.04 }); tone(587, 0.12, 0.3, { type: 'square', gain: 0.04 }); },
    finale: () => [392, 523, 659, 784, 1047].forEach((f, i) => tone(f, i * 0.13, 0.4)),
};

export const setMuted = value => { muted = value; };
export const play = name => {
    if (muted) return;
    try { EFFECTS[name](); } catch { /* sin audio en este navegador: se juega en silencio */ }
};
