/* =====================================================================
   NICE Weekly — app.js (v2)
   สามหน้า: เตรียม / ประชุม / สรุป   ข้อมูลมาจาก GAS API ผ่าน api.js
   M = ประชุมที่เปิดอยู่   RUN = ตัวจับเวลา   Q = คิวงานเขียนที่รอส่งขึ้นชีต
   ===================================================================== */
var APP_VERSION = '2.0.0';   // ขยับพร้อม VERSION ใน api/Code.js ทุกครั้ง

/* ---------- ตัวช่วย ---------- */
const $ = s => document.querySelector(s);
const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => '&#' + c.charCodeAt(0) + ';');
const pad = n => String(n).padStart(2, '0');
const mins = t => { const [h, m] = String(t).split(':').map(Number); return h * 60 + m; };
const hm = m => pad(Math.floor(m / 60) % 24) + ':' + pad(m % 60);
const ms = s => pad(Math.floor(s / 60)) + ':' + pad(s % 60);
const newId = p => p + '-' + Date.now() + '-' + Math.floor(Math.random() * 1e6);
const store = {
  get(k) { try { return JSON.parse(localStorage.getItem(k) || 'null'); } catch (e) { return null; } },
  set(k, v) { try { v == null ? localStorage.removeItem(k) : localStorage.setItem(k, JSON.stringify(v)); } catch (e) {} }
};

const DAY = ['อาทิตย์', 'จันทร์', 'อังคาร', 'พุธ', 'พฤหัส', 'ศุกร์', 'เสาร์'];
const MON = ['มกราคม', 'กุมภาพันธ์', 'มีนาคม', 'เมษายน', 'พฤษภาคม', 'มิถุนายน', 'กรกฎาคม', 'สิงหาคม', 'กันยายน', 'ตุลาคม', 'พฤศจิกายน', 'ธันวาคม'];
const MON3 = ['ม.ค.', 'ก.พ.', 'มี.ค.', 'เม.ย.', 'พ.ค.', 'มิ.ย.', 'ก.ค.', 'ส.ค.', 'ก.ย.', 'ต.ค.', 'พ.ย.', 'ธ.ค.'];
const toDate = x => { const [a, b, c] = x.split('-').map(Number); return new Date(a, b - 1, c); };
const iso = d => d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate());
const today = () => iso(new Date());
const longDate = x => { const d = toDate(x); return DAY[d.getDay()] + ' ' + d.getDate() + ' ' + MON[d.getMonth()]; };
const shortDate = x => { const d = toDate(x); return d.getDate() + ' ' + MON3[d.getMonth()]; };
const daysTo = x => Math.round((toDate(x) - toDate(today())) / 864e5);
const until = x => { const n = daysTo(x); return n > 1 ? `อีก ${n} วัน` : n === 1 ? 'พรุ่งนี้' : n === 0 ? 'วันนี้' : 'ผ่านมาแล้ว'; };
const ago = x => { const n = x ? -daysTo(x) : 0; return !x ? '' : n <= 0 ? 'ครั้งนี้' : n < 7 ? n + ' วันก่อน' : Math.floor(n / 7) + ' สัปดาห์ก่อน'; };

/* ---------- คน ---------- */
// ชีตเก็บชื่อเจ้าของเรื่องแบบเดิม (NICE - Poom) หน้าเว็บแสดงชื่อที่เรียกกัน
const TEAM = CONFIG.TEAM, REG = CONFIG.REGULAR, HOL = CONFIG.HOLIDAYS;
const OWNERS = [['NICE - Poom', 'ภูมิ'], ['NICE - Fern', 'เฟิร์น'], ['DSR', 'ทีม DSR'], ['Castrol', 'Castrol']]
  .concat(TEAM.concat(CONFIG.ADMIN).map(n => [n, n]));
const PEOPLE = ['ภูมิ', 'เฟิร์น'].concat(TEAM, CONFIG.ADMIN);
const ME = 'NICE - Poom', NOBODY = 'ยังไม่ระบุคน';
const own = k => (OWNERS.find(o => o[0] === k) || [k, k || '—'])[1];
const options = (list, cur) => (cur && !list.some(o => o[0] === cur) ? [[cur, cur]].concat(list) : list)
  .map(o => `<option value="${esc(o[0])}" ${o[0] === cur ? 'selected' : ''}>${esc(o[1])}</option>`).join('');

/* ---------- สถานะ ---------- */
var M = null, LIVE = false;            // LIVE = ได้ข้อมูลสดแล้ว ก่อนหน้านั้นดูได้อย่างเดียว
var R = null, LIST = null, TASKS = null;  // R = ประชุมเก่าที่เปิดดูในหน้าสรุป
let TAB = 'plan', OPEN = '', SES = 'pm', DRAFT = '', NA = '', NAW = 'ภูมิ', DREW = [], SCREEN = '';
const RUN = { id: '', base: 0, t0: 0, on: false };

const get = id => M.items.find(i => i.id === id);
const of = (s, D) => (D || M).items.filter(i => i.s === s);
const sum = s => of(s).reduce((a, i) => a + i.min, 0);
const seq = D => (D || M).sessions.flatMap(s => of(s.id, D));
const ses = id => M.sessions.find(s => s.id === id) || M.sessions[0];
const at = i => { let m = mins(ses(i.s).start); for (const x of of(i.s)) { if (x === i) break; m += x.min; } return hm(m); };
const secNow = () => RUN.base + (RUN.on ? Math.floor((Date.now() - RUN.t0) / 1000) : 0);

function mkItem(p) {
  return Object.assign({ id: newId('I'), s: 'pm', t: '', own: ME, min: 15, note: '', acts: [], st: 'todo', spent: 0,
                         carryFrom: '', prevNote: '', prevActs: [], n: 1 }, p);
}

// แปลง payload จาก API เป็น state ของหน้าเว็บ
function buildState(data) {
  const sid = x => String(x).split('-').pop(), acts = {};
  (data.actions || []).forEach(a => (acts[a.item_id] = acts[a.item_id] || []).push({ id: a.action_id, a: a.action, w: a.assignee }));
  const sessions = data.sessions.slice().sort((a, b) => (+a.seq || 0) - (+b.seq || 0)).map(r => {
    const id = sid(r.session_id);
    return { id, seq: +r.seq || 1, title: r.title, name: id === 'am' ? 'เช้า' : 'บ่าย',
             desc: String(r.title).split('—').pop().trim(), start: r.start_time, end: r.end_time };
  });
  return {
    mid: data.meeting.meeting_id, date: data.meeting.date, week: +data.meeting.week_no || 0, isPast: !!data.isPast, sessions,
    items: data.items.slice().sort((a, b) => (+a.seq || 0) - (+b.seq || 0)).map(r => mkItem({
      id: String(r.item_id) || newId('I'), s: sid(r.session_id), t: String(r.topic), own: r.owner, min: +r.planned_min || 15,
      note: String(r.note || ''), acts: acts[r.item_id] || [], st: r.status, spent: +r.actual_sec || 0,
      carryFrom: String(r.carry_from || ''), prevNote: r.prev_note || '',
      prevActs: (r.prev_actions || []).map(a => ({ id: a.action_id, a: a.action, w: a.assignee })),
      n: +r.seen || (r.carry_from ? 2 : 1)
    })),
    parks: data.parking.map(r => String(r.text)),
    loose: data.loose || []
  };
}

