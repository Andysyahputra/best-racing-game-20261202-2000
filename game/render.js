'use strict';
/* render.js — all Canvas drawing for Switchyard Sprint: the yard, the road,
   the cars, particles, HUD band, menus and results. The static yard is
   pre-rendered once to an offscreen layer; only cars, particles and HUD
   redraw every frame. */

var Render = (function () {
  var W = 1280, H = 760;          // canvas size
  var OX = 16, OY = 96;           // track area origin (track is 1000 x 640)
  var TW = 1000, TH = 640;

  var COLORS = {
    ground: '#101c30', concrete: '#232c3d', asphalt: '#2e323d',
    edgeTeal: '#1f8f86', cream: '#f2e7c9', dash: '#c9bd93',
    coral: '#e2604d', amber: '#e8a13c', teal: '#2fa8a0',
    panel: '#f2e7c9', ink: '#1c2433', muted: '#6b7280'
  };

  // ---- static yard layer (pre-rendered once) ------------------------------
  var layer = null;
  function edgePoints(side) {
    var pts = [];
    var s = Track.samples;
    for (var i = 0; i < s.length; i++) {
      var nx = Math.cos(s[i].angle + Math.PI / 2), ny = Math.sin(s[i].angle + Math.PI / 2);
      pts.push([s[i].x + nx * Track.HALF_WIDTH * side, s[i].y + ny * Track.HALF_WIDTH * side]);
    }
    return pts;
  }
  function tracePath(c, pts) {
    c.beginPath();
    c.moveTo(pts[0][0], pts[0][1]);
    for (var i = 1; i < pts.length; i++) c.lineTo(pts[i][0], pts[i][1]);
    c.closePath();
  }
  function buildLayer() {
    var cv = document.createElement('canvas');
    cv.width = TW; cv.height = TH;
    var c = cv.getContext('2d');
    // Ground: midnight navy yard with warm concrete aprons.
    c.fillStyle = COLORS.ground; c.fillRect(0, 0, TW, TH);
    c.fillStyle = COLORS.concrete;
    c.fillRect(30, 30, 940, 580);
    // Painted loading zones.
    c.font = 'bold 13px sans-serif'; c.textAlign = 'center'; c.textBaseline = 'middle';
    for (var z = 0; z < Track.ZONES.length; z++) {
      var zn = Track.ZONES[z];
      c.strokeStyle = 'rgba(242,231,201,0.55)'; c.lineWidth = 2;
      c.strokeRect(zn.x, zn.y, zn.w, zn.h);
      c.fillStyle = 'rgba(242,231,201,0.5)';
      c.fillText(zn.label, zn.x + zn.w / 2, zn.y + zn.h / 2);
    }
    // Crane rails.
    c.strokeStyle = '#3a4557'; c.lineWidth = 3;
    for (var r = 0; r < Track.RAILS.length; r++) {
      var rl = Track.RAILS[r];
      c.beginPath(); c.moveTo(rl.x1, rl.y1); c.lineTo(rl.x2, rl.y2); c.stroke();
    }
    // Road: teal band under asphalt, then asphalt fill from edge polylines.
    var left = edgePoints(1), right = edgePoints(-1);
    c.beginPath();
    c.moveTo(left[0][0], left[0][1]);
    for (var i = 1; i < left.length; i++) c.lineTo(left[i][0], left[i][1]);
    for (var j = right.length - 1; j >= 0; j--) c.lineTo(right[j][0], right[j][1]);
    c.closePath();
    c.fillStyle = COLORS.edgeTeal; c.fill();
    c.save();
    c.translate(-2, -2); c.fillStyle = COLORS.asphalt; c.fill(); c.restore();
    // Cream edge stripes along both road edges.
    c.strokeStyle = COLORS.cream; c.lineWidth = 2.5; c.globalAlpha = 0.9;
    c.beginPath(); c.moveTo(left[0][0], left[0][1]);
    for (var k = 1; k < left.length; k++) c.lineTo(left[k][0], left[k][1]);
    c.closePath(); c.stroke();
    c.beginPath(); c.moveTo(right[0][0], right[0][1]);
    for (var m = 1; m < right.length; m++) c.lineTo(right[m][0], right[m][1]);
    c.closePath(); c.stroke();
    // Dashed centre line.
    c.setLineDash([16, 20]); c.lineWidth = 2; c.strokeStyle = COLORS.dash;
    c.globalAlpha = 0.55;
    c.beginPath(); c.moveTo(Track.samples[0].x, Track.samples[0].y);
    for (var n = 1; n < Track.samples.length; n++) c.lineTo(Track.samples[n].x, Track.samples[n].y);
    c.closePath(); c.stroke();
    c.setLineDash([]); c.globalAlpha = 1;
    // Checkered start / finish stripe across the road at s = 0.
    var p0 = Track.pointAt(0);
    var nx0 = Math.cos(p0.angle + Math.PI / 2), ny0 = Math.sin(p0.angle + Math.PI / 2);
    var fx0 = Math.cos(p0.angle), fy0 = Math.sin(p0.angle);
    var cell = (Track.HALF_WIDTH * 2) / 8;
    for (var row = 0; row < 2; row++) {
      for (var col = 0; col < 8; col++) {
        if ((row + col) % 2 === 0) continue;
        var cx = p0.x + fx0 * (row * 7 - 7) + nx0 * (-Track.HALF_WIDTH + col * cell);
        var cy = p0.y + fy0 * (row * 7 - 7) + ny0 * (-Track.HALF_WIDTH + col * cell);
        c.fillStyle = '#f5f1e6';
        c.save(); c.translate(cx, cy); c.rotate(p0.angle);
        c.fillRect(-cell / 2 - 1, -3.5, cell + 2, 7);
        c.restore();
      }
    }
    // Numbered braking boards before the three hard corners.
    for (var b = 0; b < Track.BOARDS.length; b++) {
      var bd = Track.BOARDS[b];
      var bp = Track.pointAt(bd.s);
      var bnx = Math.cos(bp.angle + Math.PI / 2), bny = Math.sin(bp.angle + Math.PI / 2);
      var bx = bp.x + bnx * (Track.HALF_WIDTH + 20), by = bp.y + bny * (Track.HALF_WIDTH + 20);
      c.save(); c.translate(bx, by);
      c.fillStyle = '#f2e7c9'; c.strokeStyle = '#1c2433'; c.lineWidth = 2;
      c.fillRect(-14, -14, 28, 28); c.strokeRect(-14, -14, 28, 28);
      c.fillStyle = '#1c2433'; c.font = 'bold 20px sans-serif';
      c.fillText(bd.num, 0, 1);
      c.restore();
    }
    // Container stacks (coral / amber / teal) with ribbed detail.
    for (var q = 0; q < Track.CONTAINERS.length; q++) {
      var cn = Track.CONTAINERS[q];
      c.fillStyle = COLORS[cn.c];
      c.fillRect(cn.x, cn.y, cn.w, cn.h);
      c.strokeStyle = 'rgba(0,0,0,0.35)'; c.lineWidth = 1;
      c.strokeRect(cn.x + 0.5, cn.y + 0.5, cn.w - 1, cn.h - 1);
      c.strokeStyle = 'rgba(0,0,0,0.22)';
      for (var rib = 1; rib < 5; rib++) {
        var rx = cn.x + (cn.w / 5) * rib;
        c.beginPath(); c.moveTo(rx, cn.y + 3); c.lineTo(rx, cn.y + cn.h - 3); c.stroke();
      }
    }
    // Lamp glow pools.
    for (var l = 0; l < Track.LAMPS.length; l++) {
      var lm = Track.LAMPS[l];
      var g = c.createRadialGradient(lm.x, lm.y, 2, lm.x, lm.y, 46);
      g.addColorStop(0, 'rgba(255,214,130,0.30)');
      g.addColorStop(1, 'rgba(255,214,130,0)');
      c.fillStyle = g;
      c.beginPath(); c.arc(lm.x, lm.y, 46, 0, Math.PI * 2); c.fill();
      c.fillStyle = '#3a4557';
      c.beginPath(); c.arc(lm.x, lm.y, 3, 0, Math.PI * 2); c.fill();
    }
    return cv;
  }

  // ---- particles -----------------------------------------------------------
  var dust = [];   // {x, y, r, life}
  var marks = [];  // {x, y, angle, life} short dark tire streaks
  function spawnDust(x, y) {
    if (dust.length > 220) dust.shift();
    dust.push({ x: x, y: y, r: 3 + Math.random() * 5, life: 0.7 });
  }
  function spawnMark(x, y, angle) {
    if (marks.length > 400) marks.shift();
    marks.push({ x: x, y: y, angle: angle, life: 2.2 });
  }
  function updateParticles(dt) {
    for (var i = dust.length - 1; i >= 0; i--) {
      dust[i].life -= dt; dust[i].r += dt * 14;
      if (dust[i].life <= 0) dust.splice(i, 1);
    }
    for (var j = marks.length - 1; j >= 0; j--) {
      marks[j].life -= dt;
      if (marks[j].life <= 0) marks.splice(j, 1);
    }
  }

  // ---- cars ----------------------------------------------------------------
  function drawCar(c, car) {
    var def = car.def;
    c.save();
    c.translate(car.x, car.y);
    c.rotate(car.angle + car.drift * 0.5);
    // Shadow.
    c.fillStyle = 'rgba(0,0,0,0.35)';
    c.beginPath(); c.ellipse(1, 3, 17, 10, 0, 0, Math.PI * 2); c.fill();
    // Wheels.
    c.fillStyle = '#14181f';
    c.fillRect(8, -10, 7, 4); c.fillRect(8, 6, 7, 4);
    c.fillRect(-13, -10, 7, 4); c.fillRect(-13, 6, 7, 4);
    // Body by silhouette.
    c.fillStyle = def.color;
    var kind = def.id;
    if (kind === 'needle' || kind === 'ai1' || kind === 'ai4') {
      c.beginPath();
      c.moveTo(16, 0); c.lineTo(7, -8); c.lineTo(-13, -8);
      c.lineTo(-15, 0); c.lineTo(-13, 8); c.lineTo(7, 8);
      c.closePath(); c.fill();
    } else if (kind === 'hauler' || kind === 'ai3') {
      c.fillRect(-15, -8, 30, 16);
      c.fillStyle = def.dark; c.fillRect(3, -7, 10, 14); // tall cab
      c.fillStyle = def.color;
    } else {
      c.beginPath(); c.ellipse(0, 0, 16, 8.5, 0, 0, Math.PI * 2); c.fill();
      c.fillStyle = def.dark; c.fillRect(-17, -11, 4, 22); // raised rear wing
    }
    // Cockpit + nose direction marker.
    c.fillStyle = def.dark;
    c.beginPath(); c.ellipse(2, 0, 5, 4.5, 0, 0, Math.PI * 2); c.fill();
    c.fillStyle = '#ffffff';
    c.beginPath(); c.moveTo(14, 0); c.lineTo(9, -3); c.lineTo(9, 3); c.closePath(); c.fill();
    // Player ring.
    if (car.isPlayer) {
      c.strokeStyle = '#ffffff'; c.lineWidth = 2;
      c.beginPath(); c.ellipse(0, 0, 20, 13, 0, 0, Math.PI * 2); c.stroke();
    }
    c.restore();
  }

  // ---- HUD -----------------------------------------------------------------
  function panel(c, x, y, w, h) {
    c.fillStyle = COLORS.panel;
    c.fillRect(x, y, w, h);
    c.strokeStyle = 'rgba(0,0,0,0.25)'; c.lineWidth = 1;
    c.strokeRect(x + 0.5, y + 0.5, w - 1, h - 1);
  }
  function fmtTime(t) {
    if (!t || t <= 0) return '--:--.--';
    var m = Math.floor(t / 60), s = t - m * 60;
    return (m > 0 ? m + ':' : '') + (s < 10 ? '0' : '') + s.toFixed(2);
  }
  function drawHUD(c, state) {
    var p = state.player;
    c.textBaseline = 'alphabetic';
    // POS
    panel(c, 16, 10, 150, 64);
    c.fillStyle = COLORS.muted; c.font = 'bold 12px sans-serif'; c.textAlign = 'left';
    c.fillText('POSITION', 28, 30);
    c.fillStyle = COLORS.ink; c.font = 'bold 34px sans-serif';
    c.fillText(p.place + ' / 6', 28, 62);
    // LAP
    panel(c, 182, 10, 150, 64);
    c.fillStyle = COLORS.muted; c.font = 'bold 12px sans-serif';
    c.fillText('LAP', 194, 30);
    c.fillStyle = COLORS.ink; c.font = 'bold 34px sans-serif';
    c.fillText(Math.min(p.lap, 3) + ' / 3', 194, 62);
    // Lap time + best lap
    panel(c, 348, 10, 300, 64);
    c.fillStyle = COLORS.muted; c.font = 'bold 12px sans-serif';
    c.fillText('LAP TIME', 360, 30);
    c.fillStyle = COLORS.ink; c.font = 'bold 26px sans-serif';
    c.fillText(fmtTime(state.raceTime - p.lapStart), 360, 60);
    c.fillStyle = COLORS.muted; c.font = 'bold 12px sans-serif';
    c.fillText('BEST', 520, 30);
    c.fillStyle = COLORS.ink; c.font = 'bold 26px sans-serif';
    c.fillText(fmtTime(p.bestLap), 520, 60);
    // Title
    c.fillStyle = '#f2e7c9'; c.font = 'bold 15px sans-serif'; c.textAlign = 'center';
    c.fillText('SWITCHYARD SPRINT', 810, 32);
    c.fillStyle = '#8fa3bd'; c.font = '12px sans-serif';
    c.fillText('The Lantern Loop  ·  3 laps  ·  6 cars', 810, 52);
    // Speed (large, right)
    panel(c, 1032, 10, 232, 64);
    c.textAlign = 'right';
    c.fillStyle = COLORS.ink; c.font = 'bold 40px sans-serif';
    var kmh = Math.round(Math.abs(p.speed) * 0.55);
    c.fillText(String(kmh), 1190, 60);
    c.fillStyle = COLORS.muted; c.font = 'bold 14px sans-serif'; c.textAlign = 'left';
    c.fillText('km/h', 1198, 60);
    c.fillStyle = COLORS.muted; c.font = 'bold 12px sans-serif';
    c.fillText('SPEED', 1044, 30);
    // Standings strip (right of the track, outside the road).
    panel(c, 1032, 96, 232, 644);
    c.fillStyle = COLORS.ink; c.font = 'bold 14px sans-serif'; c.textAlign = 'left';
    c.fillText('STANDINGS', 1048, 122);
    var rows = state.cars.slice().sort(function (a, b) { return a.place - b.place; });
    for (var i = 0; i < rows.length; i++) {
      var car = rows[i], y = 148 + i * 34;
      c.fillStyle = car.def.color;
      c.fillRect(1048, y - 12, 16, 16);
      c.strokeStyle = 'rgba(0,0,0,0.3)'; c.strokeRect(1048.5, y - 11.5, 16, 16);
      c.fillStyle = COLORS.ink; c.font = 'bold 15px sans-serif';
      c.fillText((i + 1) + '. ' + car.def.name + (car.isPlayer ? '  (YOU)' : ''), 1072, y);
      c.fillStyle = COLORS.muted; c.font = '12px sans-serif'; c.textAlign = 'right';
      c.fillText(car.finished ? fmtTime(car.finishTime) : 'LAP ' + Math.min(car.lap, 3), 1248, y);
      c.textAlign = 'left';
    }
    c.fillStyle = COLORS.muted; c.font = '12px sans-serif';
    c.fillText('Arrows / WASD to drive', 1048, 716);
    c.fillText('Space = handbrake · R restart', 1048, 734);
  }

  // ---- menus ---------------------------------------------------------------
  var CARDS = [
    { x: 190, y: 250, w: 260, h: 260 },
    { x: 510, y: 250, w: 260, h: 260 },
    { x: 830, y: 250, w: 260, h: 260 }
  ];
  var START_BTN = { x: 490, y: 560, w: 300, h: 64 };
  var RESTART_BTN = { x: 400, y: 560, w: 300, h: 64 };

  function statBar(c, x, y, label, frac) {
    c.fillStyle = COLORS.muted; c.font = '12px sans-serif'; c.textAlign = 'left';
    c.fillText(label, x, y);
    c.fillStyle = '#d8cdb2'; c.fillRect(x + 90, y - 10, 130, 10);
    c.fillStyle = '#1f8f86'; c.fillRect(x + 90, y - 10, 130 * Math.max(0.05, Math.min(1, frac)), 10);
  }
  function drawMenu(c, selected) {
    c.fillStyle = COLORS.ground; c.fillRect(0, 0, W, H);
    c.fillStyle = '#f2e7c9'; c.font = 'bold 52px sans-serif'; c.textAlign = 'center';
    c.fillText('SWITCHYARD SPRINT', W / 2, 110);
    c.fillStyle = '#8fa3bd'; c.font = '20px sans-serif';
    c.fillText('A top-down arcade racer in the harbor freight yard at dusk', W / 2, 148);
    c.fillStyle = '#f2e7c9'; c.font = 'bold 18px sans-serif';
    c.fillText('CHOOSE YOUR CAR  —  3 laps, 6 cars, The Lantern Loop', W / 2, 205);
    for (var i = 0; i < 3; i++) {
      var def = Cars.DEFS[i], card = CARDS[i];
      c.fillStyle = selected === i ? '#fbf3da' : COLORS.panel;
      c.fillRect(card.x, card.y, card.w, card.h);
      c.strokeStyle = selected === i ? '#1f8f86' : 'rgba(0,0,0,0.25)';
      c.lineWidth = selected === i ? 4 : 1;
      c.strokeRect(card.x, card.y, card.w, card.h);
      // Car preview.
      var fake = { def: def, x: card.x + card.w / 2, y: card.y + 62, angle: 0, drift: 0, isPlayer: false };
      c.save(); c.scale(2.1, 2.1);
      c.translate(fake.x / 2.1, fake.y / 2.1);
      drawCar(c, { def: def, x: 0, y: 0, angle: 0, drift: 0, isPlayer: false });
      c.restore();
      c.fillStyle = COLORS.ink; c.font = 'bold 24px sans-serif'; c.textAlign = 'center';
      c.fillText(def.name, card.x + card.w / 2, card.y + 130);
      c.fillStyle = COLORS.muted; c.font = '13px sans-serif';
      wrapText(c, def.blurb, card.x + card.w / 2, card.y + 158, card.w - 36, 17);
      statBar(c, card.x + 20, card.y + 205, 'Top speed', def.topSpeed / 368);
      statBar(c, card.x + 20, card.y + 228, 'Accel', def.accel / 300);
      statBar(c, card.x + 20, card.y + 251, 'Handling', def.steer / 2.9);
    }
    c.fillStyle = '#1f8f86'; c.fillRect(START_BTN.x, START_BTN.y, START_BTN.w, START_BTN.h);
    c.fillStyle = '#ffffff'; c.font = 'bold 26px sans-serif'; c.textAlign = 'center';
    c.fillText('START RACE', W / 2, START_BTN.y + 42);
    c.fillStyle = '#8fa3bd'; c.font = '14px sans-serif';
    c.fillText('Arrow keys or WASD to drive  ·  Space = handbrake  ·  Click a car, then START RACE', W / 2, 660);
  }
  function wrapText(c, text, cx, y, maxW, lh) {
    var words = text.split(' '), lines = [], line = '';
    for (var i = 0; i < words.length; i++) {
      var t = line ? line + ' ' + words[i] : words[i];
      if (c.measureText(t).width > maxW && line) { lines.push(line); line = words[i]; }
      else line = t;
    }
    lines.push(line);
    for (var j = 0; j < lines.length; j++) c.fillText(lines[j], cx, y + j * lh);
  }

  function drawCountdown(c, count) {
    // Starting lights.
    var cx = W / 2, cy = 300;
    for (var i = 0; i < 3; i++) {
      c.fillStyle = i < count ? '#ff5d3b' : '#3a4557';
      c.beginPath(); c.arc(cx - 70 + i * 70, cy - 60, 26, 0, Math.PI * 2); c.fill();
      c.strokeStyle = '#f2e7c9'; c.lineWidth = 3; c.stroke();
    }
    c.fillStyle = '#f2e7c9'; c.font = 'bold 84px sans-serif'; c.textAlign = 'center';
    c.fillText(count > 0 ? String(count) : 'GO!', cx, cy + 80);
  }

  function drawResults(c, state) {
    var p = state.player;
    c.fillStyle = 'rgba(10,16,28,0.72)'; c.fillRect(0, 0, W, H);
    // Panel sits left of centre so the cars at the start line stay visible.
    var px = 300, pw = 500, cx = px + pw / 2;
    panel(c, px, 170, pw, 360);
    c.fillStyle = COLORS.ink; c.font = 'bold 44px sans-serif'; c.textAlign = 'center';
    var placeWord = ['1st', '2nd', '3rd', '4th', '5th', '6th'][p.place - 1];
    c.fillText(p.place === 1 ? 'YOU WIN!' : 'FINISH — ' + placeWord, cx, 240);
    c.font = '20px sans-serif'; c.fillStyle = COLORS.muted;
    c.fillText('The Lantern Loop  ·  3 laps  ·  ' + p.def.name, cx, 278);
    c.fillStyle = COLORS.ink; c.font = 'bold 24px sans-serif'; c.textAlign = 'left';
    c.fillText('Place', px + 50, 340); c.textAlign = 'right';
    c.fillText(p.place + ' / 6', px + pw - 50, 340);
    c.textAlign = 'left'; c.fillText('Total time', px + 50, 384); c.textAlign = 'right';
    c.fillText(fmtTime(p.finishTime), px + pw - 50, 384);
    c.textAlign = 'left'; c.fillText('Best lap', px + 50, 428); c.textAlign = 'right';
    c.fillText(fmtTime(p.bestLap), px + pw - 50, 428);
    c.fillStyle = '#1f8f86'; c.fillRect(RESTART_BTN.x, RESTART_BTN.y, RESTART_BTN.w, RESTART_BTN.h);
    c.fillStyle = '#ffffff'; c.font = 'bold 24px sans-serif'; c.textAlign = 'center';
    c.fillText('RACE AGAIN', cx, RESTART_BTN.y + 40);
    c.fillStyle = COLORS.muted; c.font = '14px sans-serif';
    c.fillText('or press R', cx, 650);
  }

  // ---- frame ----------------------------------------------------------------
  var shake = 0;
  function draw(c, state, dt) {
    c.save();
    if (shake > 0.3) {
      c.translate((Math.random() - 0.5) * shake, (Math.random() - 0.5) * shake);
      shake *= Math.pow(0.02, dt);
    }
    if (state.phase === 'menu') {
      drawMenu(c, state.selected);
      c.restore();
      return;
    }
    if (!layer) layer = buildLayer();
    c.drawImage(layer, OX, OY);
    // Tire marks under cars.
    c.save(); c.translate(OX, OY);
    for (var m = 0; m < marks.length; m++) {
      var mk = marks[m];
      c.save(); c.translate(mk.x, mk.y); c.rotate(mk.angle);
      c.strokeStyle = 'rgba(10,10,12,' + (0.5 * (mk.life / 2.2)) + ')';
      c.lineWidth = 3;
      c.beginPath(); c.moveTo(-7, -7); c.lineTo(7, -7); c.moveTo(-7, 7); c.lineTo(7, 7); c.stroke();
      c.restore();
    }
    // Dust.
    for (var d = 0; d < dust.length; d++) {
      var du = dust[d];
      c.fillStyle = 'rgba(210,200,170,' + (0.4 * (du.life / 0.7)) + ')';
      c.beginPath(); c.arc(du.x, du.y, du.r, 0, Math.PI * 2); c.fill();
    }
    // Cars (player last so it draws on top).
    var order = state.cars.slice().sort(function (a, b) { return (a.isPlayer ? 1 : 0) - (b.isPlayer ? 1 : 0); });
    for (var i = 0; i < order.length; i++) drawCar(c, order[i]);
    c.restore();
    // Speed streaks at the frame edges when very fast.
    var p = state.player;
    if (Math.abs(p.speed) > 300 && state.phase === 'race') {
      c.strokeStyle = 'rgba(242,231,201,0.35)'; c.lineWidth = 2;
      for (var s2 = 0; s2 < 6; s2++) {
        var yy = 120 + Math.random() * 600;
        c.beginPath(); c.moveTo(20, yy); c.lineTo(20 + 26 + Math.random() * 30, yy); c.stroke();
      }
    }
    drawHUD(c, state);
    if (state.phase === 'countdown') drawCountdown(c, state.countdown);
    if (state.phase === 'results') drawResults(c, state);
    c.restore();
  }

  return {
    W: W, H: H, OX: OX, OY: OY,
    CARDS: CARDS, START_BTN: START_BTN, RESTART_BTN: RESTART_BTN,
    draw: draw, spawnDust: spawnDust, spawnMark: spawnMark,
    updateParticles: updateParticles, fmtTime: fmtTime,
    addShake: function (v) { shake = Math.max(shake, v); }
  };
})();
