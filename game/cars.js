'use strict';
/* cars.js — car definitions, arcade driving physics, AI drivers and collisions
   for Switchyard Sprint. Top-down model: speed builds with acceleration, braking
   cuts speed decisively, steering authority falls at high speed, hard steering
   while fast builds a visible drift angle. Off asphalt grip and speed drop. */

var Cars = (function () {
  // Player car choices. Each plays differently: Needle is nimble, Hauler is
  // planted and bumps hardest, Comet is fastest but spins easiest.
  var DEFS = [
    {
      id: 'needle', name: 'Needle', color: '#ffd23f', dark: '#b98a12',
      topSpeed: 342, accel: 300, brake: 560, steer: 2.9, grip: 1.12,
      drift: 0.42, mass: 1.0,
      blurb: 'Low wedge. Quickest response, nimble in the chicane.'
    },
    {
      id: 'hauler', name: 'Hauler', color: '#ff5d3b', dark: '#a32e16',
      topSpeed: 322, accel: 265, brake: 610, steer: 2.45, grip: 1.25,
      drift: 0.30, mass: 1.35,
      blurb: 'Tall cab, broad rear. Stable under braking, hardest bump.'
    },
    {
      id: 'comet', name: 'Comet', color: '#39c6ff', dark: '#0f6ea6',
      topSpeed: 368, accel: 285, brake: 520, steer: 2.7, grip: 0.95,
      drift: 0.55, mass: 0.9,
      blurb: 'Rounded body, raised wing. Fastest on the straight.'
    }
  ];

  // Five AI rivals: distinct colour + silhouette each.
  var AI_DEFS = [
    { id: 'ai1', name: 'Vex',    color: '#7dff6a', dark: '#2f8a1e', topSpeed: 336, accel: 280, brake: 560, steer: 2.7, grip: 1.05, drift: 0.45, mass: 1.0, skill: 0.99, lane: -13 },
    { id: 'ai2', name: 'Mira',   color: '#ff7ad9', dark: '#a32e7d', topSpeed: 330, accel: 275, brake: 550, steer: 2.7, grip: 1.05, drift: 0.45, mass: 1.0, skill: 0.97, lane: 12 },
    { id: 'ai3', name: 'Kobo',   color: '#b78cff', dark: '#5d34a6', topSpeed: 326, accel: 270, brake: 540, steer: 2.6, grip: 1.05, drift: 0.45, mass: 1.0, skill: 0.95, lane: -8 },
    { id: 'ai4', name: 'Sable',  color: '#ffffff', dark: '#8a8f96', topSpeed: 322, accel: 265, brake: 540, steer: 2.6, grip: 1.05, drift: 0.45, mass: 1.0, skill: 0.93, lane: 8 },
    { id: 'ai5', name: 'Pip',    color: '#8affd8', dark: '#1e8a66', topSpeed: 318, accel: 260, brake: 530, steer: 2.6, grip: 1.05, drift: 0.45, mass: 1.0, skill: 0.91, lane: 0 }
  ];

  var RADIUS = 13; // collision circle radius

  function makeCar(def, isPlayer) {
    return {
      def: def, isPlayer: !!isPlayer,
      x: 0, y: 0, angle: 0, speed: 0, drift: 0,
      s: 0, prog: 0, lap: 1, cp: 0,           // lap 1, 0 checkpoints passed
      lapStart: 0, lapTime: 0, bestLap: 0,
      lapTimes: [], finished: false, finishTime: 0,
      offRoad: false, sliding: false, bumped: 0,
      ai: null, place: 0
    };
  }

  // Place a car on the grid behind the start line: two columns, rows back.
  function placeOnGrid(car, slot) {
    var row = Math.floor(slot / 2), col = slot % 2;
    var s = Track.LENGTH - 46 - row * 30;
    var p = Track.pointAt(s);
    var nx = Math.cos(p.angle + Math.PI / 2), ny = Math.sin(p.angle + Math.PI / 2);
    var lat = (col === 0 ? -13 : 13);
    car.x = p.x + nx * lat;
    car.y = p.y + ny * lat;
    car.angle = p.angle;
    car.s = s;
    car.prog = s - Track.LENGTH; // behind the line: negative progress
    car.speed = 0; car.drift = 0;
  }

  // One physics step. input: {up, down, left, right, brake(handbrake)}.
  function step(car, input, dt) {
    var def = car.def;
    var near = Track.nearest(car.x, car.y);
    car.s = near.s;
    car.offRoad = near.dist > Track.HALF_WIDTH + 2;
    var grip = def.grip * (car.offRoad ? 0.45 : 1);

    // Longitudinal: accelerate, brake, reverse, drag.
    var top = def.topSpeed * (car.offRoad ? 0.52 : 1);
    if (input.up) car.speed += def.accel * grip * dt * (car.offRoad ? 0.4 : 1);
    if (input.down) {
      if (car.speed > 12) car.speed -= def.brake * dt;
      else car.speed -= def.accel * 0.45 * dt; // reverse
    }
    if (!input.up && !input.down) car.speed -= car.speed * 0.35 * dt; // coast drag
    car.speed -= car.speed * 0.12 * dt; // rolling drag
    if (car.speed > top) car.speed = top;
    if (car.speed < -130) car.speed = -130;

    // Steering: authority falls at high speed; reverse flips it.
    var spd = Math.abs(car.speed);
    var authority = 1 - 0.42 * Math.min(1, spd / def.topSpeed);
    var steerIn = (input.left ? -1 : 0) + (input.right ? 1 : 0);
    var turn = steerIn * def.steer * authority * Math.min(1, spd / 90 + 0.25);
    car.angle += turn * dt * (car.speed >= 0 ? 1 : -1);

    // Drift: hard steering while fast, or a handbrake tap, builds a slide angle.
    var targetDrift = 0;
    if (steerIn !== 0 && spd > 140) {
      targetDrift = steerIn * def.drift * Math.min(1, (spd - 140) / 160);
      if (input.brake) targetDrift *= 1.7;
    }
    var driftRate = input.brake ? 7 : 4.5;
    car.drift += (targetDrift - car.drift) * Math.min(1, driftRate * dt);
    if (Math.abs(car.drift) < 0.02) car.drift = 0;
    car.sliding = Math.abs(car.drift) > 0.16 && spd > 150;
    if (car.sliding) car.speed -= car.speed * 0.22 * dt; // slides scrub speed

    // Move: forward along heading, plus a lateral slide while drifting.
    var fx = Math.cos(car.angle), fy = Math.sin(car.angle);
    var slide = Math.sin(car.drift) * car.speed * 0.55;
    var px = -fy, py = fx;
    car.x += (fx * car.speed + px * slide) * dt;
    car.y += (fy * car.speed + py * slide) * dt;
    if (car.bumped > 0) car.bumped -= dt;
  }

  // AI driver: follow the racing line, brake for corners, small passing moves,
  // gentle pace adjustment so the field stays close for a whole race.
  // Revised after play-testing: shorter steering lookahead (a far target cuts
  // corners across the infield), rejoin the road when off it, and a reverse
  // recovery when the car gets stuck facing the wrong way.
  function aiInput(car, dt, playerProg) {
    var def = car.def;
    // Stuck detection: almost no progress for a full second while slow.
    if (car.ai == null) car.ai = { stuck: 0, lastProg: car.prog, recover: 0 };
    var ai = car.ai;
    ai.stuck += dt;
    if (ai.stuck >= 1) {
      if (car.prog - ai.lastProg < 6 && Math.abs(car.speed) < 40) ai.recover = 0.8;
      ai.lastProg = car.prog;
      ai.stuck = 0;
    }
    if (ai.recover > 0) {
      ai.recover -= dt;
      var trackAngle = Track.pointAt(car.s).angle;
      var hd = car.angle - trackAngle;
      while (hd > Math.PI) hd -= 2 * Math.PI;
      while (hd < -Math.PI) hd += 2 * Math.PI;
      return { up: false, down: true, left: hd > 0, right: hd <= 0, brake: false };
    }

    var look = 55 + Math.abs(car.speed) * 0.22;
    var ahead = Track.pointAt(car.s + look);
    var nx = Math.cos(ahead.angle + Math.PI / 2), ny = Math.sin(ahead.angle + Math.PI / 2);
    // Off the road: aim at the centreline just ahead to rejoin, no lane offset.
    // A far target from deep off-road only makes the car cut across the yard.
    var lane = def.lane || 0;
    if (car.offRoad) {
      ahead = Track.pointAt(car.s + 25);
      nx = Math.cos(ahead.angle + Math.PI / 2); ny = Math.sin(ahead.angle + Math.PI / 2);
      lane = 0;
    }
    var tx = ahead.x + nx * lane, ty = ahead.y + ny * lane;
    var want = Math.atan2(ty - car.y, tx - car.x);
    var diff = want - car.angle;
    while (diff > Math.PI) diff -= 2 * Math.PI;
    while (diff < -Math.PI) diff += 2 * Math.PI;

    // Corner speed: slow for the tightest curvature ahead (look further than
    // the steering target so braking starts before the corner). The speed a
    // car can hold through a bend is its turn rate times the bend radius
    // (1/curvature), so tight bends need a real slow-down, not a fixed step.
    var c1 = Track.pointAt(car.s + 100).curv;
    var c2 = Track.pointAt(car.s + 200).curv;
    var c3 = Track.pointAt(car.s + 300).curv;
    var curv = Math.max(c1, c2, c3);
    var cornerSpeed = Math.min(340, Math.max(75, 1.5 / Math.max(curv, 0.001)));

    // Rubber band: leaders slightly slowed, trailers slightly helped, capped.
    // (Player cars have no skill factor, so they pace at 1.0 in auto-drive.)
    var gap = playerProg - car.prog;
    var pace = def.skill || 1;
    if (gap < -260) pace *= 0.965;       // AI well ahead of the player: ease off
    else if (gap > 260) pace *= 1.035;   // AI well behind: catch up a touch
    var target = Math.min(def.topSpeed, cornerSpeed) * pace;

    var input = { up: false, down: false, left: false, right: false, brake: false };
    if (car.speed < target) input.up = true;
    else if (car.speed > target + 18) input.down = true;
    if (diff > 0.07) input.right = true;
    else if (diff < -0.07) input.left = true;
    // Handbrake tap for the hairpin when arriving far too fast.
    if (curv > 0.012 && car.speed > 260 && Math.abs(diff) > 0.35) input.brake = true;
    return input;
  }

  // Pairwise car contact: push apart, cost a little speed, Hauler resists most.
  // The speed cost applies only on first contact: two cars leaning on each
  // other for frames on end would otherwise bleed all their speed away.
  var prevPairs = {};
  function collide(cars) {
    var curPairs = {};
    for (var i = 0; i < cars.length; i++) {
      for (var j = i + 1; j < cars.length; j++) {
        var a = cars[i], b = cars[j];
        var dx = b.x - a.x, dy = b.y - a.y;
        var d = Math.hypot(dx, dy), min = RADIUS * 2;
        if (d >= min || d === 0) continue;
        var nx = dx / d, ny = dy / d;
        var ma = a.def.mass, mb = b.def.mass, tot = ma + mb;
        var overlap = min - d;
        a.x -= nx * overlap * (mb / tot); // heavier car moves less
        a.y -= ny * overlap * (mb / tot);
        b.x += nx * overlap * (ma / tot);
        b.y += ny * overlap * (ma / tot);
        var key = i + ':' + j;
        curPairs[key] = true;
        if (!prevPairs[key]) {
          var lossA = 0.07 / ma, lossB = 0.07 / mb;
          a.speed *= (1 - lossA); b.speed *= (1 - lossB);
          a.bumped = 0.25; b.bumped = 0.25;
        }
      }
    }
    prevPairs = curPairs;
  }

  return {
    DEFS: DEFS, AI_DEFS: AI_DEFS, RADIUS: RADIUS,
    makeCar: makeCar, placeOnGrid: placeOnGrid,
    step: step, aiInput: aiInput, collide: collide
  };
})();