/* ---------- ข้อความแจ้งและเลิกทำ ---------- */
let undoFn = null, toastTimer = 0;
function toast(msg, undo) {
  const t = $('#toast');
  undoFn = undo || null;
  t.firstElementChild.textContent = msg; t.lastElementChild.hidden = !undo; t.classList.add('on');
  clearTimeout(toastTimer); toastTimer = setTimeout(() => t.classList.remove('on'), undo ? 6000 : 2800);
}
$('#toast button').onclick = () => { $('#toast').classList.remove('on'); if (undoFn) undoFn(); undoFn = null; draw(); };
const snap = () => { const c = JSON.stringify([M.items, M.loose]); return () => { [M.items, M.loose] = JSON.parse(c); markDirty(); }; };
function copy(txt) {
  const no = () => toast('คัดลอกไม่ได้ ลองเลือกข้อความเอง');
  try { navigator.clipboard.writeText(txt).then(() => toast('คัดลอกแล้ว วางในไลน์กลุ่มได้เลย'), no); } catch (e) { no(); }
}

/* =====================================================================
   บันทึก — งานเขียนทุกอย่างเข้าคิวเดียว ส่งทีละอันตามลำดับ
   หน้าเว็บตั้ง id ของหัวข้อ งาน และเรื่องพักไว้เอง ส่งซ้ำจึงไม่ได้แถวซ้อน
   คิวอยู่ใน localStorage ด้วย เน็ตหลุดหรือรีเฟรชกลางประชุมข้อมูลไม่หาย
   ===================================================================== */
const Q_KEY = 'nco_weekly_queue', RUN_KEY = 'nco_weekly_run2', CACHE_KEY = 'nco_weekly_cache';
let Q = (store.get(Q_KEY) || []).filter(j => Date.now() - j.ts < 12 * 3600e3);
let sending = false, dirtyTimer = 0, retryTimer = 0, fails = 0, waiters = [];

function saveStatus(txt, bad) { const e = $('#save'); e.textContent = txt; e.classList.toggle('err', !!bad); e.disabled = !bad; }
function enqueue(action, payload) {
  const tail = Q[Q.length - 1];
  if (action === 'saveAgenda' && tail && !tail.busy && tail.action === action && tail.payload.meeting_id === payload.meeting_id) Q.pop();
  Q.push({ action, payload, ts: Date.now() });
  store.set(Q_KEY, Q); pump();
}
function pump() {
  if (sending) return;
  clearTimeout(retryTimer);
  if (!Q.length) { waiters.splice(0).forEach(w => w.ok()); return; }
  const job = Q[0];
  sending = job.busy = true; saveStatus('กำลังบันทึก');
  call(job.action, job.payload).then(() => {
    sending = false; fails = 0; Q.shift(); store.set(Q_KEY, Q.length ? Q : null);
    if (!Q.length) { const d = new Date(); saveStatus('บันทึกแล้ว ' + pad(d.getHours()) + ':' + pad(d.getMinutes())); }
    pump();
  }, err => {
    sending = job.busy = false; fails++;
    waiters.splice(0).forEach(w => w.no(err));
    if (err.authFailed) { store.set(Q_KEY, Q); return logout(); }
    saveStatus('ยังไม่ได้บันทึก กดเพื่อลองใหม่', true);
    // API ตัวเก่ายังกันแถวซ้ำไม่ได้ จึงให้ลองใหม่เองเฉพาะเมื่อเวอร์ชันตรงกัน
    if (window.API_VERSION === APP_VERSION) retryTimer = setTimeout(pump, Math.min(60, 4 * fails) * 1000);
  });
}
const drained = () => { flush(); return Q.length ? new Promise((ok, no) => { waiters.push({ ok, no }); pump(); }) : Promise.resolve(); };
window.addEventListener('online', pump);

function markDirty() { if (!LIVE) return; clearTimeout(dirtyTimer); dirtyTimer = setTimeout(flush, 1200); }
function flush() { if (!dirtyTimer) return; clearTimeout(dirtyTimer); dirtyTimer = 0; saveAgenda(); }
window.addEventListener('pagehide', flush);

function saveAgenda() {
  if (!M || !LIVE) return;
  enqueue('saveAgenda', {
    meeting_id: M.mid,
    sessions: M.sessions.map(s => ({ session_id: M.mid + '-' + s.id, meeting_id: M.mid, seq: s.seq, title: s.title, start_time: s.start, end_time: s.end })),
    items: M.sessions.flatMap(s => of(s.id).map((i, k) => ({
      item_id: i.id, meeting_id: M.mid, session_id: M.mid + '-' + s.id, seq: k + 1, topic: i.t, owner: i.own, planned_min: i.min,
      actual_sec: i.spent || '', note: i.note, status: i.st, carry_from: i.carryFrom
    })))
  });
}

/* =====================================================================
   เตรียม
   ===================================================================== */
// อ่านบรรทัดเดียวให้เป็นหัวข้อ เช่น "ภาษีป้าย 15 นาที @เฟิร์น #เช้า"
function parse(x) {
  let min = 15, who = ME, s = SES, t = x;
  t = t.replace(/(^|\s)(\d{1,3})\s*(?:นาที|น\.?)(?=\s|$)/, (m, a, n) => { min = Math.max(1, +n); return ' '; });
  t = t.replace(/@(\S+)/, (m, n) => { const f = OWNERS.find(o => o[1].toLowerCase().startsWith(n.toLowerCase())); if (!f) return m; who = f[0]; return ''; });
  t = t.replace(/#(เช้า|บ่าย)/, (m, n) => { s = n === 'เช้า' ? 'am' : 'pm'; return ''; });
  return { t: t.replace(/\s+/g, ' ').trim(), min, own: who, s };
}
function addLines(txt) {
  const r = txt.split(/\n/).map(l => parse(l.replace(/^\s*(?:[-•*]|\d+[.)])\s+/, ''))).filter(p => p.t);
  r.forEach(p => M.items.push(mkItem(p)));
  if (r.length) markDirty();
  return r;
}

function trackView(s) {
  const c = mins(s.end) - mins(s.start), p = sum(s.id), b = Math.max(c, p);
  const cells = of(s.id).map(i => {
    const tiny = i.min / b < .1;
    return `<button class="${i.n > 1 || i.carryFrom ? 'c' : ''}" style="width:${i.min / b * 100}%;${tiny ? 'padding:0' : ''}" data-a="open" data-id="${esc(i.id)}" title="${esc(i.t)} ${i.min} นาที" aria-label="${esc(i.t)}">${tiny ? '' : esc(i.t)}</button>`;
  }).join('');
  return `<div><div class="lab"><span><b>${s.name}</b> ${s.start}–${s.end}</span>
    <span class="${p > c ? 'over' : ''}">${p > c ? 'เกิน ' + (p - c) : 'ว่าง ' + (c - p)} นาที</span></div><div class="track">${cells}</div></div>`;
}

// บริบทจากครั้งก่อน ติ๊กงานที่เสร็จแล้วได้ตรงนี้เลย
function prevView(i) {
  if (!i.prevNote && !i.prevActs.length) return '';
  return `<div class="prev"><b>ครั้งก่อน</b>${esc(i.prevNote)}${i.prevActs.map(a =>
    `<label class="pa"><input type="checkbox" data-c="act" data-id="${esc(a.id)}"><span>${esc(a.a)} <span class="who">${esc(a.w)}</span></span></label>`).join('')}</div>`;
}

