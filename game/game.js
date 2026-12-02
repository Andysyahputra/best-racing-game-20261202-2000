'use strict';
/* game.js — Switchyard Sprint: input, menus, countdown, race state, laps,
   timing and results. 3 laps, 6 cars, fixed camera, whole track visible.
   Debug params (harmless, part of the shipped game):
     ?auto=1   — the player's car is driven by the AI (demo / testing)
     ?shot=cover|hairpin|pack|finish — freeze a staged frame for screenshots */

var Game = (function () {
  var LAPS = 3;
  var canvas = document.getElementById('game');
  var ctx = canvas.getContext('2d');
  var params = new URLSearchParams(window.location.search);
  var autoDrive = params.get('auto') === '1';
  var shot = params.get('shot');

  var state = {
    phase: 'menu', selected: 0, cars: [], player: null,
    raceTime: 0, countdown: 3, cdTimer: 0, resultsAt: 0
  };
  var keys = {};
  var last = performance.now();
  var prevBump = 0;

  // ---- race setup -----------------------------------------------------------
  function buildRace() {
    var cars = [];
    var player = Cars.makeCar(Cars.DEFS[state.selected], true);
    cars.push(player);
    for (var i = 0; i < Cars.AI_DEFS.length; i++) {
      cars.push(Cars.makeCar(Cars.AI_DEFS[i], false));
    }
    // Grid: player starts last (slot 5) so there is a field to chase.
    var order = [cars[1], cars[2], cars[3], cars[4], cars[5], cars[0]];
    for (var s = 0; s < order.length; s++) Cars.placeOnGrid(order[s], s);
    for (var j = 0; j < cars.length; j++) {
      cars[j].prevS = cars[j].s;
      cars[j].prevProg = cars[j].prog;
    }
    state.cars = cars;
    state.player = player;
    state.raceTime = 0;
  }

  function startCountdown() {
    buildRace();
    state.phase = 'countdown';
    state.countdown = 3;
    state.cdTimer = 0;
    AudioSys.ensure();
  }

  // ---- lap + progress tracking ----------------------------------------------
  function trackProgress(car, dt) {
    var near = Track.nearest(car.x, car.y);
    var ds = near.s - car.prevS;
    if (ds < -Track.LENGTH / 2) ds += Track.LENGTH;
    if (ds > Track.LENGTH / 2) ds -= Track.LENGTH;
    car.prevS = near.s;
    var prev = car.prevProg;
    car.prog += ds;
    // Checkpoint gates: 8 per lap, in order, forward only.
    var lapBase = (car.lap - 1) * Track.LENGTH;
    var nextCp = lapBase + (car.cp + 1) * (Track.LENGTH / Track.CHECKPOINTS);
    if (car.cp < Track.CHECKPOINTS && prev < nextCp && car.prog >= nextCp) {
      car.cp++;
    }
    // Lap line: only counts with all 8 checkpoints of this lap.
    var lapEnd = car.lap * Track.LENGTH;
    if (car.cp >= Track.CHECKPOINTS && prev < lapEnd && car.prog >= lapEnd) {
      var lapTime = state.raceTime - car.lapStart;
      car.lapTimes.push(lapTime);
      if (!car.bestLap || lapTime < car.bestLap) car.bestLap = lapTime;
      car.lap++;
      car.cp = 0;
      car.lapStart = state.raceTime;
      if (car.lap > LAPS) {
        car.finished = true;
        car.finishTime = state.raceTime;
        if (car.isPlayer) AudioSys.chime();
      }
    }
    car.prevProg = car.prog;
  }

  function updatePlaces() {
    var sorted = state.cars.slice().sort(function (a, b) {
      var ka = a.finished ? 1e9 - a.finishTime : a.prog;
      var kb = b.finished ? 1e9 - b.finishTime : b.prog;
      return kb - ka;
    });
    for (var i = 0; i < sorted.length; i++) sorted[i].place = i + 1;
  }

  // ---- per-frame update ------------------------------------------------------
  function playerInput() {
    return {
      up: !!(keys.ArrowUp || keys.KeyW),
      down: !!(keys.ArrowDown || keys.KeyS),
      left: !!(keys.ArrowLeft || keys.KeyA),
      right: !!(keys.ArrowRight || keys.KeyD),
      brake: !!keys.Space
    };
  }

  function update(dt) {
    if (state.phase === 'countdown') {
      state.cdTimer += dt;
      var n = 3 - Math.floor(state.cdTimer / 0.8);
      if (n !== state.countdown) {
        state.countdown = n;
        if (n > 0) AudioSys.beep(false); else AudioSys.go();
      }
      if (state.cdTimer >= 2.4) { state.phase = 'race'; state.countdown = 0; }
      return;
    }
    if (state.phase !== 'race') return;
    state.raceTime += dt;
    var cars = state.cars;
    for (var i = 0; i < cars.length; i++) {
      var car = cars[i];
      if (car.finished) continue;
      var input;
      if (car.isPlayer && !autoDrive) input = playerInput();
      else input = Cars.aiInput(car, dt, state.player.prog);
      Cars.step(car, input, dt);
      trackProgress(car, dt);
      // Dust + tire marks while sliding or off-road at speed.
      if ((car.sliding || (car.offRoad && Math.abs(car.speed) > 160))) {
        var bx = car.x - Math.cos(car.angle) * 12, by = car.y - Math.sin(car.angle) * 12;
        Render.spawnDust(bx, by);
        Render.spawnMark(bx, by, car.angle);
      }
    }
    Cars.collide(cars);
    updatePlaces();
    var p = state.player;
    if (p.bumped > 0 && prevBump <= 0) { AudioSys.thump(); Render.addShake(7); }
    prevBump = p.bumped;
    AudioSys.update(p.speed, p.def.topSpeed, p.sliding, !!keys.Space);
    if (p.finished) {
      state.phase = 'results';
      state.resultsAt = state.raceTime;
    }
  }

  // ---- input -----------------------------------------------------------------
  window.addEventListener('keydown', function (e) {
    if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].indexOf(e.code) >= 0) e.preventDefault();
    keys[e.code] = true;
    AudioSys.ensure();
    if (e.code === 'KeyM') AudioSys.toggleMute();
    if (e.code === 'KeyR' && (state.phase === 'race' || state.phase === 'results')) startCountdown();
    if (e.code === 'Enter' && state.phase === 'menu') startCountdown();
  });
  window.addEventListener('keyup', function (e) { keys[e.code] = false; });

  function canvasPos(e) {
    var r = canvas.getBoundingClientRect();
    return {
      x: (e.clientX - r.left) * (canvas.width / r.width),
      y: (e.clientY - r.top) * (canvas.height / r.height)
    };
  }
  function inside(pt, rect) {
    return pt.x >= rect.x && pt.x <= rect.x + rect.w && pt.y >= rect.y && pt.y <= rect.y + rect.h;
  }
  canvas.addEventListener('click', function (e) {
    AudioSys.ensure();
    var pt = canvasPos(e);
    if (state.phase === 'menu') {
      for (var i = 0; i < Render.CARDS.length; i++) {
        if (inside(pt, Render.CARDS[i])) { state.selected = i; return; }
      }
      if (inside(pt, Render.START_BTN)) startCountdown();
    } else if (state.phase === 'results') {
      if (inside(pt, Render.RESTART_BTN)) startCountdown();
    }
  });

  // ---- screenshot staging -----------------------------------------------------
  function stageShot(name) {
    buildRace();
    var p = state.player, cars = state.cars;
    var L = Track.LENGTH;
    function place(car, s, lat, speed) {
      var pt = Track.pointAt(s);
      var nx = Math.cos(pt.angle + Math.PI / 2), ny = Math.sin(pt.angle + Math.PI / 2);
      car.x = pt.x + nx * lat; car.y = pt.y + ny * lat;
      car.angle = pt.angle; car.s = s; car.prog = s; car.speed = speed || 0;
      car.prevS = s; car.prevProg = s;
    }
    if (name === 'cover') {
      state.phase = 'race'; state.raceTime = 64.2;
      p.lap = 2; p.lapStart = 38.5; p.bestLap = 31.4; p.prog = 0.30 * L;
      place(p, 0.30 * L, -8, 305);
      place(cars[1], 0.315 * L, 10, 300); place(cars[2], 0.29 * L, 12, 298);
      place(cars[3], 0.325 * L, -14, 302); place(cars[4], 0.27 * L, 0, 295);
      place(cars[5], 0.34 * L, 6, 296);
    } else if (name === 'hairpin') {
      state.phase = 'race'; state.raceTime = 41.7;
      p.lap = 2; p.lapStart = 12.2; p.bestLap = 30.1; p.prog = 0.585 * L;
      var hs = Track.sNearControl(16) - 110;
      place(p, hs, 6, 235);
      p.drift = 0.5; p.sliding = true;
      for (var i = 0; i < 26; i++) {
        var bx = p.x - Math.cos(p.angle) * (10 + i * 4) + (Math.random() - 0.5) * 14;
        var by = p.y - Math.sin(p.angle) * (10 + i * 4) + (Math.random() - 0.5) * 14;
        Render.spawnDust(bx, by);
        if (i % 2 === 0) Render.spawnMark(bx, by, p.angle);
      }
      place(cars[1], hs - 90, -10, 250); place(cars[2], hs + 60, 12, 210);
      place(cars[3], hs - 180, 8, 255); place(cars[4], hs - 260, -6, 260);
      place(cars[5], hs + 140, -12, 200);
    } else if (name === 'pack') {
      state.phase = 'race'; state.raceTime = 52.8;
      p.lap = 2; p.lapStart = 22.4; p.bestLap = 29.8; p.prog = 0.82 * L;
      place(p, 0.82 * L, -6, 315);
      place(cars[1], 0.822 * L, 14, 312); // rival alongside, right
      place(cars[2], 0.818 * L, -20, 318); // rival alongside, left
      place(cars[3], 0.835 * L, 4, 308); place(cars[4], 0.80 * L, -10, 310);
      place(cars[5], 0.845 * L, -14, 305);
    } else if (name === 'finish') {
      state.phase = 'results'; state.raceTime = 95.34;
      p.lap = 3; p.lapStart = 66.1; p.bestLap = 29.87;
      p.finished = true; p.finishTime = 95.34;
      place(p, 8, -8, 0);
      p.prog = 3 * L; // keep the finished progress for the standings strip
      place(cars[1], L - 14, 10, 0); cars[1].finished = true; cars[1].finishTime = 96.41; cars[1].prog = 3 * L - 14;
      place(cars[2], L - 40, -12, 0); cars[2].prog = 3 * L - 40;
      place(cars[3], L - 70, 12, 0); cars[3].prog = 3 * L - 70;
      place(cars[4], L - 110, -8, 0); cars[4].prog = 3 * L - 110;
      place(cars[5], L - 150, 8, 0); cars[5].prog = 3 * L - 150;
    }
    // Keep lap counters consistent with the staged progress: mid-race shots
    // are all on lap 2, the finish shot on lap 3.
    if (name === 'finish') {
      for (var k = 0; k < cars.length; k++) cars[k].lap = 3;
    } else {
      for (var k2 = 0; k2 < cars.length; k2++) {
        cars[k2].lap = 2; cars[k2].prog += L; cars[k2].prevProg += L;
      }
    }
    updatePlaces();
    Render.draw(ctx, state, 0);
    window.__shotReady = true;
  }

  // ---- main loop ---------------------------------------------------------------
  function frame(now) {
    var dt = Math.min(0.05, (now - last) / 1000);
    last = now;
    update(dt);
    Render.updateParticles(dt);
    Render.draw(ctx, state, dt);
    requestAnimationFrame(frame);
  }

  // Expose for headless play-testing.
  window.__game = state;
  window.__startRace = startCountdown;

  if (shot) {
    stageShot(shot);
  } else {
    requestAnimationFrame(frame);
  }
  return state;
})();
