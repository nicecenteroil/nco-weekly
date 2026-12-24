/* =====================================================================
   NICE Weekly — oil.js : นาฬิกาน้ำมันเครื่อง
   น้ำมันใหม่สีทอง ค่อย ๆ ดำลงและลดระดับตามเวลา มีคราบไหลย้อยตามผนังถัง
   Oil.mount(canvas, layerB, tank) ทุกครั้งที่วาดหน้าใหม่ · Oil.set(...) ทุกวินาที · Oil.pour() ตอนเติม
   ===================================================================== */
var Oil = (function () {
  var cv, g, over, under, tank, W = 0, H = 0, lv = 0, want = 1, used = 0, isOver = false, paused = false, dark = 0,
      slosh = 0, pourT = 0, streaks = [], bubs = [], last = 0, seen = false, calm = function () { return false; };
  var STOPS = [[0, 242, 163, 38], [.4, 232, 99, 26], [.75, 116, 50, 16], [1, 34, 20, 14]];
  var FULL = .86;

  function col(u) {
    for (var i = 1; i < STOPS.length; i++) {
      var a = STOPS[i - 1], b = STOPS[i];
      if (u <= b[0]) { var k = (u - a[0]) / (b[0] - a[0]); return [1, 2, 3].map(function (n) { return a[n] + (b[n] - a[n]) * k; }); }
    }
    return STOPS[3].slice(1);
  }
  function rgb(c, m, a) { return 'rgba(' + c.map(function (v) { return Math.max(0, Math.min(255, Math.round(v * m))); }).join() + ',' + (a == null ? 1 : a) + ')'; }

  function mount(canvas, layerB, tankEl, calmFn) {
    cv = canvas; g = cv.getContext('2d'); over = layerB; tank = tankEl; under = tank.querySelector('.lay:not(.b)'); calm = calmFn || calm; W = 0;
    if (!seen) { seen = true; requestAnimationFrame(frame); }
  }
  // total, sec เป็นวินาที
  function set(total, sec, on) {
    isOver = sec > total; paused = !on;
    want = isOver ? 0 : 1 - sec / total;
    used = Math.min(1, sec / total);
    if (tank) {
      tank.classList.toggle('isover', isOver);
      tank.classList.toggle('low', !isOver && want <= .2);
      over.style.color = used < .55 ? '#191C19' : '#FFF4E8';
    }
  }
  function pour() { if (!calm()) { pourT = 1.5; } }
  function empty() { lv = 0; }

  function surf(x, t) {
    var k = calm() ? 0 : (paused ? .35 : 1);
    return H - lv * H * FULL + k * (4 * Math.sin(x / W * 5 + t * .9) + 2.4 * Math.sin(x / W * 11 - t * 1.3)) +
           slosh * Math.sin(x / W * 9 + t * 7);
  }

  function frame(now) {
    requestAnimationFrame(frame);
    if (!cv || !cv.isConnected) return;
    var dt = Math.min(.05, (now - last) / 1000 || 0), t = now / 1000; last = now;
    var bw = cv.clientWidth, bh = cv.clientHeight, dpr = Math.min(2, window.devicePixelRatio || 1);
    if (!bw || !bh) return;
    if (bw !== W || bh !== H || cv.width !== Math.round(bw * dpr)) { W = bw; H = bh; cv.width = Math.round(W * dpr); cv.height = Math.round(H * dpr); streaks = []; }
    g.setTransform(dpr, 0, 0, dpr, 0, 0);

    lv += (want - lv) * (calm() ? 1 : 1 - Math.exp(-dt * (pourT > 0 ? 3.2 : 1.8)));
    slosh *= Math.exp(-dt * 1.4);
    dark += ((isOver ? 1 : 0) - dark) * (calm() ? 1 : 1 - Math.exp(-dt * 3));

    // ผนังถัง
    var top = H * (1 - FULL), c = col(used);
    var bg = g.createLinearGradient(0, 0, 0, H);
    var mix = function (a, b) { return a.map(function (v, i) { return v + (b[i] - v) * dark; }); };
    bg.addColorStop(0, rgb(mix([253, 243, 232], [38, 32, 28]), 1)); bg.addColorStop(1, rgb(mix([248, 222, 198], [20, 17, 15]), 1));
    g.fillStyle = bg; g.fillRect(0, 0, W, H);

    // คราบน้ำมันที่ไหลย้อยลงมาตามผนัง
    var y0 = H - lv * H * FULL;
    if (!calm() && y0 - top > 26) {
      while (streaks.length < 7) streaks.push({ x: (streaks.length + .3 + Math.random() * .5) / 7, w: 5 + Math.random() * 13, y: top + Math.random() * (y0 - top) * .7, v: 7 + Math.random() * 16, a: .22 + Math.random() * .3 });
      streaks.forEach(function (s) {
        if (!paused) s.y += s.v * dt * (1 + (s.y - top) / H);
        var sx = s.x * W, fy = surf(sx, t);
        if (s.y > fy) { slosh = Math.min(7, slosh + 1.6); s.y = top + 8; s.v = 7 + Math.random() * 16; s.w = 5 + Math.random() * 13; }
        var f = g.createLinearGradient(0, top, 0, s.y);
        f.addColorStop(0, rgb(c, 1, 0)); f.addColorStop(1, rgb(c, 1, s.a * (1 - dark * .4)));
        g.fillStyle = f; g.beginPath(); g.moveTo(sx - s.w * .16, top); g.lineTo(sx + s.w * .16, top);
        g.quadraticCurveTo(sx + s.w * .2, s.y - s.w * 2, sx + s.w * .5, s.y - s.w * .4);
        g.arc(sx, s.y - s.w * .4, s.w * .5, 0, Math.PI); g.quadraticCurveTo(sx - s.w * .2, s.y - s.w * 2, sx - s.w * .16, top); g.fill();
      });
    }

    // ขีดบอกระดับแบบก้านวัดน้ำมัน
    g.font = '600 13px Sarabun, sans-serif'; g.textBaseline = 'middle';
    var marks = function (style) {
      g.strokeStyle = g.fillStyle = style; g.lineWidth = 2;
      for (var i = 0; i <= 8; i++) { var yy = H - i / 8 * H * FULL, big = i % 4 === 0; if (!i) continue; g.beginPath(); g.moveTo(0, yy); g.lineTo(big ? 24 : 12, yy); g.stroke(); if (big) g.fillText(i === 8 ? 'เต็ม' : 'ครึ่ง', 30, yy); }
    };
    marks(dark > .5 ? 'rgba(255,255,255,.4)' : 'rgba(25,28,25,.5)');

    // สายน้ำมันตอนเติม
    if (pourT > 0) {
      pourT -= dt; slosh = Math.min(11, slosh + 26 * dt);
      var px = W * .84, k = Math.min(1, (1.5 - pourT) / .25), e = Math.min(1, pourT / .3), pw = 8 * e, yb = surf(px, t) + 8;
      g.fillStyle = rgb(c, 1.04); g.beginPath(); g.moveTo(px - pw * 1.3, 0);
      for (var y = 0; y <= yb * k; y += 8) g.lineTo(px - pw * (1 - y / H * .35) + Math.sin(y / 26 + t * 8) * 1.4, y);
      for (y = yb * k; y >= 0; y -= 8) g.lineTo(px + pw * (1 - y / H * .35) + Math.sin(y / 26 + t * 8) * 1.4, y);
      g.fill();
    }

    // ตัวน้ำมัน
    var pts = [], clip = [], N = 36;
    for (var n = 0; n <= N; n++) { var x = n / N * W, sy = surf(x, t); pts.push([x, sy]); clip.push(n / N * 100 + '% ' + sy.toFixed(1) + 'px'); }
    if (lv > .004) {
      g.save(); g.beginPath(); g.moveTo(0, H); pts.forEach(function (p) { g.lineTo(p[0], p[1]); }); g.lineTo(W, H); g.closePath(); g.clip();
      var og = g.createLinearGradient(0, y0, 0, H); og.addColorStop(0, rgb(c, 1.12)); og.addColorStop(.3, rgb(c, 1)); og.addColorStop(1, rgb(c, .8));
      g.fillStyle = og; g.fillRect(0, 0, W, H);
      var sg = g.createLinearGradient(0, 0, W, 0); sg.addColorStop(0, 'rgba(0,0,0,.12)'); sg.addColorStop(.1, 'rgba(255,255,255,.16)'); sg.addColorStop(.2, 'rgba(255,255,255,0)'); sg.addColorStop(.86, 'rgba(0,0,0,0)'); sg.addColorStop(1, 'rgba(0,0,0,.16)');
      g.fillStyle = sg; g.fillRect(0, 0, W, H);
      if (!calm()) {
        while (bubs.length < 9) bubs.push({ x: Math.random(), y: Math.random(), r: 2 + Math.random() * 6, v: .02 + Math.random() * .035 });
        bubs.forEach(function (b) { if (!paused) b.y -= b.v * dt; if (H * b.y < y0) { b.y = 1.05; b.x = Math.random(); }
          g.beginPath(); g.arc(b.x * W + Math.sin(t + b.r) * 5, b.y * H, b.r, 0, 7); g.fillStyle = 'rgba(255,240,215,.13)'; g.fill(); g.strokeStyle = 'rgba(255,240,215,.3)'; g.lineWidth = 1; g.stroke(); });
      }
      marks(used < .55 ? 'rgba(25,28,25,.5)' : 'rgba(255,244,232,.5)');
      g.restore();
      g.beginPath(); pts.forEach(function (p, i) { g[i ? 'lineTo' : 'moveTo'](p[0], p[1] + 1.5); }); g.strokeStyle = rgb(c, 1.5, .85); g.lineWidth = 3; g.stroke();
    }
    over.style.clipPath  = lv > .004 ? 'polygon(' + clip.join() + ',100% 100%,0 100%)' : 'inset(100% 0 0)';
    under.style.clipPath = lv > .004 ? 'polygon(' + clip.join() + ',100% 0,0 0)' : 'none';
  }
  return { mount: mount, set: set, pour: pour, empty: empty };
})();