function rowView(i) {
  const id = esc(i.id), opened = OPEN === i.id;
  const tag = i.n > 2 ? ` <b>อยู่ในวาระครั้งที่ ${i.n}</b>` : i.carryFrom ? ' ยกมา' : '';
  const st = i.st === 'done' ? ' จบแล้ว' : i.st === 'moved' ? ' คุยต่อครั้งหน้า' : '';
  const more = !opened ? '' : `<div class="more">
      <input data-f="t" data-id="${id}" value="${esc(i.t)}" aria-label="ชื่อเรื่อง">
      <select data-f="own" data-id="${id}" aria-label="เจ้าของเรื่อง">${options(OWNERS, i.own)}</select>
      <textarea data-f="note" data-id="${id}" placeholder="โน้ตเตรียมไว้ จะขึ้นให้ตอนประชุม" aria-label="โน้ต">${esc(i.note)}</textarea>
      ${prevView(i)}
      <div class="mrow">
        <button class="pill" data-a="mv" data-v="-1" data-id="${id}">เลื่อนขึ้น</button>
        <button class="pill" data-a="mv" data-v="1" data-id="${id}">เลื่อนลง</button>
        <button class="pill" data-a="sw" data-id="${id}">ย้ายไป${i.s === 'am' ? 'บ่าย' : 'เช้า'}</button>
        <button class="pill" data-a="del" data-id="${id}">ลบ</button>
      </div></div>`;
  return `<li class="it" draggable="true" data-id="${id}"><div class="itr">
      <span class="grip" aria-hidden="true">⠿</span><span class="tm">${at(i)}</span>
      <button class="ttl" data-a="open" data-id="${id}" aria-expanded="${opened}">${esc(i.t)}<small>${esc(own(i.own))}${tag}${st}</small></button>
      <div class="mn"><button data-a="min" data-id="${id}" data-v="-5" aria-label="ลด 5 นาที">−</button><span>${i.min}</span><button data-a="min" data-id="${id}" data-v="5" aria-label="เพิ่ม 5 นาที">+</button></div>
    </div>${more}</li>`;
}

function hintView() {
  if (!DRAFT.trim()) {
    const left = REG.map((r, n) => [r, n]).filter(([r]) => !M.items.some(i => i.t === r[0]));
    return left.length ? 'เรื่องประจำ ' + left.map(([r, n]) => `<button class="pill" data-a="reg" data-v="${n}">+ ${esc(r[0])}</button>`).join('') : '';
  }
  const p = parse(DRAFT);
  return `จะเพิ่มเป็น <strong>${esc(p.t || '…')}</strong> <span class="tag">${p.min} นาที</span><span class="tag">${esc(own(p.own))}</span><span class="tag">${ses(p.s).name}</span>`;
}

// งานนี้โชว์อยู่กับหัวข้อในวาระนี้แล้วหรือยัง
const inAgenda = id => M.items.some(i => i.carryFrom === id || i.prevActs.some(a => a.id === id) || i.acts.some(a => a.id === id));

function poolView() {
  const loose = M.loose.map(p => `<div class="p"><strong>${esc(p.topic)}</strong><small>จากวันที่ ${shortDate(p.date)} ${p.status === 'moved' ? 'บอกว่าจะคุยต่อ' : 'ยังไม่ได้คุย'}</small>
      <div class="mrow"><button class="pill" data-a="pull" data-id="${esc(p.item_id)}">ใส่วาระ</button><button class="pill" data-a="drop" data-id="${esc(p.item_id)}">จบแล้ว</button></div></div>`).join('');
  let tasks = '<p class="empty">กำลังโหลดงาน</p>';
  if (TASKS && TASKS.failed) tasks = '<p class="empty">โหลดงานไม่สำเร็จ</p><button class="pill" data-a="tasks">ลองใหม่</button>';
  else if (TASKS) {
    const by = {};
    TASKS.open.forEach(a => (by[a.assignee || NOBODY] = by[a.assignee || NOBODY] || []).push(a));
    tasks = Object.entries(by).map(([w, l]) => `<h3>${esc(w)} ${l.length} งาน</h3>` + l.map((a, k) => {
      const id = esc(a.action_id);
      return `<div class="tk"><input type="checkbox" id="k-${id}" data-c="task" data-id="${id}"><div><label for="k-${id}">${esc(a.action)}</label>
        <small>${esc(a.topic)} ${ago(a.meeting_date)}</small>${inAgenda(a.action_id) ? '<small>อยู่ในวาระแล้ว</small>' : `<button class="lnk" data-a="task" data-id="${id}">ใส่วาระ</button>`}</div></div>`;
    }).join('')).join('') || '<p class="empty">ไม่มีงานค้าง</p>';
    if (TASKS.closed.length) tasks += `<details><summary>เสร็จใน 14 วันนี้ ${TASKS.closed.length} งาน</summary>${TASKS.closed.map(a =>
      `<div class="p"><strong>${esc(a.action)}</strong><small>${esc(a.assignee || NOBODY)}</small><button class="lnk" data-a="reopen" data-id="${esc(a.action_id)}">ยังไม่เสร็จ เปิดคืน</button></div>`).join('')}</details>`;
  }
  return `<section class="pool">${loose ? `<div class="colh"><h2>เรื่องตกหล่น</h2><span>${M.loose.length} เรื่อง</span></div>${loose}<br>` : ''}
    <div class="colh"><h2>งานค้าง</h2><span>ติ๊กเมื่อเสร็จ</span></div>${tasks}</section>`;
}

const allDone = () => M.items.length > 0 && M.items.every(i => i.st !== 'todo');

function planView() {
  const total = M.sessions.reduce((a, s) => a + sum(s.id), 0), over = allDone() || daysTo(M.date) < 0;
  const col = s => `<section><div class="colh"><h2>${s.name}</h2><span>${esc(s.desc)}</span></div><ul class="list" data-s="${s.id}">${of(s.id).map(rowView).join('') || '<li class="empty">ยังไม่มีเรื่อง พิมพ์ด้านบนหรือลากมาวางที่นี่</li>'}</ul></section>`;
  return `<div class="hero"><div class="in"><div class="hrow">
      <div><h1><button class="dh" data-a="when" data-v="move" title="กดเพื่อเลื่อนวันประชุม">${longDate(M.date)}</button></h1>
        <p>${allDone() ? 'ประชุมนี้คุยครบแล้ว' : until(M.date) + ` มี ${M.items.length} เรื่อง รวม ${total} นาที`}</p></div>
      <div class="go"><button class="btn ${over ? 'amber' : 'line'}" data-a="when" data-v="next">นัดครั้งหน้า</button>
        <button class="btn line" data-a="share">คัดลอกวาระส่งไลน์</button>
        ${allDone() ? '<button class="btn line" data-a="tab" data-v="recap">ดูสรุป</button>' : `<button class="btn ${over ? 'line' : 'amber'}" data-a="start">${M.items.some(i => i.st !== 'todo') ? 'ประชุมต่อ' : 'เริ่มประชุม'}</button>`}</div>
    </div><div class="day">${M.sessions.map(trackView).join('<div class="lunch">พัก</div>')}</div></div></div>
    <div class="add"><div class="in"><div class="addrow">
      <input id="nq" value="${esc(DRAFT)}" autocomplete="off" placeholder="พิมพ์เรื่องแล้วกด Enter เช่น  เคลมป้าย 10 นาที @เฟิร์น" aria-label="เพิ่มเรื่อง">
      <div class="seg" role="group" aria-label="ช่วง">${M.sessions.map(s => `<button data-a="ses" data-v="${s.id}" aria-pressed="${SES === s.id}">${s.name}</button>`).join('')}</div>
    </div><div class="under" id="hint">${hintView()}</div></div></div>
    <div class="in plan">${M.sessions.map(col).join('')}${poolView()}</div>`;
}

