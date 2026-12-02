'use strict';
/* audio.js — synthesised sound only (WebAudio, no audio files): a motor tone
   tied to speed, braking note, tire squeal while drifting, impact thumps,
   countdown tones and a finish chime. Audio starts only after a user gesture. */

var AudioSys = (function () {
  var ctx = null, master = null, muted = false;
  var engineOsc = null, engineOsc2 = null, engineGain = null;
  var squealSrc = null, squealGain = null, squealFilter = null;

  function ensure() {
    if (ctx) { if (ctx.state === 'suspended') ctx.resume(); return true; }
    try {
      var AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return false;
      ctx = new AC();
      master = ctx.createGain();
      master.gain.value = 0.5;
      master.connect(ctx.destination);
      // Motor: two detuned sawtooths through a low-pass, gain follows speed.
      engineOsc = ctx.createOscillator(); engineOsc.type = 'sawtooth';
      engineOsc2 = ctx.createOscillator(); engineOsc2.type = 'square';
      var lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 900;
      engineGain = ctx.createGain(); engineGain.gain.value = 0;
      engineOsc.connect(lp); engineOsc2.connect(lp);
      lp.connect(engineGain); engineGain.connect(master);
      engineOsc.frequency.value = 55; engineOsc2.frequency.value = 55.7;
      engineOsc.start(); engineOsc2.start();
      // Squeal: looped noise through a band-pass, gain follows drift.
      var len = ctx.sampleRate * 0.5;
      var buf = ctx.createBuffer(1, len, ctx.sampleRate);
      var data = buf.getChannelData(0);
      for (var i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
      squealSrc = ctx.createBufferSource(); squealSrc.buffer = buf; squealSrc.loop = true;
      squealFilter = ctx.createBiquadFilter(); squealFilter.type = 'bandpass';
      squealFilter.frequency.value = 950; squealFilter.Q.value = 2.5;
      squealGain = ctx.createGain(); squealGain.gain.value = 0;
      squealSrc.connect(squealFilter); squealFilter.connect(squealGain);
      squealGain.connect(master);
      squealSrc.start();
      return true;
    } catch (e) { ctx = null; return false; }
  }

  function tone(freq, dur, type, vol, when) {
    if (!ctx || muted) return;
    var t = ctx.currentTime + (when || 0);
    var o = ctx.createOscillator(), g = ctx.createGain();
    o.type = type || 'sine'; o.frequency.value = freq;
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(vol || 0.25, t + 0.015);
    g.gain.exponentialRampToValueAtTime(0.001, t + dur);
    o.connect(g); g.connect(master);
    o.start(t); o.stop(t + dur + 0.05);
  }

  return {
    ensure: ensure,
    toggleMute: function () {
      muted = !muted;
      if (master) master.gain.value = muted ? 0 : 0.5;
      return muted;
    },
    isMuted: function () { return muted; },
    // Called every frame with the player's speed and drift state.
    update: function (speed, topSpeed, sliding, braking) {
      if (!ctx || muted) return;
      var frac = Math.min(1, Math.abs(speed) / topSpeed);
      var f = 55 + frac * 165 + (braking ? -18 : 0);
      engineOsc.frequency.setTargetAtTime(f, ctx.currentTime, 0.05);
      engineOsc2.frequency.setTargetAtTime(f * 1.007 + 0.7, ctx.currentTime, 0.05);
      engineGain.gain.setTargetAtTime(0.05 + frac * 0.11, ctx.currentTime, 0.08);
      squealGain.gain.setTargetAtTime(sliding ? 0.10 : 0, ctx.currentTime, 0.06);
    },
    thump: function () { tone(70, 0.16, 'sine', 0.4); },
    beep: function (high) { tone(high ? 880 : 440, 0.16, 'square', 0.18); },
    go: function () { tone(880, 0.12, 'square', 0.2); tone(1320, 0.3, 'square', 0.2, 0.1); },
    chime: function () {
      tone(523, 0.22, 'sine', 0.25); tone(659, 0.22, 'sine', 0.25, 0.14);
      tone(784, 0.4, 'sine', 0.28, 0.28);
    }
  };
})();
