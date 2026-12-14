/* CIC 智慧電表管理系統 — 提案 Demo（資料存在瀏覽器 localStorage，可重置） */
(function () {
'use strict';
const KEY = 'cic-meter-demo-v4';
const LOGO = 'cic-logo.png';
const RATE = 1 / 200;            // Demo：公共電表每秒 0.005 度（加速模擬）
const MIN_START = 50;            // 餘額需達 NT$50 才能啟用
const MAX_BAL = 10000;           // 帳戶餘額上限
const LOCK_MS = 5 * 60 * 1000;   // 錯 5 次鎖 5 分鐘
const app = document.getElementById('app');

/* ---------- helpers ---------- */
const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const money = (n) => 'NT$ ' + Math.round(n).toLocaleString('en-US');
const p2 = (n) => String(n).padStart(2, '0');
const fdt = (t) => { const d = new Date(t); return `${p2(d.getMonth() + 1)}/${p2(d.getDate())} ${p2(d.getHours())}:${p2(d.getMinutes())}`; };
const fdate = (t) => { const d = new Date(t); return `${d.getFullYear()}/${p2(d.getMonth() + 1)}/${p2(d.getDate())}`; };
const fhm = (t) => { const d = new Date(t); return `${p2(d.getHours())}:${p2(d.getMinutes())}`; };
const dur = (ms) => { const s = Math.max(0, Math.floor(ms / 1000)); return `${p2(Math.floor(s / 3600))}:${p2(Math.floor(s % 3600 / 60))}:${p2(s % 60)}`; };
const pf = (n) => Number(n).toFixed(1);
const kwh1 = (k) => (Math.round(k * 100) / 100).toFixed(2);
const startOfDay = (t) => { const d = new Date(t); d.setHours(0, 0, 0, 0); return d.getTime(); };
const uid = (p) => p + Math.random().toString(36).slice(2, 8).toUpperCase();
const H = 3600 * 1000, DAY = 24 * H;

/* ---------- state ---------- */
let S;
function rng(seed) { return () => { seed |= 0; seed = seed + 0x6D2B79F5 | 0; let t = Math.imul(seed ^ seed >>> 15, 1 | seed); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }
function seed() {
  const now = Date.now(), today = startOfDay(now), R = rng(20261211);
  const s = { v: 1, auth: { role: null, imp: false }, ui: { site: 'all' } };
  s.landlords = [
    { id: 'L1', name: '吳先生', phone: '0922-118-306', email: 'landlord.wu@example.com', status: '啟用', joined: '2026/03/02', perms: { meters: true, price: true, cash: true } },
    { id: 'L2', name: '陳小姐', phone: '0936-552-701', line: 'meiling0936', email: 'meiling@example.com', status: '啟用', joined: '2025/11/18', fixed: { sites: 3, meters: 52, tenants: 44, topup: 71200 } },
    { id: 'L3', name: '安居物業管理', phone: '02-2711-0835', email: 'service@anju.example.com', status: '啟用', joined: '2026/01/09', fixed: { sites: 1, meters: 22, tenants: 19, topup: 32500 } },
    { id: 'L4', name: '周先生', phone: '', line: 'chou.rent', email: 'chou@example.com', status: '建置中', joined: '2026/12/01', fixed: { sites: 1, meters: 4, tenants: 0, topup: 0 } }];
  s.sites = [
    { id: 'S1', landlord: 'L1', name: '中山南京套房', addr: '台北市中山區南京東路三段', roomPrice: 5.5, pubPrice: 6.0, limit: 120, rooms: ['101', '108', '201', '203', '205', '301', '312'], status: '營運中' },
    { id: 'S2', landlord: 'L1', name: '板橋文化學舍', addr: '新北市板橋區文化路', roomPrice: 5.0, pubPrice: 5.5, limit: 90, rooms: ['310', '402', '410'], status: '營運中' }];
  s.otherSites = [
    { name: '信義松仁套房', landlord: '陳小姐', area: '台北市信義區', rooms: 18, rm: 18, pm: 2, tenants: 17, topup: 27400, status: '營運中' },
    { name: '大安和平學舍', landlord: '陳小姐', area: '台北市大安區', rooms: 16, rm: 16, pm: 2, tenants: 15, topup: 24600, status: '營運中' },
    { name: '永和中正套房', landlord: '陳小姐', area: '新北市永和區', rooms: 12, rm: 12, pm: 2, tenants: 12, topup: 19200, status: '營運中' },
    { name: '內湖瑞光員工宿舍', landlord: '安居物業管理', area: '台北市內湖區', rooms: 20, rm: 20, pm: 2, tenants: 19, topup: 32500, status: '營運中' },
    { name: '新莊幸福套房', landlord: '周先生', area: '新北市新莊區', rooms: 4, rm: 4, pm: 0, tenants: 0, topup: 0, status: '建置中' }];
  s.meters = [];
  const room = (siteId, r, online = true) => s.meters.push({ id: 'M' + r, siteId, type: 'room', name: r + ' 房間', room: r, serial: 'CIC-1P-00' + r, online, lastSettle: online ? today : today - DAY, rate: 0.25 + R() * 0.3 });
  ['101', '108', '201', '203', '205', '301', '312'].forEach((r) => room('S1', r));
  room('S2', '310', false); room('S2', '402'); room('S2', '410');
  const pub = (id, siteId, name, online = true, extra = {}) => s.meters.push(Object.assign({ id, siteId, type: 'public', name, serial: 'CIC-1P-' + id, online, fails: 0, lockedUntil: 0 }, extra));
  pub('P0001', 'S1', '1F 洗衣間 A'); pub('P0002', 'S1', '1F 洗衣間 B'); pub('P0005', 'S1', '3F 公共烘衣機', false); pub('P0101', 'S2', 'B1 洗衣機', true, { lockedUntil: now + LOCK_MS });
  const T = (id, name, siteId, r, bal, pin, phone, extra = {}) => Object.assign({ id, name, siteId, room: r, balance: bal, pin, phone, email: id.toLowerCase() + '@example.com', status: '入住', moveIn: today - Math.floor(30 + R() * 300) * DAY, notify: { low: [true, true], cut: [true, true], topup: [true, false], pin: [true, true], out: [true, false] }, line: false }, extra);
  s.tenants = [
    T('T1', '林小姐', 'S1', '203', 2154, '0203', '0933-210-456', { email: 'jiaying@example.com' }),
    T('T2', '王先生', 'S1', '101', 1286, '0101', '0912-345-678'),
    T('T3', '李先生', 'S1', '108', 412, '0108', '0955-008-127'),
    T('T4', '許小姐', 'S1', '205', 0, '0205', '0921-774-300'),
    T('T5', '陳先生', 'S1', '312', 64, '0312', '0910-336-882'),
    T('T6', '張先生', 'S1', '201', 890, '0201', '0928-660-214'),
    T('T7', '鄭先生', 'S2', '310', 735, '0310', '0988-562-019'),
    T('T8', '黃小姐', 'S2', '402', 0, '', '0937-120-554', { status: '已退租', moveOut: today - 20 * DAY })];
  /* history: settlements back 7 days, computed backwards from current balance */
  s.settles = []; s.topups = []; s.audit = [];
  s.tenants.filter((t) => t.status === '入住').forEach((t) => {
    let bal = t.balance; const site = s.sites.find((x) => x.id === t.siteId);
    const m = s.meters.find((x) => x.type === 'room' && x.siteId === t.siteId && x.room === t.room);
    for (let d = 1; d <= 7; d++) {
      const end = today - (d - 1) * DAY, kwh = Math.round((4 + R() * 6) * 10) / 10, fee = Math.round(kwh * site.roomPrice);
      if (d === 3 && t.id !== 'T4') { // a topup in between
        const amt = [500, 1000, 300, 2000][Math.floor(R() * 4)];
        s.topups.push({ id: uid('CC'), t: end - DAY + 15 * H, tenantId: t.id, method: '信用卡', amount: amt, status: '成功', after: bal });
        bal -= amt;
      }
      s.settles.push({ id: uid('ST'), t: end, meterId: m.id, tenantId: t.id, start: end - DAY, end, kwh, price: site.roomPrice, fee, after: bal, kind: 'room', note: '' });
      bal += fee;
      if (d === 2 && (t.id === 'T1' || t.id === 'T6')) {
        const pm = s.meters.find((x) => x.id === (t.id === 'T1' ? 'P0002' : 'P0001'));
        const st = end - DAY + 20 * H, k = Math.round((1 + R() * 2) * 10) / 10, f = Math.round(k * site.pubPrice);
        s.settles.push({ id: uid('ST'), t: st + 55 * 60000, meterId: pm.id, tenantId: t.id, start: st, end: st + 55 * 60000, kwh: k, price: site.pubPrice, fee: f, after: bal, kind: 'public', note: '' });
        bal += f;
      }
    }
  });
  s.topups.push({ id: uid('CA'), t: today + 10 * H, tenantId: 'T3', method: '現金（管理員入帳）', amount: 300, status: '成功', note: '租客本人交付現金', after: 412 });
  s.topups.push({ id: uid('CC'), t: today + 11 * H, tenantId: 'T4', method: '信用卡', amount: 500, status: '失敗', after: 0 });
  s.sessions = [{ meterId: 'P0001', tenantId: 'T6', start: now - 9 * 60000 }];
  s.audit = [
    { t: now - 2 * 60000, actor: '系統', cat: '供電控制', target: 'B1 洗衣機', text: '密碼連續錯誤 5 次，鎖定 5 分鐘' },
    { t: today + 10 * H, actor: '吳先生', cat: '金額異動', target: '108 李先生', text: '現金入帳 +NT$ 300・租客本人交付現金' },
    { t: today - 1 * 86400000 + 9 * H, actor: '吳先生', cat: '密碼', target: '312 陳先生', text: '修改公共電表用電密碼，已 Email 通知租客' },
    { t: today - 1 * 86400000 + 14 * H, actor: '系統', cat: '供電控制', target: '1F 洗衣間 A', text: '密碼連續錯誤 5 次，鎖定 5 分鐘' },
    { t: today - 1 * 86400000 + 14 * H + 120000, actor: '吳先生', cat: '供電控制', target: '1F 洗衣間 A', text: '管理者立即解鎖' },
    { t: today - 2 * 86400000 + 11 * H, actor: '吳先生', cat: '金額異動', target: '205 許小姐', text: '現金入帳 +NT$ 500・租客本人交付現金' },
    { t: today - 2 * 86400000 + 11 * H + 60000, actor: '吳先生', cat: '金額異動', target: '205 許小姐', text: '更正扣回 −NT$ 200・入帳金額打錯' },
    { t: today - 3 * 86400000 + 16 * H, actor: '平台管理員', cat: '租客與房間', target: '板橋文化學舍', text: '新增電表 410 房間（CIC-1P-00410）' },
    { t: today - 4 * 86400000 + 10 * H, actor: '吳先生', cat: '租客與房間', target: '310 鄭先生', text: '新增租客，入住 310 房' },
    { t: today - 5 * 86400000 + 20 * H, actor: '系統', cat: '供電控制', target: '201 張先生', text: '公共電表單次使用達 120 分鐘上限，自動斷電並結算' },
    { t: today - 6 * 86400000 + 9 * H, actor: '吳先生', cat: '金額異動', target: '中山南京套房', text: '房間電價由 5.3 調整為 5.5 元／度' },
    { t: today - 8 * 86400000 + 15 * H, actor: '系統', cat: '供電控制', target: '205 房間', text: '餘額不足，自動斷電' },
    { t: today - 8 * 86400000 + 18 * H, actor: '系統', cat: '供電控制', target: '205 房間', text: '租客儲值後自動恢復供電' },
    { t: today - 10 * 86400000 + 13 * H, actor: '平台管理員', cat: '金額異動', target: '吳先生', text: '登記 2026/11 撥款 NT$ 39,860・2026/12/04' },
    { t: today - 20 * 86400000 + 10 * H, actor: '吳先生', cat: '租客與房間', target: '402 黃小姐', text: '辦理退租，餘額已退還，用電密碼失效' },
    { t: today, actor: '系統', cat: '供電控制', target: '205 房間', text: '結算後餘額 NT$ 0，自動斷電' },
    { t: today - 1 * H, actor: '系統', cat: '供電控制', target: '310 房間', text: '電表離線，恢復連線後將自動補結算' }];
  s.payoutHist = [{ m: '2026/11', top: 44120, used: 39860, paid: '2026/12/04' }, { m: '2026/10', top: 41300, used: 36710, paid: '2026/11/06' }, { m: '2026/09', top: 46850, used: 44020, paid: '2026/10/07' }];
  return s;
}
function load() { try { S = JSON.parse(localStorage.getItem(KEY)); } catch (e) { S = null; } if (!S || S.v !== 1) { S = seed(); save(); } }
function save() { try { localStorage.setItem(KEY, JSON.stringify(S)); } catch (e) { /* storage unavailable: keep in memory */ } }
function resetDemo() { S = seed(); save(); toast('Demo 資料已重置'); go('#/login'); }

/* ---------- lookups ---------- */
const site = (id) => S.sites.find((x) => x.id === id);
const meter = (id) => S.meters.find((x) => x.id === id);
const tenant = (id) => S.tenants.find((x) => x.id === id);
const myLandlord = () => S.landlords[0];
const payoutOf = (l) => Object.assign({ code: '004', bank: '台灣銀行', branch: '中山分行', holder: l.name, last4: '3306' }, l.payout || {});
const bankOf = (po) => `(${po.code || '—'}) ${po.bank} ${po.branch}`;
const PAY_SEED = { L2: [{ m: '2026/11', top: 68400, used: 61230, paid: '' }, { m: '2026/10', top: 70100, used: 63880, paid: '2026/11/06' }, { m: '2026/09', top: 66900, used: 60450, paid: '2026/10/07' }], L3: [{ m: '2026/11', top: 31800, used: 28940, paid: '2026/12/04' }, { m: '2026/10', top: 30500, used: 27610, paid: '2026/11/06' }, { m: '2026/09', top: 29900, used: 27020, paid: '2026/10/07' }] };
const payHistOf = (l) => { if (l.id === 'L1') return S.payoutHist; if (!l.payHist) l.payHist = JSON.parse(JSON.stringify(PAY_SEED[l.id] || [])); return l.payHist; };
const curYM = () => { const d = new Date(); return `${d.getFullYear()}/${p2(d.getMonth() + 1)}`; };
const curUsedOf = (l) => l.id === 'L1' ? S.settles.filter((x) => x.t >= monthStart()).reduce((a, b) => a + b.fee, 0) : ({ L2: 63480, L3: 29870 })[l.id] || 0;
const L_SITES = { L2: [['信義松仁套房', 17], ['大安和平學舍', 15], ['永和中正套房', 12]], L3: [['安居民生館', 19]] };
function payBreakdown(l, m) {
  const total = m === curYM() ? curUsedOf(l) : ((payHistOf(l).find((x) => x.m === m) || {}).used || 0);
  if (l.id === 'L1' && m === curYM()) {
    const by = {}; S.settles.filter((x) => x.t >= monthStart()).forEach((x) => { const t = tenant(x.tenantId); const k = x.tenantId; by[k] = by[k] || { site: site(t.siteId).name, room: t.room, name: t.name, rf: 0, pf: 0 }; by[k][x.kind === 'room' ? 'rf' : 'pf'] += x.fee; });
    return { total, rows: Object.values(by).sort((a, b) => a.site.localeCompare(b.site) || a.room.localeCompare(b.room)) };
  }
  const R = rng([...(l.id + m)].reduce((a, c) => a * 31 + c.charCodeAt(0), 7));
  const SN = ['王', '李', '張', '劉', '陳', '楊', '黃', '趙', '吳', '周', '徐', '孫', '馬', '朱', '胡', '郭', '何', '林', '高', '羅', '鄭', '謝', '許', '曾'];
  let people = [];
  if (l.id === 'L1') people = S.tenants.filter((t) => t.id !== 'T8' || m < '2026/12').map((t) => ({ site: site(t.siteId).name, room: t.room, name: t.name }));
  else (L_SITES[l.id] || []).forEach(([sn, n]) => { for (let i = 0; i < n; i++) { const fl = 2 + Math.floor(i / 6); people.push({ site: sn, room: `${fl}${p2(1 + (i % 6))}`, name: SN[Math.floor(R() * SN.length)] + (R() < 0.5 ? '先生' : '小姐') }); } });
  people.sort((a, b) => a.site.localeCompare(b.site) || a.room.localeCompare(b.room));
  if (!people.length || !total) return { total, rows: [] };
  const w = people.map(() => 0.5 + R()); const sw = w.reduce((a, b) => a + b, 0);
  let left = total; const rows = people.map((p, i) => { const amt = i === people.length - 1 ? left : Math.round(total * w[i] / sw); left -= amt; const pf = R() < 0.6 ? Math.round(amt * (0.08 + R() * 0.12)) : 0; return Object.assign({}, p, { rf: amt - pf, pf }); });
  return { total, rows };
}
const lineOf = (l) => l.line !== undefined ? l.line : ({ L2: 'meiling0936', L4: 'chou.rent' })[l.id] || '';
const phoneOf = (l) => l.id === 'L4' && l.line === undefined ? '' : (l.phone || '');
const contactOf = (l) => phoneOf(l) || (lineOf(l) ? `LINE：${lineOf(l)}` : '—');
const joinedOf = (l) => l.joined || ({ L1: '2026/03/02', L2: '2025/11/18', L3: '2026/01/09', L4: '2026/12/01' })[l.id] || '—';
const mySites = () => S.sites.filter((x) => x.landlord === 'L1');
const inScope = (siteId) => S.ui.site === 'all' || S.ui.site === siteId;
const priceOf = (m) => m.price != null ? m.price : (m.type === 'room' ? site(m.siteId).roomPrice : site(m.siteId).pubPrice);
const occupant = (siteId, room) => S.tenants.find((t) => t.status === '入住' && t.siteId === siteId && t.room === room);
const roomMeter = (t) => S.meters.find((m) => m.type === 'room' && m.siteId === t.siteId && m.room === t.room);
const sessionOf = (meterId) => S.sessions.find((x) => x.meterId === meterId);
const sessionOfTenant = (tid) => S.sessions.find((x) => x.tenantId === tid);
const sessKwh = (ss) => (Date.now() - ss.start) / 1000 * RATE;
const todayKwh = (m) => m.online ? Math.max(0, (Date.now() - m.lastSettle) / H * m.rate) : 0;
const isLocked = (m) => m.lockedUntil && m.lockedUntil > Date.now();
function audit(actor, cat, target, text) { S.audit.unshift({ t: Date.now(), actor, cat, target, text }); }
const actorName = () => S.auth.role === 'platform' ? '平台管理員' : myLandlord().name;

function meterStatus(m) {
  if (!m.online) return ['離線', 'c-amber'];
  if (m.type === 'room') { const t = occupant(m.siteId, m.room); if (!t) return ['空房', 'c-gray']; return t.balance > 0 ? ['供電中', 'c-green'] : ['餘額不足斷電', 'c-red']; }
  if (isLocked(m)) return ['鎖定至 ' + fhm(m.lockedUntil), 'c-red'];
  const ss = sessionOf(m.id); if (ss) return ['使用中・' + tenant(ss.tenantId).room, 'c-blue'];
  return ['可使用', 'c-green'];
}
function tenantStatus(t) {
  if (t.status !== '入住') return ['已退租', 'c-gray'];
  if (t.balance <= 0) return ['餘額不足斷電', 'c-red'];
  if (t.balance < 100) return ['餘額偏低', 'c-amber'];
  return ['正常', 'c-green'];
}
const chip = (a) => `<span class="chip ${a[1]}">${esc(a[0])}</span>`;

/* ---------- money actions ---------- */
function settlePublic(ss, note) {
  const m = meter(ss.meterId), t = tenant(ss.tenantId), pr = priceOf(m);
  // 實際電表會在餘額用完或達單次上限時斷電，所以度數不會超過這兩個上限（避免頁面長時間關閉後重開時算出巨額負數）
  const capKwh = Math.min(site(m.siteId).limit ? site(m.siteId).limit * 60 * RATE : Infinity, Math.max(0, t.balance) / pr);
  const k = Math.round(Math.min(sessKwh(ss), capKwh) * 100) / 100, fee = Math.min(Math.round(k * pr), Math.max(0, t.balance));
  t.balance -= fee;
  const rec = { id: uid('ST'), t: Date.now(), meterId: m.id, tenantId: t.id, start: ss.start, end: Date.now(), kwh: k, price: pr, fee, after: t.balance, kind: 'public', note: note || '' };
  S.settles.unshift(rec); S.sessions = S.sessions.filter((x) => x !== ss);
  if (note) audit('系統', '供電控制', m.name, note + `，結算 ${kwh1(k)} 度 −${money(fee)}`);
  return rec;
}
function settleRoom(m, note) {
  const t = occupant(m.siteId, m.room); const k = Math.round(todayKwh(m) * 10) / 10; const start = m.lastSettle; m.lastSettle = Date.now();
  if (!t || k <= 0) return null;
  const pr = priceOf(m), fee = Math.round(k * pr); const wasOn = t.balance > 0; t.balance -= fee;
  const rec = { id: uid('ST'), t: Date.now(), meterId: m.id, tenantId: t.id, start, end: Date.now(), kwh: k, price: pr, fee, after: t.balance, kind: 'room', note: note || '' };
  S.settles.unshift(rec);
  if (wasOn && t.balance <= 0) audit('系統', '供電控制', m.name, `結算後餘額 ${money(t.balance)}，自動斷電`);
  return rec;
}
function addTopup(t, amount, method, note, actor) {
  const wasOff = t.balance <= 0; t.balance += amount;
  const rec = { id: uid(method === '信用卡' ? 'CC' : 'CA'), t: Date.now(), tenantId: t.id, method, amount, status: '成功', note: note || '', after: t.balance };
  S.topups.unshift(rec);
  if (wasOff && t.balance > 0) audit('系統', '供電控制', t.room + ' 房間', '儲值後餘額回正，自動恢復供電');
  if (actor) audit(actor, '金額異動', `${t.room} ${t.name}`, `${method} ${amount >= 0 ? '+' : '−'}${money(Math.abs(amount))}${note ? '・' + note : ''}`);
  return rec;
}

/* ---------- ui primitives ---------- */
let toastTimer;
function toast(msg) { let el = document.querySelector('.toast'); if (!el) { el = document.createElement('div'); el.className = 'toast'; document.body.appendChild(el); } el.textContent = msg; el.style.display = 'block'; clearTimeout(toastTimer); toastTimer = setTimeout(() => { el.style.display = 'none'; }, 2600); }
const fOpen = {};
function decorateFilters(root) { root.querySelectorAll('.filters,.tb-f').forEach((f, i) => { const key = location.hash.split('/').slice(0, 3).join('/') + i; const n = [...f.querySelectorAll('select')].filter((x) => x.value !== (x.dataset.d || (x.options[0] && x.options[0].value))).length + [...f.querySelectorAll('input[data-input],input.f-q')].filter((x) => x.value).length + (f.querySelector('input[type=date]') ? 0 : 0); const b = document.createElement('button'); b.type = 'button'; b.className = 'f-toggle'; b.dataset.act = 'fToggle'; b.dataset.key = key; b.innerHTML = `${ic('filter', 16)}篩選${n ? `<span class="f-n">${n}</span>` : ''}<span class="f-chev">${ic('down', 16)}</span>`; f.prepend(b); f.classList.toggle('f-open', !!fOpen[key]); }); }
function labelTables(root) { root.querySelectorAll('table.t').forEach((tb) => { const ths = [...tb.querySelectorAll('thead th')]; const hs = ths.map((th) => th.querySelector('.sr') ? '' : th.textContent.trim()); tb.querySelectorAll('tbody tr').forEach((tr) => [...tr.children].forEach((td, i) => { td.dataset.label = td.colSpan > 1 ? '' : (hs[i] || ''); if (!td.textContent.trim() && !td.querySelector('img,svg,button,input')) td.classList.add('emp'); const th = ths[i]; if (th && th.dataset.mh) td.classList.add('m-hide'); if (th && th.dataset.mt) td.classList.add('m-top'); })); }); }
function modal(html, cls = '') { closeModal(); const m = document.createElement('div'); m.className = 'mask'; m.innerHTML = `<div class="modal ${cls}" role="dialog">${html}</div>`; m.addEventListener('click', (e) => { if (e.target === m) closeModal(); }); document.body.appendChild(m); labelTables(m); const f = m.querySelector('input,select'); if (f) f.focus(); }
function closeModal() { document.querySelectorAll('.mask').forEach((x) => x.remove()); }
const go = (h) => { if (location.hash === h) render(); else location.hash = h; };

const I = {
  grid: '<rect x="3" y="3" width="7" height="7" rx="1.5"/><rect x="14" y="3" width="7" height="7" rx="1.5"/><rect x="3" y="14" width="7" height="7" rx="1.5"/><rect x="14" y="14" width="7" height="7" rx="1.5"/>',
  home: '<path d="M3 21V8l9-5 9 5v13"/><path d="M9 21v-7h6v7"/>',
  bolt: '<path d="M13 2 4 14h7l-1 8 9-12h-7z"/>',
  user: '<circle cx="12" cy="8" r="4"/><path d="M4 21c0-4 4-6 8-6s8 2 8 6"/>',
  users: '<circle cx="9" cy="8" r="4"/><path d="M2 21c0-4 3-6 7-6s7 2 7 6"/><path d="M16 4a4 4 0 0 1 0 8M22 21c0-3-2-5-4-5.5"/>',
  doc: '<path d="M6 3h12v18l-3-2-3 2-3-2-3 2z"/><path d="M9 8h6M9 12h6"/>',
  cash: '<rect x="2" y="6" width="20" height="13" rx="2"/><circle cx="12" cy="12.5" r="2.5"/>',
  clock: '<path d="M12 8v4l3 2"/><circle cx="12" cy="12" r="9"/>',
  card: '<rect x="2" y="5" width="20" height="14" rx="2"/><path d="M2 10h20"/>',
  pulse: '<path d="M3 12h4l3-8 4 16 3-8h4"/>',
  out: '<path d="M15 3h4a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2h-4"/><path d="m10 17 5-5-5-5"/><path d="M15 12H3"/>',
  qr: '<rect x="3" y="3" width="7" height="7" rx="1"/><rect x="14" y="3" width="7" height="7" rx="1"/><rect x="3" y="14" width="7" height="7" rx="1"/><path d="M14 14h3v3h-3zM18 18h3v3h-3z"/>',
  back: '<path d="m15 18-6-6 6-6"/>',
  down: '<path d="m6 9 6 6 6-6"/>',
  next: '<path d="m9 18 6-6-6-6"/>',
  filter: '<path d="M4 5h16"/><path d="M7 12h10"/><path d="M10 19h4"/>',
  download: '<path d="M12 4v11"/><path d="m7 10 5 5 5-5"/><path d="M5 20h14"/>',
  swap: '<path d="M7 4 3 8l4 4"/><path d="M3 8h14"/><path d="m17 20 4-4-4-4"/><path d="M21 16H7"/>',
  reset: '<path d="M3 12a9 9 0 1 0 3-6.7L3 8"/><path d="M3 3v5h5"/>',
  play: '<path d="M7 4.5v15l12-7.5z"/>',
  pause: '<path d="M8 5v14M16 5v14"/>',
  x: '<path d="M6 6l12 12M18 6 6 18"/>'
};
const ic = (n, s = 18) => `<svg width="${s}" height="${s}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${I[n]}</svg>`;

function shell(kind, active, body) {
  const P = [['#/p/landlords', 'users', '房東管理'], ['#/p/sites', 'home', '全部場域'], ['#/p/devices', 'bolt', '電表設備庫存'], ['#/p/payouts', 'card', '金流對帳'], ['#/p/monitor', 'pulse', '系統監控']];
  const L = [['#/l/overview', 'grid', '總覽'], ['-', '管理'], ['#/l/tenants', 'user', '租客管理'], ['#/l/meters', 'bolt', '電表管理'], ['#/l/sites', 'home', '場域管理'], ['-', '帳務與紀錄'], ['#/l/records', 'doc', '儲值結算'], ['#/l/payouts', 'cash', '撥款紀錄'], ['#/l/audit', 'clock', '操作紀錄']];
  const items = kind === 'p' ? P : L;
  const sub = kind === 'p' ? '平台總後台' : '房東後台';
  const who = kind === 'p' ? ['平台管理員', '平'] : [myLandlord().name + '（房東）', myLandlord().name[0]];
  const siteSel = kind === 'l' ? `<label class="field" style="padding:0 8px 14px;font-size:12px;color:#5B6675;font-weight:400">目前場域<select class="input" data-change="site"><option value="all"${S.ui.site === 'all' ? ' selected' : ''}>全部場域（${mySites().length}）</option>${mySites().map((x) => `<option value="${x.id}"${S.ui.site === x.id ? ' selected' : ''}>${esc(x.name)}</option>`).join('')}</select></label>` : '';
  const banner = kind === 'l' && S.auth.role === 'platform' ? `<div class="banner"><span>👁 <b>平台管理員</b>正在代「${esc(myLandlord().name)}」操作房東後台・所有操作都會記錄</span><button class="btn btn-s" style="background:#1E2329;color:#fff;border:0" data-act="endImp">結束代操作，回到平台</button></div>` : '';
  return `<div class="shell">${banner}<nav class="side" aria-label="主選單">
<div class="brand"><img src="${LOGO}" alt="CIC"><div><b>智慧電表管理系統</b><span class="muted" style="font-size:12px;color:${kind === 'p' ? '#C2000F' : '#5B6675'}">${sub}</span></div><button class="menu-btn" data-act="menu" aria-label="開啟選單" aria-expanded="false"><span></span><span></span><span></span></button></div>
${siteSel}${items.map(([h, i, t]) => h === '-' ? `<div class="nav-g">${i}</div>` : `<a class="nav${active === h ? ' on' : ''}" href="${h}">${ic(i)}${t}</a>`).join('')}
<div class="side-user" style="margin-top:auto;padding:16px 8px 0;border-top:1px solid #E3E7EC;display:flex;align-items:center;gap:10px"><div style="width:34px;height:34px;border-radius:50%;background:${kind === 'p' ? '#E70013;color:#fff' : '#EEF1F4'};display:flex;align-items:center;justify-content:center;font-weight:600">${esc(who[1])}</div><div class="grow"><div>${esc(who[0])}</div><a href="#" data-act="logout" style="font-size:13px">登出</a></div></div>
</nav><main class="main">${body}</main></div>`;
}
const head = (title, sub, right = '') => `<div class="head"><div><h1>${title}</h1>${sub ? `<p>${sub}</p>` : ''}</div><div class="row wrap">${right}</div></div>`;
const kpi = (label, v, sub = '', style = '') => `<div class="card kpi" style="${style}"><div class="muted">${label}</div><div class="v">${v}</div>${sub ? `<div class="muted" style="font-size:13px;margin-top:4px">${sub}</div>` : ''}</div>`;
const PAGES = {};
function table(cols, rows, empty = '沒有資料', opt = {}) {
  const key = (location.hash || '') + '|' + cols.map((c) => c.h).join(',');
  const size = (S.ui && S.ui.pageSize) || 25, n = rows.length, pages = Math.max(1, Math.ceil(n / size));
  const pg = Math.min(PAGES[key] || 1, pages); PAGES[key] = pg;
  const shown = n > size ? rows.slice((pg - 1) * size, pg * size) : rows;
  const nums = []; for (let i = 1; i <= pages; i++) { if (i === 1 || i === pages || Math.abs(i - pg) <= 1) nums.push(i); else if (nums[nums.length - 1] !== '…') nums.push('…'); }
  const pager = n > 10 && opt.pager !== false ? `<div class="pager"><span class="muted">${n > size ? `第 ${(pg - 1) * size + 1}–${Math.min(pg * size, n)} 筆，` : ''}共 ${n} 筆</span><div class="row" style="gap:12px"><label class="muted pg-size">每頁<select data-change="pageSize">${[10, 25, 50].map((v) => `<option value="${v}"${v === size ? ' selected' : ''}>${v}</option>`).join('')}</select>筆</label>${pages > 1 ? `<div class="pg-btns"><button data-act="page" data-key="${esc(key)}" data-p="${pg - 1}"${pg === 1 ? ' disabled' : ''} aria-label="上一頁">${ic('back', 16)}</button>${nums.map((x) => x === '…' ? '<span class="muted">…</span>' : `<button data-act="page" data-key="${esc(key)}" data-p="${x}" class="${x === pg ? 'on' : ''}"${x === pg ? ' aria-current="page"' : ''}>${x}</button>`).join('')}<button data-act="page" data-key="${esc(key)}" data-p="${pg + 1}"${pg === pages ? ' disabled' : ''} aria-label="下一頁">${ic('next', 16)}</button></div>` : ''}</div></div>` : '';
  return `<div class="scroll"><table class="t"><thead><tr>${cols.map((c) => `<th scope="col"${c.r ? ' class="r"' : ''}${c.mh ? ' data-mh="1"' : ''}${c.mt ? ' data-mt="1"' : ''}>${c.h}</th>`).join('')}</tr></thead><tbody>${n ? shown.join('') : `<tr><td colspan="${cols.length}" class="muted" style="text-align:center;padding:28px">${empty}</td></tr>`}</tbody></table></div>${pager}`;
}

/* ---------- views: login ---------- */
function vLogin() {
  return `<div class="login"><div class="ll">
<div class="row"><img src="${LOGO}" alt="CIC" style="height:40px;border-radius:3px"><span style="width:1px;height:22px;background:#C9D1DB"></span><span class="muted" style="font-size:13px">提案示意・宇桐科技製作</span></div>
<div><div class="num" style="font-size:13px;font-weight:600;letter-spacing:3px;color:#C2000F">PREPAID SMART METER PLATFORM</div><h1 class="hero-t" style="font-size:44px;margin-top:10px;font-weight:700">智慧電表管理系統</h1><p style="font-size:17px;line-height:1.7;color:#4A5565;margin:12px 0 0">房間電表每日自動結算，公共電表掃碼即用。<br>一套系統串起平台、房東與租客。</p><button class="tour-go" data-act="tourStart">${ic('play', 16)}觀看自動導覽<span>約 2 分鐘</span></button></div>
<div></div>
</div><div class="lr"><div class="stack" style="width:100%;max-width:420px;gap:16px">
<div><h2 style="font-size:26px">選擇你的角色</h2><p class="muted" style="margin:8px 0 0">示範平台略過登入，無需輸入帳號密碼</p></div>
<button class="role" data-act="login" data-role="platform"><span class="ic">${ic('users', 22)}</span><span class="grow"><b style="font-size:16px">平台管理員</b><br><span class="muted">管理所有房東、場域、設備與金流</span></span><span class="arr">→</span></button>
<button class="role" data-act="login" data-role="landlord"><span class="ic">${ic('home', 22)}</span><span class="grow"><b style="font-size:16px">房東</b><br><span class="muted">管理場域、電表與租客</span></span><span class="arr">→</span></button>
<button class="role" data-act="login" data-role="tenant"><span class="ic">${ic('user', 22)}</span><span class="grow"><b style="font-size:16px">租客</b><br><span class="muted">儲值、查詢用電與交易明細</span></span><span class="arr">→</span></button>
<a class="role" href="#/u/P0002" style="color:inherit"><span class="ic">${ic('qr', 22)}</span><span class="grow"><b style="font-size:16px">掃碼使用公共電表</b><br><span class="muted">模擬掃描洗衣機上的 QR Code，用電密碼 <b class="num">0203</b></span></span><span class="arr">→</span></a>
<p class="muted" style="font-size:13px;line-height:1.7;margin:4px 0 0">隨時可以按上方「切換身分」回到這裡。正式版會用 Email 與密碼登入。</p>
</div></div></div>`;
}

/* ---------- views: landlord ---------- */
function scopedMeters() { return S.meters.filter((m) => site(m.siteId) && site(m.siteId).landlord === 'L1' && inScope(m.siteId)); }
function scopedTenants() { return S.tenants.filter((t) => inScope(t.siteId)); }
function monthStart() { const d = new Date(); return new Date(d.getFullYear(), d.getMonth(), 1).getTime(); }

let alertSel = null;
function alertDrawer() {
  if (!alertSel) return '';
  const close = '<button class="xbtn" data-act="alertClose" aria-label="關閉">✕</button>';
  const wrap = (h, b, f) => `<div class="drawer-mask" data-act="alertClose"></div><aside class="drawer" role="dialog">${h}<div class="drawer-b">${b}</div><div class="drawer-f">${f}</div></aside>`;
  if (alertSel.k === 't') {
    const t = tenant(alertSel.id); if (!t || t.balance >= 100) { alertSel = null; return ''; }
    const isCut = t.balance <= 0;
    const days = S.settles.filter((x) => x.tenantId === t.id && x.t > Date.now() - 7 * 86400000);
    const avg = days.length ? days.reduce((a, b) => a + b.fee, 0) / 7 : 0;
    const est = !isCut && avg > 0 ? Math.max(1, Math.floor(t.balance / avg)) : 0;
    const rm = S.meters.find((m) => m.type === 'room' && m.siteId === t.siteId && m.room === t.room);
    return wrap(`<div class="drawer-h"><div><div class="row" style="gap:10px"><h2>${t.room} ${esc(t.name)}</h2>${chip(isCut ? ['餘額不足斷電', 'c-red'] : ['餘額偏低', 'c-amber'])}</div><div class="muted" style="margin-top:4px;font-size:13px">${esc(site(t.siteId).name)}</div></div>${close}</div>`,
      `<div class="alert-hero ${isCut ? 'red' : 'amber'}"><span class="muted">帳戶餘額</span><b class="num">${money(t.balance)}</b><p>${isCut ? '餘額不足，房間電表已自動斷電。租客儲值後，系統會自動恢復供電。' : `餘額低於 NT$ 100${est ? `，依最近 7 天用量，約 <b>${est} 天</b>後用完` : ''}。餘額用完時房間電表會自動斷電。`}</p></div>
<section class="stack" style="gap:10px"><h3>建議處理</h3><ol class="steps"><li>提醒租客用手機儲值${isCut ? '，儲值後會自動復電' : ''}</li><li>若租客付現金給你，用「現金入帳」幫他儲值</li></ol></section>
<section class="stack" style="gap:10px"><h3>聯絡租客</h3><div class="kv" style="grid-template-columns:1fr"><div><span class="muted">手機</span><span class="num">${esc(t.phone)}</span></div><div><span class="muted">房間電表</span><span>${rm ? (rm.on === false || isCut ? '斷電中' : '供電中') : '—'}</span></div></div></section>`,
      `<button class="btn btn-p" data-act="remindTopup" data-id="${t.id}">寄送儲值提醒</button><button class="btn" data-act="cash" data-id="${t.id}">現金入帳</button><a href="#/l/tenants/${t.id}" class="drawer-link">查看完整租客資料 →</a>`);
  }
  const m = meter(alertSel.id); if (!m || m.online) { alertSel = null; return ''; }
  const pend = m.type === 'room' ? '恢復連線後，系統會自動補算離線期間的用電並扣款，不需要手動處理。' : '公共電表離線時，租客暫時無法啟用這台電表。恢復連線後即可正常使用。';
  const who = m.type === 'room' ? (() => { const t = S.tenants.find((x) => x.siteId === m.siteId && x.room === m.room && x.status === '入住'); return t ? `${t.room} ${esc(t.name)}` : '空房'; })() : '公共區域';
  return wrap(`<div class="drawer-h"><div><div class="row" style="gap:10px"><h2>${esc(m.name)}</h2>${chip(['電表離線', 'c-amber'])}</div><div class="muted" style="margin-top:4px;font-size:13px">${esc(site(m.siteId).name)}</div></div>${close}</div>`,
    `<div class="alert-hero amber"><span class="muted">目前狀態</span><b>等待恢復連線</b><p>${pend}</p></div>
<section class="stack" style="gap:10px"><h3>建議處理</h3><ol class="steps"><li>確認電表電源與網路（Wi-Fi／4G）是否正常</li><li>超過 24 小時仍離線，請聯絡 CIC 技術支援</li></ol></section>
<section class="stack" style="gap:10px"><h3>電表資訊</h3><div class="kv" style="grid-template-columns:1fr"><div><span class="muted">類型</span><span>${m.type === 'room' ? '房間電表' : '公共電表'}</span></div><div><span class="muted">使用者</span><span>${who}</span></div><div><span class="muted">電表編號</span><span class="num">${esc(m.serial || m.id)}</span></div></div></section>`,
    `<a href="#/l/meters" class="btn">查看電表管理</a><button class="demo-link" data-act="reconnect" data-id="${m.id}">Demo：模擬電表恢復連線</button>`);
}
function vOverview() {
  const ms = scopedMeters(), ts = scopedTenants().filter((t) => t.status === '入住');
  const tops = S.topups.filter((x) => x.status === '成功' && x.amount > 0 && x.method !== '退款' && x.t >= monthStart() && inScope(tenant(x.tenantId).siteId));
  const low = ts.filter((t) => t.balance < 100), cut = ts.filter((t) => t.balance <= 0);
  const alerts = [];
  ms.filter((m) => m.type === 'public' && isLocked(m)).forEach((m) => alerts.push(`<div class="list-item">${chip(['密碼鎖定', 'c-red'])}<div class="grow">${esc(m.name)}・密碼連續錯 5 次，鎖定至 <span class="num">${fhm(m.lockedUntil)}</span></div><button class="btn btn-s" data-act="unlockMeter" data-id="${m.id}">立即解鎖</button></div>`));
  cut.forEach((t) => alerts.push(`<div class="list-item">${chip(['餘額不足', 'c-red'])}<div class="grow">${t.room} ${esc(t.name)}・已自動斷電</div><a href="#" data-act="alertOpen" data-k="t" data-id="${t.id}">查看</a></div>`));
  ms.filter((m) => !m.online).forEach((m) => alerts.push(`<div class="list-item">${chip(['電表離線', 'c-amber'])}<div class="grow">${esc(m.name)}・等待恢復連線</div><a href="#" data-act="alertOpen" data-k="m" data-id="${m.id}">查看</a></div>`));
  low.filter((t) => t.balance > 0).forEach((t) => alerts.push(`<div class="list-item">${chip(['餘額偏低', 'c-amber'])}<div class="grow">${t.room} ${esc(t.name)}・餘額 <span class="num">${money(t.balance)}</span></div><a href="#" data-act="alertOpen" data-k="t" data-id="${t.id}">查看</a></div>`));
  const roomMs = ms.filter((m) => m.type === 'room'), pubMs = ms.filter((m) => m.type === 'public');
  const todayPub = S.settles.filter((x) => x.kind === 'public' && x.t >= startOfDay(Date.now()) && ms.some((m) => m.id === x.meterId)).length;
  const recent = S.topups.filter((x) => inScope(tenant(x.tenantId).siteId)).slice().sort((a, b) => b.t - a.t).slice(0, 5);
  return shell('l', '#/l/overview', head('總覽', `${fdate(Date.now())}・${S.ui.site === 'all' ? '全部場域' : esc(site(S.ui.site).name)}・電表資料每分鐘更新`, `<a class="btn btn-p" href="#/l/tenants" data-act="newTenant">＋ 新增租客</a>`) +
  `<div class="kpis">${kpi('入住租客', `${ts.length}<small> 人</small>`, `房間 ${ms.filter((m) => m.type === 'room').length} 間・空房 ${ms.filter((m) => m.type === 'room' && !occupant(m.siteId, m.room)).length} 間`)}${kpi('電表', `${ms.length}<small> 台</small>`, `房間 ${roomMs.length}・公共 ${pubMs.length}・離線 ${ms.filter((m) => !m.online).length}`)}${kpi('本月儲值', `<small>NT$ </small>${tops.reduce((a, b) => a + b.amount, 0).toLocaleString('en-US')}`, `共 ${tops.length} 筆`)}${kpi('餘額偏低租客', `${low.length}<small> 人</small>`, `餘額低於 NT$ 100・${cut.length} 人已斷電`, 'background:#FFF8EB;border-color:#F3D9A4')}</div>
<div class="cols"><section class="card pad c1 stack" style="gap:14px"><div class="row" style="justify-content:space-between"><h2>結算排程</h2><button class="demo-link" data-act="dailySettle">Demo：立即執行今日結算</button></div>
<div class="row" style="align-items:flex-start;padding:14px;border-radius:10px;background:#F2F6FE">${chip(['房間電表', 'c-blue'])}<div class="grow" style="line-height:1.7"><b>每日 24:00 自動結算</b><div class="muted">${roomMs.length} 台・目前累計 ${kwh1(roomMs.reduce((a, m) => a + todayKwh(m), 0))} 度</div></div></div>
<div class="row" style="align-items:flex-start;padding:14px;border-radius:10px;background:#F6F2FD">${chip(['公共電表', 'c-purple'])}<div class="grow" style="line-height:1.7"><b>每次使用結束即結算</b><div class="muted">今日已結算 ${todayPub} 次・使用中 ${S.sessions.filter((x) => ms.some((m) => m.id === x.meterId)).length} 台</div></div></div>
<div class="row" style="align-items:flex-start;padding:14px;border-radius:10px;background:#FFF8EB">${chip(['離線補算', 'c-amber'])}<div class="grow" style="line-height:1.7"><b>電表離線時，恢復連線後自動補算</b><div class="muted">等待中 ${ms.filter((m) => !m.online && m.type === 'room').length} 台</div></div></div></section>
<section class="card pad c1"><h2 style="margin-bottom:6px">異常提醒</h2>${alerts.join('') || '<p class="muted">目前沒有異常 👍</p>'}</section></div>
<section class="card"><div class="row pad" style="justify-content:space-between;padding-bottom:12px"><h2>最近儲值</h2><a href="#/l/records">查看全部 →</a></div>${topupTable(recent, { pager: false })}</section>` + alertDrawer());
}
function topupTable(list, opt) {
  return table([{ h: '時間' }, { h: '租客' }, { h: '場域', mh: 1 }, { h: '付款方式' }, { h: '金額', r: 1 }, { h: '狀態', mt: 1 }], list.map((x) => { const t = tenant(x.tenantId); return `<tr><td class="num">${fdt(x.t)}</td><td>${t.room} ${esc(t.name)}</td><td>${esc(site(t.siteId).name)}</td><td>${esc(x.method)}${x.note ? `<div class="muted" style="font-size:12px">${esc(x.note)}</div>` : ''}</td><td class="num r">${x.amount < 0 ? '−' : '+'}${Math.abs(x.amount).toLocaleString('en-US')}</td><td>${chip(x.status === '成功' ? ['成功', 'c-green'] : ['付款失敗', 'c-red'])}</td></tr>`; }), '沒有資料', opt);
}

function vSites() {
  const cards = mySites().filter((x) => S.ui.site === 'all' || x.id === S.ui.site).map((x) => {
    const ms = S.meters.filter((m) => m.siteId === x.id), ts = S.tenants.filter((t) => t.siteId === x.id && t.status === '入住');
    const top = S.topups.filter((p) => p.status === '成功' && p.amount > 0 && p.t >= monthStart() && tenant(p.tenantId).siteId === x.id).reduce((a, b) => a + b.amount, 0);
    const box = (l, v) => `<div style="padding:14px;border-radius:10px;background:#F7F8FA"><div class="muted" style="font-size:13px">${l}</div><div class="num" style="font-size:22px;font-weight:600;margin-top:4px">${v}</div></div>`;
    return `<section class="card pad stack" style="gap:14px"><div class="row wrap" style="justify-content:space-between;align-items:flex-start"><div><div class="row"><h2 style="font-size:19px">${esc(x.name)}</h2>${chip([x.status, x.status === '營運中' ? 'c-green' : 'c-amber'])}</div><div class="muted" style="margin-top:4px">${esc(x.addr)}</div></div><div class="row"><button class="btn btn-s" data-act="editSite" data-id="${x.id}">編輯設定</button><button class="btn btn-s" data-act="scopeSite" data-id="${x.id}" data-to="#/l/meters">電表</button><button class="btn btn-s" data-act="scopeSite" data-id="${x.id}" data-to="#/l/tenants">租客</button></div></div>
<div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(110px,1fr));gap:12px">${box('房間', x.rooms.length)}${box('房間電表', ms.filter((m) => m.type === 'room').length)}${box('公共電表', ms.filter((m) => m.type === 'public').length)}${box('租客', ts.length)}${box('本月儲值', top.toLocaleString('en-US'))}</div>
<div class="row wrap muted" style="gap:18px;padding-top:12px;border-top:1px solid #EEF1F4"><span>房間電價 <b class="num" style="color:#364152">${pf(x.roomPrice)}</b> 元/度</span><span>公共電價 <b class="num" style="color:#364152">${pf(x.pubPrice)}</b> 元/度</span><span>公共電表單次上限 ${x.limit ? `<b class="num" style="color:#364152">${x.limit}</b> 分鐘` : '<b style="color:#364152">不限制</b>'}</span></div></section>`;
  }).join('');
  return shell('l', '#/l/sites', head('場域管理', '一個房東可以有多個場域；電表、租客與公共電表都歸屬在場域底下', '<span class="muted" style="font-size:13px">新增場域請聯絡 CIC，由平台於安裝時建立</span>') + `<div class="stack" style="gap:16px">${cards}</div>`);
}

let meterTab = 'all', meterQ = '', meterSt = 'all';
function vMeters() {
  let ms = scopedMeters();
  if (meterTab !== 'all') ms = ms.filter((m) => m.type === meterTab);
  if (meterQ) ms = ms.filter((m) => (m.name + m.serial + (m.room || '')).includes(meterQ));
  const stGroup = (m) => { const l = meterStatus(m)[0]; return l === '空房' ? 'empty' : l === '餘額不足斷電' ? 'cut' : (l === '離線' || l.startsWith('鎖定')) ? 'device' : 'ok'; };
  if (meterSt !== 'all') ms = ms.filter((m) => stGroup(m) === meterSt);
  const all = scopedMeters();
  const rows = ms.map((m) => {
    const st = meterStatus(m), s0 = site(m.siteId);
    let bind = m.type === 'room' ? (() => { const t = occupant(m.siteId, m.room); return `${m.room} 房・${t ? esc(t.name) : '<span class="muted">空房</span>'}`; })() : `場域內租客（${S.tenants.filter((t) => t.siteId === m.siteId && t.status === '入住').length}）`;
    let act = '';
    if (!m.online) act = `<button class="demo-link" data-act="reconnect" data-id="${m.id}">Demo：模擬恢復連線</button>`;
    else if (m.type === 'public' && isLocked(m)) act = `<button class="btn btn-s" data-act="unlockMeter" data-id="${m.id}">解鎖</button>`;
    else if (m.type === 'public' && sessionOf(m.id)) act = `<button class="btn btn-s btn-do" data-act="forceEnd" data-id="${m.id}">強制結束</button>`;
    else if (m.type === 'public') act = `<button class="btn btn-s" data-act="showLink" data-id="${m.id}">解鎖連結</button>`;
    return `<tr><td><b>${esc(m.name)}</b></td><td>${esc(s0.name)}</td><td>${chip(m.type === 'room' ? ['房間', 'c-blue'] : ['公共', 'c-purple'])}</td><td class="num">${esc(m.serial)}</td><td>${bind}</td><td class="num r">${pf(priceOf(m))}</td><td>${m.type === 'room' ? '每日 24:00' : '使用結束即結算'}</td><td>${chip(st)}</td><td>${act}</td></tr>`;
  });
  const tab = (k, l, n) => `<button class="${meterTab === k ? 'on' : ''}" data-act="meterTab" data-k="${k}">${l} <span class="num">${n}</span></button>`;
  return shell('l', '#/l/meters', head('電表管理', '房間電表綁定房間，扣款對象是目前入住的租客；公共電表開放給同場域租客，以各自的用電密碼啟用', S.auth.role === 'platform' ? `<button class="btn btn-p" data-act="newMeter">＋ 新增電表</button>` : `<span class="muted" style="font-size:13px">新增電表由平台安裝設定</span>`) +
  `<section class="card"><div class="row wrap pad" style="justify-content:space-between;padding:14px 18px;border-bottom:1px solid #E3E7EC"><div class="tabs">${tab('all', '全部', all.length)}${tab('room', '房間電表', all.filter((m) => m.type === 'room').length)}${tab('public', '公共電表', all.filter((m) => m.type === 'public').length)}</div><div class="row wrap tb-f"><select data-change="site" aria-label="場域"><option value="all">全部場域</option>${mySites().map((x) => `<option value="${x.id}"${S.ui.site === x.id ? ' selected' : ''}>${esc(x.name)}</option>`).join('')}</select><select data-change="meterSt" aria-label="狀態">${[['all', '全部狀態'], ['device', '設備異常'], ['cut', '餘額不足斷電'], ['ok', '正常'], ['empty', '空房']].map(([k, n]) => `<option value="${k}"${meterSt === k ? ' selected' : ''}>${n}</option>`).join('')}</select><input class="input" style="width:220px" placeholder="搜尋名稱、序號、房號" value="${esc(meterQ)}" data-input="meterQ"></div></div>
${table([{ h: '電表名稱' }, { h: '場域', mh: 1 }, { h: '類型', mh: 1 }, { h: '設備序號', mh: 1 }, { h: '綁定房間・目前租客' }, { h: '電價', r: 1, mh: 1 }, { h: '結算方式', mh: 1 }, { h: '狀態', mt: 1 }, { h: '操作' }], rows, '找不到符合的電表')}</section>`);
}

let selTenant = null;
const tenF = { st: 'all', q: '' };
function vTenants(id) {
  if (id) selTenant = id;
  const tGroup = (t) => t.status !== '入住' ? 'out' : t.balance <= 0 ? 'cut' : t.balance < 100 ? 'low' : 'ok';
  const ts = scopedTenants().filter((t) => (tenF.st === 'all' || tGroup(t) === tenF.st) && (!tenF.q || (t.room + t.name + t.phone).includes(tenF.q))).sort((a, b) => (a.status === b.status ? a.room.localeCompare(b.room) : a.status === '入住' ? -1 : 1));
  const tOpt = (v, n) => `<option value="${v}"${tenF.st === v ? ' selected' : ''}>${n}</option>`;
  const tFilters = `<div class="filters"><label>場域<select data-change="site"><option value="all">全部場域</option>${mySites().map((x) => `<option value="${x.id}"${S.ui.site === x.id ? ' selected' : ''}>${esc(x.name)}</option>`).join('')}</select></label><label>狀態<select data-change="tenF">${tOpt('all', '全部狀態')}${tOpt('ok', '正常')}${tOpt('low', '餘額偏低')}${tOpt('cut', '餘額不足斷電')}${tOpt('out', '已退租')}</select></label><label>搜尋<input class="f-q" placeholder="房號、姓名、手機" value="${esc(tenF.q)}" data-input="tenQ"></label>${tenF.st !== 'all' || tenF.q || S.ui.site !== 'all' ? '<a href="#" data-act="tenReset" class="f-reset">清除篩選</a>' : ''}</div>`;
  if (!id || !tenant(selTenant) || !inScope(tenant(selTenant).siteId)) selTenant = null;
  const rows = ts.map((t) => `<tr class="click${t.id === selTenant ? ' sel' : ''}" data-act="selTenant" data-id="${t.id}"><td class="num">${t.room}</td><td><b>${esc(t.name)}</b></td><td>${esc(site(t.siteId).name)}</td><td class="num">${esc(t.phone)}</td><td class="num r">${t.status === '入住' ? money(t.balance) : '—'}</td><td>${chip(tenantStatus(t))}</td><td class="num">${fdate(t.moveIn)}</td><td class="r"><span class="go">${ic('next', 16)}</span></td></tr>`);
  const t = selTenant && tenant(selTenant);
  let detail = '';
  if (t) {
    const m = t.status === '入住' ? roomMeter(t) : null, ss = sessionOfTenant(t.id);
    detail = `<div class="drawer-mask" data-act="closeTenant"></div><aside class="drawer" role="dialog" aria-label="${esc(t.name)}"><div class="drawer-h"><div><div class="row" style="gap:10px"><h2>${t.room} ${esc(t.name)}</h2>${chip(tenantStatus(t))}</div><div class="muted" style="margin-top:4px;font-size:13px">${esc(site(t.siteId).name)}・<span class="num">${esc(t.phone)}</span></div></div><button class="xbtn" data-act="closeTenant" aria-label="關閉">✕</button></div><div class="drawer-b">
${t.status === '入住' ? `<div class="row" style="padding:16px;border-radius:10px;background:#F7F8FA;justify-content:space-between"><div><div class="muted">帳戶餘額</div><div class="num" style="font-size:26px;font-weight:600">${money(t.balance)}</div><div class="muted" style="font-size:12px">上限 ${money(MAX_BAL)}</div></div><button class="btn btn-p" data-act="cash" data-id="${t.id}">現金入帳</button></div>
<div class="stack" style="gap:8px"><h3>公共電表用電密碼</h3><div class="row"><div class="num grow" style="height:44px;border:1px solid #D5DBE3;border-radius:8px;display:flex;align-items:center;padding:0 14px;font-size:20px;letter-spacing:6px;font-weight:600">${showPin[t.id] ? esc(t.pin) : '••••'}</div><button class="btn" data-act="togglePin" data-id="${t.id}">${showPin[t.id] ? '隱藏' : '顯示'}</button><button class="btn" data-act="editPin" data-id="${t.id}">修改</button></div><p class="muted" style="margin:0;font-size:13px">4–6 位數字，同場域不可重複。修改後立即生效，並以 Email 通知租客。</p></div>
<div class="stack" style="gap:10px"><h3>入住房間</h3><div class="stack" style="gap:8px;padding:14px;border:1px solid #E3E7EC;border-radius:10px"><div class="row" style="justify-content:space-between"><b>${t.room} 房</b><span class="muted num" style="font-size:13px">入住 ${fdate(t.moveIn)}</span></div><div class="row muted" style="gap:8px">${chip(['房間電表', 'c-blue'])}<span class="num">${m ? esc(m.serial) : '—'}</span>${m ? chip(meterStatus(m)) : ''}</div><div class="muted" style="font-size:13px">今日已用 <span class="num">${m ? kwh1(todayKwh(m)) : '0'}</span> 度，24:00 結算</div></div>
${ss ? `<div class="row" style="padding:12px;border-radius:10px;background:#F2F6FE">${chip(['使用中', 'c-blue'])}<div class="grow">${esc(meter(ss.meterId).name)}・<span class="num">${kwh1(sessKwh(ss))}</span> 度</div><button class="btn btn-s btn-do" data-act="forceEnd" data-id="${ss.meterId}">強制結束</button></div>` : ''}
</div>` : `<p class="muted">已於 ${fdate(t.moveOut || Date.now())} 退租，用電密碼已失效。</p>`}
<div><h3 style="margin-bottom:6px">最近紀錄</h3>${S.settles.filter((x) => x.tenantId === t.id).slice().sort((a, b) => b.t - a.t).slice(0, 4).map((x) => `<div class="list-item" style="font-size:13px"><span class="num muted">${fdt(x.t)}</span><span class="grow">${esc(meter(x.meterId).name)}・${kwh1(x.kwh)} 度</span><span class="num">−${x.fee}</span></div>`).join('') || '<p class="muted">尚無紀錄</p>'}</div></div>${t.status === '入住' ? `<div class="drawer-f"><div class="row"><button class="btn grow" data-act="settleNow" data-id="${t.id}">立即結算</button><a class="btn grow btn-do" href="#/l/moveout/${t.id}">辦理退租</a></div></div>` : ''}</aside>`;
  }
  return shell('l', '#/l/tenants', head('租客管理', '建立租客帳號、安排入住房間、管理用電密碼與餘額', `<button class="btn btn-p" data-act="newTenant">＋ 新增租客</button>`) +
  `<section class="card">${tFilters}${table([{ h: '房號' }, { h: '租客' }, { h: '場域', mh: 1 }, { h: '手機', mh: 1 }, { h: '帳戶餘額', r: 1 }, { h: '狀態', mt: 1 }, { h: '入住日', mh: 1 }, { h: '<span class="sr">查看</span>' }], rows, '沒有符合條件的租客')}</section>${detail}`);
}
const showPin = {};

let recTab = 'top';
const recF = { tenant: 'all', range: 'month', from: '', to: '' };
function recRange(F = recF) {
  const d = new Date(), day = new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
  if (F.range === 'today') return [day, Infinity];
  if (F.range === '7d') return [day - 6 * 86400000, Infinity];
  if (F.range === 'month') return [new Date(d.getFullYear(), d.getMonth(), 1).getTime(), Infinity];
  if (F.range === 'last') return [new Date(d.getFullYear(), d.getMonth() - 1, 1).getTime(), new Date(d.getFullYear(), d.getMonth(), 1).getTime()];
  if (F.range === 'custom') return [F.from ? new Date(F.from + 'T00:00').getTime() : 0, F.to ? new Date(F.to + 'T00:00').getTime() + 86400000 : Infinity];
  return [0, Infinity];
}
function vRecords() {
  const tsIn = scopedTenants().slice().sort((a, b) => a.room.localeCompare(b.room));
  if (recF.tenant !== 'all' && !tsIn.some((t) => t.id === recF.tenant)) recF.tenant = 'all';
  const [a0, a1] = recRange();
  const okT = (id) => recF.tenant === 'all' || id === recF.tenant;
  const top = S.topups.filter((x) => inScope(tenant(x.tenantId).siteId) && okT(x.tenantId) && x.t >= a0 && x.t < a1).slice().sort((a, b) => b.t - a.t);
  const st = S.settles.filter((x) => inScope(meter(x.meterId).siteId) && okT(x.tenantId) && x.t >= a0 && x.t < a1).slice().sort((a, b) => b.t - a.t);
  const sum = top.filter((x) => x.status === '成功').reduce((a, b) => a + b.amount, 0);
  const fee = st.reduce((a, b) => a + b.fee, 0);
  const sites = mySites();
  const ranges = [['today', '今天'], ['7d', '近 7 天'], ['month', '本月'], ['last', '上個月'], ['all', '全部'], ['custom', '自訂日期']];
  const filters = `<div class="filters"><label>場域<select data-change="site"><option value="all">全部場域</option>${sites.map((x) => `<option value="${x.id}"${S.ui.site === x.id ? ' selected' : ''}>${esc(x.name)}</option>`).join('')}</select></label><label>租客<select data-change="recF" data-k="tenant"><option value="all">全部租客</option>${tsIn.map((t) => `<option value="${t.id}"${recF.tenant === t.id ? ' selected' : ''}>${t.room} ${esc(t.name)}${t.status === '入住' ? '' : '（已退租）'}</option>`).join('')}</select></label><label>期間<select data-change="recF" data-k="range" data-d="month">${ranges.map(([k, n]) => `<option value="${k}"${recF.range === k ? ' selected' : ''}>${n}</option>`).join('')}</select></label>${recF.range === 'custom' ? `<label>日期範圍<span class="f-range"><input type="date" data-change="recF" data-k="from" value="${recF.from}" aria-label="開始日期"><span class="muted">至</span><input type="date" data-change="recF" data-k="to" value="${recF.to}" aria-label="結束日期"></span></label>` : ''}${recF.tenant !== 'all' || recF.range !== 'month' || S.ui.site !== 'all' ? '<a href="#" data-act="recReset" class="f-reset">清除篩選</a>' : ''}</div>`;
  const body = recTab === 'top' ? `<div class="sumbar"><div><span>符合條件</span><b class="num">${top.length} 筆</b></div><div><span>成功儲值合計</span><b class="num">${money(sum)}</b></div></div>${topupTable(top)}` :
    `<div class="sumbar"><div><span>符合條件</span><b class="num">${st.length} 筆</b></div><div><span>電費合計</span><b class="num">${money(fee)}</b></div><p class="sum-note">房間電表每日一筆，公共電表每次使用一筆</p></div>` + table([{ h: '電表' }, { h: '類型', mh: 1 }, { h: '租客' }, { h: '起始', mh: 1 }, { h: '結束' }, { h: '度數', r: 1 }, { h: '單價', r: 1, mh: 1 }, { h: '電費', r: 1 }, { h: '結算後餘額', r: 1 }], st.map((x) => { const t = tenant(x.tenantId); return `<tr><td>${esc(meter(x.meterId).name)}${x.note ? ` ${chip([x.note, 'c-amber'])}` : ''}</td><td>${chip(x.kind === 'room' ? ['房間', 'c-blue'] : ['公共', 'c-purple'])}</td><td>${t.room} ${esc(t.name)}</td><td class="num">${fdt(x.start)}</td><td class="num">${fdt(x.end)}</td><td class="num r">${kwh1(x.kwh)}</td><td class="num r">${pf(x.price)}</td><td class="num r">−${x.fee}</td><td class="num r"${x.after <= 0 ? ' style="color:#A8231A"' : ''}>${Math.round(x.after).toLocaleString('en-US')}</td></tr>`; }), '這段期間沒有結算紀錄');
  return shell('l', '#/l/records', head('儲值結算', '租客帳戶的儲值紀錄，以及每次用電從餘額扣掉的電費', `<button class="btn btn-ic" data-act="exportRec">${ic('download', 16)}匯出 Excel</button>`) + `<div class="tabs"><button class="${recTab === 'top' ? 'on' : ''}" data-act="recTab" data-k="top">儲值紀錄</button><button class="${recTab === 'st' ? 'on' : ''}" data-act="recTab" data-k="st">結算紀錄</button></div><section class="card">${filters}${body}</section>`);
}
function vLPayouts() {
  const used = S.settles.filter((x) => x.t >= monthStart() && site(meter(x.meterId).siteId).landlord === 'L1').reduce((a, b) => a + b.fee, 0);
  const top = S.topups.filter((x) => x.status === '成功' && x.amount > 0 && x.t >= monthStart()).reduce((a, b) => a + b.amount, 0);
  const po = payoutOf(myLandlord()); const d = new Date(); const ym = `${d.getFullYear()}/${p2(d.getMonth() + 1)}`;
  const rows = [`<tr><td class="num">${ym}</td><td class="num r">${money(top)}</td><td class="num r">${money(used)}</td><td class="num r">—</td><td>${chip(['累計中', 'c-blue'])}</td><td class="muted">月結後撥款</td><td class="r"><a href="#" data-act="payDetail" data-id="L1" data-m="${ym}">明細</a></td></tr>`].concat(S.payoutHist.map((p) => `<tr><td class="num">${p.m}</td><td class="num r">${money(p.top)}</td><td class="num r">${money(p.used)}</td><td class="num r">${money(p.used)}</td><td>${chip(['已撥款', 'c-green'])}</td><td class="num">${p.paid}</td><td class="r"><a href="#" data-act="payDetail" data-id="L1" data-m="${p.m}">明細</a></td></tr>`));
  return shell('l', '#/l/payouts', head('撥款紀錄', '租客儲值由平台代收，每月結算後，依上個月「已用電費」轉帳到你的帳戶') +
  `<div class="kpis">${kpi('上月撥款', `<small>NT$ </small>${S.payoutHist[0].used.toLocaleString('en-US')}`, `${S.payoutHist[0].paid} 入帳`)}${kpi('本月累計已用電費', `<small>NT$ </small>${used.toLocaleString('en-US')}`, '月結後撥款')}${kpi('撥款帳戶', `<span style="font-size:18px">${esc(bankOf(po))}</span>`, `帳號末四碼 •••• ${esc(po.last4)}`)}</div>
<section class="card"><div class="pad row wrap" style="justify-content:space-between;padding-bottom:12px;gap:6px 12px"><h2 style="white-space:nowrap">每月撥款</h2><span class="muted" style="font-size:13px">尚未用掉的儲值屬於租客餘額，不列入撥款</span></div>${table([{ h: '月份' }, { h: '租客儲值收款', r: 1, mh: 1 }, { h: '已用電費', r: 1, mh: 1 }, { h: '撥款金額', r: 1 }, { h: '狀態', mt: 1 }, { h: '撥款日期' }, { h: '<span class="sr">明細</span>' }], rows)}</section>`);
}

const actorLabel = (a) => S.landlords.some((l) => l.name === a) ? `${a}（房東）` : a;
const audF = { cat: 'all', actor: 'all', range: 'all', from: '', to: '', q: '' };
function vAudit() {
  const cats = [...new Set(S.audit.map((a) => a.cat))], actors = [...new Set(S.audit.map((a) => a.actor))];
  const [a0, a1] = recRange(audF);
  const list = S.audit.filter((a) => (audF.cat === 'all' || a.cat === audF.cat) && (audF.actor === 'all' || a.actor === audF.actor) && a.t >= a0 && a.t < a1 && (!audF.q || (a.target + a.text).includes(audF.q))).slice().sort((a, b) => b.t - a.t);
  const rows = list.map((a) => `<tr><td class="num">${fdt(a.t)}</td><td>${esc(actorLabel(a.actor))}</td><td>${chip([a.cat, a.cat === '金額異動' ? 'c-green' : a.cat === '密碼' ? 'c-purple' : a.cat === '租客與房間' ? 'c-gray' : 'c-blue'])}</td><td>${esc(a.target)}</td><td style="white-space:normal">${esc(a.text)}</td></tr>`);
  const ranges = [['today', '今天'], ['7d', '近 7 天'], ['month', '本月'], ['last', '上個月'], ['all', '全部'], ['custom', '自訂日期']];
  const opt = (v, cur, n) => `<option value="${esc(v)}"${cur === v ? ' selected' : ''}>${esc(n)}</option>`;
  const changed = audF.cat !== 'all' || audF.actor !== 'all' || audF.range !== 'all' || audF.q;
  const filters = `<div class="filters"><label>類別<select data-change="audF" data-k="cat">${opt('all', audF.cat, '全部類別')}${cats.map((c) => opt(c, audF.cat, c)).join('')}</select></label><label>操作者<select data-change="audF" data-k="actor">${opt('all', audF.actor, '全部')}${actors.map((c) => opt(c, audF.actor, actorLabel(c))).join('')}</select></label><label>期間<select data-change="audF" data-k="range">${ranges.map(([k, n]) => opt(k, audF.range, n)).join('')}</select></label>${audF.range === 'custom' ? `<label>日期範圍<span class="f-range"><input type="date" data-change="audF" data-k="from" value="${audF.from}" aria-label="開始日期"><span class="muted">至</span><input type="date" data-change="audF" data-k="to" value="${audF.to}" aria-label="結束日期"></span></label>` : ''}<label>搜尋<input class="f-q" placeholder="對象或內容，例如 205、密碼" value="${esc(audF.q)}" data-input="audQ"></label>${changed ? '<a href="#" data-act="audReset" class="f-reset">清除篩選</a>' : ''}</div>`;
  return shell('l', '#/l/audit', head('操作紀錄', '所有和金額、密碼、供電有關的操作都會留下紀錄，無法刪除', `<button class="btn btn-ic" data-act="exportRec">${ic('download', 16)}匯出 Excel</button>`) + `<section class="card">${filters}<div class="pad muted" style="padding:14px 20px">符合條件 ${list.length} 筆</div>${table([{ h: '時間' }, { h: '操作者' }, { h: '類別', mt: 1 }, { h: '對象' }, { h: '內容' }], rows, '沒有符合條件的紀錄')}</section>`);
}

let moveState = {};
function vMoveOut(id) {
  const t = tenant(id); if (!t || t.status !== '入住') { go('#/l/tenants'); return ''; }
  const m = roomMeter(t), st = moveState[id] || {}; const k = m ? Math.round(todayKwh(m) * 10) / 10 : 0, fee = m ? Math.round(k * priceOf(m)) : 0;
  const step = (n, title, body, done) => `<section class="card pad stack" style="gap:14px"><div class="row"><span class="num" style="width:28px;height:28px;border-radius:50%;background:${done ? '#1E7B4F' : '#3F4B5B'};color:#fff;display:flex;align-items:center;justify-content:center;font-weight:600">${done ? '✓' : n}</span><h2>${title}</h2></div>${body}</section>`;
  const box = (l, v) => `<div style="padding:14px;border-radius:10px;background:#F7F8FA"><div class="muted" style="font-size:13px">${l}</div><div class="num" style="font-size:16px;font-weight:600;margin-top:4px">${v}</div></div>`;
  const s1 = st.settled ? `<div class="row wrap" style="display:grid;grid-template-columns:repeat(auto-fit,minmax(150px,1fr));gap:12px">${box('結算區間', `${fdt(st.settled.start)}–${fhm(st.settled.end)}`)}${box('用電度數', kwh1(st.settled.kwh) + ' 度')}${box('電費', money(st.settled.fee))}${box('結算後餘額', money(t.balance))}</div><p style="margin:0;color:#1B6E46">✓ 已於 ${fhm(st.settled.end)} 結算完成</p>` :
    `<p class="muted" style="margin:0">房間電表平常在 24:00 結算。退租時先結算「今天 00:00 到現在」的用電，之後的用電算給下一位入住者。</p><div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(150px,1fr));gap:12px">${box('目前累計', kwh1(k) + ' 度')}${box('預估電費', money(fee))}${box('目前餘額', money(t.balance))}</div><div><button class="btn btn-p" data-act="moSettle" data-id="${t.id}">立即結算</button></div>`;
  const s2 = `<fieldset style="border:0;margin:0;padding:0;display:flex;flex-wrap:wrap;gap:10px">${['現金退還', '轉帳退還', '不退款（依租約）'].map((o, i) => `<label style="flex:1 1 180px;display:flex;gap:8px;align-items:center;padding:14px;border:1px solid #D5DBE3;border-radius:10px"><input type="radio" name="refund" value="${o}"${i === 0 ? ' checked' : ''}>${o}</label>`).join('')}</fieldset><label class="field">備註<input class="input" id="moNote" placeholder="例如：已當面退還現金"></label>`;
  return shell('l', '#/l/tenants', `<div><a href="#/l/tenants/${t.id}">← 租客管理</a><h1 style="margin-top:8px">辦理退租・${t.room} ${esc(t.name)}</h1><p class="muted" style="margin:6px 0 0">${esc(site(t.siteId).name)}・入住 ${fdate(t.moveIn)}</p></div>
<div class="stack" style="gap:16px;max-width:900px">${step(1, '立即結算今日電費', s1, !!st.settled)}${step(2, `處理剩餘餘額 <span class="num">${money(Math.max(0, t.balance))}</span>`, s2)}${step(3, '確認退租', `<ul class="muted" style="margin:0;padding-left:20px;line-height:1.9"><li>${t.room} 房改為空房，房間電表保留，等待下一位入住</li><li>${esc(t.name)} 的用電密碼立即失效</li><li>帳號保留查詢權限 90 天</li></ul><div class="row" style="justify-content:flex-end"><a class="btn" href="#/l/tenants/${t.id}">取消</a><button class="btn btn-d" data-act="moConfirm" data-id="${t.id}"${st.settled ? '' : ' disabled title="請先完成立即結算"'}>確認退租</button></div>`)}</div>`);
}

/* ---------- views: platform ---------- */
function l1Stats() { const ms = S.meters.filter((m) => site(m.siteId).landlord === 'L1'); return { sites: mySites().length, meters: ms.length, tenants: S.tenants.filter((t) => t.status === '入住').length, topup: S.topups.filter((x) => x.status === '成功' && x.amount > 0 && x.t >= monthStart()).reduce((a, b) => a + b.amount, 0) }; }
let selLandlord = null;
let payTarget = 'L1';
function vPLandlords(id) {
  if (id) selLandlord = id;
  const stats = (l) => l.id === 'L1' ? l1Stats() : l.fixed;
  const stOf = (l) => l.status === '啟用' ? ['啟用', 'c-green'] : [l.status, l.status === '停用' ? 'c-red' : 'c-amber'];
  const sitesOf = (l) => l.id === 'L1' ? mySites().map((x) => [x.name, S.meters.filter((m) => m.siteId === x.id).length, S.tenants.filter((t) => t.siteId === x.id && t.status === '入住').length, x.status]) : S.otherSites.filter((x) => x.landlord === l.name).map((x) => [x.name, x.rm + x.pm, x.tenants, x.status]);
  const kv = (pairs) => `<div class="kv">${pairs.map(([a, b]) => `<div><span class="muted">${a}</span><span class="num">${b}</span></div>`).join('')}</div>`;
  const infoBlock = (l) => { const s = stats(l); return kv([['登入帳號', esc(l.email)], ['聯絡電話', phoneOf(l) ? esc(phoneOf(l)) : '<span class="muted">未提供</span>'], ['LINE ID', lineOf(l) ? esc(lineOf(l)) : '<span class="muted">未提供</span>'], ['加入日期', joinedOf(l)], ['電表', `${s.meters} 台`], ['租客', `${s.tenants} 位`], ['本月累計應撥', money(curUsedOf(l))]]); };
  const sitesBlock = (l) => { const x = sitesOf(l); return x.length ? `<div class="stack" style="gap:8px">${x.map((x) => `<div class="row site-row"><div class="grow"><b>${esc(x[0])}</b><div class="muted" style="font-size:13px">${x[1]} 台電表・${x[2]} 位租客</div></div>${chip([x[3], x[3] === '營運中' ? 'c-green' : 'c-amber'])}</div>`).join('')}</div>` : '<p class="muted" style="margin:0">尚無場域</p>'; };
  const payBlock = (l) => { const po = payoutOf(l); return kv([['銀行', esc(bankOf(po))], ['帳號', `•••• ${esc(po.last4)}`], ['戶名', esc(po.holder)]]); };
  const payHist = (l) => {
    const cur = l.id === 'L1' ? S.settles.filter((x) => x.t >= monthStart()).reduce((a, b) => a + b.fee, 0) : ({ L2: 63480, L3: 29870 })[l.id] || 0;
    const d = new Date(); const ym = `${d.getFullYear()}/${p2(d.getMonth() + 1)}`;
    const h = payHistOf(l);
    const row = (m, amt, right) => `<div class="ph-row"><a href="#" class="ph-m" data-act="payDetail" data-id="${l.id}" data-m="${m}"><div class="num">${m}<span class="ph-more">明細 ${ic('next', 14)}</span></div><div class="muted num" style="font-size:13px">${amt}</div></a>${right}</div>`;
    const list = [row(ym, `已用電費 ${money(cur)}`, chip(['累計中', 'c-blue']))].concat(h.map((p, i) => row(p.m, `撥款 ${money(p.used)}`, p.paid ? `<div class="r"><div>${chip(['已撥款', 'c-green'])}</div><div class="muted num" style="font-size:12px;margin-top:4px">${p.paid}${p.note ? `・${esc(p.note)}` : ''}</div></div>` : `<div class="row" style="gap:8px">${chip(['待撥款', 'c-amber'])}<button class="btn btn-s" data-act="markPaid" data-id="${l.id}" data-i="${i}">登記撥款</button></div>`)));
    return h.length ? `<div class="ph">${list.join('')}</div>` : `<div class="ph">${list[0]}</div><p class="muted" style="margin:0;font-size:13px">尚無撥款紀錄</p>`;
  };
  const actions = (l) => `${l.id === 'L1' ? '<button class="btn btn-p" data-act="impersonate">進入房東後台代為操作 →</button>' : ''}<button class="btn btn-do" data-act="toggleLandlord" data-id="${l.id}">${l.status === '停用' ? '重新啟用' : '停用帳號'}</button>`;
  const tot = S.landlords.reduce((a, l) => { const s = stats(l); a.s += s.sites; a.m += s.meters; a.t += s.tenants; a.p += s.topup; return a; }, { s: 0, m: 0, t: 0, p: 0 });
  const rows = S.landlords.map((l) => { const s = stats(l); return `<tr class="click${selLandlord === l.id ? ' sel' : ''}" data-act="openLandlord" data-id="${l.id}"><td><b>${esc(l.name)}</b></td><td class="num">${esc(contactOf(l))}</td><td class="num">${joinedOf(l)}</td><td class="num r">${s.sites}</td><td class="num r">${s.meters}</td><td class="num r">${s.tenants}</td><td class="num r">${money(curUsedOf(l))}</td><td>${chip(stOf(l))}</td><td class="r"><span class="go">${ic('next', 16)}</span></td></tr>`; });
  const sel = selLandlord ? S.landlords.find((x) => x.id === selLandlord) : null;
  const drawer = sel ? `<div class="drawer-mask" data-act="closeDrawer"></div><aside class="drawer" role="dialog" aria-label="${esc(sel.name)}">
<div class="drawer-h"><div><div class="row" style="gap:10px"><h2>${esc(sel.name)}</h2>${chip(stOf(sel))}</div></div><button class="xbtn" data-act="closeDrawer" aria-label="關閉">✕</button></div>
<div class="drawer-b"><section class="stack" style="gap:10px"><h3>基本資料</h3>${infoBlock(sel)}</section><section class="stack" style="gap:10px"><h3>管理的場域<span class="muted" style="font-weight:400">（${sitesOf(sel).length}）</span></h3>${sitesBlock(sel)}</section><section class="stack" style="gap:10px"><div class="row" style="justify-content:space-between"><h3>撥款帳戶</h3><a href="#" data-act="editPayout" data-id="${sel.id}">修改</a></div>${payBlock(sel)}</section><section class="stack" style="gap:10px"><h3>撥款紀錄</h3>${payHist(sel)}</section></div>
<div class="drawer-f">${actions(sel)}</div></aside>` : '';
  return shell('p', '#/p/landlords', head('房東管理', '平台上所有房東帳號；房東登入後只看得到自己的場域', `<button class="btn btn-p" data-act="newLandlord">＋ 新增房東</button>`) + `<div class="kpis">${kpi('房東', S.landlords.length)}${kpi('場域', tot.s)}${kpi('電表', tot.m)}${kpi('本月平台儲值', `<small>NT$ </small>${tot.p.toLocaleString('en-US')}`)}</div><section class="card">${table([{ h: '房東' }, { h: '聯絡方式' }, { h: '加入日期', mh: 1 }, { h: '場域', r: 1, mh: 1 }, { h: '電表', r: 1, mh: 1 }, { h: '租客', r: 1, mh: 1 }, { h: '本月累計應撥', r: 1 }, { h: '狀態', mt: 1 }, { h: '<span class="sr">查看</span>' }], rows)}</section>${drawer}`);
}
function vPSites() {
  const mine = mySites().map((x) => { const ms = S.meters.filter((m) => m.siteId === x.id); return [x.name, '吳先生', x.addr.slice(0, 6), x.rooms.length, ms.filter((m) => m.type === 'room').length, ms.filter((m) => m.type === 'public').length, S.tenants.filter((t) => t.siteId === x.id && t.status === '入住').length, S.topups.filter((p) => p.status === '成功' && p.amount > 0 && p.t >= monthStart() && tenant(p.tenantId).siteId === x.id).reduce((a, b) => a + b.amount, 0), x.status]; });
  const all = mine.concat(S.otherSites.map((x) => [x.name, x.landlord, x.area, x.rooms, x.rm, x.pm, x.tenants, x.topup, x.status]));
  const rows = all.map((x) => `<tr><td><b>${esc(x[0])}</b></td><td>${esc(x[1])}</td><td>${esc(x[2])}</td><td class="num r">${x[3]}</td><td class="num r">${x[4]} / ${x[5]}</td><td class="num r">${x[6]}</td><td class="num r">${money(x[7])}</td><td>${chip([x[8], x[8] === '營運中' ? 'c-green' : 'c-amber'])}</td></tr>`);
  const sum = (i) => all.reduce((a, x) => a + x[i], 0);
  return shell('p', '#/p/sites', head('全部場域', '跨房東檢視所有場域', '<button class="btn btn-p" data-act="newSite">＋ 新增場域</button>') + `<div class="kpis">${kpi('場域', all.length)}${kpi('房間', sum(3))}${kpi('電表', sum(4) + sum(5), `房間 ${sum(4)}・公共 ${sum(5)}`)}${kpi('租客', sum(6))}</div><section class="card">${table([{ h: '場域' }, { h: '房東' }, { h: '地區', mh: 1 }, { h: '房間', r: 1, mh: 1 }, { h: '電表（房間／公共）', r: 1 }, { h: '租客', r: 1 }, { h: '本月儲值', r: 1 }, { h: '狀態', mt: 1 }], rows)}</section>`);
}
function vPDevices() {
  const inst = S.meters.map((m) => [m.serial, m.type === 'room' ? 'CIC 電子式電表（單相）' : 'CIC 電子式電表（單相）', ['已安裝', 'c-green'], `吳先生・${site(m.siteId).name}・${m.name}`, 'v2.4.1', m.online ? '在線' : '離線']);
  const extra = [['CIC-3P-0217', 'CIC 電子式電表（三相）', ['已安裝', 'c-green'], '陳小姐・信義松仁套房・501 房', 'v1.8.2', '在線'], ['CIC-1P-00521', 'CIC 電子式電表（單相）', ['庫存', 'c-blue'], '—', 'v2.4.1', '—'], ['CIC-1P-00522', 'CIC 電子式電表（單相）', ['庫存', 'c-blue'], '—', 'v2.4.1', '—'], ['CIC-3P-0198', 'CIC 電子式電表（三相）', ['送修', 'c-red'], '原：安居物業・內湖瑞光員工宿舍', 'v1.8.0', '—']];
  const rows = inst.concat(extra).map((x) => `<tr><td class="num">${x[0]}</td><td>${x[1]}</td><td>${chip(x[2])}</td><td>${esc(x[3])}</td><td class="num">${x[4]}</td><td>${x[5] === '離線' ? chip(['離線', 'c-amber']) : esc(x[5])}</td></tr>`);
  return shell('p', '#/p/devices', head('電表設備庫存', '所有設備的序號、安裝位置與狀態；新電表先入庫，再分配到房東的場域') + `<div class="kpis">${kpi('已安裝（Demo 房東）', inst.length, `離線 ${S.meters.filter((m) => !m.online).length}`)}${kpi('庫存', 9)}${kpi('送修', 3)}</div><section class="card">${table([{ h: '設備序號' }, { h: '型號', mh: 1 }, { h: '狀態', mt: 1 }, { h: '安裝位置' }, { h: '韌體', mh: 1 }, { h: '連線' }], rows)}</section>`);
}
function vPPayouts() {
  const s1 = l1Stats(); const used = S.settles.filter((x) => x.t >= monthStart()).reduce((a, b) => a + b.fee, 0);
  const bal = S.tenants.filter((t) => t.status === '入住').reduce((a, t) => a + Math.max(0, t.balance), 0);
  const rows = [['吳先生', s1.topup, used, '累計中', 'c-blue', '—']].concat([['陳小姐', 71200, 63480, '累計中', 'c-blue', '—'], ['安居物業管理', 32500, 29870, '累計中', 'c-blue', '—'], ['周先生', 0, 0, '無需撥款', 'c-gray', '—']]).map((x) => `<tr><td><b>${x[0]}</b></td><td class="num r">${money(x[1])}</td><td class="num r">${money(x[2])}</td><td>${chip([x[3], x[4]])}</td><td class="muted">${x[5]}</td><td class="r">${x[2] ? `<a href="#" data-act="payDetail" data-id="${(S.landlords.find((l) => l.name === x[0]) || {}).id}" data-m="${curYM()}">明細</a>` : ''}</td></tr>`);
  return shell('p', '#/p/payouts', head('金流對帳', '租客儲值先進平台帳戶，再依實際用掉的電費撥款給房東') + `<section class="rule"><b>撥款規則</b><ul><li>每月結算後，依房東名下租客<b>上月已用電費</b>，由平台人工轉帳給房東</li><li>租客尚未用掉的儲值屬於租客餘額，不列入撥款</li><li>平台服務費規則待定，目前未扣除</li></ul></section><div class="kpis">${kpi('本月儲值收款', `<small>NT$ </small>${(s1.topup + 103700).toLocaleString('en-US')}`)}${kpi('本月已用電費', `<small>NT$ </small>${(used + 93350).toLocaleString('en-US')}`)}${kpi('租客儲值餘額', `<small>NT$ </small>${bal.toLocaleString('en-US')}`, '屬租客的錢，不列入撥款', 'background:#F2F6FE;border-color:#C9D8F5')}</div><section class="card"><div class="pad row" style="justify-content:space-between;padding-bottom:12px"><h2>本月房東撥款</h2><span class="muted" style="font-size:13px">轉帳後請到房東管理「登記撥款」</span></div>${table([{ h: '房東' }, { h: '儲值收款', r: 1 }, { h: '已用電費（應撥）', r: 1 }, { h: '狀態', mt: 1 }, { h: '撥款日期' }, { h: '<span class="sr">明細</span>' }], rows)}</section>`);
}
function vPMonitor() {
  const off = S.meters.filter((m) => !m.online);
  const ev = S.audit.filter((a) => a.actor === '系統').slice().sort((a, b) => b.t - a.t).slice(0, 12).map((a) => `<tr><td class="num">${fdt(a.t)}</td><td>${chip([a.cat, 'c-blue'])}</td><td>${esc(a.target)}</td><td style="white-space:normal">${esc(a.text)}</td></tr>`);
  return shell('p', '#/p/monitor', head('系統監控', '電表連線、結算排程與金流狀態') + `<div class="kpis">${kpi('電表連線（Demo 房東）', `${S.meters.length - off.length} / ${S.meters.length}`, off.length ? `${off.length} 台離線` : '全部在線')}${kpi('今晚 24:00 結算', '排程中', '房間電表每日自動執行')}${kpi('補結算佇列', `${off.filter((m) => m.type === 'room').length}<small> 台</small>`, '恢復連線後自動處理')}${kpi('信用卡金流', '正常', `今日失敗 ${S.topups.filter((x) => x.status === '失敗' && x.t >= startOfDay(Date.now())).length} 筆`)}</div><section class="card"><div class="pad"><h2>系統事件</h2></div>${table([{ h: '時間' }, { h: '類型', mt: 1 }, { h: '對象' }, { h: '說明' }], ev)}</section>`);
}

/* ---------- views: tenant ---------- */
const me = () => tenant('T1');
let amt = 1000;
function tshell(body) {
  const t = me();
  return `<div class="thead"><div class="in"><div class="row"><img src="${LOGO}" alt="CIC" style="height:28px;border-radius:3px"><b>智慧電表管理系統</b><span class="muted">${esc(site(t.siteId).name)}</span></div><div class="row"><nav class="tnav">${[['#/t/home', '總覽', /^#\/t\/(home|pay|receipt)/], ['#/t/notify', '通知設定', /^#\/t\/notify/]].map(([h, n, re]) => `<a href="${h}"${re.test(location.hash) ? ' class="on" aria-current="page"' : ''}>${n}</a>`).join('')}</nav><span class="muted">${t.room} 房・${esc(t.name)}</span><button class="btn btn-s" data-act="logout">${ic('out', 14)} 登出</button></div></div></div>${body}`;
}
let tRecTab = 'st', tDrawer = null;
function tDrawerHtml() {
  if (!tDrawer) return '';
  const t = me();
  const wrap = (title, chipv, body, foot) => `<div class="drawer-mask" data-act="tClose"></div><aside class="drawer" role="dialog" aria-label="${esc(title)}"><div class="drawer-h"><div><div class="row" style="gap:10px"><h2>${title}</h2>${chipv}</div></div><button class="xbtn" data-act="tClose" aria-label="關閉">✕</button></div><div class="drawer-b">${body}</div>${foot ? `<div class="drawer-f">${foot}</div>` : ''}</aside>`;
  const kv = (rows) => `<div class="kv" style="grid-template-columns:1fr">${rows.map(([a, b]) => `<div><span class="muted">${a}</span><span class="num">${esc(b)}</span></div>`).join('')}</div>`;
  if (tDrawer.k === 'pay') {
    if (tDrawer.res) {
      const x = S.topups.find((p) => p.id === tDrawer.res), ok = x && x.status === '成功';
      return wrap(ok ? '儲值成功' : '付款沒有成功', '', `<div class="stack" style="align-items:center;text-align:center;gap:12px;padding:10px 0"><div style="width:64px;height:64px;border-radius:50%;background:${ok ? '#E6F4EC;color:#1B6E46' : '#FDECEA;color:#A8231A'};display:flex;align-items:center;justify-content:center;font-size:30px">${ok ? '✓' : '✕'}</div><p style="margin:0;line-height:1.7">${ok ? `${money(x.amount)} 已存入帳戶<br>目前餘額 <b class="num">${money(t.balance)}</b>` : '帳戶沒有扣款，餘額不變。<br>可換一張卡再試。'}</p>${ok ? '<p class="muted" style="margin:0;font-size:13px">房間電表若因餘額不足而斷電，儲值後會自動恢復供電。</p>' : ''}</div>`,
        ok ? `<div class="row"><button class="btn grow" data-act="tOpen" data-k="top" data-id="${x.id}">查看交易明細</button><button class="btn btn-p grow" data-act="tClose">完成</button></div>` : `<div class="row"><button class="btn grow" data-act="tClose">取消</button><button class="btn btn-p grow" data-act="tPayAgain">重新付款</button></div>`);
    }
    return wrap('帳戶儲值', '', `<form class="stack" style="gap:16px" data-form="pay" id="payForm"><div class="stack" style="gap:8px"><b>選擇金額</b><div class="amts">${[300, 500, 1000, 2000, 3000, 5000].map((v) => `<button type="button" class="num${amt === v ? ' on' : ''}" data-act="amt" data-v="${v}">${v.toLocaleString('en-US')}</button>`).join('')}</div></div><div class="row" style="justify-content:space-between;padding:14px 16px;border-radius:10px;background:#F4F6F8"><span class="muted">儲值後餘額</span><b class="num">${money(t.balance + amt)}</b></div><div class="stack" style="gap:12px"><b>信用卡</b><label class="field">卡號<input class="input num" name="card" inputmode="numeric" required placeholder="0000 0000 0000 0000" value="4311 9522 2222 2222"></label><div class="row"><label class="field grow">有效期限<input class="input num" name="exp" required placeholder="MM / YY" value="12 / 30"></label><label class="field grow">安全碼<input class="input num" name="cvc" required placeholder="卡背 3 碼" value="222"></label></div></div><p class="muted" style="margin:0;font-size:12px;line-height:1.6">帳戶餘額上限 ${money(MAX_BAL)}。Demo：卡號最後四碼為 0000 會模擬付款失敗。</p><div id="payErr" class="err"></div></form>`,
      `<button class="btn btn-p btn-lg" type="submit" form="payForm" style="width:100%">確認付款 <span class="num">${money(amt)}</span></button>`);
  }
  if (tDrawer.k === 'top') {
    const x = S.topups.find((p) => p.id === tDrawer.id); if (!x) return '';
    return wrap('交易明細', chip(x.status === '成功' ? ['付款成功', 'c-green'] : ['付款失敗', 'c-red']),
      `<div class="alert-hero ${x.status === '成功' ? 'green' : 'red'}"><span class="muted">${x.amount < 0 ? '調整金額' : '儲值金額'}</span><b class="num">${money(Math.abs(x.amount))}</b></div>${kv([['交易編號', x.id], ['交易時間', fdate(x.t) + ' ' + fhm(x.t)], ['交易類型', x.amount < 0 ? '餘額調整' : '帳戶儲值'], ['付款方式', x.method], ['租客', t.name], ['場域・房號', `${site(t.siteId).name}・${t.room} 房`], ['收款方', 'CIC 智慧電表管理系統 代收'], ['交易後餘額', money(x.after)]])}<p class="muted" style="margin:0;font-size:13px">本明細為儲值交易紀錄，非統一發票。</p>`,
      `<div class="row"><button class="btn grow" data-act="print">下載 PDF</button><button class="btn btn-p grow" data-act="mailReceipt">寄到 Email</button></div>`);
  }
  const x = S.settles.find((p) => p.id === tDrawer.id); if (!x) return '';
  const m = meter(x.meterId);
  return wrap('結算明細', chip(x.kind === 'room' ? ['房間電表', 'c-blue'] : ['公共電表', 'c-purple']),
    `<div class="alert-hero amber" style="background:#F4F6F8"><span class="muted">電費</span><b class="num">−${money(x.fee)}</b>${x.note ? `<p>${esc(x.note)}</p>` : ''}</div>${kv([['電表', m.name], ['結算方式', x.kind === 'room' ? '每日 24:00 自動結算' : '使用結束即結算'], ['起始時間', fdt(x.start)], ['結束時間', fdt(x.end)], ['使用時間', dur(x.end - x.start)], ['度數', kwh1(x.kwh) + ' 度'], ['單價', pf(x.price) + ' 元/度'], ['結算後餘額', money(x.after)]])}`, '');
}
function vTHome() {
  const t = me(); if (t.status !== '入住') return tshell('<div class="tmain"><p>此帳號已退租。可按上方「重置」還原資料。</p></div>');
  const m = roomMeter(t), ss = sessionOfTenant(t.id), s0 = site(t.siteId);
  const pubs = S.meters.filter((x) => x.type === 'public' && x.siteId === t.siteId);
  const recs = S.settles.filter((x) => x.tenantId === t.id).slice().sort((a, b) => b.t - a.t);
  const tops = S.topups.filter((x) => x.tenantId === t.id).slice().sort((a, b) => b.t - a.t);
  const active = ss ? `<section class="card" style="border:0;background:#E9EEF4;padding:18px 22px"><div class="row wrap" style="justify-content:space-between"><div><div class="row">${chip(['● 使用中', 'c-green'])}<b style="font-size:16px">${esc(meter(ss.meterId).name)}</b></div><div class="muted" style="font-size:13px;margin-top:4px">${fhm(ss.start)} 開始・${s0.limit ? `${fhm(ss.start + s0.limit * 60000)} 前自動斷電結算` : '用完請按「結束用電」'}</div></div><div class="row" style="gap:22px"><div><div class="muted" style="font-size:12px">已使用</div><div class="num" style="font-size:20px;font-weight:600" data-live="dur" data-start="${ss.start}">${dur(Date.now() - ss.start)}</div></div><div><div class="muted" style="font-size:12px">用電</div><div class="num" style="font-size:20px;font-weight:600">${kwh1(sessKwh(ss))} 度</div></div><div><div class="muted" style="font-size:12px">目前費用</div><div class="num" style="font-size:20px;font-weight:600">${money(sessKwh(ss) * priceOf(meter(ss.meterId)))}</div></div></div><a class="btn btn-d" href="#/u/${ss.meterId}">結束用電</a></div></section>` : '';
  const balance = `<section class="dark t-bal"><div><div style="color:#C4CAD2">帳戶餘額</div><div class="num" style="font-size:40px;font-weight:600;margin-top:6px"><span style="font-size:18px;color:#C4CAD2">NT$ </span>${Math.round(t.balance).toLocaleString('en-US')}</div><div style="font-size:13px;color:#C4CAD2;margin-top:10px">${t.balance <= 0 ? '⚠ 餘額不足，房間電表已斷電。儲值後會自動恢復供電' : t.balance < 100 ? '餘額偏低，餘額用完會自動斷電' : '餘額用完會自動斷電'}</div></div><a class="btn t-topup" href="#" data-act="tOpenPay">${ic('card', 16)}儲值</a></section>`;
  const meters = `<div class="row wrap" style="gap:18px;align-items:stretch"><section class="card pad stack grow" style="gap:12px;flex:1 1 260px"><div class="row" style="justify-content:space-between"><div class="row">${chip(['房間電表', 'c-blue'])}<b>${t.room} 房間</b></div>${chip(meterStatus(m))}</div><div class="row" style="gap:24px"><div><div class="muted" style="font-size:13px">今日已用</div><div class="num" style="font-size:26px;font-weight:600">${kwh1(todayKwh(m))}<small class="muted" style="font-size:13px"> 度</small></div></div><div><div class="muted" style="font-size:13px">預估電費</div><div class="num" style="font-size:26px;font-weight:600">${money(todayKwh(m) * priceOf(m))}</div></div></div><div class="muted" style="font-size:13px">單價 ${pf(priceOf(m))} 元/度・24:00 自動結算</div></section>
<section class="card pad stack" style="gap:10px;flex:1 1 260px"><div class="row" style="justify-content:space-between"><div class="row">${chip(['公共電表', 'c-purple'])}<b>可使用 ${pubs.length} 台</b></div><span class="muted" style="font-size:13px">${pf(s0.pubPrice)} 元/度</span></div>${pubs.map((p) => { const s2 = sessionOf(p.id); const st = s2 && s2.tenantId === t.id ? ['你正在使用', 'c-blue'] : meterStatus(p); return `<div class="row" style="justify-content:space-between"><a href="#/u/${p.id}">${esc(p.name)}</a>${chip(st)}</div>`; }).join('')}<span class="muted" style="font-size:12px">Demo：點電表名稱可模擬掃描 QR Code</span></section></div>`;
  const pin = `<section class="card pad stack" style="gap:12px"><div class="row" style="justify-content:space-between"><h2>公共電表用電密碼</h2>${chip(['僅限本人', 'c-purple'])}</div><div class="row"><div class="num grow" style="height:52px;border-radius:10px;background:#F6F2FD;display:flex;align-items:center;justify-content:center;font-size:26px;font-weight:600;letter-spacing:10px;color:#3E2380">${showPin.me ? esc(t.pin) : '••••'}</div><button class="btn" style="height:52px" data-act="toggleMyPin">${showPin.me ? '隱藏' : '顯示'}</button></div><p class="muted" style="margin:0;font-size:13px;line-height:1.7">掃描公共電表上的 QR Code，輸入這組密碼就能開始用電。如需更改密碼請洽房東。</p></section>`;
  const tabs = `<div class="tabs"><button class="${tRecTab === 'st' ? 'on' : ''}" data-act="tRecTab" data-k="st">結算紀錄</button><button class="${tRecTab === 'top' ? 'on' : ''}" data-act="tRecTab" data-k="top">儲值紀錄</button></div>`;
  const list = tRecTab === 'st'
    ? table([{ h: '電表' }, { h: '結束時間' }, { h: '度數', r: 1 }, { h: '電費', r: 1 }, { h: '<span class="sr">明細</span>' }], recs.map((x) => `<tr class="click" data-act="tOpen" data-k="st" data-id="${x.id}"><td>${chip(x.kind === 'room' ? ['房間', 'c-blue'] : ['公共', 'c-purple'])} ${esc(meter(x.meterId).name)}</td><td class="num">${fdt(x.end)}</td><td class="num r">${kwh1(x.kwh)}</td><td class="num r">−${x.fee}</td><td class="r"><span class="go">${ic('next', 16)}</span></td></tr>`), '還沒有結算紀錄')
    : table([{ h: '時間' }, { h: '付款方式' }, { h: '金額', r: 1 }, { h: '狀態', mt: 1 }, { h: '<span class="sr">明細</span>' }], tops.map((x) => `<tr class="click" data-act="tOpen" data-k="top" data-id="${x.id}"><td class="num">${fdt(x.t)}</td><td>${esc(x.method)}</td><td class="num r">${x.amount < 0 ? '−' : '+'}${Math.abs(x.amount).toLocaleString('en-US')}</td><td>${chip(x.status === '成功' ? ['成功', 'c-green'] : ['失敗', 'c-red'])}</td><td class="r"><span class="go">${ic('next', 16)}</span></td></tr>`), '還沒有儲值紀錄');
  const records = `<section class="card"><div class="pad row wrap" style="justify-content:space-between;padding-bottom:14px"><h2>帳戶紀錄</h2>${tabs}</div>${list}</section>`;
  return tshell(`<div class="tmain t-one"><div class="t-top">${balance}${pin}</div>${active}${meters}${records}</div>${tDrawerHtml()}`);
}
function vTPay() { tDrawer = { k: 'pay' }; return vTHome(); }
function vTPayResult(id) { tDrawer = { k: 'pay', res: id }; return vTHome(); }
function vTReceipts() { tRecTab = 'top'; tDrawer = null; return vTHome(); }
function vTReceipt(id) { tRecTab = 'top'; tDrawer = { k: 'top', id }; return vTHome(); }
function vTNotify() {
  const t = me(); const items = [['low', '餘額偏低', '餘額低於 NT$ 100 時'], ['cut', '餘額不足斷電', '房間電表因餘額不足斷電時'], ['topup', '儲值成功', '每次儲值完成時'], ['pin', '用電密碼變更', '房東修改你的用電密碼時'], ['out', '退租結算', '辦理退租、結算完成時']];
  return tshell(`<div class="tmain" style="display:block;max-width:640px"><a href="#/t/home">← 回到總覽</a><h1 style="margin:10px 0 16px">通知設定</h1>
<section class="card pad stack" style="gap:12px;margin-bottom:16px"><div class="row" style="justify-content:space-between"><h2>LINE 通知</h2>${chip(t.line ? ['已綁定', 'c-green'] : ['未綁定', 'c-gray'])}</div><p class="muted" style="margin:0">加入官方帳號並綁定後，重要通知也會傳到 LINE。</p><button class="btn btn-lg" style="background:${t.line ? '#fff' : '#06C755'};color:${t.line ? '#364152' : '#fff'};border-color:${t.line ? '#D5DBE3' : '#06C755'}" data-act="toggleLine">${t.line ? '解除 LINE 綁定' : '加入並綁定 LINE'}</button></section>
<section class="card pad"><div class="row muted" style="font-size:13px;padding-bottom:8px"><span class="grow">通知項目</span><span style="width:56px;text-align:center">Email</span><span style="width:56px;text-align:center">LINE</span></div>${items.map(([k, a, b]) => `<div class="list-item"><div class="grow"><b>${a}</b><div class="muted" style="font-size:13px">${b}</div></div>${[0, 1].map((i) => `<label style="width:56px;display:flex;justify-content:center"><input type="checkbox" data-change="notify" data-k="${k}" data-i="${i}"${t.notify[k][i] ? ' checked' : ''}${i === 1 && !t.line ? ' disabled' : ''} style="width:20px;height:20px" aria-label="${a}"></label>`).join('')}</div>`).join('')}<p class="muted" style="margin:12px 0 0;font-size:13px">通知寄到 ${esc(t.email)}。變更會自動儲存。</p></section></div>`);
}

/* ---------- views: unlock (public, no login) ---------- */
let U = { pin: '', err: null, step: 'pin', doneRec: null, meterId: null };
function uHead(m) { return `<div class="phead"><img src="${LOGO}" alt="CIC"><b>智慧電表管理系統</b><span class="muted" style="margin-left:auto;font-size:14px">${esc(site(m.siteId).name)}</span></div>`; }
function vUnlock(id) {
  const m = meter(id); if (!m || m.type !== 'public') return `<div class="phone"><div class="pbody"><h2>找不到這台電表</h2><a href="#/login">回到總覽</a></div></div>`;
  if (U.meterId !== id) U = { pin: '', err: null, step: 'pin', doneRec: null, meterId: id };
  const s0 = site(m.siteId); const ss = sessionOf(id);
  if (ss && S.auth.role === 'tenant' && ss.tenantId === 'T1' && U.step === 'pin') { U.step = 'active'; U.tenantId = 'T1'; }
  if (U.step === 'done' && U.doneRec) {
    const x = U.doneRec, t = tenant(x.tenantId);
    const rows = [['電表', m.name], ['使用者', `${t.room} 房・${t.name}`], ['起始時間', fdt(x.start)], ['結束時間', fdt(x.end)], ['使用時間', dur(x.end - x.start)], ['本次度數', kwh1(x.kwh) + ' 度'], ['單位電價', pf(x.price) + ' 元/度']];
    return `<div class="phone">${uHead(m)}<div class="pbody"><div class="stack" style="align-items:center;gap:10px;text-align:center;padding-top:10px"><div style="width:48px;height:48px;border-radius:50%;background:#E6F4EC;color:#1B6E46;display:flex;align-items:center;justify-content:center;font-size:22px">✓</div><h2 style="font-size:18px;font-weight:500;color:#2F3946">已結束用電並完成結算</h2>${x.note ? `<p class="err" style="margin:0">${esc(x.note)}</p>` : ''}</div><section class="card" style="padding:8px 18px 16px">${rows.map(([a, b]) => `<div class="row" style="justify-content:space-between;padding:9px 0;border-bottom:1px solid #EEF1F4"><span class="muted">${a}</span><span class="num">${esc(b)}</span></div>`).join('')}<div class="row" style="justify-content:space-between;padding:12px 0 4px;font-size:16px;font-weight:600"><span>本次電費</span><span class="num">${money(x.fee)}</span></div><div class="row" style="justify-content:space-between"><span class="muted">結算後餘額</span><b class="num">${money(x.after)}</b></div></section><p class="muted" style="margin:0;text-align:center;font-size:12px">電費四捨五入至元</p><button class="btn btn-p btn-lg" style="margin-top:8px" data-act="uAgain">完成</button></div></div>`;
  }
  if (ss && (U.step === 'active' || U.step === 'end') && U.tenantId === ss.tenantId) {
    const k = sessKwh(ss), fee = k * priceOf(m), t = tenant(ss.tenantId);
    const core = `<section class="dark stack" style="gap:14px"><div class="row" style="justify-content:space-between"><b>${esc(m.name)}</b><span class="chip" style="background:#1E7B4F;color:#fff">● 供電中</span></div><div><div style="color:#C4CAD2;font-size:13px">已使用時間</div><div class="num" style="font-size:46px;font-weight:600" data-live="dur" data-start="${ss.start}">${dur(Date.now() - ss.start)}</div></div><div style="display:grid;grid-template-columns:1fr 1fr;gap:12px;padding-top:14px;border-top:1px solid #3A414A"><div><div style="color:#C4CAD2;font-size:13px">本次用電</div><div class="num" style="font-size:24px;font-weight:600">${kwh1(k)} 度</div></div><div><div style="color:#C4CAD2;font-size:13px">目前費用</div><div class="num" style="font-size:24px;font-weight:600">${money(fee)}</div></div></div></section>
<section class="card pad stack" style="gap:10px"><div class="row" style="justify-content:space-between"><span class="muted">使用者</span><span>${t.room} 房・${t.name}</span></div><div class="row" style="justify-content:space-between"><span class="muted">開始時間</span><span class="num">${fhm(ss.start)}</span></div><div class="row" style="justify-content:space-between"><span class="muted">帳戶餘額（結算前）</span><span class="num">${money(t.balance)}</span></div>${s0.limit ? `<div class="row" style="justify-content:space-between"><span class="muted row" style="gap:6px">自動斷電結算<span class="tip" tabindex="0" role="img" aria-label="單次最長限 ${s0.limit} 分鐘" data-tip="單次最長限 ${s0.limit} 分鐘">!</span></span><span class="num">${fhm(ss.start + s0.limit * 60000)}</span></div>` : ''}<div style="font-size:13px;color:#8A5300;background:#FFF8EB;border-radius:8px;padding:8px 10px">Demo 加速模擬用電。餘額扣到負數會立即斷電並結算。</div></section>`;
    if (U.step === 'end') return `<div class="phone" style="position:relative">${uHead(m)}<div class="pbody">${core}</div><div class="mask" style="align-items:flex-end;padding:0"><div class="modal" style="border-radius:20px 20px 0 0;max-width:440px"><h2 style="font-size:18px;font-weight:600">確定結束用電？</h2><p class="muted" style="margin:0">電表會立即斷電，並依本次用電結算扣款。</p><div class="row" style="justify-content:space-between;padding:14px;border-radius:10px;background:#F7F8FA;font-size:15px"><span>本次 <b class="num">${kwh1(k)} 度</b></span><span>約 <b class="num">${money(fee)}</b></span></div><div class="row"><button class="btn grow" style="height:50px" data-act="uContinue">繼續使用</button><button class="btn btn-d grow" style="height:50px" data-act="uEnd">確認結束</button></div></div></div></div>`;
    return `<div class="phone">${uHead(m)}<div class="pbody">${core}<button class="btn btn-d btn-lg" style="margin-top:8px" data-act="uAskEnd">結束用電</button><p class="muted" style="margin:0;text-align:center;font-size:13px">可以先關閉此頁，之後重新掃碼或到租客後台都能結束</p></div></div>`;
  }
  const filled = U.pin.length;
  const status = !m.online ? ['離線', 'c-amber'] : isLocked(m) ? ['鎖定中', 'c-red'] : ss ? ['使用中', 'c-blue'] : ['可使用', 'c-green'];
  const err = U.err ? `<div role="alert" class="card pad stack" style="gap:6px;border-color:#F1C0BB;background:#FFF7F6"><b style="color:#A8231A">${esc(U.err[0])}</b><span class="muted" style="font-size:13px;line-height:1.6">${U.err[1]}</span></div>` : '';
  return `<div class="phone">${uHead(m)}<div class="pbody">
<section class="card pad stack" style="gap:8px"><div class="row" style="justify-content:space-between">${chip(['公共電表', 'c-purple'])}${chip(status)}</div><div style="font-size:22px;font-weight:600">${esc(m.name)}</div><div class="muted" style="font-size:13px">${pf(priceOf(m))} 元/度・${s0.limit ? `單次最長 ${s0.limit} 分鐘・` : ''}費用從帳戶餘額扣除</div></section>
<div style="text-align:center"><h2>輸入你的用電密碼</h2><p class="muted" style="margin:6px 0 0;font-size:13px">4–6 位數字</p></div>
<div class="dots">${[0, 1, 2, 3, 4, 5].map((i) => `<i class="${i < filled ? 'on' : ''}${i >= 4 && i >= filled ? ' opt' : ''}"></i>`).join('')}</div>${err}
<div class="keys">${['1', '2', '3', '4', '5', '6', '7', '8', '9'].map((d) => `<button data-act="uKey" data-k="${d}">${d}</button>`).join('')}<button data-act="uKey" data-k="C" style="font-size:16px">清除</button><button data-act="uKey" data-k="0">0</button><button data-act="uKey" data-k="B" aria-label="刪除一位">⌫</button></div>
<button class="btn btn-p btn-lg" data-act="uStart"${filled < 4 ? ' disabled' : ''}>啟用電表</button>
<p class="muted" style="margin:0;text-align:center;font-size:13px">忘記密碼？請登入租客後台查看。<br><a href="#/login">← 回到選擇角色</a></p></div></div>`;
}

/* ---------- actions ---------- */
const ACT = {
  login(el) { const r = el.dataset.role; S.auth = { role: r }; save(); go(r === 'platform' ? '#/p/landlords' : r === 'landlord' ? '#/l/overview' : '#/t/home'); },
  switchRole() { S.auth = { role: null }; save(); go('#/login'); },
  menu(el) { const sh = el.closest('.shell'); const open = sh.classList.toggle('menu-open'); el.setAttribute('aria-expanded', open); el.setAttribute('aria-label', open ? '關閉選單' : '開啟選單'); },
  page(el) { PAGES[el.dataset.key] = +el.dataset.p; render(); const c = document.querySelector('.pager'); const card = c && c.closest('.card'); if (card && card.getBoundingClientRect().top < 0) card.scrollIntoView({ block: 'start' }); },
  alertOpen(el, e) { if (e) e.preventDefault(); alertSel = { k: el.dataset.k, id: el.dataset.id }; render(); },
  alertClose(el, e) { if (e) e.preventDefault(); alertSel = null; render(); },
  remindTopup(el) { const t = tenant(el.dataset.id); audit(actorName(), '租客與房間', `${t.room} ${t.name}`, '寄送儲值提醒 Email'); save(); toast(`已寄送儲值提醒給 ${t.name}`); },
  editSite(el) { const x = site(el.dataset.id); modal(`<h2>編輯設定・${esc(x.name)}</h2><form class="stack" style="gap:14px" data-form="siteEdit" data-id="${x.id}"><div class="row" style="align-items:flex-start"><label class="field grow">房間電價（元／度）<input class="input num" name="roomPrice" inputmode="decimal" required value="${pf(x.roomPrice)}"></label><label class="field grow">公共電價（元／度）<input class="input num" name="pubPrice" inputmode="decimal" required value="${pf(x.pubPrice)}"></label></div><div class="field">公共電表單次上限<div class="opts"><label class="opt"><input type="radio" name="limMode" value="on"${x.limit ? ' checked' : ''}><span><b>設定上限</b><small class="row" style="gap:6px;margin-top:4px"><input class="input num" name="limit" inputmode="numeric" value="${x.limit || 120}" style="width:90px;height:34px"> 分鐘</small></span></label><label class="opt"><input type="radio" name="limMode" value="off"${x.limit ? '' : ' checked'}><span><b>不限制</b><small>租客按「結束用電」或餘額用完才斷電</small></span></label></div></div><p class="muted" style="margin:0;font-size:13px">新電價從下一次結算開始計算，已結算的紀錄不受影響。修改會記錄在操作紀錄。</p><div id="seErr" class="err"></div><div class="row" style="justify-content:flex-end"><button type="button" class="btn" data-act="close">取消</button><button class="btn btn-p">儲存</button></div></form>`); },
  newSite() { modal(`<h2>新增場域</h2><form class="stack" style="gap:14px" data-form="addSite"><label class="field">房東<select class="input" name="landlord" required>${S.landlords.map((l) => `<option value="${l.id}">${esc(l.name)}</option>`).join('')}</select></label><label class="field">場域名稱<input class="input" name="name" required placeholder="例如：信義松仁套房"></label><label class="field">地址<input class="input" name="addr" required placeholder="場域地址"></label><div class="row" style="align-items:flex-start"><label class="field grow">房間電價<input class="input num" name="roomPrice" value="5.5" required></label><label class="field grow">公共電價<input class="input num" name="pubPrice" value="6.0" required></label></div><label class="field">公共電表單次上限（分鐘，填 0 表示不限制）<input class="input num" name="limit" value="120" required></label><label class="field">房間清單（以逗號或換行分隔）<textarea class="input" name="rooms" rows="3" placeholder="101, 102, 103"></textarea></label><p class="muted" style="margin:0;font-size:13px">建立後狀態為「建置中」，安裝電表後即可開始使用。電價與上限之後房東可自行調整。</p><div class="row" style="justify-content:flex-end"><button type="button" class="btn" data-act="close">取消</button><button class="btn btn-p">建立場域</button></div></form>`); },
  tenReset(el, e) { if (e) e.preventDefault(); tenF.st = 'all'; tenF.q = ''; S.ui.site = 'all'; save(); render(); },
  audReset(el, e) { if (e) e.preventDefault(); Object.assign(audF, { cat: 'all', actor: 'all', range: 'all', from: '', to: '', q: '' }); render(); },
  recReset(el, e) { if (e) e.preventDefault(); recF.tenant = 'all'; recF.range = 'month'; S.ui.site = 'all'; save(); render(); },
  exportRec() { toast('Demo 版不提供下載；正式版會依目前篩選條件匯出 Excel'); },
  goBack() { closeModal(); if (selLandlord || alertSel || tDrawer) { selLandlord = null; alertSel = null; tDrawer = null; render(); return; } let prev = navStack.pop(); while (prev !== undefined && (prev === location.hash || !prev)) prev = navStack.pop(); if (prev === undefined || prev === '#/login') { ACT.switchRole(); return; } navBacking = true; location.hash = prev; },
  goTo(el) { go(el.dataset.to); },
  tourStart() { tourStart(); },
  fToggle(el) { fOpen[el.dataset.key] = !fOpen[el.dataset.key]; el.parentElement.classList.toggle('f-open', fOpen[el.dataset.key]); },
  tOpenPay(el, e) { if (e) e.preventDefault(); tDrawer = { k: 'pay' }; render(); },
  tPayAgain() { tDrawer = { k: 'pay' }; render(); },
  tRecTab(el) { tRecTab = el.dataset.k; render(); },
  tOpen(el) { tDrawer = { k: el.dataset.k, id: el.dataset.id }; render(); },
  tClose(el, e) { if (e) e.preventDefault(); tDrawer = null; if (/^#\/t\/(receipt|pay|paid)/.test(location.hash)) go('#/t/home'); else render(); },
  logout(el, e) { e.preventDefault(); S.auth = { role: null }; save(); go('#/login'); },
  reset() { modal(`<h2>重置 Demo？</h2><p class="muted" style="margin:0">所有操作過的資料會還原成初始狀態，並回到登入頁。</p><div class="row" style="justify-content:flex-end"><button class="btn" data-act="close">取消</button><button class="btn btn-p" data-act="doReset">重置</button></div>`); },
  doReset() { closeModal(); resetDemo(); },
  impersonate() { audit('平台管理員', '租客與房間', myLandlord().name, '進入房東後台代為操作'); save(); go('#/l/overview'); },
  endImp() { go('#/p/landlords'); },
  openLandlord(el) { selLandlord = el.dataset.id; render(); },
  payDetail(el, e) { if (e) e.preventDefault(); const l = S.landlords.find((x) => x.id === el.dataset.id) || myLandlord(), m = el.dataset.m; const { total, rows } = payBreakdown(l, m); const h = payHistOf(l).find((x) => x.m === m); const st = m === curYM() ? '累計中，月結後撥款' : h && h.paid ? `已撥款・${h.paid}` : '待撥款';
    const sites = [...new Set(rows.map((r) => r.site))];
    const body = rows.length ? sites.map((sn) => { const rs = rows.filter((r) => r.site === sn); const sub = rs.reduce((a, r) => a + r.rf + r.pf, 0); return `<div class="pd-site"><div class="pd-sh"><div><b>${esc(sn)}</b><span class="muted">${rs.length} 位租客</span></div><b class="num">${money(sub)}</b></div><table class="t pd-t"><thead><tr><th scope="col">房號</th><th scope="col">租客</th><th scope="col" class="r">房間電表</th><th scope="col" class="r">公共電表</th><th scope="col" class="r">小計</th></tr></thead><tbody>${rs.map((r) => `<tr><td class="num">${esc(r.room)}</td><td>${esc(r.name)}</td><td class="num r">${money(r.rf)}</td><td class="num r">${r.pf ? money(r.pf) : '—'}</td><td class="num r">${money(r.rf + r.pf)}</td></tr>`).join('')}</tbody></table></div>`; }).join('') : '<p class="muted" style="margin:0">這個月沒有用電紀錄</p>';
    modal(`<div class="row" style="justify-content:space-between;align-items:flex-start"><div><h2>撥款明細・${m}</h2><div class="muted" style="margin-top:4px">${esc(l.name)}・${st}</div></div><button class="xbtn" data-act="close" aria-label="關閉">✕</button></div><div class="pd-sum"><div><span class="muted">${m === curYM() ? '目前已用電費' : '撥款金額'}</span><b class="num">${money(total)}</b></div><div><span class="muted">房間電表</span><span class="num">${money(rows.reduce((a, r) => a + r.rf, 0))}</span></div><div><span class="muted">公共電表</span><span class="num">${money(rows.reduce((a, r) => a + r.pf, 0))}</span></div></div><div class="pd-body">${body}</div><div class="row" style="justify-content:space-between"><span class="muted" style="font-size:13px">依租客實際用電扣款加總，不含尚未用掉的儲值餘額</span><button class="btn" data-act="exportPay">匯出 Excel</button></div>`, 'wide'); },
  exportPay() { toast('Demo 版不提供下載，正式版可匯出 Excel'); },
  markPaid(el) { const l = S.landlords.find((x) => x.id === el.dataset.id), p = payHistOf(l)[+el.dataset.i], po = payoutOf(l); modal(`<h2>登記撥款・${esc(l.name)}</h2><form class="stack" style="gap:14px" data-form="markPaid" data-id="${l.id}" data-i="${el.dataset.i}"><div class="kv" style="grid-template-columns:1fr"><div><span class="muted">月份</span><span class="num">${p.m}</span></div><div><span class="muted">撥款金額</span><span class="num">${money(p.used)}</span></div><div><span class="muted">轉入帳戶</span><span class="num">${esc(bankOf(po))} •••• ${esc(po.last4)}</span></div></div><label class="field">轉帳日期<input class="input num" type="date" name="date" required value="${fdate(Date.now()).replace(/\//g, '-')}"></label><label class="field">備註（選填，例如轉帳交易序號）<input class="input" name="note" maxlength="30"></label><p class="muted" style="margin:0;font-size:13px">請在完成網銀轉帳後再登記。登記後房東會在「撥款紀錄」看到入帳日期。</p><div class="row" style="justify-content:flex-end"><button type="button" class="btn" data-act="close">取消</button><button class="btn btn-p">確認已撥款</button></div></form>`); },
  closeDrawer(el, e) { if (e) e.preventDefault(); selLandlord = null; if (location.hash.startsWith('#/p/landlords/')) go('#/p/landlords'); else render(); },
  toggleLandlord(el) { const l = S.landlords.find((x) => x.id === el.dataset.id); l.status = l.status === '停用' ? '啟用' : '停用'; save(); toast(`已${l.status === '停用' ? '停用' : '啟用'} ${l.name}`); render(); },
  newLandlord() { modal(`<h2>新增房東</h2><form class="stack" style="gap:14px" data-form="addLandlord"><label class="field">稱呼或公司名稱<input class="input" name="name" required placeholder="例如：張先生、OO 物業"></label><div class="stack" style="gap:6px"><div class="row" style="align-items:flex-start"><label class="field grow">聯絡電話<input class="input num" name="phone" inputmode="tel"></label><label class="field grow">LINE ID<input class="input" name="line" autocapitalize="off"></label></div><p class="muted" style="margin:0;font-size:13px">電話和 LINE ID 至少填一個</p></div><div id="nlErr" class="err"></div><label class="field">登入 Email<input class="input" type="email" name="email" required></label><p class="muted" style="margin:0;font-size:13px">建立後系統會寄 Email 讓房東設定密碼。</p><div class="row" style="justify-content:flex-end"><button type="button" class="btn" data-act="close">取消</button><button class="btn btn-p">建立房東</button></div></form>`); },
  close() { closeModal(); },
  editPayout(el, e) { if (e) e.preventDefault(); payTarget = (el && el.dataset.id) || 'L1'; const l = S.landlords.find((x) => x.id === payTarget) || myLandlord(), po = payoutOf(l); modal(`<h2>撥款帳戶・${esc(l.name)}</h2><form class="stack" style="gap:14px" data-form="payout"><div class="row" style="align-items:flex-start"><label class="field" style="width:110px">銀行代號<input class="input num" name="code" required inputmode="numeric" maxlength="3" value="${esc(po.code || '')}"></label><label class="field grow">銀行名稱<input class="input" name="bank" required value="${esc(po.bank)}"></label></div><label class="field">分行<input class="input" name="branch" required value="${esc(po.branch)}"></label><label class="field">戶名<input class="input" name="holder" required value="${esc(po.holder)}"></label><label class="field">帳號（留空＝不變更，畫面只顯示末四碼）<input class="input num" name="acct" inputmode="numeric" placeholder="目前 •••• ${esc(po.last4)}"></label><p class="muted" style="margin:0;font-size:13px">撥款金額為上月已用電費，月結後由平台人工轉帳；租客尚未用掉的餘額不撥款。</p><div id="poErr" class="err"></div><div class="row" style="justify-content:flex-end"><button type="button" class="btn" data-act="close">取消</button><button class="btn btn-p">儲存</button></div></form>`); },
  scopeSite(el) { S.ui.site = el.dataset.id; save(); go(el.dataset.to); },
  meterTab(el) { meterTab = el.dataset.k; render(); },
  recTab(el) { recTab = el.dataset.k; render(); },
  unlockMeter(el) { const m = meter(el.dataset.id); m.lockedUntil = 0; m.fails = 0; audit(actorName(), '供電控制', m.name, '手動解除密碼鎖定'); save(); toast(`${m.name} 已解鎖`); render(); },
  reconnect(el) { const m = meter(el.dataset.id); m.online = true; let msg = `${m.name} 已恢復連線`; if (m.type === 'room') { const r = settleRoom(m, '補結算'); if (r) { msg += `，自動補結算 ${kwh1(r.kwh)} 度 −${money(r.fee)}`; audit('系統', '金額異動', m.name, `恢復連線，自動補結算 ${kwh1(r.kwh)} 度 −${money(r.fee)}`); } } else audit('系統', '供電控制', m.name, '電表恢復連線'); save(); toast(msg); render(); },
  forceEnd(el) { const ss = sessionOf(el.dataset.id); if (!ss) return; const r = settlePublic(ss); audit(actorName(), '供電控制', meter(ss.meterId).name, `強制結束使用並結算 ${kwh1(r.kwh)} 度 −${money(r.fee)}`); save(); toast('已強制結束並完成結算'); render(); },
  showLink(el) { const m = meter(el.dataset.id); const url = location.href.split('#')[0] + '#/u/' + m.id; modal(`<h2>解鎖連結・${esc(m.name)}</h2><p class="muted" style="margin:0">租客掃電表上的 QR Code，或打開這個連結，輸入用電密碼就能啟用。</p><div class="row"><input class="input grow num" readonly value="${esc(url)}" id="lk"><button class="btn btn-p" data-act="copyLink">複製</button></div><div class="row"><a class="btn" href="#/u/${m.id}" data-act="close">在此開啟（模擬掃碼）</a><button class="btn" data-act="close">關閉</button></div>`); },
  copyLink() { const v = document.getElementById('lk'); v.select(); (navigator.clipboard ? navigator.clipboard.writeText(v.value) : Promise.reject()).then(() => toast('已複製連結'), () => { document.execCommand && document.execCommand('copy'); toast('已複製連結'); }); },
  newMeter() { const sites = mySites(); modal(`<h2>新增電表</h2><form class="stack" style="gap:14px" data-form="addMeter"><label class="field">所屬場域<select class="input" name="site">${sites.map((x) => `<option value="${x.id}"${S.ui.site === x.id ? ' selected' : ''}>${esc(x.name)}</option>`).join('')}</select></label><label class="field">類型<select class="input" name="type" data-change="meterType"><option value="public">公共電表（輸入密碼啟用・用完即結算）</option><option value="room">房間電表（綁房間・每日 24:00 結算）</option></select></label><label class="field" id="fRoom" style="display:none">綁定房間<select class="input" name="room">${sites.map((x) => x.rooms.filter((r) => !S.meters.some((m) => m.type === 'room' && m.siteId === x.id && m.room === r)).map((r) => `<option value="${x.id}|${r}">${esc(x.name)}・${r} 房</option>`).join('')).join('')}</select></label><label class="field" id="fName">電表名稱<input class="input" name="name" placeholder="例如：2F 洗衣間 C"></label><label class="field">設備序號<input class="input num" name="serial" required value="CIC-1P-${Math.floor(10000 + Math.random() * 89999)}"></label><label class="field">單位電價（留空＝套用場域電價）<input class="input num" name="price" placeholder="例如 6.0"></label><div id="mErr" class="err"></div><div class="row" style="justify-content:flex-end"><button type="button" class="btn" data-act="close">取消</button><button class="btn btn-p">儲存電表</button></div></form>`); },
  selTenant(el) { go('#/l/tenants/' + el.dataset.id); },
  closeTenant(el, e) { if (e) e.preventDefault(); go('#/l/tenants'); },
  togglePin(el) { showPin[el.dataset.id] = !showPin[el.dataset.id]; render(); },
  toggleMyPin() { showPin.me = !showPin.me; render(); },
  editPin(el) { const t = tenant(el.dataset.id); modal(`<h2>修改用電密碼・${esc(t.name)}</h2><form class="stack" style="gap:14px" data-form="pin" data-id="${t.id}"><label class="field">新密碼（4–6 位數字）<input class="input num" name="pin" inputmode="numeric" maxlength="6" required value="${esc(t.pin)}" style="font-size:20px;letter-spacing:4px"></label><button type="button" class="btn" data-act="genPin" data-id="${t.id}">隨機產生</button><div id="pErr" class="err"></div><div class="row" style="justify-content:flex-end"><button type="button" class="btn" data-act="close">取消</button><button class="btn btn-p">儲存</button></div></form>`); },
  genPin(el) { const t = tenant(el.dataset.id); document.querySelector('[name=pin]').value = uniquePin(t.siteId); },
  cash(el) { const t = tenant(el.dataset.id); modal(`<h2>調整餘額・${t.room} ${esc(t.name)}</h2><p class="muted" style="margin:0">目前餘額 <b class="num" style="color:#364152">${money(t.balance)}</b>・上限 ${money(MAX_BAL)}</p><form class="stack" style="gap:14px" data-form="cash" data-id="${t.id}"><div class="opts"><label class="opt"><input type="radio" name="mode" value="add" checked><span><b>現金入帳</b><small>租客付現金給你，幫他儲值到帳戶</small></span></label><label class="opt"><input type="radio" name="mode" value="sub"><span><b>更正扣回</b><small>之前入帳金額打錯，把多加的扣回來</small></span></label></div><label class="field">金額<input class="input num" name="amount" inputmode="numeric" required placeholder="例如 1000"></label><div class="stack" style="gap:6px"><label class="field">備註<input class="input" name="note" maxlength="50" placeholder="選填，例如：12/11 租客本人交付現金"></label><p class="muted" style="margin:0;font-size:13px">選「更正扣回」時，請在備註寫原因</p></div><div id="cErr" class="err"></div><p class="muted" style="margin:0;font-size:13px">送出後會記錄在操作紀錄，並通知租客。</p><div class="row" style="justify-content:flex-end"><button type="button" class="btn" data-act="close">取消</button><button class="btn btn-p">確認送出</button></div></form>`); },
  settleNow(el) { const t = tenant(el.dataset.id), m = roomMeter(t); const r = settleRoom(m, '立即結算'); if (r) { audit(actorName(), '金額異動', `${t.room} 房間`, `立即結算 ${kwh1(r.kwh)} 度 −${money(r.fee)}`); toast(`已結算 ${kwh1(r.kwh)} 度，扣款 ${money(r.fee)}`); } else toast('目前沒有需要結算的用電'); save(); render(); },
  newTenant(el, e) { if (e) e.preventDefault(); const sites = mySites(); const empty = []; sites.forEach((x) => x.rooms.forEach((r) => { if (!occupant(x.id, r)) empty.push([x, r]); })); if (!empty.length) { toast('目前沒有空房可入住'); return; } const firstSite = empty[0][0].id; modal(`<h2>新增租客</h2><form class="stack" style="gap:14px" data-form="addTenant"><label class="field">稱呼<input class="input" name="name" required placeholder="例如：王先生、陳小姐"></label><div class="row"><label class="field grow">手機<input class="input num" name="phone" required placeholder="09xx-xxx-xxx"></label><label class="field grow">Email<input class="input" type="email" name="email" required></label></div><label class="field">入住房間（空房）<select class="input" name="room" data-change="ntRoom">${empty.map(([x, r]) => `<option value="${x.id}|${r}">${esc(x.name)}・${r} 房</option>`).join('')}</select></label><label class="field">用電密碼（預設為房號補 0，4–6 位數字，可修改）<input class="input num" name="pin" required value="${String(empty[0][1]).padStart(4, '0')}" maxlength="6" style="letter-spacing:3px"></label><div id="tErr" class="err"></div><p class="muted" style="margin:0;font-size:13px">建立後系統會寄 Email 讓租客設定登入密碼。</p><div class="row" style="justify-content:flex-end"><button type="button" class="btn" data-act="close">取消</button><button class="btn btn-p">建立租客</button></div></form>`); },
  dailySettle() { let n = 0, sum = 0; scopedMeters().filter((m) => m.type === 'room' && m.online).forEach((m) => { const r = settleRoom(m, ''); if (r) { n++; sum += r.fee; } }); audit('系統', '金額異動', S.ui.site === 'all' ? '全部場域' : site(S.ui.site).name, `執行每日結算：${n} 間房、共 ${money(sum)}`); save(); toast(`已結算 ${n} 間房，共 ${money(sum)}`); render(); },
  moSettle(el) { const t = tenant(el.dataset.id), m = roomMeter(t); const r = settleRoom(m, '退租結算') || { start: m.lastSettle, end: Date.now(), kwh: 0, fee: 0 }; moveState[t.id] = { settled: r }; audit(actorName(), '金額異動', `${t.room} 房間`, `退租立即結算 ${kwh1(r.kwh)} 度 −${money(r.fee)}`); save(); render(); },
  moConfirm(el) { const t = tenant(el.dataset.id); const how = (document.querySelector('[name=refund]:checked') || {}).value || '現金退還'; const note = (document.getElementById('moNote') || {}).value || ''; if (t.balance > 0 && how !== '不退款（依租約）') { const amt0 = t.balance; t.balance = 0; S.topups.unshift({ id: uid('RF'), t: Date.now(), tenantId: t.id, method: '退款（' + how + '）', amount: -amt0, status: '成功', note, after: 0 }); audit(actorName(), '金額異動', `${t.room} ${t.name}`, `退租${how} −${money(amt0)}${note ? '・' + note : ''}`); } t.status = '已退租'; t.moveOut = Date.now(); t.pin = ''; audit(actorName(), '租客與房間', `${t.room} ${t.name}`, `辦理退租，${t.room} 房改為空房`); delete moveState[t.id]; save(); toast(`${t.name} 已退租，${t.room} 房改為空房`); go('#/l/tenants'); },
  amt(el) { amt = +el.dataset.v; render(); },
  toggleLine() { const t = me(); t.line = !t.line; if (!t.line) Object.keys(t.notify).forEach((k) => { t.notify[k][1] = false; }); save(); toast(t.line ? 'LINE 已綁定（Demo）' : '已解除 LINE 綁定'); render(); },
  print() { toast('Demo：正式版會產生 PDF 供下載'); },
  mailReceipt() { toast(`交易明細已寄到 ${me().email}（Demo）`); },
  uKey(el) { const k = el.dataset.k; if (k === 'C') U.pin = ''; else if (k === 'B') U.pin = U.pin.slice(0, -1); else if (U.pin.length < 6) U.pin += k; U.err = null; render(); },
  uStart() {
    const m = meter(U.meterId), s0 = site(m.siteId);
    if (!m.online) { U.err = ['電表目前離線', '請稍後再試，或改用其他公共電表。']; return render(); }
    if (isLocked(m)) { U.err = ['這台電表已暫時鎖定', `密碼連續錯誤太多次，將於 ${fhm(m.lockedUntil)} 自動解除，或請房東從後台解鎖。`]; return render(); }
    const t = S.tenants.find((x) => x.status === '入住' && x.siteId === m.siteId && x.pin && x.pin === U.pin);
    if (!t) { m.fails = (m.fails || 0) + 1; if (m.fails >= 5) { m.lockedUntil = Date.now() + LOCK_MS; m.fails = 0; audit('系統', '供電控制', m.name, '密碼連續錯誤 5 次，鎖定 5 分鐘'); U.err = ['這台電表已暫時鎖定', `密碼連續錯誤 5 次，將於 ${fhm(m.lockedUntil)} 自動解除，或請房東從後台解鎖。`]; } else U.err = ['密碼不正確', `還可以再試 ${5 - m.fails} 次。連續錯誤 5 次，這台電表會鎖定 5 分鐘。`]; U.pin = ''; save(); return render(); }
    m.fails = 0;
    const cur = sessionOf(m.id);
    if (cur && cur.tenantId === t.id) { U.step = 'active'; U.tenantId = t.id; save(); return render(); }
    if (cur) { const free = S.meters.filter((x) => x.type === 'public' && x.siteId === m.siteId && x.online && !isLocked(x) && !sessionOf(x.id)); U.err = ['目前有其他租客使用中', free.length ? `請稍後再試，或改用 ${free.map((x) => `<a href="#/u/${x.id}">${esc(x.name)}</a>`).join('、')}。` : '請稍後再試。']; U.pin = ''; return render(); }
    if (t.balance < MIN_START) { U.err = ['帳戶餘額不足', `你的餘額 ${money(t.balance)}，需達 ${money(MIN_START)} 才能啟用。請登入租客後台儲值。`]; U.pin = ''; return render(); }
    S.sessions.push({ meterId: m.id, tenantId: t.id, start: Date.now() }); U.step = 'active'; U.tenantId = t.id; U.pin = ''; save(); render();
  },
  uAskEnd() { U.step = 'end'; render(); },
  uContinue() { U.step = 'active'; render(); },
  uEnd() { const ss = sessionOf(U.meterId); if (ss) { U.doneRec = settlePublic(ss); U.step = 'done'; save(); } render(); },
  uAgain() { U = { pin: '', err: null, step: 'pin', doneRec: null, meterId: U.meterId }; go(S.auth.role === 'tenant' ? '#/t/home' : '#/u/' + U.meterId); }
};
function uniquePin(siteId) { let p; do { p = String(Math.floor(1000 + Math.random() * 9000)); } while (S.tenants.some((t) => t.status === '入住' && t.siteId === siteId && t.pin === p)); return p; }

const FORMS = {
  markPaid(f) { const l = S.landlords.find((x) => x.id === f.dataset.id), p = payHistOf(l)[+f.dataset.i]; const d = Object.fromEntries(new FormData(f)); p.paid = String(d.date).replace(/-/g, '/'); p.note = String(d.note || '').trim(); audit(actorName(), '金額異動', l.name, `登記 ${p.m} 撥款 ${money(p.used)}・${p.paid}`); save(); closeModal(); toast('已登記撥款'); render(); },
  payout(f) { const l = S.landlords.find((x) => x.id === payTarget) || myLandlord(), po = payoutOf(l); const d = Object.fromEntries(new FormData(f)); const acct = String(d.acct || '').replace(/\D/g, ''); if (d.acct && acct.length < 6) { document.getElementById('poErr').textContent = '請輸入完整帳號'; return; } const code = String(d.code || '').replace(/\D/g, ''); if (code.length !== 3) { document.getElementById('poErr').textContent = '銀行代號為 3 位數字'; return; } l.payout = { code, bank: d.bank.trim(), branch: d.branch.trim(), holder: d.holder.trim(), last4: acct ? acct.slice(-4) : po.last4 }; audit(actorName(), '金額異動', l.name, `修改撥款帳戶：${bankOf(l.payout)} •••• ${l.payout.last4}`); save(); closeModal(); toast('撥款帳戶已更新'); render(); },
  addSite(f) { const d = Object.fromEntries(new FormData(f)); const rooms = d.rooms.split(/[\s,，、]+/).map((x) => x.trim()).filter(Boolean); const l = S.landlords.find((x) => x.id === d.landlord) || myLandlord(); if (l.id === 'L1') { const id = 'S' + (S.sites.length + 1) + uid(''); S.sites.push({ id, landlord: 'L1', name: d.name.trim(), addr: d.addr.trim(), roomPrice: +d.roomPrice || 5.5, pubPrice: +d.pubPrice || 6, limit: Math.max(0, Math.round(+d.limit || 0)), rooms, status: '建置中' }); } else S.otherSites.push({ name: d.name.trim(), landlord: l.name, area: d.addr.trim().slice(0, 6), rooms: rooms.length, rm: 0, pm: 0, tenants: 0, topup: 0, status: '建置中' }); if (l.fixed) l.fixed.sites = (l.fixed.sites || 0) + 1; audit(actorName(), '租客與房間', d.name, `為${l.name}建立場域（${rooms.length} 間房），待安裝電表`); save(); closeModal(); toast(`已建立場域「${d.name}」`); render(); },
  siteEdit(f) { const x = site(f.dataset.id); const d = Object.fromEntries(new FormData(f)); const rp = +d.roomPrice, pp = +d.pubPrice, lim = d.limMode === 'off' ? 0 : Math.round(+d.limit); const e = document.getElementById('seErr'); if (!(rp > 0 && rp < 20 && pp > 0 && pp < 20)) { e.textContent = '電價請輸入 0～20 之間的數字'; return; } if (lim !== 0 && !(lim >= 10 && lim <= 600)) { e.textContent = '單次上限請輸入 10～600 分鐘'; return; } const ch = []; if (rp !== x.roomPrice) ch.push(`房間電價 ${pf(x.roomPrice)}→${pf(rp)}`); if (pp !== x.pubPrice) ch.push(`公共電價 ${pf(x.pubPrice)}→${pf(pp)}`); const lt = (v) => v ? `${v} 分` : '不限制'; if (lim !== x.limit) ch.push(`單次上限 ${lt(x.limit)}→${lt(lim)}`); Object.assign(x, { roomPrice: rp, pubPrice: pp, limit: lim }); if (ch.length) audit(actorName(), '金額異動', x.name, '修改場域設定：' + ch.join('、')); save(); closeModal(); toast(ch.length ? '場域設定已更新，下一次結算起生效' : '沒有變更'); render(); },
  addLandlord(f) { const d = Object.fromEntries(new FormData(f)); d.phone = String(d.phone || '').trim(); d.line = String(d.line || '').trim(); if (!d.phone && !d.line) { document.getElementById('nlErr').textContent = '請填寫聯絡電話或 LINE ID'; return; } S.landlords.push({ id: uid('L'), name: d.name, phone: d.phone, line: d.line, email: d.email, status: '建置中', joined: fdate(Date.now()), fixed: { sites: 0, meters: 0, tenants: 0, topup: 0 } }); save(); closeModal(); toast(`已建立房東「${d.name}」`); render(); },
  addMeter(f) {
    const d = Object.fromEntries(new FormData(f)); const err = (m) => { document.getElementById('mErr').textContent = m; };
    if (S.meters.some((m) => m.serial === d.serial)) return err('這個設備序號已經存在');
    const price = d.price ? +d.price : null; if (d.price && !(price > 0)) return err('電價格式不正確');
    if (d.type === 'room') { if (!d.room) return err('沒有可綁定的空房間'); const [sid, r] = d.room.split('|'); S.meters.push({ id: 'M' + uid(''), siteId: sid, type: 'room', name: r + ' 房間', room: r, serial: d.serial, online: true, lastSettle: Date.now(), rate: 0.3, price }); }
    else { if (!d.name.trim()) return err('請輸入電表名稱'); S.meters.push({ id: 'P' + uid(''), siteId: d.site, type: 'public', name: d.name.trim(), serial: d.serial, online: true, fails: 0, lockedUntil: 0, price }); }
    audit(actorName(), '供電控制', d.type === 'room' ? d.room.split('|')[1] + ' 房間' : d.name, `新增電表 ${d.serial}`); save(); closeModal(); toast('電表已新增'); render();
  },
  pin(f) { const t = tenant(f.dataset.id); const p = new FormData(f).get('pin').trim(); const e = document.getElementById('pErr'); if (!/^\d{4,6}$/.test(p)) { e.textContent = '密碼必須是 4–6 位數字'; return; } const dup = S.tenants.find((x) => x.id !== t.id && x.status === '入住' && x.siteId === t.siteId && x.pin === p); if (dup) { e.textContent = `這組密碼已被 ${dup.room} ${dup.name} 使用，請換一組`; return; } t.pin = p; audit(actorName(), '密碼', `${t.room} ${t.name}`, '修改用電密碼'); save(); closeModal(); toast('用電密碼已更新，並已通知租客'); render(); },
  cash(f) { const t = tenant(f.dataset.id); const d = Object.fromEntries(new FormData(f)); const n = Math.round(+String(d.amount).replace(/,/g, '')); const e = document.getElementById('cErr'); if (!(n > 0)) { e.textContent = '請輸入正確金額'; return; } if (d.mode === 'add' && t.balance + n > MAX_BAL) { e.textContent = `儲值後會超過餘額上限 ${money(MAX_BAL)}`; return; } if (d.mode === 'sub' && !d.note.trim()) { e.textContent = '更正扣回請在備註寫原因'; return; } addTopup(t, d.mode === 'add' ? n : -n, d.mode === 'add' ? '現金（管理員入帳）' : '更正扣回', d.note.trim(), actorName()); save(); closeModal(); toast(`${t.name} 目前餘額 ${money(t.balance)}`); render(); },
  addTenant(f) {
    const d = Object.fromEntries(new FormData(f)); const [sid, r] = d.room.split('|'); const e = document.getElementById('tErr');
    if (!/^\d{4,6}$/.test(d.pin)) { e.textContent = '用電密碼必須是 4–6 位數字'; return; }
    const dup = S.tenants.find((x) => x.status === '入住' && x.siteId === sid && x.pin === d.pin); if (dup) { e.textContent = `這組密碼已被 ${dup.room} ${dup.name} 使用，請換一組`; return; }
    const id = 'T' + uid(''); S.tenants.push({ id, name: d.name.trim(), siteId: sid, room: r, balance: 0, pin: d.pin, phone: d.phone, email: d.email, status: '入住', moveIn: Date.now(), notify: { low: [true, false], cut: [true, false], topup: [true, false], pin: [true, false], out: [true, false] }, line: false });
    const m = S.meters.find((x) => x.type === 'room' && x.siteId === sid && x.room === r); if (m) m.lastSettle = Date.now();
    audit(actorName(), '租客與房間', `${r} ${d.name}`, `新增租客，入住 ${site(sid).name} ${r} 房`); save(); closeModal(); toast(`已新增租客 ${d.name}`); go('#/l/tenants/' + id);
  },
  pay(f) {
    const t = me(); const card = new FormData(f).get('card').replace(/\D/g, ''); const e = document.getElementById('payErr');
    if (card.length < 12) { e.textContent = '請輸入正確的卡號'; return; }
    if (t.balance + amt > MAX_BAL) { e.textContent = `儲值後會超過餘額上限 ${money(MAX_BAL)}，請選擇較小的金額`; return; }
    let rec;
    if (card.endsWith('0000')) { rec = { id: uid('CC'), t: Date.now(), tenantId: t.id, method: '信用卡', amount: amt, status: '失敗', after: t.balance }; S.topups.unshift(rec); }
    else { rec = addTopup(t, amt, '信用卡', '•••• ' + card.slice(-4)); }
    save(); tDrawer = { k: 'pay', res: rec.id }; if (!/^#\/t\/home/.test(location.hash)) go('#/t/home'); else render();
  }
};

/* ---------- events ---------- */
document.addEventListener('click', (e) => { const el = e.target.closest('[data-act]'); if (!el) return; const f = ACT[el.dataset.act]; if (!f) return; if (el.tagName === 'A' && el.getAttribute('href') === '#') e.preventDefault(); f(el, e); });
document.addEventListener('submit', (e) => { const f = e.target.closest('[data-form]'); if (!f) return; e.preventDefault(); FORMS[f.dataset.form](f); });
document.addEventListener('change', (e) => {
  const el = e.target; const k = el.dataset.change; if (!k) return;
  if (k === 'site') { S.ui.site = el.value; save(); render(); }
  if (k === 'recF') { recF[el.dataset.k] = el.value; if (el.dataset.k === 'range' && el.value === 'custom' && !recF.from) { const d = new Date(); recF.from = `${d.getFullYear()}-${p2(d.getMonth() + 1)}-01`; recF.to = `${d.getFullYear()}-${p2(d.getMonth() + 1)}-${p2(d.getDate())}`; } for (const x in PAGES) delete PAGES[x]; render(); }
  if (k === 'meterSt') { meterSt = el.value; render(); }
  if (k === 'audF') { audF[el.dataset.k] = el.value; if (el.dataset.k === 'range' && el.value === 'custom' && !audF.from) { const d = new Date(); audF.from = `${d.getFullYear()}-${p2(d.getMonth() + 1)}-01`; audF.to = `${d.getFullYear()}-${p2(d.getMonth() + 1)}-${p2(d.getDate())}`; } for (const x in PAGES) delete PAGES[x]; render(); }
  if (k === 'tenF') { tenF.st = el.value; for (const x in PAGES) delete PAGES[x]; render(); }
  if (k === 'ntRoom') { const pin = el.form && el.form.querySelector('[name=pin]'); if (pin) pin.value = String(el.value.split('|')[1]).padStart(4, '0'); return; }
  if (k === 'pageSize') { S.ui.pageSize = +el.value; for (const x in PAGES) delete PAGES[x]; save(); render(); }
  if (k === 'perm') { myLandlord().perms[el.dataset.k] = el.checked; save(); toast('權限已更新'); }
  if (k === 'notify') { me().notify[el.dataset.k][+el.dataset.i] = el.checked; save(); toast('通知設定已儲存'); }
  if (k === 'meterType') { const room = el.value === 'room'; document.getElementById('fRoom').style.display = room ? '' : 'none'; document.getElementById('fName').style.display = room ? 'none' : ''; }
});
let qTimer;
document.addEventListener('input', (e) => { if (e.target.dataset.input === 'tenQ') { tenF.q = e.target.value.trim(); clearTimeout(qTimer); qTimer = setTimeout(() => { for (const x in PAGES) delete PAGES[x]; render(); const i = document.querySelector('[data-input=tenQ]'); if (i) { i.focus(); i.setSelectionRange(i.value.length, i.value.length); } }, 250); return; } if (e.target.dataset.input === 'audQ') { audF.q = e.target.value.trim(); clearTimeout(qTimer); qTimer = setTimeout(() => { for (const x in PAGES) delete PAGES[x]; render(); const i = document.querySelector('[data-input=audQ]'); if (i) { i.focus(); i.setSelectionRange(i.value.length, i.value.length); } }, 250); return; } if (e.target.dataset.input === 'meterQ') { meterQ = e.target.value.trim(); clearTimeout(qTimer); qTimer = setTimeout(() => { render(); const i = document.querySelector('[data-input=meterQ]'); if (i) { i.focus(); i.setSelectionRange(i.value.length, i.value.length); } }, 250); } });


/* ---------- guided tour ---------- */
let TOUR = null;
const lastYM = () => { const d = new Date(); d.setDate(1); d.setMonth(d.getMonth() - 1); return `${d.getFullYear()}/${p2(d.getMonth() + 1)}`; };
const endTourSessions = () => { S.sessions = S.sessions.filter((x) => !x.tour); };
const tourStartSession = () => { endTourSessions(); U = { pin: '0203', err: null, step: 'pin', doneRec: null, meterId: 'P0002' }; ACT.uStart(); const ss = sessionOf('P0002'); if (ss) { ss.tour = true; ss.start = Date.now() - 38 * 60000; save(); } render(); };
const cardOf = (sel) => () => { const el = document.querySelector(sel); return el && (el.closest('.card') || el); };
const TOUR_STEPS = [
  { hv: '.role', role: null, h: '#/login', who: '開始', t: '一套系統，三種角色', d: '平台管理員管理房東與金流，房東管理場域與租客，租客自己儲值、查用電。公共電表則是掃 QR Code、輸入用電密碼就能使用。', spot: '.lr .stack' },
  { say: '進入平台管理員', hv: 'tbody tr', via: '.role[data-role=platform]', role: 'platform', h: '#/p/landlords', who: '平台管理員', t: '房東管理', d: '平台看得到所有房東的場域、電表、租客數，以及本月累計應撥給房東的金額。', spot: cardOf('.main table') },
  { say: '打開吳先生的資料', hv: '.drawer-b h3', via: 'tr[data-act=openLandlord][data-id=L1]', role: 'platform', h: '#/p/landlords/L1', who: '平台管理員', t: '房東詳細資料', d: '點開房東可以看聯絡方式、管理的場域、撥款帳戶，以及每個月的撥款紀錄。', spot: '.drawer' },
  { say: '查看上個月撥款明細', hv: '.modal .pd-sh', via: () => document.querySelector(`.drawer [data-act=payDetail][data-m="${lastYM()}"]`) || document.querySelector('.drawer [data-act=payDetail]'), role: 'platform', h: '#/p/landlords', who: '平台管理員', t: '撥款明細', d: '每一筆撥款都能展開到每位租客：房間電表與公共電表各用了多少，加總就是撥給房東的金額。', after: () => { selLandlord = 'L1'; render(); ACT.payDetail({ dataset: { id: 'L1', m: lastYM() } }); }, spot: '.modal' },
  { say: '前往金流對帳', hv: '.rule li', via: 'a.nav[href="#/p/payouts"]', role: 'platform', h: '#/p/payouts', who: '平台管理員', t: '金流對帳', d: '租客儲值先進平台帳戶，月結後再依實際用掉的電費，由平台轉帳給房東。', spot: '.rule' },
  { say: '切換到房東後台', hv: '.list-item', role: 'landlord', h: '#/l/overview', who: '房東', t: '房東總覽', d: '登入就看到需要處理的事：餘額不足斷電、餘額偏低、電表離線、密碼鎖定，一眼掌握。', spot: () => { const a = document.querySelector('[data-act=alertOpen]'); return a && a.closest('.card'); } },
  { say: '查看餘額不足提醒', hv: '.drawer-b h3', via: '[data-act=alertOpen][data-id=T4]', role: 'landlord', h: '#/l/overview', who: '房東', t: '點開就知道怎麼處理', d: '每則提醒都附上建議的處理步驟與租客聯絡方式，可以直接寄送儲值提醒，或登記現金入帳。', after: () => { alertSel = { k: 't', id: 'T4' }; render(); }, spot: '.drawer' },
  { say: '前往電表管理', hv: 'tbody tr', via: 'a.nav[href="#/l/meters"]', role: 'landlord', h: '#/l/meters', who: '房東', t: '電表管理', d: '房間電表綁定房間，每天 24:00 自動結算；公共電表開放同場域租客，用完當下結算。可依場域、狀態篩選。', spot: cardOf('.main table') },
  { say: '打開租客管理', hv: '.drawer-b h3', via: 'a.nav[href="#/l/tenants"]', role: 'landlord', h: '#/l/tenants/T1', who: '房東', t: '租客管理', d: '每位租客的餘額、用電密碼、房間電表與儲值結算紀錄都在這裡，也能立即結算或辦理退租。', spot: '.drawer' },
  { say: '前往儲值結算', hv: '.filters select, .tb-f select', via: 'a.nav[href="#/l/records"]', role: 'landlord', h: '#/l/records', who: '房東', t: '儲值結算紀錄', d: '所有儲值與每日結算都有紀錄，可以依場域、租客、期間篩選，並匯出 Excel。', spot: '.sumbar' },
  { say: '前往操作紀錄', hv: 'tbody tr', via: 'a.nav[href="#/l/audit"]', role: 'landlord', h: '#/l/audit', who: '房東', t: '操作紀錄', d: '金額、密碼、供電的每一個操作都會留下紀錄：誰、在什麼時間、做了什麼。', spot: cardOf('.main table') },
  { say: '切換到租客後台', hv: '.t-top > *', role: 'tenant', h: '#/t/home', who: '租客', t: '租客總覽', d: '租客隨時看得到帳戶餘額與自己的用電密碼，以及每天的結算紀錄。', spot: '.t-top' },
  { say: '點選儲值', hv: '.amts button', via: '[data-act=tOpenPay]', role: 'tenant', h: '#/t/pay', who: '租客', t: '線上儲值', d: '選擇金額、刷卡付款，餘額馬上入帳。因餘額不足斷電的房間，儲值後會自動恢復供電。', spot: '.drawer' },
  { say: '掃描洗衣機上的 QR Code', role: null, h: '#/u/P0002', who: '公共電表', t: '掃碼使用公共電表', d: '租客掃洗衣機上的 QR Code，輸入自己的用電密碼。密碼連錯 5 次會鎖定 5 分鐘。', after: () => { endTourSessions(); U = { pin: '', err: null, step: 'pin', doneRec: null, meterId: 'P0002' }; render(); }, act: async () => { curSay('輸入用電密碼 0203'); for (const d of '0203') { if (!TOUR || TOUR.i !== 13) return; await curClick(document.querySelector(`[data-act=uKey][data-k="${d}"]`), 380); if (!TOUR || TOUR.i !== 13) return; U.pin += d; render(); } curSay(''); }, spot: '.phone' },
  { say: '啟用電表', via: '[data-act=uStart]', role: null, h: '#/u/P0002', who: '公共電表', t: '使用中即時計費', d: '啟用後即時顯示使用時間、度數與費用。餘額用完或超過單次上限，會自動斷電。', after: tourStartSession, spot: '.phone' },
  { say: '結束用電', via: '[data-act=uAskEnd]', role: null, h: '#/u/P0002', who: '公共電表', t: '用完立即結算', d: '按下結束用電，系統馬上從餘額扣款，並顯示這次的結算明細。', after: () => { if (!sessionOf('P0002')) tourStartSession(); U.step = 'active'; U.tenantId = 'T1'; ACT.uEnd(); }, spot: '.phone' },
  { say: '回到角色選擇', role: null, h: '#/login', who: '導覽結束', t: '換你試試看', d: '導覽結束後資料會還原。選擇任一角色就能自由操作，隨時可以按「重置」回到初始資料。', spot: '.lr .stack', last: true },
];

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
function curEl() { let c = document.getElementById('tour-cur'); if (!c) { c = document.createElement('div'); c.id = 'tour-cur'; c.innerHTML = '<span class="tc-say"></span><svg width="26" height="26" viewBox="0 0 24 24"><path d="M5 3l14 8.2-6.3 1.4L9.6 19z" fill="#2B3440" stroke="#fff" stroke-width="1.6" stroke-linejoin="round"/></svg>'; document.body.appendChild(c); const x = innerWidth * 0.5, y = innerHeight * 0.55; c.style.transform = `translate(${x}px,${y}px)`; TOUR.cx = x; TOUR.cy = y; } return c; }
const visible = (el) => { if (!el) return false; const r = el.getBoundingClientRect(); if (!r.width || !r.height) return false; const cs = getComputedStyle(el); return cs.visibility !== 'hidden' && !el.closest('[hidden]'); };
async function curTo(el, ms, fx, fy) {
  if (!TOUR || !visible(el)) return false;
  let r = el.getBoundingClientRect();
  if (r.top < 50 || r.bottom > innerHeight - 40) { el.scrollIntoView({ block: 'center', behavior: 'smooth' }); await sleep(450); if (!TOUR) return false; r = el.getBoundingClientRect(); }
  const x = fx == null ? r.left + Math.min(r.width / 2, 90) : r.left + r.width * fx; let y = fy == null ? r.top + r.height / 2 : r.top + r.height * fy;
  const c = curEl(); y = Math.max(12, Math.min(innerHeight - 12, y)); const d = Math.hypot(x - TOUR.cx, y - TOUR.cy); const t = ms || Math.max(450, Math.min(1000, d * 1.2));
  c.style.transition = `transform ${t}ms cubic-bezier(.45,.05,.25,1)`; c.style.transform = `translate(${x}px,${y}px)`; c.classList.add('on'); TOUR.cx = x; TOUR.cy = y;
  await sleep(t + 60); return true;
}
async function curClick(el, ms) {
  if (!(await curTo(el, ms))) return false;
  const c = curEl(); c.classList.add('down'); const w = document.createElement('div'); w.className = 'tour-ripple'; w.style.left = TOUR.cx + 'px'; w.style.top = TOUR.cy + 'px'; document.body.appendChild(w); setTimeout(() => w.remove(), 650);
  el.classList.add('tour-press'); await sleep(260); c.classList.remove('down'); el.classList.remove('tour-press'); await sleep(120); return true;
}

function curSay(t) { const c = curEl(); const b = c.querySelector('.tc-say'); if (t) { b.textContent = t; c.classList.add('say'); c.classList.toggle('say-l', TOUR.cx > innerWidth - 240); } else c.classList.remove('say'); }
async function tourHover(i) {
  const st = TOUR_STEPS[i]; if (!st.hv) return;
  const spot = TOUR.spotEl || document; const list = [...(spot.querySelectorAll ? spot : document).querySelectorAll(st.hv)].filter(visible).slice(0, 4);
  const pick = list.length ? list : [...document.querySelectorAll(st.hv)].filter(visible).slice(0, 4);
  for (const el of pick) {
    if (!TOUR || TOUR.i !== i || TOUR.hvStop) break;
    document.querySelectorAll('.tour-hover').forEach((x) => x.classList.remove('tour-hover'));
    if (!(await curTo(el, 650))) continue; if (!TOUR || TOUR.i !== i || TOUR.hvStop) break;
    el.classList.add('tour-hover'); await sleep(850);
  }
  document.querySelectorAll('.tour-hover').forEach((x) => x.classList.remove('tour-hover'));
}
function ringLoop() {
  if (!TOUR) { const r = document.getElementById('tour-ring'); if (r) r.remove(); return; }
  let r = document.getElementById('tour-ring'); if (!r) { r = document.createElement('div'); r.id = 'tour-ring'; document.body.appendChild(r); }
  const el = TOUR.spotEl;
  if (el && el.isConnected) { const b = el.getBoundingClientRect(), g = innerWidth < 600 ? 6 : 12, L = Math.max(4, b.left - g), R = Math.min(innerWidth - 4, b.right + g); r.style.cssText = `left:${L}px;top:${b.top - g}px;width:${R - L}px;height:${b.height + g * 2}px`; r.classList.add('on'); } else r.classList.remove('on');
  requestAnimationFrame(ringLoop);
}
async function tourAdvance(to) {
  if (!TOUR || TOUR.busy) return; if (to > TOUR_STEPS.length - 1) { tourEnd(); return; }
  const st = TOUR_STEPS[to];
  if (to === TOUR.i + 1 && (st.via || st.say)) { TOUR.busy = true; TOUR.hvStop = true; document.querySelectorAll('.tour-hover').forEach((x) => x.classList.remove('tour-hover')); const el = st.via && (typeof st.via === 'function' ? st.via() : document.querySelector(st.via)); if (st.say) curSay(st.say); if (!(el && visible(el) && (await curClick(el)))) await sleep(900); if (!TOUR) return; TOUR.busy = false; }
  tourGo(to);
}
async function tourPost(i) {
  if (!TOUR || TOUR.i !== i) return; const st = TOUR_STEPS[i]; TOUR.busy = true;
  await sleep(650);
  if (TOUR && TOUR.i === i) { curSay(''); if (st.act) await st.act(); }
  if (TOUR && TOUR.i === i) { TOUR.busy = false; TOUR.el = 0; TOUR.hvStop = false; tourHover(i); }
}
function tourBox() {
  let el = document.getElementById('tour');
  if (!el) {
    el = document.createElement('div'); el.id = 'tour'; el.className = 'tour'; el.setAttribute('role', 'dialog'); el.setAttribute('aria-label', '自動導覽');
    el.addEventListener('click', (e) => { const b = e.target.closest('[data-t]'); if (!b || (TOUR.busy && b.dataset.t !== 'end' && b.dataset.t !== 'play')) return; const k = b.dataset.t; if (k === 'prev') tourGo(TOUR.i - 1); else if (k === 'next') tourAdvance(TOUR.i + 1); else if (k === 'play') { TOUR.playing = !TOUR.playing; if (TOUR.playing && TOUR.i >= TOUR_STEPS.length - 1) { tourGo(0); return; } tourPaint(); } else if (k === 'end') tourEnd(); else if (k === 'dot') tourGo(+b.dataset.i); });
    document.body.appendChild(el);
  }
  return el;
}
function tourPaint() {
  const st = TOUR_STEPS[TOUR.i], n = TOUR_STEPS.length, last = TOUR.i === n - 1;
  tourBox().innerHTML = `<div class="tour-h"><span class="tour-who">${st.who}</span><span class="tour-n num">${TOUR.i + 1} / ${n}</span><button class="tour-x" data-t="end" aria-label="結束導覽">${ic('x', 16)}</button></div>
<h3>${st.t}</h3><p>${st.d}</p>
<div class="tour-dots">${TOUR_STEPS.map((_, i) => `<button data-t="dot" data-i="${i}" class="${i < TOUR.i ? 'done' : i === TOUR.i ? 'on' : ''}" aria-label="第 ${i + 1} 步"><i style="width:${i < TOUR.i ? 100 : i === TOUR.i ? Math.min(100, TOUR.el / TOUR.dur * 100) : 0}%"></i></button>`).join('')}</div>
<div class="tour-c"><button data-t="prev"${TOUR.i ? '' : ' disabled'}>${ic('back', 16)}上一步</button><button data-t="play" class="tour-pp">${TOUR.playing ? `${ic('pause', 16)}暫停` : `${ic('play', 14)}${last ? '重新播放' : '播放'}`}</button>${last ? `<button data-t="end" class="tour-main">開始操作</button>` : `<button data-t="next" class="tour-main">下一步${ic('next', 16)}</button>`}</div>`;
}
function tourBar() { const i = document.querySelector('#tour .tour-dots .on i'); if (i) i.style.width = Math.min(100, TOUR.el / TOUR.dur * 100) + '%'; }
function tourSpot() {
  document.querySelectorAll('.tour-spot').forEach((x) => x.classList.remove('tour-spot'));
  const st = TOUR_STEPS[TOUR.i]; TOUR.spotEl = null; if (!st || !st.spot) return;
  const el = typeof st.spot === 'function' ? st.spot() : document.querySelector(st.spot);
  TOUR.spotEl = el && !el.closest('.drawer,.mask') ? el : null; if (!el) return; el.classList.add('tour-spot');
  if (TOUR.scroll) { TOUR.scroll = false; if (!el.closest('.drawer,.mask')) { const r = el.getBoundingClientRect(); if (r.top < 60 || r.top > innerHeight * 0.45) window.scrollTo({ top: Math.max(0, scrollY + r.top - 90), behavior: 'smooth' }); } }
}
function tourGo(i) {
  if (!TOUR) return; i = Math.max(0, Math.min(TOUR_STEPS.length - 1, i));
  const st = TOUR_STEPS[i]; TOUR.i = i; TOUR.el = 0; TOUR.dur = st.ms || 6500; TOUR.scroll = true;
  closeModal(); selLandlord = null; alertSel = null; tDrawer = null; if (document.getElementById('tour-cur')) curSay('');
  if (i < 13 || i > 15) { endTourSessions(); U = { pin: '', err: null, step: 'pin', doneRec: null, meterId: null }; }
  S.auth = { role: st.role }; save();
  const run = () => { if (TOUR && TOUR.i === i && st.after) st.after(); if (TOUR) { tourSpot(); tourPost(i); } };
  if (location.hash !== st.h) { navBacking = true; location.hash = st.h; setTimeout(run, 60); } else { render(); run(); }
  if (st.last) TOUR.playing = false;
  tourPaint();
}
function tourStart() {
  TOUR = { i: 0, el: 0, dur: 7500, playing: true, snap: JSON.stringify(S), scroll: true };
  S = seed(); tenF.st = 'all'; tenF.q = ''; Object.assign(recF, { tenant: 'all', range: 'month', from: '', to: '' }); Object.assign(audF, { cat: 'all', actor: 'all', range: 'all', from: '', to: '', q: '' }); meterQ = ''; meterSt = 'all'; meterTab = 'all'; for (const x in PAGES) delete PAGES[x];
  document.body.classList.add('touring'); requestAnimationFrame(ringLoop);
  TOUR.tick = setInterval(() => { if (!TOUR || !TOUR.playing || TOUR.busy || document.hidden) return; TOUR.el += 100; if (TOUR.el >= TOUR.dur) { if (TOUR.i < TOUR_STEPS.length - 1) tourAdvance(TOUR.i + 1); else { TOUR.playing = false; tourPaint(); } } else tourBar(); }, 100);
  tourGo(0);
}
function tourEnd() {
  if (!TOUR) return; clearInterval(TOUR.tick);
  try { S = JSON.parse(TOUR.snap); } catch (e) { S = seed(); }
  TOUR = null; S.auth = { role: null }; save();
  U = { pin: '', err: null, step: 'pin', doneRec: null, meterId: null }; selLandlord = null; alertSel = null; tDrawer = null; closeModal();
  document.body.classList.remove('touring'); ['tour', 'tour-cur', 'tour-ring'].forEach((x) => { const el = document.getElementById(x); if (el) el.remove(); });
  document.querySelectorAll('.tour-spot').forEach((x) => x.classList.remove('tour-spot'));
  go('#/login');
}
document.addEventListener('click', (e) => { if (!e.isTrusted || !TOUR || !TOUR.playing || e.target.closest('#tour')) return; if (e.target.closest('#app,.mask')) { TOUR.playing = false; tourPaint(); } }, true);
document.addEventListener('keydown', (e) => { if (!TOUR) return; if (e.key === 'Escape') { e.stopImmediatePropagation(); tourEnd(); } else if (e.key === 'ArrowRight') tourAdvance(TOUR.i + 1); else if (e.key === 'ArrowLeft') tourGo(TOUR.i - 1); }, true);

/* ---------- router ---------- */
function guard(role) { if (role === 'l' && (S.auth.role === 'landlord' || S.auth.role === 'platform')) return true; if (role === 'p' && S.auth.role === 'platform') return true; if (role === 't' && S.auth.role === 'tenant') return true; go('#/login'); return false; }
function render() {
  const prevDrawer = document.querySelector('.drawer'); document.body.classList.toggle('drawer-stay', !!prevDrawer); const ds = prevDrawer && prevDrawer.querySelector('.drawer-b'); const dScroll = ds ? ds.scrollTop : 0; setTimeout(() => { const nb = document.querySelector('.drawer .drawer-b'); if (nb && dScroll) nb.scrollTop = dScroll; }, 0);
  const h = location.hash || '#/login'; const [, a, b, c] = h.split('/'); const a0 = a;
  let html = '';
  if (a === 'u') html = vUnlock(b);
  else if (a === 'p') { if (!guard('p')) return; html = b === 'landlords' && c ? vPLandlords(c) : ({ landlords: vPLandlords, sites: vPSites, devices: vPDevices, payouts: vPPayouts, monitor: vPMonitor }[b] || (() => vPLandlords()))(); }
  else if (a === 'l') { if (!guard('l')) return; html = b === 'tenants' ? vTenants(c) : b === 'moveout' ? vMoveOut(c) : ({ overview: vOverview, sites: vSites, meters: vMeters, records: vRecords, payouts: vLPayouts, audit: vAudit }[b] || vOverview)(); }
  else if (a === 't') { if (!guard('t')) return; html = b === 'pay' ? vTPay() : b === 'paid' ? vTPayResult(c) : b === 'receipts' ? vTReceipts() : b === 'receipt' ? vTReceipt(c) : b === 'notify' ? vTNotify() : vTHome(); }
  else html = vLogin();
  if (!html) return;
  app.innerHTML = `<div class="demo-bar"><span class="db-t">${TOUR ? '自動導覽中・資料為範例' : '提案示意<span class="db-long">・宇桐科技製作</span>・資料為範例'}</span><span class="db-b">${a0 !== 'login' && location.hash && location.hash !== '#/login' ? `<button data-act="goBack">${ic('back', 15)}上一頁</button><button data-act="switchRole">${ic('swap', 15)}切換身分</button>` : ''}<button data-act="reset">${ic('reset', 15)}重置</button></span></div>` + html;
  labelTables(app); decorateFilters(app);
  document.title = 'CIC 智慧電表管理系統（提案示意）';
  if (TOUR) tourSpot();
}
let lastBase = '', lastHash = location.hash;
const navStack = []; let navBacking = false;
window.addEventListener('hashchange', () => { if (!navBacking) navStack.push(lastHash); navBacking = false; lastHash = location.hash; closeModal(); selLandlord = null; alertSel = null; tDrawer = null; const base = location.hash.split('/').slice(0, 3).join('/'); if (base !== lastBase) window.scrollTo(0, 0); lastBase = base; render(); });

/* live updates: running sessions, auto cut-off, lock expiry */
setInterval(() => {
  let changed = false;
  S.sessions.slice().forEach((ss) => { const m = meter(ss.meterId), t = tenant(ss.tenantId), lim = site(m.siteId).limit ? site(m.siteId).limit * 60000 : Infinity; const fee = sessKwh(ss) * priceOf(m); if (t.balance - fee < 0) { const r = settlePublic(ss, '餘額不足，自動斷電'); if (U.meterId === m.id && U.tenantId === t.id) { U.doneRec = r; U.step = 'done'; } changed = true; } else if (Date.now() - ss.start > lim) { const r = settlePublic(ss, `達使用上限 ${site(m.siteId).limit} 分鐘，自動斷電`); if (U.meterId === m.id && U.tenantId === t.id) { U.doneRec = r; U.step = 'done'; } changed = true; } });
  S.meters.forEach((m) => { if (m.lockedUntil && m.lockedUntil <= Date.now()) { m.lockedUntil = 0; changed = true; } });
  if (changed) save();
  const h = location.hash; const live = /^#\/u\//.test(h) || h === '#/t/home';
  if ((live && S.sessions.length) || changed) { if (!document.querySelector('.mask:not(.phone .mask)') || /^#\/u\//.test(h)) render(); }
  else document.querySelectorAll('[data-live=dur]').forEach((el) => { el.textContent = dur(Date.now() - +el.dataset.start); });
}, 1000);

document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && !document.querySelector('.mask')) { if (/^#\/l\/tenants\/./.test(location.hash)) go('#/l/tenants'); else if (tDrawer) ACT.tClose(); else if (selLandlord || alertSel) { selLandlord = null; alertSel = null; render(); } } });
load(); render();
})();