const agendaText = () => 'วาระประชุมทีม DSR ' + longDate(M.date) + '\n' +
  M.sessions.filter(s => of(s.id).length).map(s => `\n${s.name} ${s.start}\n` + of(s.id).map(i => `${at(i)} ${i.t} (${own(i.own)})`).join('\n')).join('\n') +
  '\n\nใครมีเรื่องเพิ่ม ตอบในไลน์ก่อนวันศุกร์ 17:00';

/* =====================================================================
   ประชุม
   ===================================================================== */
const LAMP = '<svg viewBox="0 0 34 22" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linejoin="round" stroke-linecap="round" aria-hidden="true"><path d="M7 9h13l3 3 8-5M7 9v9h13l8-9M10 9V5M7 5h6M7 11l-5-2v4l5 2"/><path d="M32 13.5c1.2 1.8.9 3.2 0 3.2s-1.2-1.4 0-3.2z" fill="currentColor" stroke="none"/></svg>';

function faceView(i) {
  const left = i.min * 60 - secNow();
  return `<p>${left >= 0 ? 'เหลือเวลา' : 'เกินเวลา'}</p><div class="clk">${[...ms(Math.abs(left))].map(c => `<i class="${c === ':' ? 'co' : ''}">${c}</i>`).join('')}</div><p>ตั้งไว้ ${i.min} นาที</p>`;
}
function paceText() {
  if (!RUN.id) return '';
  const cur = get(RUN.id), done = M.items.filter(i => i.st !== 'todo' && i !== cur);
  const plan = done.reduce((a, i) => a + i.min * 60, 0) + (cur ? Math.min(cur.min * 60, secNow()) : 0);
  const used = done.reduce((a, i) => a + (i.spent || i.min * 60), 0) + secNow(), d = Math.round((used - plan) / 60);
  return !done.length && d < 1 ? '' : d >= 1 ? `ช้ากว่าแผน ${d} นาที` : d <= -1 ? `เร็วกว่าแผน ${-d} นาที` : 'ตรงตามแผน';
}

function runView() {
  const i = get(RUN.id), q = seq();
  if (!i) return '<div class="center"><h1>ยังไม่มีเรื่องในวาระ</h1><p>เพิ่มเรื่องในหน้าเตรียมก่อน</p><button class="btn amber" data-a="tab" data-v="plan">ไปหน้าเตรียม</button></div>';
  const label = x => x === i ? 'กำลังคุย' : x.st === 'done' ? 'จบแล้ว' : x.st === 'moved' ? 'ครั้งหน้า' : at(x);
  return `<div class="run">
    <section class="tank" id="tank"><div class="glass"><canvas id="oil" aria-hidden="true"></canvas>
      <div class="lay" id="la"></div><div class="lay b" id="lb" aria-hidden="true"></div>
      <div class="lamp">${LAMP}<span id="lt"></span></div></div>
      <div class="tb"><button class="btn amber" data-a="tog">${RUN.on ? 'พัก' : RUN.base ? 'เดินต่อ' : 'เริ่มจับเวลา'}</button>
        <button class="btn line" data-a="bump">เติม 5 นาที</button>
        <button class="btn line" data-a="full">${document.body.classList.contains('full') ? 'ออกจากเต็มจอ' : 'เต็มจอ'}</button>
        <button class="btn line" data-a="fx">เอฟเฟกต์ ${FX.isOn() ? 'เปิด' : 'ปิด'}</button></div></section>
    <section class="work">
      <div><h1>${esc(i.t)}</h1><p class="ab">เรื่องที่ ${q.indexOf(i) + 1} จาก ${q.length} เจ้าของเรื่อง ${esc(own(i.own))} <span class="tag" id="pace">${paceText()}</span></p></div>
      ${prevView(i)}
      <div><label for="nt">ตกลงกันว่าอะไร</label>
        <div class="names">${TEAM.map(n => `<button class="pill" data-a="nm" data-v="${esc(n)}">${esc(n)}</button>`).join('')}<button class="pill dice" data-a="dice">สุ่มคนพูด</button></div>
        <textarea id="nt" data-f="note" data-id="${esc(i.id)}" placeholder="กดชื่อด้านบนเพื่อขึ้นหัวข้อย่อยของแต่ละคน">${esc(i.note)}</textarea></div>
      <div><label for="na">ใครต้องทำอะไรต่อ</label>
        <ul class="acts">${i.acts.map(a => `<li>${esc(a.a)}<b>${esc(a.w || NOBODY)}</b><button data-a="xa" data-id="${esc(a.id)}" aria-label="ลบงานนี้">×</button></li>`).join('')}</ul>
        <div class="na"><input id="na" value="${esc(NA)}" autocomplete="off" placeholder="พิมพ์งาน แล้วกด Enter เพิ่มได้หลายงาน"><select id="naw" aria-label="คนรับงาน">${options(PEOPLE.map(p => [p, p]), NAW)}</select><button class="btn line" data-a="na">เพิ่มงาน</button></div></div>
      <div class="fin"><button class="btn amber" data-a="fin" data-v="done">จบเรื่องนี้</button><button class="btn line" data-a="fin" data-v="moved">คุยต่อครั้งหน้า</button></div>
      <p class="kbd">Ctrl + Enter จบเรื่องแล้วไปเรื่องถัดไป</p>
      <div class="q"><h2 class="sec">วาระวันนี้</h2>
        <ol>${q.map(x => `<li><button class="${x === i ? 'now' : x.st !== 'todo' ? 'fini' : ''}" data-a="jump" data-id="${esc(x.id)}"><em>${label(x)}</em>${esc(x.t)}</button></li>`).join('')}</ol>
        <div class="na" style="margin-top:14px"><input id="ins" autocomplete="off" placeholder="มีเรื่องแทรก พิมพ์แล้วกด Enter" aria-label="เรื่องแทรก"><button class="btn line" data-a="park">พักไว้คุยท้ายประชุม</button></div>
        ${M.parks.length ? `<p class="kbd" style="margin-top:12px">พักไว้คุยท้ายประชุม</p><ul class="parks">${M.parks.map(p => `<li>${esc(p)}</li>`).join('')}</ul>` : ''}</div>
    </section></div>`;
}

function paintClock() {
  const i = M && get(RUN.id), tank = $('#tank');
  if (!i || !tank) return;
  const sec = secNow(), left = i.min * 60 - sec, face = faceView(i);
  $('#la').innerHTML = $('#lb').innerHTML = face;
  Oil.set(i.min * 60, sec, RUN.on);
  tank.classList.toggle('last', FX.live() && RUN.on && left <= 60 && left >= 0);
  $('#lt').textContent = left < 0 ? 'น้ำมันหมดถัง' : 'น้ำมันใกล้หมด';
  $('#pace').textContent = paceText();
}
setInterval(() => { if (RUN.on && TAB === 'run') paintClock(); }, 1000);

