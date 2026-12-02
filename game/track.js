'use strict';
/* track.js — "The Lantern Loop" circuit for Switchyard Sprint.
   One fixed closed circuit, shown in full in the race view. The centreline is a
   closed Catmull-Rom spline through 27 control points, sampled by arc length so
   cars, AI and lap detection all share one notion of "where on the track". */

var Track = (function () {
  // Control points in track-local coordinates (1000 x 640 yard).
  // Clockwise from the start/finish on the right: broad right sweeper, wide upper
  // loop, tight left-right chicane, short straight, long diagonal run into the
  // rounded lower hairpin, fast kink back to the finish.
  var CONTROL = [
    [860, 320], // 0 start / finish
    [900, 230], // broad right sweeper
    [880, 140],
    [800, 80],
    [640, 55],  // wide upper loop
    [470, 55],
    [320, 75],
    [190, 130],
    [130, 230],
    [135, 320],
    [230, 350], // chicane: left
    [310, 320], // chicane: right
    [390, 350], // chicane: left
    [470, 325],
    [560, 330],
    [600, 360], // short straight
    [560, 450], // long diagonal run down
    [470, 495],
    [400, 490],
    [320, 505], // rounded lower hairpin
    [250, 520],
    [215, 555], // hairpin apex
    [245, 590], // hairpin exit, bottom run back
    [330, 590],
    [450, 570],
    [580, 555],
    [700, 500],
    [800, 420]  // final kink back to the line (spline closes to [860, 320])
  ];

  var HALF_WIDTH = 26;      // road half width in px (road is 52 px wide)
  var CHECKPOINTS = 8;      // lap gates around the loop
  var SUBDIV = 24;          // spline samples per control segment

  function catmull(p0, p1, p2, p3, t) {
    var t2 = t * t, t3 = t2 * t;
    return 0.5 * (
      (2 * p1) +
      (-p0 + p2) * t +
      (2 * p0 - 5 * p1 + 4 * p2 - p3) * t2 +
      (-p0 + 3 * p1 - 3 * p2 + p3) * t3
    );
  }

  // ---- build the sampled centreline ---------------------------------------
  var n = CONTROL.length;
  var raw = [];
  for (var i = 0; i < n; i++) {
    var p0 = CONTROL[(i - 1 + n) % n], p1 = CONTROL[i];
    var p2 = CONTROL[(i + 1) % n], p3 = CONTROL[(i + 2) % n];
    for (var j = 0; j < SUBDIV; j++) {
      var t = j / SUBDIV;
      raw.push({
        x: catmull(p0[0], p1[0], p2[0], p3[0], t),
        y: catmull(p0[1], p1[1], p2[1], p3[1], t)
      });
    }
  }
  // Arc length + tangent + curvature per sample.
  var total = 0;
  var samples = raw.map(function (p, i) {
    var q = raw[(i + 1) % raw.length];
    var dx = q.x - p.x, dy = q.y - p.y;
    var seg = Math.hypot(dx, dy);
    var s = total;
    total += seg;
    return { x: p.x, y: p.y, s: s, seg: seg, angle: Math.atan2(dy, dx) };
  });
  for (var k = 0; k < samples.length; k++) {
    var a0 = samples[(k - 1 + samples.length) % samples.length].angle;
    var a1 = samples[(k + 1) % samples.length].angle;
    var d = a1 - a0;
    while (d > Math.PI) d -= 2 * Math.PI;
    while (d < -Math.PI) d += 2 * Math.PI;
    samples[k].curv = Math.abs(d) / Math.max(1, samples[k].seg * 2);
  }
  var LENGTH = total;

  function wrapS(s) {
    s = s % LENGTH;
    return s < 0 ? s + LENGTH : s;
  }

  // Position + heading at arc length s (linear interpolation between samples).
  function pointAt(s) {
    s = wrapS(s);
    var lo = 0, hi = samples.length - 1;
    while (lo < hi) {
      var mid = (lo + hi + 1) >> 1;
      if (samples[mid].s <= s) lo = mid; else hi = mid - 1;
    }
    var a = samples[lo], b = samples[(lo + 1) % samples.length];
    var span = b.s - a.s;
    if (span <= 0) span += LENGTH;
    var f = span > 0 ? (s - a.s) / span : 0;
    if (f < 0) f = 0; if (f > 1) f = 1;
    return {
      x: a.x + (b.x - a.x) * f,
      y: a.y + (b.y - a.y) * f,
      angle: a.angle,
      curv: a.curv
    };
  }

  // Nearest centreline sample to (x, y): returns { s, dist, lateral } where
  // lateral is signed (positive = left of travel direction).
  function nearest(x, y) {
    var best = null, bestD2 = Infinity, bestI = 0;
    for (var i = 0; i < samples.length; i++) {
      var dx = samples[i].x - x, dy = samples[i].y - y;
      var d2 = dx * dx + dy * dy;
      if (d2 < bestD2) { bestD2 = d2; bestI = i; }
    }
    var p = samples[bestI];
    var nx = Math.cos(p.angle + Math.PI / 2), ny = Math.sin(p.angle + Math.PI / 2);
    var lateral = (x - p.x) * nx + (y - p.y) * ny;
    return { s: p.s, dist: Math.sqrt(bestD2), lateral: lateral, angle: p.angle, index: bestI };
  }

  function isOffRoad(x, y) {
    return nearest(x, y).dist > HALF_WIDTH;
  }

  // Arc length of the nearest sample to a control point (for boards / shots).
  function sNearControl(idx) {
    var p = CONTROL[idx];
    return nearest(p[0], p[1]).s;
  }

  // ---- scenery: container stacks, crane rails, lamps (never on the road) --
  // Each stack: x, y (top-left), w, h, rot (0 or 90 deg), colour key.
  var CONTAINERS = [
    { x: 430, y: 150, w: 150, h: 42, rot: 0, c: 'coral' },
    { x: 430, y: 200, w: 110, h: 42, rot: 0, c: 'amber' },
    { x: 640, y: 150, w: 42, h: 130, rot: 0, c: 'teal' },
    { x: 700, y: 150, w: 42, h: 90, rot: 0, c: 'coral' },
    { x: 80, y: 470, w: 42, h: 90, rot: 0, c: 'amber' },
    { x: 680, y: 570, w: 100, h: 36, rot: 0, c: 'teal' },
    { x: 860, y: 480, w: 42, h: 110, rot: 0, c: 'coral' },
    { x: 850, y: 470, w: 42, h: 110, rot: 0, c: 'amber' },
    { x: 60, y: 420, w: 42, h: 130, rot: 0, c: 'teal' },
    { x: 480, y: 110, w: 120, h: 36, rot: 0, c: 'coral' },
    { x: 40, y: 60, w: 42, h: 90, rot: 0, c: 'amber' },
    { x: 750, y: 130, w: 42, h: 60, rot: 0, c: 'teal' }
  ];
  // Painted loading zones (flat rectangles on the concrete, outside the road).
  var ZONES = [
    { x: 210, y: 190, w: 90, h: 50, label: 'BAY 7' },
    { x: 660, y: 210, w: 110, h: 70, label: 'BAY 3' },
    { x: 300, y: 180, w: 110, h: 50, label: 'BAY 9' }
  ];
  // Crane rails: two long parallel lines across the yard.
  var RAILS = [
    { x1: 40, y1: 622, x2: 960, y2: 622 },
    { x1: 40, y1: 634, x2: 960, y2: 634 }
  ];
  // Lamps: small posts with a warm glow pool.
  var LAMPS = [
    { x: 250, y: 170 }, { x: 750, y: 110 }, { x: 90, y: 380 },
    { x: 920, y: 420 }, { x: 360, y: 625 }, { x: 850, y: 600 }
  ];
  // Numbered braking boards before the three hard corners.
  var BOARDS = [
    { s: sNearControl(10) - 120, num: '1' }, // chicane entry
    { s: sNearControl(16) - 120, num: '2' }, // hairpin approach
    { s: sNearControl(24) - 120, num: '3' }  // final kink
  ];

  return {
    CONTROL: CONTROL,
    HALF_WIDTH: HALF_WIDTH,
    CHECKPOINTS: CHECKPOINTS,
    LENGTH: LENGTH,
    samples: samples,
    pointAt: pointAt,
    nearest: nearest,
    isOffRoad: isOffRoad,
    wrapS: wrapS,
    sNearControl: sNearControl,
    CONTAINERS: CONTAINERS,
    ZONES: ZONES,
    RAILS: RAILS,
    LAMPS: LAMPS,
    BOARDS: BOARDS
  };
})();
