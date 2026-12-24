/* =====================================================================
   NICE Weekly — fx.js : คลื่นเปลี่ยนเรื่อง หยดน้ำมัน กระดาษโปรย
   ปิดได้จากปุ่มเอฟเฟกต์ในหน้าประชุม และปิดเองถ้าเครื่องตั้งลดการเคลื่อนไหว
   ===================================================================== */
var FX = (function () {
  var on = true, busy = false, P = [], raf = 0, calm = matchMedia('(prefers-reduced-motion:reduce)');
  try { on = localStorage.getItem('nco_weekly_fx') !== '0'; } catch (e) {}
  var CI = ['#E8631A', '#E9C46A', '#191C19', '#F3A87B', '#B4291F'];
  function live() { return on && !calm.matches; }
  function toggle() { on = !on; try { localStorage.setItem('nco_weekly_fx', on ? '1' : '0'); } catch (e) {} }

  // คลื่นส้มไหลขึ้นเต็มจอ บอกเรื่องถัดไป แล้วไหลลงเผยหน้าใหม่ — mid ถูกเรียกตอนจอเต็ม end ตอนจบ
  function sweep(a, b, mid, end) {
    if (!live() || document.hidden) { mid(); if (end) end(); return; }
    busy = true;
    var w = document.getElementById('sweep'), t0 = performance.now(), done = false;
    w.children[0].textContent = a; w.children[1].textContent = b; w.classList.add('on');
    var ease = function (x) { return 1 - Math.pow(1 - x, 3); };
    requestAnimationFrame(function fr(t) {
      var e = Math.max(0, t - t0), up = ease(Math.min(1, e / 480)), dn = e > 1350 ? ease(Math.min(1, (e - 1350) / 600)) : 0, pt = [];
      if (up === 1 && !done) { done = true; mid(); }
      var y = dn ? -10 + 122 * dn : 112 - 122 * up;
      for (var k = 0; k <= 30; k++) pt.push(k / 30 * 100 + '% ' + (y + 4 * Math.sin(k / 30 * 7 + t / 170)) + '%');
      w.style.clipPath = 'polygon(' + pt.join() + ',100% 101%,0 101%)';
      if (dn < 1) requestAnimationFrame(fr); else { w.classList.remove('on'); busy = false; if (end) end(); }
    });
  }
  function add(x, y, vx, vy, k) { P.push({ x: x, y: y, vx: vx, vy: vy, k: k, c: CI[Math.random() * CI.length | 0], r: 4 + Math.random() * 7, a: Math.random() * 6, s: (Math.random() - .5) * .3, l: 1 }); }
  function kick() { if (!raf) raf = requestAnimationFrame(tick); }
  function burst(x, y, n) { if (!live()) return; for (var i = 0; i < n; i++) { var a = -Math.PI * Math.random(), v = 4 + Math.random() * 11; add(x, y, Math.cos(a) * v, Math.sin(a) * v, 0); } kick(); }
  function rain() {
    if (!live()) return; var n = 0;
    var t = setInterval(function () { for (var i = 0; i < 9; i++) add(Math.random() * innerWidth, -20, (Math.random() - .5) * 3, 2 + Math.random() * 3, 1); kick(); if (++n > 26) clearInterval(t); }, 70);
  }
  function tick() {
    var c = document.getElementById('fx'), g = c.getContext('2d');
    if (c.width !== innerWidth || c.height !== innerHeight) { c.width = innerWidth; c.height = innerHeight; }
    g.clearRect(0, 0, c.width, c.height);
    P = P.filter(function (p) { return p.y < c.height + 30 && p.l > 0; });
    P.forEach(function (p) {
      p.vy += p.k ? .05 : .42; p.x += p.vx; p.y += p.vy; p.a += p.s; if (!p.k) p.l -= .012;
      g.save(); g.globalAlpha = Math.min(1, p.l * 2); g.translate(p.x, p.y); g.fillStyle = p.c;
      if (p.k) { g.rotate(p.a); g.fillRect(-p.r, -p.r / 2.4, p.r * 2, p.r * .9 * Math.abs(Math.cos(p.a * 2)) + 1); }
      else { g.beginPath(); g.arc(0, 0, p.r, 0, 7); g.fill(); }
      g.restore();
    });
    raf = P.length ? requestAnimationFrame(tick) : 0;
  }
  return { live: live, toggle: toggle, sweep: sweep, burst: burst, rain: rain, isOn: function () { return on; }, isBusy: function () { return busy; } };
})();