/* ตัวจับเวลาอิงนาฬิกาจริง สลับแท็บหรือรีเฟรชแล้วเวลาไม่หาย */
function saveRun() { store.set(RUN_KEY, RUN.id && M ? { mid: M.mid, id: RUN.id, sec: secNow(), on: RUN.on, ts: Date.now(), na: NA, naw: NAW } : null); }
function setClock(sec, on) { RUN.base = sec; RUN.on = on; RUN.t0 = Date.now(); saveRun(); }
function restoreRun() {
  RUN.id = ''; RUN.base = 0; RUN.on = false;
  const r = store.get(RUN_KEY), i = r && r.mid === M.mid && get(r.id);
  if (!i || i.st !== 'todo' || Date.now() - r.ts > 12 * 3600e3) return;
  RUN.id = i.id; NA = r.na || ''; NAW = r.naw || NAW;
  setClock(r.sec + (r.on ? Math.floor((Date.now() - r.ts) / 1000) : 0), r.on);
}

function addAct() {
  const i = get(RUN.id); let a = NA.trim(), w = NAW;
  if (!i || !a) return;
  a = a.replace(/@(\S+)/, (m, n) => { w = PEOPLE.find(p => p.startsWith(n)) || n; return ''; }).replace(/\s+/g, ' ').trim();
  if (!a) return;
  const x = { id: newId('A'), a, w };
  i.acts.push(x); NA = ''; saveRun();
  if (TASKS) TASKS = null;
  flush(); enqueue('closeItem', { meeting_id: M.mid, item_id: i.id, action: a, assignee: w, action_id: x.id });
}

function startMeeting() {
  if (FX.isBusy()) return;
  const n = seq().find(i => i.st === 'todo');
  if (!n) { TAB = M.items.length ? 'recap' : 'run'; return draw(); }
  const cur = get(RUN.id), first = M.items.every(i => i.st === 'todo') && !secNow();
  if (!cur || cur.st !== 'todo') { RUN.id = n.id; setClock(n.spent || 0, false); }
  const show = () => { TAB = 'run'; if (!RUN.on) setClock(secNow(), true); Oil.empty(); draw(); Oil.pour(); scrollTo(0, 0); };
  first ? FX.sweep('เริ่มประชุม ' + longDate(M.date), get(RUN.id).t, show) : show();
}

function finish(st) {
  const i = get(RUN.id);
  if (!i || FX.isBusy() || !LIVE) return;
  addAct();
  i.note = i.note.split('\n').filter(l => !TEAM.some(n => l.trim() === n + ':')).join('\n');   // ตัดชื่อที่กดไว้แต่ไม่ได้จด
  i.st = st; i.spent = secNow(); DREW = []; TASKS = null;
  flush();
  enqueue('closeItem', { meeting_id: M.mid, item_id: i.id, status: st, actual_sec: i.spent, note: i.note });
  if (st === 'done') { const b = $('.fin .amber').getBoundingClientRect(); FX.burst(b.x + b.width / 2, b.y, 46); }
  const S = seq(), k = S.indexOf(i), n = S.slice(k + 1).concat(S.slice(0, k)).find(x => x.st === 'todo');
  RUN.id = n ? n.id : ''; setClock(n ? n.spent : 0, false);
  if (n) FX.sweep('เรื่องถัดไป', n.t, () => { setClock(n.spent, true); Oil.empty(); draw(); Oil.pour(); scrollTo(0, 0); });
  else FX.sweep('ครบทุกเรื่องแล้ว', 'ขอบคุณทุกคน', () => { TAB = 'recap'; R = null; fullscreen(false); draw(); scrollTo(0, 0); }, FX.rain);
}

function fullscreen(on) {
  document.body.classList.toggle('full', on);
  try {
    if (on && !document.fullscreenElement) document.documentElement.requestFullscreen().catch(() => {});
    if (!on && document.fullscreenElement) document.exitFullscreen().catch(() => {});
  } catch (e) {}
}
document.addEventListener('fullscreenchange', () => {
  if (!document.fullscreenElement && document.body.classList.contains('full')) { document.body.classList.remove('full'); draw(); }
});

// สุ่มคนพูด ไม่ซ้ำคนเดิมจนกว่าจะครบทีม
function roll() {
  let left = TEAM.filter(n => !DREW.includes(n));
  if (!left.length) { DREW = []; left = TEAM; }
  const win = left[Math.random() * left.length | 0], d = $('#dlg');
  DREW.push(win);
  d.innerHTML = `<div class="spin"><p>ใครพูดก่อน</p><b>${esc(win)}</b><p>&nbsp;</p></div>`; d.showModal();
  const b = d.querySelector('b'); let k = 0;
  const land = () => {
    b.textContent = win; d.firstElementChild.classList.add('hit');
    d.querySelector('p:last-child').textContent = DREW.length < TEAM.length ? `เหลืออีก ${TEAM.length - DREW.length} คน` : 'ครบทุกคนแล้ว';
    FX.burst(innerWidth / 2, innerHeight / 2, 70);
    setTimeout(() => { if (d.open && d.querySelector('.spin')) { d.close(); act('nm', win); } }, 1500);
  };
  const step = () => { if (!d.open) return; b.textContent = TEAM[k % TEAM.length]; ++k < 22 ? setTimeout(step, 45 + k * k * .55) : land(); };
  FX.live() ? step() : land();
}

/* =====================================================================
   สรุป
   ===================================================================== */
const talked = D => seq(D).filter(i => i.st !== 'todo');
function byPerson(l) { const o = {}; l.forEach(i => i.acts.forEach(a => (o[a.w || NOBODY] = o[a.w || NOBODY] || []).push({ a: a.a, t: i.t }))); return Object.entries(o); }

function recapText(D) {
  const T = talked(D), N = seq(D).filter(i => i.st === 'todo'), P = byPerson(T);
  return `สรุปประชุมทีม DSR ${longDate(D.date)}\n` +
    (P.length ? '\nใครต้องทำอะไร\n' + P.map(([w, l]) => w + '\n' + l.map(x => '  • ' + x.a).join('\n')).join('\n') + '\n' : '') +
    '\nเรื่องที่คุย\n' + T.map((i, n) => `${n + 1}. ${i.t}${i.st === 'moved' ? ' (คุยต่อครั้งหน้า)' : ''}${i.note.trim() ? '\n   ' + i.note.trim().replace(/\n/g, '\n   ') : ''}`).join('\n') +
    (N.length ? '\n\nยังไม่ได้คุย\n' + N.map(i => '• ' + i.t).join('\n') : '') +
    (D.parks.length ? '\n\nพักไว้คุยทีหลัง\n' + D.parks.map(p => '• ' + p).join('\n') : '');
}

function historyView(D) {
  const L = (LIST || []).filter(m => m.talked > 0 && m.meeting_id !== M.mid), top = L.slice(0, 5), old = L.slice(5);
  const pill = (date, txt) => `<button class="pill" data-a="rec" data-v="${esc(date)}" aria-pressed="${D.date === date}">${txt}</button>`;
  return `<div class="sw">${pill(M.date, shortDate(M.date) + ' (ครั้งนี้)')}${top.map(m => pill(m.date, shortDate(m.date))).join('')}
    ${old.length ? `<select data-c="rec" aria-label="ครั้งก่อนหน้านี้"><option value="">ก่อนหน้านี้</option>${old.map(m => `<option value="${esc(m.date)}" ${D.date === m.date ? 'selected' : ''}>${longDate(m.date)}</option>`).join('')}</select>` : ''}</div>`;
}

function recapView() {
  const D = R || M, T = talked(D), P = byPerson(T), moved = T.filter(i => i.st === 'moved').length;
  if (!T.length) return `<div class="in rec"><div>${historyView(D)}<h1>ยังไม่ได้เริ่มประชุมนี้</h1><p>สรุปจะขึ้นเองเมื่อจบเรื่องแรก เลือกวันด้านบนเพื่อดูครั้งก่อน</p><button class="btn amber" data-a="start">เริ่มประชุม</button></div></div>`;
  const next = R ? '' : `<div class="next" style="margin-top:22px"><p><strong>นัดประชุมครั้งหน้าเลยไหม</strong>${carryText()}</p><button class="btn amber" data-a="when" data-v="next">เลือกวัน</button></div>`;
  const people = P.length ? `<div class="ppl">${P.map(([w, l]) => `<div><h3>${esc(w)}</h3>${l.map(x => `<p>${esc(x.a)}<small>${esc(x.t)}</small></p>`).join('')}</div>`).join('')}</div>` : '<p class="empty">ไม่มีงานที่ต้องทำต่อ</p>';
  const topics = T.map(i => `<div class="r"><div class="st ${i.st === 'moved' ? 'mv' : ''}">${i.st === 'moved' ? 'คุยต่อครั้งหน้า' : 'จบแล้ว'}<small>${Math.max(1, Math.round(i.spent / 60))} นาที</small></div>
      <div><h3>${esc(i.t)}</h3>${i.note.trim() ? `<p>${esc(i.note.trim())}</p>` : ''}${i.acts.map(a => `<p class="na1">${esc(a.w || NOBODY)}: ${esc(a.a)}</p>`).join('')}</div></div>`).join('');
  return `<div class="in rec"><div>${historyView(D)}
      <h1><span class="nw">${longDate(D.date)}</span> <span class="nw">จบ ${T.length - moved} เรื่อง</span> <span class="nw">ค้าง ${moved} เรื่อง</span></h1>
      ${next}<h2 class="sec" style="margin-top:28px">ใครต้องทำอะไร</h2>${people}
      <h2 class="sec" style="margin-bottom:12px">เรื่องที่คุย</h2>${topics}</div>
    <aside class="msg"><div class="bub">${esc(recapText(D))}</div><button class="btn amber" data-a="cp">คัดลอกส่งไลน์</button></aside></div>`;
}

function openRecap(date) {
  if (date === M.date) { R = null; return draw(); }
  toast('กำลังโหลดสรุป');
  callRead_('getMeeting', { date }).then(d => { R = d.meeting ? buildState(d) : null; draw(); scrollTo(0, 0); }, () => toast('โหลดสรุปไม่สำเร็จ ลองอีกครั้ง'));
}

/* =====================================================================
   เลือกวันประชุม
   ===================================================================== */
let DD = { mode: 'next', sel: '', busy: false, err: '' };
// ตรงกับที่ API ยกให้: เรื่องที่ยังไม่ได้คุยจะยกไปก็ต่อเมื่อถึงวันประชุมแล้ว
const carryN = () => M.items.filter(i => i.st === 'moved' || (i.st === 'todo' && daysTo(M.date) <= 0)).length;
const carryText = () => carryN() ? `จะยก ${carryN()} เรื่องที่ค้างไปให้ พร้อมโน้ตครั้งนี้` : 'ไม่มีเรื่องค้างที่ต้องยกไป';

function saturdays() {
  const d = toDate(DD.mode === 'next' && M.date > today() ? M.date : today()), o = [];
  if (DD.mode !== 'next') d.setDate(d.getDate() - 1);
  while (o.length < 6) { d.setDate(d.getDate() + 1); if (d.getDay() === 6) o.push(iso(d)); }
  return o;
}
function openDates(mode) {
  DD = { mode, sel: '', busy: false, err: '' };
  DD.sel = mode === 'move' ? M.date : saturdays().find(x => !HOL.includes(x)) || saturdays()[0];
  drawDates(); $('#dlg').showModal();
}
function drawDates() {
  const move = DD.mode === 'move', x = DD.sel;
  const note = move ? 'เรื่องในวาระอยู่ครบ เปลี่ยนแค่วันที่' : DD.mode === 'new' ? 'วาระแรกของระบบ' : daysTo(M.date) > 0 ? 'ประชุมรอบนี้ยังไม่ถึง เรื่องที่ยังไม่ได้คุยจะอยู่กับรอบนี้ก่อน' : carryText();
  $('#dlg').innerHTML = `<div class="dg"><h2>${move ? 'เลื่อนประชุมนี้ไปวันไหน' : 'ประชุมครั้งหน้าวันไหน'}</h2>
    <div class="sat">${saturdays().map(k => { const d = toDate(k), h = HOL.includes(k); return `<button class="${h ? 'hol' : ''}" data-a="pick" data-v="${k}" aria-pressed="${k === x}"><small>เสาร์</small><b>${d.getDate()}</b><small>${MON[d.getMonth()]}</small>${h ? '<small>บริษัทหยุด</small>' : ''}</button>`; }).join('')}</div>
    <label>หรือเลือกวันอื่น <input type="date" id="dpk" value="${x}"></label>
    <p>${note}</p>${DD.err ? `<p class="over" role="alert">${esc(DD.err)}</p>` : ''}
    <div class="mrow"><button class="btn line" data-a="cls">ยกเลิก</button><button class="btn amber" data-a="okd" ${DD.busy ? 'disabled' : ''}>${DD.busy ? 'กำลังบันทึก' : (move ? 'เลื่อนเป็น ' : 'สร้างวาระ ') + longDate(x)}</button></div></div>`;
}
function confirmDate() {
  const x = DD.sel, move = DD.mode === 'move';
  if (!x || DD.busy) return;
  if (move && x === M.date) return $('#dlg').close();
  DD.busy = true; DD.err = ''; drawDates();
  const openIt = title => callRead_('getMeeting', { date: x }).then(d => {
    if (!d.meeting) throw new Error('ยังไม่พบวาระวันที่เลือก ลองอีกครั้ง');
    $('#dlg').close();
    FX.sweep(title, longDate(x), () => { RUN.id = ''; if (!move) store.set(RUN_KEY, null); load(d); TAB = 'plan'; draw(); scrollTo(0, 0); });
  });
  const job = () => move ? call('rescheduleMeeting', { meeting_id: M.mid, new_date: x }) : call('createMeeting', { date: x, theme: '' });
  (M ? drained() : Promise.resolve()).then(job).then(() => openIt(move ? 'เลื่อนประชุมแล้ว' : 'นัดครั้งหน้าแล้ว'), err => {
    // สร้างไปแล้วแต่คำตอบหาย หรือมีวาระวันนั้นอยู่แล้ว → เปิดของที่มี
    if (!move && (err.badResponse || /มีอยู่แล้ว/.test(err.message))) return openIt('เปิดวาระที่มีอยู่แล้ว');
    throw err;
  }).catch(err => { DD.busy = false; DD.err = 'ไม่สำเร็จ: ' + (err.message || err); if ($('#dlg').open) drawDates(); else toast(DD.err); });
}

/* =====================================================================
   โหลดข้อมูล
   ===================================================================== */
function load(data) {
  M = buildState(data); LIVE = true; R = null; OPEN = ''; SCREEN = '';
  store.set(CACHE_KEY, { ts: Date.now(), data });
  restoreRun(); TASKS = null;
}
function loadTasks() {
  TASKS = null; loadTasks.busy = true;
  callRead_('listActions', {}).then(d => { TASKS = d; }, () => { TASKS = { failed: true, open: [], closed: [] }; }).then(() => { loadTasks.busy = false; softDraw(); });
}
function loadList() {
  LIST = [];
  callRead_('listMeetings', {}).then(d => { LIST = d.meetings || []; softDraw(); }, () => { LIST = null; });
}
// วาดใหม่จากข้อมูลเบื้องหลัง โดยไม่แย่งช่องที่กำลังพิมพ์อยู่
function softDraw() {
  const a = document.activeElement;
  if (TAB === 'run' || (a && $('#app').contains(a) && /INPUT|TEXTAREA|SELECT/.test(a.tagName) && a.type !== 'checkbox' && a.id !== 'nq')) return;
  const nq = a && a.id === 'nq' ? [a.selectionStart, a.selectionEnd] : null;
  draw();
  if (nq && $('#nq')) { $('#nq').focus(); $('#nq').setSelectionRange(nq[0], nq[1]); }
}

function logout() { try { localStorage.removeItem('nco_weekly_token'); } catch (e) {} LIVE = false; SCREEN = 'login'; draw(); const e = $('#lerr'); if (e) e.textContent = 'Passcode ไม่ถูกต้อง'; }
function login() { const v = $('#pc').value.trim(); if (v) { setToken(v); boot(); } }

function boot() {
  if (!getToken()) { SCREEN = 'login'; return draw(); }
  LIVE = false; SCREEN = 'load';
  const c = store.get(CACHE_KEY);
  if (c && c.data && c.data.meeting && Date.now() - c.ts < 7 * 864e5) { try { M = buildState(c.data); SCREEN = ''; restoreRun(); if (RUN.on) TAB = 'run'; } catch (e) { M = null; SCREEN = 'load'; } }
  draw(); saveStatus('กำลังอัปเดต');
  refresh().catch(err => {
    if (err.authFailed) return logout();
    if (!M) { SCREEN = 'error'; ERR = err.message; draw(); }
    saveStatus('ออฟไลน์ ดูได้อย่างเดียว กดเพื่อลองใหม่', true);
  });
}
let ERR = '';
// ส่งของที่ค้างในคิวให้หมดก่อน แล้วค่อยดึงข้อมูลสด ข้อมูลเก่าจะได้ไม่ทับของใหม่
function refresh() {
  return drained().then(() => callRead_('getUpcoming', { today: today() })).then(d => {
    if (!d.meeting) { LIVE = true; M = null; SCREEN = 'empty'; saveStatus(''); return draw(); }
    load(d); if (RUN.on) TAB = 'run'; saveStatus(''); draw();
  });
}
let hiddenAt = 0;
document.addEventListener('visibilitychange', () => {
  if (document.hidden) { hiddenAt = Date.now(); flush(); return; }
  const idle = LIVE && M && !RUN.on && !dirtyTimer && !Q.length && !$('#dlg').open && !/INPUT|TEXTAREA|SELECT/.test(document.activeElement.tagName);
  if (Date.now() - hiddenAt > 60000 && idle && M.date >= today()) refresh().catch(() => {});
});

/* =====================================================================
   วาดหน้าและรับคำสั่ง
   ===================================================================== */
const SCREENS = {
  load: () => '<div class="center"><p>กำลังโหลดวาระ</p></div>',
  login: () => '<div class="center"><h1>เข้าใช้งาน</h1><label for="pc">Passcode</label><input id="pc" type="password" autocomplete="current-password"><button class="btn amber" data-a="login">เข้าใช้งาน</button><p class="bad" id="lerr" role="alert"></p></div>',
  empty: () => '<div class="center"><h1>ยังไม่มีวาระประชุม</h1><p>เลือกวันประชุมก่อน แล้วค่อยใส่เรื่อง</p><button class="btn amber" data-a="when" data-v="new">เลือกวันประชุม</button></div>',
  error: () => `<div class="center"><h1>โหลดวาระไม่สำเร็จ</h1><p>${esc(ERR)}</p><button class="btn amber" data-a="retry">ลองใหม่</button></div>`
};
function draw() {
  $('#tabs').hidden = !!SCREEN;
  if (SCREEN) { $('#app').innerHTML = SCREENS[SCREEN](); return; }
  if (!M) return;
  $('#tabs').innerHTML = [['plan', 'เตรียม'], ['run', 'ประชุม'], ['recap', 'สรุป']].map(([k, n]) => `<button data-a="tab" data-v="${k}" ${TAB === k ? 'aria-current="page"' : ''}>${n}</button>`).join('');
  if (TAB === 'run' && !get(RUN.id)) { const n = seq().find(i => i.st === 'todo') || seq()[0]; RUN.id = n ? n.id : ''; RUN.base = n ? n.spent : 0; RUN.on = false; }
  $('#app').innerHTML = { plan: planView, run: runView, recap: recapView }[TAB]();
  if (!LIVE) $('#app').querySelectorAll('input,textarea,select').forEach(e => { e.disabled = true; });
  if (TAB === 'run' && $('#oil')) { Oil.mount($('#oil'), $('#lb'), $('#tank'), () => !FX.live()); paintClock(); }
  if (LIVE && TAB === 'plan' && !TASKS && !loadTasks.busy) loadTasks();
  if (LIVE && TAB === 'recap' && !LIST) loadList();
}
function paintVersion() {
  const el = $('#ver'), api = window.API_VERSION, bad = api && api !== APP_VERSION;
  el.textContent = 'v' + APP_VERSION + (bad ? ' API ' + (api === 'old' ? 'ตัวเก่า' : api) + ' ยังไม่ได้ deploy' : '');
  el.classList.toggle('warn', !!bad);
}

const endCaret = id => { const t = $(id); if (t) { t.focus(); if (t.setSelectionRange) t.setSelectionRange(t.value.length, t.value.length); } };
// คำสั่งที่คืน true วาดหน้าเองแล้วหรือไม่ต้องวาดใหม่
const VIEW = ['tab', 'open', 'ses', 'share', 'cp', 'rec', 'fx', 'full', 'cls', 'login', 'retry', 'pick'];
const A = {
  tab(v) { TAB = v; R = null; if (v !== 'run') fullscreen(false); scrollTo(0, 0); },
  open(v, id) { OPEN = OPEN === id ? '' : id; },
  ses(v) { SES = v; draw(); $('#nq').focus(); return true; },
  min(v, id) { const i = get(id); i.min = Math.max(5, i.min + +v); markDirty(); },
  mv(v, id) {
    const i = get(id), l = of(i.s), j = l[l.indexOf(i) + +v];
    if (!j) return;
    const a = M.items.indexOf(i), b = M.items.indexOf(j); M.items[a] = j; M.items[b] = i; markDirty();
  },
  sw(v, id) { const i = get(id); i.s = i.s === 'am' ? 'pm' : 'am'; markDirty(); },
  del(v, id) { const u = snap(), i = get(id); M.items = M.items.filter(x => x !== i); if (RUN.id === id) { RUN.id = ''; setClock(0, false); } markDirty(); toast('ลบ ' + i.t.slice(0, 28) + ' แล้ว', u); },
  reg(v) { const r = REG[v]; M.items.push(mkItem({ s: r[2], t: r[0], min: r[1] })); markDirty(); toast('เพิ่มในช่วง' + ses(r[2]).name + 'แล้ว'); },
  pull(v, id) {
    const u = snap(), p = M.loose.find(x => x.item_id === id);
    M.loose = M.loose.filter(x => x !== p);
    M.items.push(mkItem({ t: p.topic, own: p.owner, min: +p.planned_min || 15, carryFrom: id, prevNote: String(p.note || ''), n: 2 }));
    markDirty(); toast('ใส่วาระช่วงบ่ายแล้ว', u);
  },
  drop(v, id) {
    const p = M.loose.find(x => x.item_id === id);
    M.loose = M.loose.filter(x => x !== p);
    const t = setTimeout(() => enqueue('closeItem', { meeting_id: p.meeting_id, item_id: id, status: 'done' }), 6000);
    toast('ปิดเรื่องแล้ว', () => { clearTimeout(t); M.loose.push(p); });
  },
  task(v, id) {
    const u = snap(), a = TASKS.open.find(x => x.action_id === id);
    M.items.push(mkItem({ t: '[ติดตาม] ' + a.action + (a.assignee ? ' (' + a.assignee + ')' : ''), min: 5, carryFrom: id }));
    markDirty(); toast('ใส่วาระช่วงบ่ายแล้ว', u);
  },
  reopen(v, id) { const a = TASKS.closed.find(x => x.action_id === id); TASKS.closed = TASKS.closed.filter(x => x !== a); TASKS.open.push(a); enqueue('reopenAction', { action_id: id }); },
  tasks() { loadTasks(); },
  share() { copy(agendaText()); return true; },
  start() { startMeeting(); return true; },
  tog() { setClock(secNow(), !RUN.on); },
  bump() { get(RUN.id).min += 5; markDirty(); draw(); Oil.pour(); return true; },
  full() { fullscreen(!document.body.classList.contains('full')); },
  fx() { FX.toggle(); },
  nm(v) { const i = get(RUN.id); i.note = (i.note.trimEnd() ? i.note.trimEnd() + '\n' : '') + v + ': '; markDirty(); draw(); endCaret('#nt'); return true; },
  dice() { roll(); return true; },
  na() { addAct(); draw(); endCaret('#na'); return true; },
  xa(v, id) { const i = get(RUN.id); i.acts = i.acts.filter(a => a.id !== id); TASKS = null; enqueue('deleteAction', { action_id: id }); },
  jump(v, id) { const c = get(RUN.id); addAct(); if (c && c.id !== id) { c.spent = secNow(); RUN.id = id; setClock(get(id).spent, RUN.on); markDirty(); } scrollTo(0, 0); },
  park() { const t = $('#ins').value.trim(); if (!t) { $('#ins').focus(); return true; } M.parks.push(t); enqueue('addParking', { meeting_id: M.mid, text: t, park_id: newId('P') }); toast('พักไว้แล้ว'); },
  fin(v) { finish(v); return true; },
  rec(v) { openRecap(v); return true; },
  cp() { copy(recapText(R || M)); return true; },
  when(v) { openDates(v); return true; },
  pick(v) { DD.sel = v; drawDates(); return true; },
  okd() { confirmDate(); return true; },
  cls() { $('#dlg').close(); return true; },
  login() { login(); return true; },
  retry() { if (LIVE) pump(); else boot(); return true; }
};
function act(name, v, id) {
  if (!LIVE && !VIEW.includes(name)) return toast('รอข้อมูลล่าสุดสักครู่');
  if (A[name](v, id) !== true) draw();
}
document.addEventListener('click', e => { const b = e.target.closest('[data-a]'); if (b) act(b.dataset.a, b.dataset.v, b.dataset.id); });

document.addEventListener('input', e => {
  const t = e.target, v = t.value;
  if (t.id === 'nq') { DRAFT = v; $('#hint').innerHTML = hintView(); }
  else if (t.id === 'na') { NA = v; saveRun(); }
  else if (t.id === 'naw') { NAW = v; saveRun(); }
  else if (t.dataset.f && get(t.dataset.id)) { get(t.dataset.id)[t.dataset.f] = v; markDirty(); }
});
document.addEventListener('change', e => {
  const t = e.target, id = t.dataset.id;
  if (t.id === 'dpk') { if (t.value) { DD.sel = t.value; drawDates(); } return; }
  if (t.dataset.c === 'rec') { if (t.value) openRecap(t.value); return; }
  if (t.dataset.c) {   // ติ๊กงานเสร็จ
    if (!LIVE) return;
    const items = snap(), old = TASKS, a = TASKS && TASKS.open.find(x => x.action_id === id);
    M.items.forEach(i => { i.prevActs = i.prevActs.filter(x => x.id !== id); });
    if (a) TASKS = { open: TASKS.open.filter(x => x !== a), closed: [a].concat(TASKS.closed) };
    enqueue('closeAction', { action_id: id });
    toast('งานนี้เสร็จแล้ว', () => { items(); TASKS = old; enqueue('reopenAction', { action_id: id }); });
    return draw();
  }
  if (t.dataset.f && TAB === 'plan') setTimeout(() => { if (!$('.more') || !$('.more').contains(document.activeElement)) draw(); });
});
document.addEventListener('keydown', e => {
  if (e.isComposing || $('#dlg').open) return;
  const t = e.target;
  if (e.key === 'Enter' && (e.ctrlKey || e.metaKey) && TAB === 'run') { e.preventDefault(); return finish('done'); }
  if (e.key === 'Escape' && document.body.classList.contains('full')) { fullscreen(false); return draw(); }
  if (e.key !== 'Enter' || (!LIVE && t.id !== 'pc')) return;
  if (t.id === 'pc') login();
  if (t.id === 'nq' && addLines(t.value).length) { DRAFT = ''; draw(); $('#nq').focus(); toast('เพิ่มแล้ว'); }
  if (t.id === 'na') act('na');
  if (t.dataset.f === 't') { t.blur(); draw(); }
  if (t.id === 'ins' && t.value.trim()) {
    const p = parse(t.value), c = get(RUN.id);
    if (!p.t) return;
    M.items.splice(M.items.indexOf(c) + 1, 0, mkItem({ t: p.t, own: p.own, min: p.min, s: c.s }));
    markDirty(); draw(); toast('แทรกเป็นเรื่องถัดไปแล้ว');
  }
});
document.addEventListener('paste', e => {
  if (e.target.id !== 'nq' || !LIVE) return;
  const x = e.clipboardData.getData('text');
  if (!/\n/.test(x.trim())) return;
  e.preventDefault();
  const u = snap(), r = addLines(x); draw(); toast('เพิ่ม ' + r.length + ' เรื่องแล้ว', u);
});

/* ลากสลับลำดับ */
let dragId = '';
const clearTgt = () => document.querySelectorAll('.tgt').forEach(x => x.classList.remove('tgt'));
document.addEventListener('dragstart', e => {
  const l = e.target.closest && e.target.closest('.it');
  if (!l || !LIVE || l.querySelector('.more')) { if (l) e.preventDefault(); return; }
  dragId = l.dataset.id; l.classList.add('drag'); e.dataTransfer.setData('text/plain', dragId); e.dataTransfer.effectAllowed = 'move';
});
document.addEventListener('dragover', e => {
  const l = e.target.closest && e.target.closest('.list');
  if (!dragId || !l) return;
  e.preventDefault(); clearTgt(); const it = e.target.closest('.it'); if (it) it.classList.add('tgt');
});
document.addEventListener('drop', e => {
  const l = e.target.closest && e.target.closest('.list');
  if (!dragId || !l) return;
  e.preventDefault();
  const i = get(dragId), it = e.target.closest('.it'), to = it && get(it.dataset.id);
  if (to === i) return;
  M.items.splice(M.items.indexOf(i), 1); i.s = l.dataset.s;
  if (to) M.items.splice(M.items.indexOf(to), 0, i); else M.items.push(i);
  markDirty();
});
document.addEventListener('dragend', () => { if (dragId) { dragId = ''; draw(); } });

paintVersion();
boot();
