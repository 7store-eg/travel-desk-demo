'use strict';

/* =========================================================
   مكتب الرحلات — نظام إدارة الحجوزات (نسخة تجريبية)
   البيانات محفوظة محليًا في المتصفح (localStorage)
   ========================================================= */

const KEY = 'traveldesk.v1';

const TYPES = { tour: 'رحلة سياحية', hotel: 'حجز فندق', flight: 'طيران' };
const TYPE_CLASS = { tour: 'type-tour', hotel: 'type-hotel', flight: 'type-flight' };
const STATUS = { new: 'جديد', confirmed: 'مؤكد', completed: 'مكتمل', cancelled: 'ملغي' };
const STATUS_CLASS = { new: 'badge-blue', confirmed: 'badge-green', completed: 'badge-gray', cancelled: 'badge-red' };
const PAY_LABEL = { paid: 'مدفوع', partial: 'متبقي', deferred: 'مؤجل' };
const PAY_CLASS = { paid: 'badge-green', partial: 'badge-amber', deferred: 'badge-red' };
const METHODS = ['كاش', 'تحويل بنكي', 'فودافون كاش', 'إنستاباي'];

const VIEW_META = {
  dashboard: ['لوحة التحكم', 'نظرة سريعة على الحركة والحجوزات'],
  bookings: ['الحجوزات', 'كل الحجوزات مع حالة الدفع والتفاصيل'],
  clients: ['العملاء', 'بيانات العملاء وإجمالي المتبقي على كل عميل'],
  payments: ['المدفوعات', 'كل الدفعات المسجلة على الحجوزات'],
  reports: ['التقارير', 'تقارير جاهزة للطباعة'],
  support: ['الدعم', 'التواصل مع الدعم الفني'],
  settings: ['الإعدادات', 'الحساب والنسخ الاحتياطي وبيانات الدعم']
};

const filters = {
  bookings: { q: '', type: '', status: '', pay: '', dest: '', from: '', to: '' },
  clients: { q: '' },
  payments: { from: '', to: '', method: '' },
  reports: { kind: 'bookings', from: '', to: '', pay: '', type: '' }
};

let state = loadState();
let currentView = 'dashboard';

/* ---------------- helpers ---------------- */
const $ = (sel, root = document) => root.querySelector(sel);
const $$ = (sel, root = document) => Array.from(root.querySelectorAll(sel));
const uid = (p) => p + '-' + Math.random().toString(36).slice(2, 8) + Date.now().toString(36).slice(-3);
const moneyFmt = new Intl.NumberFormat('en-US');
const money = (n) => moneyFmt.format(Math.round(Number(n) || 0)) + ' ج.م';
const num = (n) => moneyFmt.format(Math.round(Number(n) || 0));

function todayISO() {
  const d = new Date();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return d.getFullYear() + '-' + m + '-' + day;
}
function fmtDate(iso) {
  if (!iso) return '—';
  const [y, m, d] = iso.split('-');
  return `${d}/${m}/${y}`;
}
function monthStartISO() {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-01`;
}
function esc(s) {
  return String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}
function clientById(id) { return state.clients.find((c) => c.id === id); }
function clientName(id) { const c = clientById(id); return c ? c.name : '—'; }
function paymentsFor(bookingId) { return state.payments.filter((p) => p.bookingId === bookingId); }
function paidFor(bookingId) { return paymentsFor(bookingId).reduce((s, p) => s + Number(p.amount || 0), 0); }
function payState(b) {
  const paid = paidFor(b.id);
  const total = Number(b.total) || 0;
  const remaining = Math.max(total - paid, 0);
  const st = paid >= total && total > 0 ? 'paid' : (paid > 0 || b.source === 'website') ? 'partial' : 'deferred';
  return { paid, total, remaining, state: st };
}
function activeBookings() { return state.bookings.filter((b) => b.status !== 'cancelled'); }
function sum(arr, fn) { return arr.reduce((s, x) => s + Number(fn(x) || 0), 0); }

/* ---------------- storage ---------------- */
function normalize(st) {
  st.clients = Array.isArray(st.clients) ? st.clients : [];
  st.bookings = Array.isArray(st.bookings) ? st.bookings : [];
  st.payments = Array.isArray(st.payments) ? st.payments : [];
  st.trips = Array.isArray(st.trips) && st.trips.length ? st.trips : (window.TRIPS_SEED || []).slice();
  st.accounts = Array.isArray(st.accounts) ? st.accounts : [];
  st.meta = Object.assign({ lastBackup: null }, st.meta || {});
  st.settings = Object.assign({
    supportWhatsapp: '201016311869',
    supportPhone: '01016311869',
    supportEmail: 'es12233566@gmail.com',
    payment: { vodafone: '01027003721', instapay: 'abdoessam780@instapay', branchNote: 'هتدفع في الفرع عند وصولك.' }
  }, st.settings || {});
  st.settings.payment = Object.assign({ vodafone: '01027003721', instapay: 'abdoessam780@instapay', branchNote: 'هتدفع في الفرع عند وصولك.' }, st.settings.payment || {});
  return st;
}

function loadState() {
  try {
    const raw = localStorage.getItem(KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (parsed && Array.isArray(parsed.clients) && Array.isArray(parsed.bookings)) return normalize(parsed);
    }
  } catch (e) { /* ignore corrupt data */ }
  const seeded = seed();
  try { localStorage.setItem(KEY, JSON.stringify(seeded)); } catch (e) { /* private mode */ }
  return seeded;
}
function save() {
  try { localStorage.setItem(KEY, JSON.stringify(state)); } catch (e) { /* ignore */ }
}

/* ---------------- seed data ---------------- */
function seed() {
  const clients = [
    { id: 'c1', name: 'أحمد محمود عبد الرحمن', phone: '01012345678', email: 'ahmed.mahmoud@example.com', notes: 'عميل دائم — يفضل فنادق 5 نجوم', createdAt: '2025-11-02' },
    { id: 'c2', name: 'منى سيد إبراهيم', phone: '01123456789', email: 'mona.sayed@example.com', notes: 'بتحجز لرحلات عمل', createdAt: '2026-01-14' },
    { id: 'c3', name: 'مصطفى كمال الدين', phone: '01234567891', email: '', notes: '', createdAt: '2026-02-20' },
    { id: 'c4', name: 'هالة فؤاد', phone: '01098765432', email: 'hala.fouad@example.com', notes: 'رحلات عائلية — 6 أفراد', createdAt: '2026-03-08' },
    { id: 'c5', name: 'يوسف الشريف', phone: '01145678901', email: 'youssef.sherif@example.com', notes: 'طلب عمرة', createdAt: '2026-04-19' },
    { id: 'c6', name: 'سارة عبد الله', phone: '01278901234', email: 'sara.abdullah@example.com', notes: '', createdAt: '2026-06-02' },
    { id: 'c7', name: 'خالد النجار', phone: '01065432109', email: '', notes: 'شركة النجار للتجارة', createdAt: '2026-07-11' },
    { id: 'c8', name: 'نورهان عادل', phone: '01187654321', email: 'nourhan.adel@example.com', notes: 'استفسرت عن جورجيا', createdAt: '2026-09-25' }
  ];

  const bookings = [
    { id: 'b1', ref: 'TR-1041', clientId: 'c1', type: 'tour', destination: 'شرم الشيخ', departDate: '2026-12-28', returnDate: '2027-01-02', pax: 4, total: 42000, status: 'confirmed', notes: 'منتجع 5 نجوم — إفطار وعشاء', createdAt: '2026-12-05' },
    { id: 'b2', ref: 'TR-1042', clientId: 'c2', type: 'flight', destination: 'إسطنبول', departDate: '2027-01-15', returnDate: '2027-01-22', pax: 2, total: 36500, status: 'confirmed', notes: 'تذاكر ذهاب وعودة على التركية', createdAt: '2026-12-08' },
    { id: 'b3', ref: 'TR-1043', clientId: 'c3', type: 'hotel', destination: 'الغردقة', departDate: '2026-12-30', returnDate: '2027-01-03', pax: 2, total: 14800, status: 'confirmed', notes: '', createdAt: '2026-12-09' },
    { id: 'b4', ref: 'TR-1044', clientId: 'c4', type: 'tour', destination: 'الأقصر وأسوان', departDate: '2027-02-05', returnDate: '2027-02-09', pax: 6, total: 54000, status: 'new', notes: 'برنامج 5 أيام — مرشد سياحي', createdAt: '2026-12-11' },
    { id: 'b5', ref: 'TR-1045', clientId: 'c5', type: 'tour', destination: 'العمرة — مكة والمدينة', departDate: '2027-01-08', returnDate: '2027-01-15', pax: 3, total: 96000, status: 'confirmed', notes: 'باقة عمرة — فندق قريب من الحرم', createdAt: '2026-12-12' },
    { id: 'b6', ref: 'TR-1046', clientId: 'c6', type: 'flight', destination: 'دبي', departDate: '2027-01-03', returnDate: '2027-01-09', pax: 1, total: 21500, status: 'confirmed', notes: '', createdAt: '2026-12-13' },
    { id: 'b7', ref: 'TR-1047', clientId: 'c7', type: 'hotel', destination: 'القاهرة', departDate: '2026-12-24', returnDate: '2026-12-26', pax: 2, total: 5600, status: 'completed', notes: 'حجز لضيوف الشركة', createdAt: '2026-12-14' },
    { id: 'b8', ref: 'TR-1048', clientId: 'c8', type: 'tour', destination: 'جورجيا — تبليسي', departDate: '2027-03-10', returnDate: '2027-03-17', pax: 2, total: 58000, status: 'new', notes: 'بانتظار تأكيد المواعيد', createdAt: '2026-12-15' },
    { id: 'b9', ref: 'TR-1038', clientId: 'c1', type: 'flight', destination: 'الرياض', departDate: '2026-11-18', returnDate: '2026-11-25', pax: 1, total: 18200, status: 'completed', notes: '', createdAt: '2026-11-01' },
    { id: 'b10', ref: 'TR-1039', clientId: 'c2', type: 'hotel', destination: 'شرم الشيخ', departDate: '2026-12-12', returnDate: '2026-12-16', pax: 3, total: 12400, status: 'completed', notes: '', createdAt: '2026-11-20' },
    { id: 'b11', ref: 'TR-1049', clientId: 'c3', type: 'tour', destination: 'ماليزيا', departDate: '2027-04-02', returnDate: '2027-04-11', pax: 2, total: 78000, status: 'new', notes: 'برنامج 10 أيام — كوالالمبور ولنكاوي', createdAt: '2026-12-18' },
    { id: 'b12', ref: 'TR-1050', clientId: 'c7', type: 'tour', destination: 'الساحل الشمالي', departDate: '2026-12-20', returnDate: '2026-12-23', pax: 5, total: 18700, status: 'cancelled', notes: 'تم الإلغاء بطلب العميل', createdAt: '2026-12-02' }
  ];

  const payments = [
    { id: 'p1', bookingId: 'b1', date: '2026-12-05', amount: 20000, method: 'كاش', note: 'دفعة مقدمة' },
    { id: 'p2', bookingId: 'b1', date: '2026-12-20', amount: 8000, method: 'فودافون كاش', note: 'دفعة ثانية' },
    { id: 'p3', bookingId: 'b2', date: '2026-12-08', amount: 36500, method: 'تحويل بنكي', note: 'سداد كامل' },
    { id: 'p4', bookingId: 'b4', date: '2026-12-11', amount: 15000, method: 'كاش', note: 'عربون' },
    { id: 'p5', bookingId: 'b5', date: '2026-12-12', amount: 96000, method: 'تحويل بنكي', note: 'سداد كامل' },
    { id: 'p6', bookingId: 'b6', date: '2026-12-13', amount: 10000, method: 'إنستاباي', note: 'دفعة مقدمة' },
    { id: 'p7', bookingId: 'b7', date: '2026-12-14', amount: 5600, method: 'كاش', note: '' },
    { id: 'p8', bookingId: 'b9', date: '2026-11-01', amount: 18200, method: 'كاش', note: '' },
    { id: 'p9', bookingId: 'b10', date: '2026-11-20', amount: 12400, method: 'تحويل بنكي', note: '' },
    { id: 'p10', bookingId: 'b11', date: '2026-12-18', amount: 20000, method: 'فودافون كاش', note: 'دفعة مقدمة' },
    { id: 'p11', bookingId: 'b12', date: '2026-12-02', amount: 5000, method: 'كاش', note: 'دفعة مقدمة (حجز ملغي)' }
  ];

  return normalize({ clients, bookings, payments });
}

/* ---------------- toast & modal ---------------- */
let toastTimer = null;
function toast(msg) {
  const el = $('#toast');
  el.textContent = msg;
  el.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.classList.remove('show'), 2400);
}

function openModal(title, bodyHTML, footHTML) {
  $('#modalTitle').textContent = title;
  $('#modalBody').innerHTML = bodyHTML;
  $('#modalFoot').innerHTML = footHTML;
  $('#modalBackdrop').hidden = false;
  document.body.style.overflow = 'hidden';
  const first = $('#modalBody input, #modalBody select, #modalBody textarea');
  if (first) setTimeout(() => first.focus(), 40);
}
function closeModal() {
  $('#modalBackdrop').hidden = true;
  document.body.style.overflow = '';
  $('#modalBody').innerHTML = '';
  $('#modalFoot').innerHTML = '';
}
function confirmDialog(title, text, okLabel, onOk, danger = true) {
  openModal(
    title,
    `<p style="font-size:13.5px;line-height:1.8">${esc(text)}</p>`,
    `<button class="btn ${danger ? 'btn-danger' : 'btn-primary'}" id="confirmOk">${esc(okLabel)}</button>
     <button class="btn" data-action="close-modal">إلغاء</button>`
  );
  $('#confirmOk').addEventListener('click', () => { closeModal(); onOk(); });
}

/* ---------------- navigation ---------------- */
function setView(v, push = true) {
  if (!VIEW_META[v]) v = 'dashboard';
  if (!session) return;
  if (v === 'reports' && !can('reports')) { toast('التقارير متاحة للمدير فقط'); v = 'dashboard'; }
  if (v === 'settings' && !can('settings')) { toast('الإعدادات متاحة للمدير فقط'); v = 'dashboard'; }
  $$('.nav-item').forEach((b) => { b.hidden = !!(b.dataset.perm && !can(b.dataset.perm)); });
  currentView = v;
  document.body.dataset.view = v;
  $$('.nav-item, .tab-item').forEach((b) => b.classList.toggle('active', b.dataset.view === v));
  $$('.view').forEach((s) => s.classList.toggle('active', s.id === 'view-' + v));
  const [title, sub] = VIEW_META[v];
  $('#viewTitle').textContent = title;
  $('#viewSub').textContent = sub;
  render();
  if (push) history.replaceState(null, '', '#' + v);
  window.scrollTo({ top: 0, behavior: 'instant' in window ? 'instant' : 'auto' });
}

function render() {
  const map = {
    dashboard: renderDashboard,
    bookings: renderBookings,
    clients: renderClients,
    payments: renderPayments,
    reports: renderReports,
    support: renderSupport,
    settings: renderSettings
  };
  map[currentView]();
}

/* ---------------- dashboard ---------------- */
function renderDashboard() {
  const active = activeBookings();
  const monthStart = monthStartISO();
  const monthBookings = state.bookings.filter((b) => b.createdAt >= monthStart);
  const totalSales = sum(active, (b) => b.total);
  const totalRemaining = sum(active, (b) => payState(b).remaining);
  const totalCollected = sum(active, (b) => payState(b).paid);

  const byType = Object.keys(TYPES).map((t) => ({
    key: t,
    label: TYPES[t],
    count: active.filter((b) => b.type === t).length,
    value: sum(active.filter((b) => b.type === t), (b) => b.total)
  }));
  const maxType = Math.max(1, ...byType.map((t) => t.value));

  const destCount = {};
  active.forEach((b) => { destCount[b.destination] = (destCount[b.destination] || 0) + 1; });
  const topDest = Object.entries(destCount).sort((a, b) => b[1] - a[1]).slice(0, 5);

  const latest = [...state.bookings].sort((a, b) => (a.createdAt < b.createdAt ? 1 : -1)).slice(0, 6);

  $('#view-dashboard').innerHTML = `
    <div class="kpi-grid ${isManager() ? '' : 'kpi-grid-2'}">
      ${kpi('عدد الحجوزات', num(state.bookings.length), 'حجز مسجل', 'calendar')}
      ${kpi('حجوزات الشهر', num(monthBookings.length), 'خلال شهر ' + monthName(), 'clock')}
      ${isManager() ? kpi('إجمالي المبيعات', num(totalSales), 'ج.م — بدون الحجوزات الملغية', 'money') : ''}
      ${isManager() ? kpi('المتبقي على العملاء', num(totalRemaining), 'ج.م — مستحق التحصيل', 'alert', totalRemaining > 0) : ''}
    </div>

    <div class="dash-grid">
      <div class="card">
        <div class="card-head">
          <div><h2>آخر الحجوزات</h2><p>أحدث ${latest.length} حجوزات مسجلة</p></div>
          <button class="btn btn-sm" data-action="goto-bookings">عرض الكل</button>
        </div>
        <div class="table-wrap">
          <table>
            <thead><tr>
              <th>الحجز</th><th>الوجهة</th><th>تاريخ السفر</th>
              <th class="num hide-sm">الإجمالي</th><th class="num">المتبقي</th><th class="hide-sm">الحالة</th><th class="hide-sm">الدفع</th>
            </tr></thead>
            <tbody>
              ${latest.map((b) => {
                const ps = payState(b);
                return `<tr>
                  <td><div class="cell-main">${esc(clientName(b.clientId))}</div><div class="cell-sub">${esc(b.ref)}${b.source === 'website' ? ' · الموقع' : ''} · ${esc(TYPES[b.type])}</div></td>
                  <td>${esc(b.destination)}</td>
                  <td class="nowrap">${fmtDate(b.departDate)}</td>
                  <td class="num hide-sm">${money(b.total)}</td>
                  <td class="num ${ps.remaining > 0 ? 'text-red' : 'muted'}">${ps.remaining > 0 ? money(ps.remaining) : '—'}</td>
                  <td class="hide-sm"><span class="badge ${STATUS_CLASS[b.status]}">${STATUS[b.status]}</span></td>
                  <td class="hide-sm"><span class="badge ${PAY_CLASS[ps.state]}">${PAY_LABEL[ps.state]}</span></td>
                </tr>`;
              }).join('')}
            </tbody>
          </table>
        </div>
      </div>

      <div style="display:flex;flex-direction:column;gap:16px">
        <div class="card">
          <div class="card-head"><div><h2>الحجوزات حسب النوع</h2><p>حسب قيمة الحجوزات النشطة</p></div></div>
          <div class="card-body">
            <div class="bar-list">
              ${byType.map((t) => `
                <div class="bar-row">
                  <div class="bar-top"><span>${t.label} <span class="muted">(${t.count})</span></span><span>${isManager() ? money(t.value) : t.count + ' حجز'}</span></div>
                  <div class="bar-track"><div class="bar-fill" style="width:${Math.round((t.value / maxType) * 100)}%"></div></div>
                </div>`).join('')}
            </div>
          </div>
        </div>

        <div class="card">
          <div class="card-head"><div><h2>أكثر الوجهات</h2><p>عدد الحجوزات لكل وجهة</p></div></div>
          <div class="card-body" style="padding-top:6px;padding-bottom:6px">
            <div class="dest-list">
              ${topDest.length ? topDest.map(([d, c]) => `<div class="dest-row"><span>${esc(d)}</span><span class="count">${c} حجز</span></div>`).join('') : '<div class="empty">لا توجد حجوزات بعد</div>'}
            </div>
          </div>
        </div>
      </div>
    </div>

    ${isManager() ? `<div class="card" style="margin-top:16px">
      <div class="card-head"><div><h2>ملخص التحصيل</h2><p>المبالغ المحصلة والمتبقية على الحجوزات النشطة</p></div></div>
      <div class="card-body" style="display:flex;gap:26px;flex-wrap:wrap;font-size:13px">
        <div><span class="muted">إجمالي المبيعات:</span> <b>${money(totalSales)}</b></div>
        <div><span class="muted">المحصّل:</span> <b class="text-green">${money(totalCollected)}</b></div>
        <div><span class="muted">المتبقي:</span> <b class="text-red">${money(totalRemaining)}</b></div>
        <div><span class="muted">نسبة التحصيل:</span> <b>${totalSales ? Math.round((totalCollected / totalSales) * 100) : 0}%</b></div>
      </div>
    </div>` : ''}
  `;
}

function kpi(label, value, foot, icon, alert = false) {
  const icons = {
    calendar: '<rect x="3" y="5" width="18" height="16" rx="2.5"/><path d="M3 10h18M8 3v4M16 3v4"/>',
    clock: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
    money: '<path d="M12 3v18"/><path d="M16.5 7.5c0-1.7-2-2.5-4.5-2.5s-4.5 1-4.5 3 2 2.6 4.5 3 4.5 1 4.5 3-2 2.5-4.5 2.5-4.5-.8-4.5-2.5"/>',
    alert: '<path d="M12 8v5"/><circle cx="12" cy="16.5" r=".8" fill="currentColor"/><circle cx="12" cy="12" r="9"/>'
  };
  return `<div class="kpi">
    <div class="kpi-top">
      <span class="kpi-label">${label}</span>
      <span class="kpi-icon" ${alert ? 'style="background:#fbe9e9;color:#a13b3b"' : ''}><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7">${icons[icon]}</svg></span>
    </div>
    <div class="kpi-value">${value}</div>
    <div class="kpi-foot">${foot}</div>
  </div>`;
}

function monthName() {
  const months = ['يناير', 'فبراير', 'مارس', 'أبريل', 'مايو', 'يونيو', 'يوليو', 'أغسطس', 'سبتمبر', 'أكتوبر', 'نوفمبر', 'ديسمبر'];
  return months[new Date().getMonth()];
}

/* ---------------- bookings view ---------------- */
function filterField(label, inner, cls = '') {
  return `<div class="field ${cls}"><label>${label}</label>${inner}</div>`;
}

function renderBookings() {
  const f = filters.bookings;
  const dests = Array.from(new Set(state.bookings.map((b) => b.destination))).sort();
  const el = $('#view-bookings');
  el.innerHTML = `
    <div class="card">
      <div class="card-head">
        <div><h2>قائمة الحجوزات</h2><p id="bookingsCount">—</p></div>
        <div style="display:flex;gap:8px;flex-wrap:wrap">
          <a class="btn btn-sm" href="book.html" target="_blank" rel="noopener">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3a15 15 0 010 18 15 15 0 010-18"/></svg>
            واجهة العميل
          </a>
          <button class="btn btn-primary btn-sm" data-action="new-booking">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M12 5v14M5 12h14"/></svg>
            حجز جديد
          </button>
        </div>
      </div>
      <div class="filters" id="bookingFilters">
        ${filterField('بحث', `<div class="search-field">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="11" cy="11" r="7"/><path d="M20 20l-3.5-3.5"/></svg>
          <input type="search" data-filter="q" value="${esc(f.q)}" placeholder="اسم العميل / رقم الحجز / الوجهة">
        </div>`, 'grow')}
        <button class="btn btn-sm filter-toggle" data-action="toggle-filters">فلترة</button>
        <div class="filter-more">
        ${filterField('النوع', `<select data-filter="type">
          <option value="">كل الأنواع</option>
          ${Object.entries(TYPES).map(([k, v]) => `<option value="${k}" ${f.type === k ? 'selected' : ''}>${v}</option>`).join('')}
        </select>`)}
        ${filterField('الوجهة', `<select data-filter="dest">
          <option value="">كل الوجهات</option>
          ${dests.map((d) => `<option value="${esc(d)}" ${f.dest === d ? 'selected' : ''}>${esc(d)}</option>`).join('')}
        </select>`)}
        ${filterField('حالة الحجز', `<select data-filter="status">
          <option value="">كل الحالات</option>
          ${Object.entries(STATUS).map(([k, v]) => `<option value="${k}" ${f.status === k ? 'selected' : ''}>${v}</option>`).join('')}
        </select>`)}
        ${filterField('حالة الدفع', `<select data-filter="pay">
          <option value="">الكل</option>
          ${Object.entries(PAY_LABEL).map(([k, v]) => `<option value="${k}" ${f.pay === k ? 'selected' : ''}>${v}</option>`).join('')}
        </select>`)}
        ${filterField('من تاريخ السفر', `<input type="date" data-filter="from" value="${esc(f.from)}">`)}
        ${filterField('إلى تاريخ', `<input type="date" data-filter="to" value="${esc(f.to)}">`)}
        <div class="field" style="justify-content:flex-end">
          <button class="btn btn-sm" data-action="clear-booking-filters">مسح الفلاتر</button>
        </div>
        </div>
      </div>
      <div class="table-wrap" id="bookingsBody"></div>
    </div>`;
  renderBookingsBody();

  $('#bookingFilters').addEventListener('input', (e) => {
    const key = e.target.dataset.filter;
    if (!key) return;
    filters.bookings[key] = e.target.value;
    renderBookingsBody();
  });
  $('#bookingFilters').addEventListener('change', (e) => {
    const key = e.target.dataset.filter;
    if (!key || e.target.tagName !== 'SELECT') return;
    filters.bookings[key] = e.target.value;
    renderBookingsBody();
  });
}

function filteredBookings() {
  const f = filters.bookings;
  const q = f.q.trim().toLowerCase();
  return state.bookings
    .filter((b) => {
      const ps = payState(b);
      if (f.type && b.type !== f.type) return false;
      if (f.dest && b.destination !== f.dest) return false;
      if (f.status && b.status !== f.status) return false;
      if (f.pay && ps.state !== f.pay) return false;
      if (f.from && (!b.departDate || b.departDate < f.from)) return false;
      if (f.to && (!b.departDate || b.departDate > f.to)) return false;
      if (q) {
        const hay = [clientName(b.clientId), b.ref, b.destination, TYPES[b.type], b.notes || ''].join(' ').toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    })
    .sort((a, b) => (a.departDate < b.departDate ? 1 : -1));
}

function renderBookingsBody() {
  const rows = filteredBookings();
  const total = sum(rows, (b) => b.total);
  const paid = sum(rows, (b) => payState(b).paid);
  const remaining = sum(rows, (b) => payState(b).remaining);
  const countEl = $('#bookingsCount');
  if (countEl) countEl.textContent = `${rows.length} حجز · إجمالي ${money(total)} · متبقي ${money(remaining)}`;

  $('#bookingsBody').innerHTML = `
    <table>
      <thead><tr>
        <th>الحجز / العميل</th><th>النوع</th><th>الوجهة</th><th>السفر والعودة</th>
        <th class="num">الأفراد</th><th class="num">الإجمالي</th><th class="num">المدفوع</th><th class="num">المتبقي</th>
        <th>حالة الحجز</th><th>الدفع</th><th></th>
      </tr></thead>
      <tbody>
        ${rows.length ? rows.map((b) => {
          const ps = payState(b);
          return `<tr>
            <td>
              <div class="cell-main">${esc(clientName(b.clientId))}</div>
              <div class="cell-sub">${esc(b.ref)}${b.source === 'website' ? ' <span class="badge badge-blue" style="padding:1px 6px;font-size:10px">الموقع</span>' : ''}${b.paymentMethod ? ` <span class="badge badge-gray" style="padding:1px 6px;font-size:10px">${PAY_METHOD_LABEL[b.paymentMethod] || ''}</span>` : ''}</div>
            </td>
            <td><span class="type-tag"><span class="type-dot ${TYPE_CLASS[b.type]}"></span>${TYPES[b.type]}</span></td>
            <td>${esc(b.destination)}</td>
            <td class="nowrap"><div class="cell-main" style="font-weight:500">${fmtDate(b.departDate)}</div><div class="cell-sub">${b.returnDate ? fmtDate(b.returnDate) : '—'}</div></td>
            <td class="num">${b.pax}</td>
            <td class="num">${money(b.total)}</td>
            <td class="num text-green">${ps.paid ? money(ps.paid) : '—'}</td>
            <td class="num ${ps.remaining > 0 ? 'text-red strong' : 'muted'}">${ps.remaining > 0 ? money(ps.remaining) : '—'}</td>
            <td><span class="badge ${STATUS_CLASS[b.status]}">${STATUS[b.status]}</span></td>
            <td><span class="badge ${PAY_CLASS[ps.state]}">${PAY_LABEL[ps.state]}</span></td>
            <td>
              <div class="row-actions">
                ${b.status !== 'cancelled' && ps.remaining > 0 ? `<button class="btn btn-sm" data-action="add-payment" data-id="${b.id}">دفعة</button>` : ''}
                ${b.paymentMethod ? `<button class="btn btn-sm" data-action="booking-payment" data-id="${b.id}">الدفع</button>` : ''}
                <button class="icon-btn" title="تعديل" data-action="edit-booking" data-id="${b.id}">
                  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><path d="M4 20h4l10-10-4-4L4 16v4z"/><path d="M13.5 6.5l4 4"/></svg>
                </button>
                ${b.status !== 'cancelled' && isManager() ? `<button class="icon-btn" title="إلغاء الحجز" data-action="cancel-booking" data-id="${b.id}">
                  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><circle cx="12" cy="12" r="8.5"/><path d="M6.5 6.5l11 11"/></svg>
                </button>` : ''}
              </div>
            </td>
          </tr>`;
        }).join('') : `<tr><td colspan="11"><div class="empty"><strong>لا توجد حجوزات مطابقة</strong>جرّب تغيير الفلاتر أو أضف حجزًا جديدًا.</div></td></tr>`}
      </tbody>
      ${rows.length ? `<tfoot><tr>
        <td colspan="5">الإجمالي (${rows.length} حجز)</td>
        <td class="num">${money(total)}</td>
        <td class="num text-green">${money(paid)}</td>
        <td class="num text-red">${money(remaining)}</td>
        <td colspan="3"></td>
      </tr></tfoot>` : ''}
    </table>`;
}

/* ---------------- booking form ---------------- */
function nextRef() {
  const nums = state.bookings.map((b) => parseInt(String(b.ref).replace(/\D/g, ''), 10) || 0);
  return 'TR-' + (Math.max(1000, ...nums) + 1);
}

function bookingForm(booking) {
  const isEdit = !!booking;
  const b = booking || { type: 'tour', pax: 1, status: 'new', total: '', departDate: '', returnDate: '', destination: '', notes: '', clientId: state.clients[0] ? state.clients[0].id : '' };
  const dests = Array.from(new Set(state.bookings.map((x) => x.destination))).sort();
  const ps = isEdit ? payState(b) : null;

  openModal(isEdit ? 'تعديل الحجز ' + b.ref : 'حجز جديد', `
    <form id="bookingForm" class="form-grid" novalidate>
      <div class="field">
        <label>العميل</label>
        <select name="clientId" required>
          ${state.clients.map((c) => `<option value="${c.id}" ${c.id === b.clientId ? 'selected' : ''}>${esc(c.name)}</option>`).join('')}
        </select>
      </div>
      <div class="field">
        <label>نوع الرحلة</label>
        <select name="type">
          ${Object.entries(TYPES).map(([k, v]) => `<option value="${k}" ${b.type === k ? 'selected' : ''}>${v}</option>`).join('')}
        </select>
      </div>
      <div class="field">
        <label>الوجهة</label>
        <input name="destination" list="destList" value="${esc(b.destination)}" placeholder="مثال: شرم الشيخ" required>
        <datalist id="destList">${dests.map((d) => `<option value="${esc(d)}"></option>`).join('')}</datalist>
      </div>
      <div class="field">
        <label>عدد الأفراد</label>
        <input name="pax" type="number" min="1" step="1" value="${b.pax}" required>
      </div>
      <div class="field">
        <label>تاريخ السفر</label>
        <input name="departDate" type="date" value="${esc(b.departDate)}" required>
      </div>
      <div class="field">
        <label>تاريخ العودة</label>
        <input name="returnDate" type="date" value="${esc(b.returnDate)}">
      </div>
      <div class="field">
        <label>السعر الإجمالي (ج.م)</label>
        <input name="total" type="number" min="0" step="1" value="${b.total}" placeholder="0" required>
      </div>
      <div class="field">
        <label>حالة الحجز</label>
        <select name="status">
          ${Object.entries(STATUS).map(([k, v]) => `<option value="${k}" ${b.status === k ? 'selected' : ''}>${v}</option>`).join('')}
        </select>
      </div>
      ${isEdit ? `<div class="summary-box">
          <span>الإجمالي: <b>${money(ps.total)}</b></span>
          <span>المدفوع: <b class="text-green">${money(ps.paid)}</b></span>
          <span>المتبقي: <b class="text-red">${money(ps.remaining)}</b></span>
        </div>` : `
      <div class="field">
        <label>المدفوع الآن (ج.م)</label>
        <input name="paidNow" type="number" min="0" step="1" value="" placeholder="0 — اختياري">
      </div>
      <div class="field">
        <label>طريقة الدفع</label>
        <select name="method">${METHODS.map((m) => `<option>${m}</option>`).join('')}</select>
      </div>`}
      <div class="field full">
        <label>ملاحظات</label>
        <textarea name="notes" placeholder="تفاصيل الفندق، رحلة الطيران، طلبات خاصة...">${esc(b.notes)}</textarea>
      </div>
      <div class="form-error" id="bookingError"></div>
    </form>`, `
      <button class="btn btn-primary" id="saveBooking">${isEdit ? 'حفظ التعديلات' : 'حفظ الحجز'}</button>
      <button class="btn" data-action="close-modal">إلغاء</button>
  `);

  $('#saveBooking').addEventListener('click', () => {
    const form = $('#bookingForm');
    const data = Object.fromEntries(new FormData(form).entries());
    const err = $('#bookingError');
    const total = Number(data.total || 0);
    const paidNow = Number(data.paidNow || 0);
    const pax = Number(data.pax || 0);
    const fail = (msg) => { err.textContent = msg; err.classList.add('show'); };

    if (!data.clientId) return fail('اختر العميل أولًا.');
    if (!data.destination.trim()) return fail('اكتب الوجهة.');
    if (!data.departDate) return fail('اختر تاريخ السفر.');
    if (data.returnDate && data.returnDate < data.departDate) return fail('تاريخ العودة لا يمكن أن يكون قبل تاريخ السفر.');
    if (!pax || pax < 1) return fail('عدد الأفراد يجب أن يكون 1 على الأقل.');
    if (total < 0) return fail('السعر الإجمالي غير صحيح.');
    if (paidNow < 0) return fail('المبلغ المدفوع غير صحيح.');
    if (paidNow > total) return fail('المدفوع أكبر من الإجمالي — راجع المبلغ.');

    if (isEdit) {
      const paid = payState(b).paid;
      if (total < paid) return fail(`الإجمالي أقل من المدفوع بالفعل (${money(paid)}).`);
      Object.assign(b, {
        clientId: data.clientId,
        type: data.type,
        destination: data.destination.trim(),
        departDate: data.departDate,
        returnDate: data.returnDate || '',
        pax,
        total,
        status: data.status,
        notes: data.notes.trim()
      });
      save();
      closeModal();
      toast('تم حفظ تعديلات الحجز');
    } else {
      const booking = {
        id: uid('b'),
        ref: nextRef(),
        clientId: data.clientId,
        type: data.type,
        destination: data.destination.trim(),
        departDate: data.departDate,
        returnDate: data.returnDate || '',
        pax,
        total,
        status: data.status,
        notes: data.notes.trim(),
        createdAt: todayISO()
      };
      state.bookings.push(booking);
      if (paidNow > 0) {
        state.payments.push({ id: uid('p'), bookingId: booking.id, date: todayISO(), amount: paidNow, method: data.method || 'كاش', note: 'دفعة أولى' });
      }
      save();
      closeModal();
      toast(`تم تسجيل الحجز ${booking.ref}`);
    }
    render();
  });
}

/* ---------------- payment form ---------------- */
function paymentForm(bookingId) {
  const candidates = state.bookings.filter((b) => b.status !== 'cancelled' && payState(b).remaining > 0);
  if (!candidates.length) {
    toast('لا توجد حجوزات عليها مبالغ متبقية');
    return;
  }
  const selected = candidates.find((b) => b.id === bookingId) || candidates[0];
  const ps = payState(selected);

  openModal('تسجيل دفعة', `
    <form id="paymentForm" class="form-grid" novalidate>
      <div class="field full">
        <label>الحجز</label>
        <select name="bookingId">
          ${candidates.map((b) => `<option value="${b.id}" ${b.id === selected.id ? 'selected' : ''}>${esc(b.ref)} — ${esc(clientName(b.clientId))} — ${esc(b.destination)} (متبقي ${money(payState(b).remaining)})</option>`).join('')}
        </select>
      </div>
      <div class="field">
        <label>المبلغ (ج.م)</label>
        <input name="amount" type="number" min="1" step="1" value="${ps.remaining}" required>
      </div>
      <div class="field">
        <label>تاريخ الدفعة</label>
        <input name="date" type="date" value="${todayISO()}" required>
      </div>
      <div class="field">
        <label>طريقة الدفع</label>
        <select name="method">${METHODS.map((m) => `<option>${m}</option>`).join('')}</select>
      </div>
      <div class="field">
        <label>ملاحظة</label>
        <input name="note" placeholder="اختياري">
      </div>
      <div class="summary-box" id="paySummary"></div>
      <div class="form-error" id="paymentError"></div>
    </form>`, `
      <button class="btn btn-primary" id="savePayment">حفظ الدفعة</button>
      <button class="btn" data-action="close-modal">إلغاء</button>
  `);

  const refreshSummary = () => {
    const id = $('#paymentForm').bookingId.value;
    const b = state.bookings.find((x) => x.id === id);
    const s = payState(b);
    $('#paySummary').innerHTML = `<span>الإجمالي: <b>${money(s.total)}</b></span><span>المدفوع: <b class="text-green">${money(s.paid)}</b></span><span>المتبقي: <b class="text-red">${money(s.remaining)}</b></span>`;
  };
  refreshSummary();
  $('#paymentForm').bookingId.addEventListener('change', refreshSummary);

  $('#savePayment').addEventListener('click', () => {
    const form = $('#paymentForm');
    const data = Object.fromEntries(new FormData(form).entries());
    const err = $('#paymentError');
    const b = state.bookings.find((x) => x.id === data.bookingId);
    const s = payState(b);
    const amount = Number(data.amount || 0);
    const fail = (msg) => { err.textContent = msg; err.classList.add('show'); };

    if (!b) return fail('اختر الحجز.');
    if (!amount || amount <= 0) return fail('اكتب مبلغًا صحيحًا.');
    if (amount > s.remaining) return fail(`المبلغ أكبر من المتبقي (${money(s.remaining)}).`);
    if (!data.date) return fail('اختر تاريخ الدفعة.');

    state.payments.push({ id: uid('p'), bookingId: b.id, date: data.date, amount, method: data.method, note: (data.note || '').trim() });
    save();
    closeModal();
    toast(`تم تسجيل دفعة ${money(amount)} على الحجز ${b.ref}`);
    render();
  });
}

/* ---------------- booking payment (admin) ---------------- */
const PAY_METHOD_LABEL = { branch: 'الفرع', vodafone: 'فودافون كاش', instapay: 'إنستاباي' };

function openBookingPayment(id) {
  const b = state.bookings.find((x) => x.id === id);
  if (!b) return;
  const ps = payState(b);
  const method = b.paymentMethod || 'branch';
  const proof = b.paymentProof && b.paymentProof.dataUrl;
  openModal('دفع الحجز ' + b.ref, `
    <div class="acc-rows" style="padding-top:0">
      <div><span>العميل</span><b>${esc(clientName(b.clientId))}</b></div>
      <div><span>الرحلة</span><b>${esc(b.destination)}</b></div>
      <div><span>طريقة الدفع</span><b>${PAY_METHOD_LABEL[method] || method}</b></div>
      <div><span>الإجمالي / المتبقي</span><b>${money(ps.total)} / ${money(ps.remaining)}</b></div>
    </div>
    <h4 class="acc-title">إثبات الدفع</h4>
    ${proof ? `<img src="${proof}" alt="إثبات" style="width:100%;max-width:340px;border-radius:10px;border:1px solid var(--line)">`
      : `<p class="muted" style="font-size:12.5px">${method === 'branch' ? 'العميل هيدفع في الفرع.' : 'مفيش صورة إثبات مرفوعة.'}</p>`}
  `, `${ps.remaining > 0 ? '<button class="btn btn-primary" id="markPaid">تأكيد تم الدفع</button>' : '<span class="badge badge-green" style="align-self:center">مدفوع بالكامل</span>'}
     <button class="btn" data-action="close-modal">إغلاق</button>`);

  const btn = $('#markPaid');
  if (btn) btn.addEventListener('click', () => {
    state.payments.push({
      id: uid('p'),
      bookingId: b.id,
      date: todayISO(),
      amount: ps.remaining,
      method: method === 'branch' ? 'كاش' : (PAY_METHOD_LABEL[method] || 'تحويل'),
      note: 'تأكيد المكتب' + (proof ? ' — إثبات مرفوع' : '')
    });
    if (b.status === 'new') b.status = 'confirmed';
    save();
    closeModal();
    render();
    toast('تم تسجيل الدفع بالكامل');
  });
}

/* ---------------- client profile (admin) ---------------- */
function compressImage(file, maxSide = 1000, quality = 0.7) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    const url = URL.createObjectURL(file);
    img.onload = () => {
      let w = img.naturalWidth, h = img.naturalHeight;
      const scale = Math.min(1, maxSide / Math.max(w, h));
      w = Math.round(w * scale); h = Math.round(h * scale);
      const c = document.createElement('canvas');
      c.width = w; c.height = h;
      c.getContext('2d').drawImage(img, 0, 0, w, h);
      URL.revokeObjectURL(url);
      resolve({ dataUrl: c.toDataURL('image/webp', quality), width: w, height: h });
    };
    img.onerror = () => { URL.revokeObjectURL(url); reject(new Error('image')); };
    img.src = url;
  });
}

function openClientProfile(id) {
  const c = state.clients.find((x) => x.id === id);
  if (!c) return;
  const bookings = state.bookings.filter((b) => b.clientId === id);
  const withPass = bookings.filter((b) => b.passport && b.passport.dataUrl);
  const passport = (c.passport && c.passport.dataUrl) || (withPass[0] && withPass[0].passport.dataUrl) || '';
  const last = bookings[bookings.length - 1];
  openModal('ملف العميل', `
    <div class="acc-rows" style="padding-top:0">
      <div><span>الاسم</span><b>${esc(c.name)}</b></div>
      <div><span>الموبايل</span><b dir="ltr">${esc(c.phone)}</b></div>
      <div><span>الإيميل</span><b dir="ltr">${esc(c.email || '—')}</b></div>
      <div><span>الرقم القومي</span><b dir="ltr">${esc(c.nationalId || (last && last.nationalId) || '—')}</b></div>
      <div><span>الحجوزات</span><b>${bookings.length}</b></div>
      <div><span>الفرع</span><b>${last ? (last.branch === false ? 'مش هيروح الفرع' : last.branch === true ? 'هيروح الفرع' : '—') : '—'}</b></div>
    </div>
    <h4 class="acc-title">صورة الجواز</h4>
    ${passport ? `<img src="${passport}" alt="جواز" style="width:100%;max-width:320px;border-radius:10px;border:1px solid var(--line)">` : '<p class="muted" style="font-size:12.5px">مفيش صورة جواز محفوظة للعميل ده.</p>'}
    <div class="field" style="margin-top:12px">
      <label>رفع/تغيير صورة من عندك (بتتضغط تلقائيًا)</label>
      <input type="file" id="adminPassport" accept="image/*">
    </div>
  `, `<button class="btn btn-primary" id="saveProfile">حفظ</button><button class="btn" data-action="close-modal">إغلاق</button>`);

  let newPassport = null;
  $('#adminPassport').addEventListener('change', async (e) => {
    const f = e.target.files && e.target.files[0];
    if (!f) return;
    try {
      newPassport = await compressImage(f, 1000, 0.7);
      toast('تم ضغط الصورة (' + Math.round(newPassport.dataUrl.length * 0.75 / 1024) + ' كيلوبايت)');
    } catch (err) { toast('الصورة غير صالحة'); }
  });
  $('#saveProfile').addEventListener('click', () => {
    if (newPassport) c.passport = newPassport;
    save();
    closeModal();
    render();
    toast('تم حفظ ملف العميل');
  });
}

/* ---------------- clients view ---------------- */
function renderClients() {
  const f = filters.clients;
  $('#view-clients').innerHTML = `
    <div class="card">
      <div class="card-head">
        <div><h2>العملاء</h2><p id="clientsCount">—</p></div>
        <button class="btn btn-primary btn-sm" data-action="new-client">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M12 5v14M5 12h14"/></svg>
          عميل جديد
        </button>
      </div>
      <div class="filters" id="clientFilters">
        ${filterField('بحث', `<div class="search-field">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="11" cy="11" r="7"/><path d="M20 20l-3.5-3.5"/></svg>
          <input type="search" data-filter="q" value="${esc(f.q)}" placeholder="اسم العميل أو رقم الموبايل">
        </div>`, 'grow')}
      </div>
      <div class="client-grid" id="clientsBody"></div>
    </div>`;
  renderClientsBody();
  $('#clientFilters').addEventListener('input', (e) => {
    if (e.target.dataset.filter !== 'q') return;
    filters.clients.q = e.target.value;
    renderClientsBody();
  });
}

function renderClientsBody() {
  const q = filters.clients.q.trim().toLowerCase();
  const list = state.clients.filter((c) => !q || (c.name + ' ' + c.phone + ' ' + (c.email || '')).toLowerCase().includes(q));
  const countEl = $('#clientsCount');
  if (countEl) countEl.textContent = `${list.length} عميل مسجل`;

  $('#clientsBody').innerHTML = list.length ? list.map((c) => {
    const bookings = state.bookings.filter((b) => b.clientId === c.id && b.status !== 'cancelled');
    const paid = sum(bookings, (b) => payState(b).paid);
    const remaining = sum(bookings, (b) => payState(b).remaining);
    const initials = c.name.split(' ').slice(0, 2).map((w) => w[0]).join('');
    return `<div class="client-card">
      <div class="client-head">
        <div style="display:flex;gap:10px;align-items:flex-start">
          <div class="avatar">${esc(initials)}</div>
          <div>
            <div class="client-name">${esc(c.name)}</div>
            <div class="client-meta">
              <div dir="ltr" style="text-align:right">${esc(c.phone)}</div>
              ${c.email ? `<div dir="ltr" style="text-align:right">${esc(c.email)}</div>` : ''}
              ${c.notes ? `<div>${esc(c.notes)}</div>` : ''}
            </div>
          </div>
        </div>
        <button class="icon-btn" title="تعديل بيانات العميل" data-action="edit-client" data-id="${c.id}">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><path d="M4 20h4l10-10-4-4L4 16v4z"/><path d="M13.5 6.5l4 4"/></svg>
        </button>
      </div>
      <div class="client-stats">
        <div class="client-stat"><span>الحجوزات</span><strong>${bookings.length}</strong></div>
        <div class="client-stat"><span>المدفوع</span><strong class="text-green">${money(paid)}</strong></div>
        <div class="client-stat"><span>المتبقي</span><strong class="${remaining > 0 ? 'text-red' : 'muted'}">${remaining > 0 ? money(remaining) : '—'}</strong></div>
      </div>
      <div style="display:flex;gap:8px">
        <button class="btn btn-sm" data-action="client-profile" data-id="${c.id}">الملف الكامل</button>
        <button class="btn btn-sm" data-action="client-bookings" data-id="${c.id}">حجوزات العميل</button>
        <button class="btn btn-sm" data-action="new-booking-for" data-id="${c.id}">حجز جديد</button>
      </div>
    </div>`;
  }).join('') : `<div class="empty" style="grid-column:1/-1"><strong>لا يوجد عملاء مطابقون</strong>جرّب بحثًا آخر أو أضف عميلًا جديدًا.</div>`;
}

function clientForm(client) {
  const isEdit = !!client;
  const c = client || { name: '', phone: '', email: '', notes: '' };
  openModal(isEdit ? 'تعديل بيانات العميل' : 'عميل جديد', `
    <form id="clientForm" class="form-grid" novalidate>
      <div class="field full">
        <label>الاسم</label>
        <input name="name" value="${esc(c.name)}" placeholder="اسم العميل" required>
      </div>
      <div class="field">
        <label>الموبايل</label>
        <input name="phone" value="${esc(c.phone)}" placeholder="01xxxxxxxxx" inputmode="tel" required>
      </div>
      <div class="field">
        <label>الإيميل</label>
        <input name="email" type="email" value="${esc(c.email || '')}" placeholder="اختياري">
      </div>
      <div class="field full">
        <label>ملاحظات</label>
        <textarea name="notes" placeholder="تفضيلات العميل، جهة الاتصال، أي ملاحظات">${esc(c.notes || '')}</textarea>
      </div>
      <div class="form-error" id="clientError"></div>
    </form>`, `
      <button class="btn btn-primary" id="saveClient">${isEdit ? 'حفظ التعديلات' : 'إضافة العميل'}</button>
      <button class="btn" data-action="close-modal">إلغاء</button>
  `);

  $('#saveClient').addEventListener('click', () => {
    const data = Object.fromEntries(new FormData($('#clientForm')).entries());
    const err = $('#clientError');
    const fail = (m) => { err.textContent = m; err.classList.add('show'); };
    if (!data.name.trim()) return fail('اكتب اسم العميل.');
    if (!data.phone.trim()) return fail('اكتب رقم الموبايل.');
    if (data.email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(data.email)) return fail('صيغة الإيميل غير صحيحة.');
    const dup = state.clients.find((x) => x.phone === data.phone.trim() && x.id !== (c.id || ''));
    if (dup) return fail('رقم الموبايل مسجل بالفعل لعميل آخر: ' + dup.name);

    if (isEdit) {
      Object.assign(c, { name: data.name.trim(), phone: data.phone.trim(), email: data.email.trim(), notes: data.notes.trim() });
      save(); closeModal(); toast('تم تحديث بيانات العميل');
    } else {
      state.clients.push({ id: uid('c'), name: data.name.trim(), phone: data.phone.trim(), email: data.email.trim(), notes: data.notes.trim(), createdAt: todayISO() });
      save(); closeModal(); toast('تم إضافة العميل');
    }
    render();
  });
}

/* ---------------- payments view ---------------- */
function renderPayments() {
  const f = filters.payments;
  $('#view-payments').innerHTML = `
    <div class="card">
      <div class="card-head">
        <div><h2>سجل المدفوعات</h2><p id="paymentsCount">—</p></div>
        <button class="btn btn-primary btn-sm" data-action="add-payment">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M12 5v14M5 12h14"/></svg>
          تسجيل دفعة
        </button>
      </div>
      <div class="filters" id="paymentFilters">
        <button class="btn btn-sm filter-toggle" data-action="toggle-filters">فلترة</button>
        <div class="filter-more">
        ${filterField('من تاريخ', `<input type="date" data-filter="from" value="${esc(f.from)}">`)}
        ${filterField('إلى تاريخ', `<input type="date" data-filter="to" value="${esc(f.to)}">`)}
        ${filterField('طريقة الدفع', `<select data-filter="method">
          <option value="">كل الطرق</option>
          ${METHODS.map((m) => `<option ${f.method === m ? 'selected' : ''}>${m}</option>`).join('')}
        </select>`)}
        <div class="field" style="justify-content:flex-end">
          <button class="btn btn-sm" data-action="clear-payment-filters">مسح الفلاتر</button>
        </div>
        </div>
      </div>
      <div class="table-wrap" id="paymentsBody"></div>
    </div>`;
  renderPaymentsBody();
  const handler = (e) => {
    const key = e.target.dataset.filter;
    if (!key) return;
    filters.payments[key] = e.target.value;
    renderPaymentsBody();
  };
  $('#paymentFilters').addEventListener('input', handler);
  $('#paymentFilters').addEventListener('change', handler);
}

function filteredPayments() {
  const f = filters.payments;
  return state.payments
    .filter((p) => {
      if (f.from && p.date < f.from) return false;
      if (f.to && p.date > f.to) return false;
      if (f.method && p.method !== f.method) return false;
      return true;
    })
    .sort((a, b) => (a.date < b.date ? 1 : -1));
}

function renderPaymentsBody() {
  const rows = filteredPayments();
  const total = sum(rows, (p) => p.amount);
  const countEl = $('#paymentsCount');
  if (countEl) countEl.textContent = `${rows.length} دفعة · إجمالي ${money(total)}`;

  $('#paymentsBody').innerHTML = `
    <table>
      <thead><tr>
        <th>التاريخ</th><th>العميل</th><th>الحجز</th><th>الوجهة</th>
        <th class="num">المبلغ</th><th>طريقة الدفع</th><th>ملاحظة</th><th></th>
      </tr></thead>
      <tbody>
        ${rows.length ? rows.map((p) => {
          const b = state.bookings.find((x) => x.id === p.bookingId);
          return `<tr>
            <td class="nowrap">${fmtDate(p.date)}</td>
            <td>${b ? esc(clientName(b.clientId)) : '<span class="muted">حجز محذوف</span>'}</td>
            <td class="nowrap">${b ? esc(b.ref) : '—'}</td>
            <td>${b ? esc(b.destination) : '—'}</td>
            <td class="num strong text-green">${money(p.amount)}</td>
            <td><span class="badge badge-blue">${esc(p.method)}</span></td>
            <td class="muted">${esc(p.note || '—')}</td>
            <td><div class="row-actions">${isManager() ? `<button class="icon-btn" title="حذف الدفعة" data-action="delete-payment" data-id="${p.id}">
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><path d="M5 7h14M9 7V5h6v2M7 7l1 12h8l1-12"/></svg>
            </button>` : ''}</div></td>
          </tr>`;
        }).join('') : `<tr><td colspan="8"><div class="empty"><strong>لا توجد دفعات في هذه الفترة</strong>سجّل دفعة جديدة أو غيّر الفلاتر.</div></td></tr>`}
      </tbody>
      ${rows.length ? `<tfoot><tr><td colspan="4">إجمالي المدفوعات</td><td class="num text-green">${money(total)}</td><td colspan="3"></td></tr></tfoot>` : ''}
    </table>`;
}

/* ---------------- reports ---------------- */
function renderReports() {
  const f = filters.reports;
  if (!f.from && !f.to) {
    const now = new Date();
    f.from = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-01`;
    f.to = todayISO();
  }
  $('#view-reports').innerHTML = `
    <div class="card">
      <div class="card-head no-print">
        <div class="report-tabs">
          <button class="report-tab ${f.kind === 'bookings' ? 'active' : ''}" data-action="report-kind" data-kind="bookings">تقرير الحجوزات</button>
          <button class="report-tab ${f.kind === 'payments' ? 'active' : ''}" data-action="report-kind" data-kind="payments">تقرير المدفوعات</button>
        </div>
        <button class="btn btn-primary btn-sm" data-action="print-report">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><path d="M7 9V4h10v5"/><rect x="4" y="9" width="16" height="7" rx="1.6"/><path d="M7 14h10v6H7z"/></svg>
          طباعة
        </button>
      </div>
      <div class="filters no-print" id="reportFilters">
        <button class="btn btn-sm filter-toggle" data-action="toggle-filters">فلترة</button>
        <div class="filter-more">
        ${filterField(f.kind === 'bookings' ? 'من تاريخ الحجز' : 'من تاريخ الدفع', `<input type="date" data-rfilter="from" value="${esc(f.from)}">`)}
        ${filterField('إلى تاريخ', `<input type="date" data-rfilter="to" value="${esc(f.to)}">`)}
        ${f.kind === 'bookings'
          ? `${filterField('حالة الدفع', `<select data-rfilter="pay"><option value="">الكل</option>${Object.entries(PAY_LABEL).map(([k, v]) => `<option value="${k}" ${f.pay === k ? 'selected' : ''}>${v}</option>`).join('')}</select>`)}
             ${filterField('النوع', `<select data-rfilter="type"><option value="">كل الأنواع</option>${Object.entries(TYPES).map(([k, v]) => `<option value="${k}" ${f.type === k ? 'selected' : ''}>${v}</option>`).join('')}</select>`)}`
          : `${filterField('طريقة الدفع', `<select data-rfilter="method"><option value="">كل الطرق</option>${METHODS.map((m) => `<option ${f.method === m ? 'selected' : ''}>${m}</option>`).join('')}</select>`)}`}
        </div>
      </div>
      <div class="print-head">
        <h2>مكتب الرحلات — ${f.kind === 'bookings' ? 'تقرير الحجوزات' : 'تقرير المدفوعات'}</h2>
        <p>الفترة: ${fmtDate(f.from)} — ${fmtDate(f.to)} · ${f.kind === 'bookings' ? 'حسب تاريخ تسجيل الحجز' : 'حسب تاريخ الدفع'} · تاريخ الطباعة: ${fmtDate(todayISO())}</p>
      </div>
      <div class="report-summary" id="reportSummary"></div>
      <div class="table-wrap" id="reportBody"></div>
      <div class="report-foot">
        <span>مكتب الرحلات — نظام إدارة الحجوزات</span>
        <span>${fmtDate(f.from)} — ${fmtDate(f.to)}</span>
      </div>
    </div>`;
  renderReportBody();

  const handler = (e) => {
    const key = e.target.dataset.rfilter;
    if (!key) return;
    filters.reports[key] = e.target.value;
    renderReportBody();
    $$('.print-head p').forEach((p) => { p.textContent = `الفترة: ${fmtDate(filters.reports.from)} — ${fmtDate(filters.reports.to)} · تاريخ الطباعة: ${fmtDate(todayISO())}`; });
  };
  $('#reportFilters').addEventListener('input', handler);
  $('#reportFilters').addEventListener('change', handler);
}

function reportBookings() {
  const f = filters.reports;
  return state.bookings
    .filter((b) => {
      if (f.from && (!b.createdAt || b.createdAt < f.from)) return false;
      if (f.to && (!b.createdAt || b.createdAt > f.to)) return false;
      if (f.pay && payState(b).state !== f.pay) return false;
      if (f.type && b.type !== f.type) return false;
      return true;
    })
    .sort((a, b) => (a.createdAt < b.createdAt ? 1 : -1));
}
function reportPayments() {
  const f = filters.reports;
  return state.payments
    .filter((p) => {
      if (f.from && p.date < f.from) return false;
      if (f.to && p.date > f.to) return false;
      if (f.method && p.method !== f.method) return false;
      return true;
    })
    .sort((a, b) => (a.date < b.date ? 1 : -1));
}

function renderReportBody() {
  const f = filters.reports;
  const summary = $('#reportSummary');
  const body = $('#reportBody');

  if (f.kind === 'bookings') {
    const rows = reportBookings();
    const total = sum(rows, (b) => b.total);
    const paid = sum(rows, (b) => payState(b).paid);
    const remaining = sum(rows, (b) => payState(b).remaining);
    summary.innerHTML = `
      <div class="sum-item"><span>عدد الحجوزات</span><strong>${rows.length}</strong></div>
      <div class="sum-item"><span>إجمالي المبيعات</span><strong>${money(total)}</strong></div>
      <div class="sum-item"><span>المحصّل</span><strong class="text-green">${money(paid)}</strong></div>
      <div class="sum-item"><span>المتبقي</span><strong class="text-red">${money(remaining)}</strong></div>`;
    body.innerHTML = `<table>
      <thead><tr><th>الحجز</th><th>العميل</th><th>النوع</th><th>الوجهة</th><th>السفر</th><th>العودة</th>
        <th class="num">أفراد</th><th class="num">الإجمالي</th><th class="num">المدفوع</th><th class="num">المتبقي</th><th>الحالة</th><th>الدفع</th></tr></thead>
      <tbody>${rows.length ? rows.map((b) => {
        const ps = payState(b);
        return `<tr>
          <td class="nowrap">${esc(b.ref)}</td>
          <td>${esc(clientName(b.clientId))}</td>
          <td class="nowrap">${TYPES[b.type]}</td>
          <td>${esc(b.destination)}</td>
          <td class="nowrap">${fmtDate(b.departDate)}</td>
          <td class="nowrap">${fmtDate(b.returnDate)}</td>
          <td class="num">${b.pax}</td>
          <td class="num">${money(b.total)}</td>
          <td class="num">${money(ps.paid)}</td>
          <td class="num">${money(ps.remaining)}</td>
          <td>${STATUS[b.status]}</td>
          <td>${PAY_LABEL[ps.state]}</td>
        </tr>`;
      }).join('') : `<tr><td colspan="12"><div class="empty"><strong>لا توجد حجوزات في هذه الفترة</strong>غيّر الفترة أو حالة الدفع.</div></td></tr>`}</tbody>
      ${rows.length ? `<tfoot><tr><td colspan="7">الإجمالي</td><td class="num">${money(total)}</td><td class="num">${money(paid)}</td><td class="num">${money(remaining)}</td><td colspan="2"></td></tr></tfoot>` : ''}
    </table>`;
  } else {
    const rows = reportPayments();
    const total = sum(rows, (p) => p.amount);
    const byMethod = METHODS.map((m) => ({ m, v: sum(rows.filter((p) => p.method === m), (p) => p.amount) })).filter((x) => x.v > 0);
    summary.innerHTML = `
      <div class="sum-item"><span>عدد الدفعات</span><strong>${rows.length}</strong></div>
      <div class="sum-item"><span>إجمالي المحصّل</span><strong>${money(total)}</strong></div>
      ${byMethod.slice(0, 2).map((x) => `<div class="sum-item"><span>${x.m}</span><strong>${money(x.v)}</strong></div>`).join('')}
      ${byMethod.length < 2 ? '<div class="sum-item"><span>—</span><strong>—</strong></div>'.repeat(2 - byMethod.length) : ''}`;
    body.innerHTML = `<table>
      <thead><tr><th>التاريخ</th><th>رقم الحجز</th><th>العميل</th><th>الوجهة</th><th class="num">المبلغ</th><th>طريقة الدفع</th><th>ملاحظة</th></tr></thead>
      <tbody>${rows.length ? rows.map((p) => {
        const b = state.bookings.find((x) => x.id === p.bookingId);
        return `<tr>
          <td class="nowrap">${fmtDate(p.date)}</td>
          <td class="nowrap">${b ? esc(b.ref) : '—'}</td>
          <td>${b ? esc(clientName(b.clientId)) : '—'}</td>
          <td>${b ? esc(b.destination) : '—'}</td>
          <td class="num">${money(p.amount)}</td>
          <td>${esc(p.method)}</td>
          <td class="muted">${esc(p.note || '—')}</td>
        </tr>`;
      }).join('') : `<tr><td colspan="7"><div class="empty"><strong>لا توجد مدفوعات في هذه الفترة</strong>غيّر الفترة أو طريقة الدفع.</div></td></tr>`}</tbody>
      ${rows.length ? `<tfoot><tr><td colspan="4">إجمالي المدفوعات</td><td class="num">${money(total)}</td><td colspan="2"></td></tr></tfoot>` : ''}
    </table>`;
  }
}

/* ---------------- events ---------------- */
document.addEventListener('click', (e) => {
  const navBtn = e.target.closest('[data-view]');
  if (navBtn && (navBtn.classList.contains('nav-item') || navBtn.classList.contains('tab-item'))) {
    setView(navBtn.dataset.view);
    return;
  }

  const btn = e.target.closest('[data-action]');
  if (!btn) return;
  const action = btn.dataset.action;
  const id = btn.dataset.id;

  switch (action) {
    case 'close-modal':
      closeModal();
      break;
    case 'new-booking':
      if (!state.clients.length) { toast('أضف عميلًا أولًا'); return; }
      bookingForm(null);
      break;
    case 'new-booking-for': {
      bookingForm(null);
      const sel = $('#bookingForm') && $('#bookingForm').clientId;
      if (sel) sel.value = id;
      break;
    }
    case 'edit-booking': {
      const b = state.bookings.find((x) => x.id === id);
      if (b) bookingForm(b);
      break;
    }
    case 'add-payment':
      paymentForm(id);
      break;
    case 'cancel-booking': {
      const b = state.bookings.find((x) => x.id === id);
      if (!b) return;
      confirmDialog('إلغاء الحجز ' + b.ref, `سيتم تحويل حالة الحجز (${clientName(b.clientId)} — ${b.destination}) إلى «ملغي». الدفعات المسجلة تبقى في السجل.`, 'تأكيد الإلغاء', () => {
        b.status = 'cancelled';
        save();
        render();
        toast('تم إلغاء الحجز ' + b.ref);
      });
      break;
    }
    case 'delete-payment': {
      const p = state.payments.find((x) => x.id === id);
      if (!p) return;
      const b = state.bookings.find((x) => x.id === p.bookingId);
      confirmDialog('حذف الدفعة', `سيتم حذف دفعة ${money(p.amount)}${b ? ' على الحجز ' + b.ref : ''}. هذا الإجراء يعدّل رصيد الحجز.`, 'حذف الدفعة', () => {
        state.payments = state.payments.filter((x) => x.id !== id);
        save();
        render();
        toast('تم حذف الدفعة');
      });
      break;
    }
    case 'new-client':
      clientForm(null);
      break;
    case 'client-profile':
      openClientProfile(id);
      break;
    case 'booking-payment':
      openBookingPayment(id);
      break;
    case 'edit-client': {
      const c = state.clients.find((x) => x.id === id);
      if (c) clientForm(c);
      break;
    }
    case 'client-bookings': {
      const c = state.clients.find((x) => x.id === id);
      if (!c) return;
      filters.bookings = { q: c.name, type: '', status: '', pay: '', dest: '', from: '', to: '' };
      setView('bookings');
      break;
    }
    case 'goto-bookings':
      filters.bookings = { q: '', type: '', status: '', pay: '', dest: '', from: '', to: '' };
      setView('bookings');
      break;
    case 'report-kind':
      filters.reports.kind = btn.dataset.kind;
      renderReports();
      break;
    case 'print-report':
      window.print();
      break;
    case 'clear-booking-filters':
      filters.bookings = { q: '', type: '', status: '', pay: '', dest: '', from: '', to: '' };
      renderBookings();
      break;
    case 'clear-payment-filters':
      filters.payments = { from: '', to: '', method: '' };
      renderPayments();
      break;
    case 'reset-demo':
      confirmDialog('إعادة تعيين البيانات التجريبية', 'سيتم استبدال كل البيانات الحالية ببيانات العرض الأصلية (8 عملاء و12 حجزًا).', 'إعادة التعيين', () => {
        state = seed();
        save();
        render();
        toast('تمت إعادة تعيين البيانات التجريبية');
      });
      break;
    case 'toggle-filters': {
      const wrapEl = btn.closest('.filters');
      const more = wrapEl && wrapEl.querySelector('.filter-more');
      if (more) {
        more.classList.toggle('open');
        btn.textContent = more.classList.contains('open') ? 'إخفاء الفلاتر' : 'فلترة';
      }
      break;
    }
    case 'logout':
      logout();
      break;
    case 'more-menu':
      openMoreMenu();
      break;
    case 'export-backup':
      exportBackup();
      break;
    case 'import-backup': {
      const inp = $('#importFile');
      if (inp) inp.click();
      break;
    }
    case 'save-support': {
      const form = $('#supportForm');
      if (!form) return;
      const data = Object.fromEntries(new FormData(form).entries());
      state.settings.supportWhatsapp = (data.supportWhatsapp || '').trim();
      state.settings.supportEmail = (data.supportEmail || '').trim();
      state.settings.supportPhone = (data.supportPhone || '').trim();
      state.settings.payment = {
        vodafone: (data.payVodafone || '').trim(),
        instapay: (data.payInstapay || '').trim(),
        branchNote: (data.payBranchNote || '').trim()
      };
      save();
      render();
      toast('تم حفظ بيانات التواصل');
      break;
    }
  }
});

document.addEventListener('change', (e) => {
  if (e.target && e.target.id === 'importFile' && e.target.files && e.target.files[0]) {
    importBackup(e.target.files[0]);
    e.target.value = '';
  }
});

$('#modalBackdrop').addEventListener('click', (e) => {
  if (e.target.id === 'modalBackdrop') closeModal();
});
document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape' && !$('#modalBackdrop').hidden) closeModal();
  if (e.key === 'Enter' && !$('#modalBackdrop').hidden) {
    const tag = (e.target.tagName || '').toLowerCase();
    if (tag === 'textarea') return;
    const primary = $('#modalFoot .btn-primary');
    if (primary) { e.preventDefault(); primary.click(); }
  }
});

$('#loginForm').addEventListener('submit', (e) => {
  e.preventDefault();
  const data = new FormData(e.target);
  const err = $('#loginError');
  if (login(data.get('username'), data.get('password'))) {
    err.classList.remove('show');
    e.target.reset();
    applyAuth();
    setView('dashboard');
  } else {
    err.textContent = 'اسم المستخدم أو كلمة المرور غير صحيحة';
    err.classList.add('show');
  }
});

document.addEventListener('click', (e) => {
  const chip = e.target.closest('[data-fill]');
  if (!chip) return;
  const form = $('#loginForm');
  if (!form) return;
  form.username.value = chip.dataset.fill;
  form.password.value = ACCOUNTS[chip.dataset.fill].password;
  $('#loginError').classList.remove('show');
});

$('#logoutBtn').addEventListener('click', logout);

$('#quickAddBooking').addEventListener('click', () => {
  if (!state.clients.length) { toast('أضف عميلًا أولًا'); return; }
  bookingForm(null);
});
window.addEventListener('hashchange', () => {
  const v = location.hash.replace('#', '');
  if (VIEW_META[v] && v !== currentView) setView(v, false);
});

/* ---------------- init ---------------- */
function initApp() {
  $('#todayChip').textContent = 'اليوم: ' + fmtDate(todayISO());
  applyAuth();
  if (session) {
    const v = location.hash.replace('#', '');
    setView(VIEW_META[v] ? v : 'dashboard', false);
  }
}

/* ---------------- accounts & permissions ---------------- */
const SESSION_KEY = 'traveldesk.session';
const ACCOUNTS = {
  admin: { password: 'admin123', name: 'مدير المكتب', role: 'manager', label: 'مدير' },
  employee: { password: 'emp123', name: 'موظف الاستقبال', role: 'employee', label: 'موظف' }
};
const EMPLOYEE_PERMS = ['clients.add', 'clients.edit', 'bookings.add', 'bookings.edit', 'payments.add'];

let session = readSession();

function readSession() {
  try {
    const raw = localStorage.getItem(SESSION_KEY);
    if (!raw) return null;
    const s = JSON.parse(raw);
    const acc = ACCOUNTS[s.username];
    if (!acc || acc.role !== s.role) return null;
    return { username: s.username, name: acc.name, role: acc.role, label: acc.label };
  } catch (e) { return null; }
}
function isManager() { return !!session && session.role === 'manager'; }
function can(perm) {
  if (!session) return false;
  if (session.role === 'manager') return true;
  return EMPLOYEE_PERMS.includes(perm);
}
function login(username, password) {
  const key = String(username || '').trim().toLowerCase();
  const acc = ACCOUNTS[key];
  if (!acc || acc.password !== password) return false;
  session = { username: key, name: acc.name, role: acc.role, label: acc.label };
  try { localStorage.setItem(SESSION_KEY, JSON.stringify(session)); } catch (e) { /* ignore */ }
  return true;
}
function logout() {
  session = null;
  try { localStorage.removeItem(SESSION_KEY); } catch (e) { /* ignore */ }
  closeModal();
  applyAuth();
}
function applyAuth() {
  const authed = !!session;
  document.body.dataset.auth = authed ? 'in' : 'out';
  $('#loginScreen').hidden = authed;
  if (authed) {
    $('#userName').textContent = session.name;
    $('#userRole').textContent = session.role === 'manager' ? 'مدير — صلاحية كاملة' : 'موظف — إضافة ومدفوعات';
    $('#userAvatar').textContent = session.name.slice(0, 1);
    $$('.nav-item').forEach((b) => { b.hidden = !!(b.dataset.perm && !can(b.dataset.perm)); });
  }
}

/* ---------------- backup ---------------- */
function exportBackup() {
  const payload = {
    app: 'travel-desk',
    version: 1,
    exportedAt: new Date().toISOString(),
    data: { clients: state.clients, bookings: state.bookings, payments: state.payments, settings: state.settings }
  };
  const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `نسخة-احتياطية-${todayISO()}.json`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1500);
  state.meta.lastBackup = todayISO();
  save();
  render();
  toast('تم تصدير نسخة احتياطية من البيانات');
}
function importBackup(file) {
  const reader = new FileReader();
  reader.onload = () => {
    let parsed;
    try { parsed = JSON.parse(String(reader.result)); } catch (e) { toast('الملف غير صالح — لازم يكون ملف نسخة احتياطية'); return; }
    const d = parsed && parsed.data;
    if (!d || !Array.isArray(d.clients) || !Array.isArray(d.bookings) || !Array.isArray(d.payments)) {
      toast('الملف غير صالح — بيانات النسخة غير مكتملة');
      return;
    }
    confirmDialog('استيراد نسخة احتياطية', `الملف يحتوي على ${d.clients.length} عميل و${d.bookings.length} حجز. سيتم استبدال البيانات الحالية بالنسخة المستوردة.`, 'استيراد واستبدال', () => {
      state = normalize({ clients: d.clients, bookings: d.bookings, payments: d.payments, settings: d.settings, meta: { lastBackup: state.meta.lastBackup } });
      save();
      render();
      toast('تم استيراد النسخة الاحتياطية');
    });
  };
  reader.readAsText(file);
}

/* ---------------- settings & support ---------------- */
function renderSettings() {
  $('#view-settings').innerHTML = `
    <div class="settings-grid">
      <div class="card">
        <div class="card-head"><div><h2>حسابك</h2><p>الصلاحيات المرتبطة بالحساب الحالي</p></div></div>
        <div class="card-body" style="padding-top:2px;padding-bottom:2px">
          <div class="set-row"><span class="set-label">الاسم</span><span class="set-value">${esc(session.name)}</span></div>
          <div class="set-row"><span class="set-label">اسم المستخدم</span><span class="set-value" dir="ltr">${esc(session.username)}</span></div>
          <div class="set-row"><span class="set-label">الصلاحية</span><span class="set-value"><span class="badge ${isManager() ? 'badge-green' : 'badge-blue'}">${isManager() ? 'مدير — كل الصلاحيات' : 'موظف — إضافة وتسجيل مدفوعات'}</span></span></div>
        </div>
        <div class="card-body" style="padding-top:0">
          <div class="btn-row"><button class="btn btn-sm" data-action="logout">تسجيل الخروج</button></div>
        </div>
      </div>

      <div class="card">
        <div class="card-head"><div><h2>النسخ الاحتياطي</h2><p>حفظ البيانات واسترجاعها</p></div></div>
        <div class="card-body">
          <div class="note-box">البيانات محفوظة <strong>على جهاز المكتب فقط</strong> بدون سيرفر. خُد نسخة احتياطية بانتظام واحفظها على <strong>فلاشة أو درايف</strong> — النسخة هي اللي بتحمي شغل المكتب لو الجهاز اتغير أو حصلت أي مشكلة.</div>
          <div class="btn-row">
            <button class="btn btn-primary btn-sm" data-action="export-backup">
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><path d="M12 4v11"/><path d="M8 11l4 4 4-4"/><path d="M5 19h14"/></svg>
              نسخة احتياطية
            </button>
            <button class="btn btn-sm" data-action="import-backup">
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><path d="M12 15V4"/><path d="M8 8l4-4 4 4"/><path d="M5 19h14"/></svg>
              استيراد
            </button>
            <input type="file" id="importFile" accept="application/json,.json" hidden>
          </div>
          <div class="set-row" style="margin-top:12px"><span class="set-label">آخر نسخة احتياطية</span><span class="set-value">${state.meta.lastBackup ? fmtDate(state.meta.lastBackup) : 'لم تُسجَّل بعد'}</span></div>
        </div>
      </div>

      <div class="card">
        <div class="card-head"><div><h2>بيانات التواصل للدعم</h2><p>تظهر في صفحة «الدعم»</p></div></div>
        <div class="card-body">
          <form class="set-form" id="supportForm">
            <div class="field"><label>رقم واتساب الدعم</label><input name="supportWhatsapp" value="${esc(state.settings.supportWhatsapp)}" dir="ltr"></div>
            <div class="field"><label>إيميل الدعم</label><input name="supportEmail" value="${esc(state.settings.supportEmail)}" dir="ltr"></div>
            <div class="field full"><label>رقم الهاتف</label><input name="supportPhone" value="${esc(state.settings.supportPhone)}" dir="ltr"></div>
            <div class="field"><label>فودافون كاش</label><input name="payVodafone" value="${esc(state.settings.payment.vodafone || '')}" dir="ltr"></div>
            <div class="field"><label>إنستاباي</label><input name="payInstapay" value="${esc(state.settings.payment.instapay || '')}" dir="ltr"></div>
            <div class="field full"><label>ملاحظة الدفع في الفرع</label><input name="payBranchNote" value="${esc(state.settings.payment.branchNote || '')}"></div>
          </form>
          <div class="btn-row"><button class="btn btn-sm" data-action="save-support">حفظ بيانات التواصل</button></div>
        </div>
      </div>

      <div class="card">
        <div class="card-head"><div><h2>البيانات</h2><p>حالة البيانات الحالية</p></div></div>
        <div class="card-body" style="padding-top:2px;padding-bottom:2px">
          <div class="set-row"><span class="set-label">عدد العملاء</span><span class="set-value">${state.clients.length}</span></div>
          <div class="set-row"><span class="set-label">عدد الحجوزات</span><span class="set-value">${state.bookings.length}</span></div>
          <div class="set-row"><span class="set-label">عدد الدفعات</span><span class="set-value">${state.payments.length}</span></div>
        </div>
        <div class="card-body" style="padding-top:0">
          <div class="btn-row"><button class="btn btn-sm btn-danger" data-action="reset-demo">إعادة تعيين البيانات التجريبية</button></div>
        </div>
      </div>
    </div>`;
}

function renderSupport() {
  const s = state.settings;
  const waNumber = String(s.supportWhatsapp || '').replace(/\D/g, '');
  const mailSubject = encodeURIComponent('استفسار عن برنامج إدارة الحجوزات');
  $('#view-support').innerHTML = `
    <div class="support-wrap">
      <div class="card">
        <div class="support-head">
          <div class="support-icon">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7"><path d="M4 13a8 8 0 0116 0v4a2.5 2.5 0 01-2.5 2.5H16"/><rect x="2.5" y="12" width="4" height="6" rx="1.6"/><rect x="17.5" y="12" width="4" height="6" rx="1.6"/></svg>
          </div>
          <div>
            <h2>الدعم الفني</h2>
            <p>أي مشكلة تتبعت وتترد في نفس اليوم. ابعتلنا على واتساب أو إيميل ومتابعة الحالة بتبدأ فورًا.</p>
          </div>
        </div>
        <div class="support-list">
          <a class="support-action" href="https://wa.me/${waNumber}" target="_blank" rel="noopener">
            <span class="sa-icon sa-wa"><svg viewBox="0 0 24 24" fill="currentColor"><path d="M12 2a10 10 0 00-8.5 15.2L2 22l4.9-1.4A10 10 0 1012 2zm0 18a8 8 0 01-4.1-1.1l-.3-.2-2.9.8.8-2.8-.2-.3A8 8 0 1112 20zm4.5-5.9c-.2-.1-1.4-.7-1.6-.8s-.4-.1-.5.1-.6.8-.8 1-.3.2-.5.1a6.6 6.6 0 01-1.9-1.2 7.2 7.2 0 01-1.3-1.7c-.1-.2 0-.4.1-.5l.4-.5.2-.4v-.4l-.7-1.7c-.2-.4-.4-.4-.5-.4h-.5a1 1 0 00-.7.3 2.9 2.9 0 00-.9 2.1 5 5 0 001.1 2.7 11 11 0 004.3 3.7c1.6.6 2.2.6 2.9.5a2.5 2.5 0 001.7-1.2 2.1 2.1 0 00.1-1.2c0-.1-.2-.2-.4-.3z"/></svg></span>
            <span class="sa-text"><strong>واتساب</strong><span>${esc(s.supportPhone || s.supportWhatsapp)}</span></span>
            <span class="sa-go">فتح المحادثة</span>
          </a>
          <a class="support-action" href="mailto:${esc(s.supportEmail)}?subject=${mailSubject}">
            <span class="sa-icon sa-mail"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7"><rect x="2.5" y="5" width="19" height="14" rx="2.5"/><path d="M3.5 6.5L12 13l8.5-6.5"/></svg></span>
            <span class="sa-text"><strong>إيميل</strong><span>${esc(s.supportEmail)}</span></span>
            <span class="sa-go">إرسال رسالة</span>
          </a>
        </div>
        <div class="support-foot">مواعيد الرد: كل يوم من 9 صباحًا حتى 9 مساءً — أي رسالة بعد الميعاد بتترد أول الصبح.</div>
      </div>
    </div>`;
}

/* ---------------- more menu (mobile) ---------------- */
function openMoreMenu() {
  const items = [
    can('reports') ? `<button class="more-item" data-view="reports"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7"><path d="M4 20V9M10 20V4M16 20v-7M22 20H2"/></svg>التقارير</button>` : '',
    `<button class="more-item" data-view="support"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7"><path d="M4 13a8 8 0 0116 0v4a2.5 2.5 0 01-2.5 2.5H16"/><rect x="2.5" y="12" width="4" height="6" rx="1.6"/><rect x="17.5" y="12" width="4" height="6" rx="1.6"/></svg>الدعم</button>`,
    can('settings') ? `<button class="more-item" data-view="settings"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7"><circle cx="12" cy="12" r="3.2"/><path d="M12 2.8v2.4M12 18.8v2.4M21.2 12h-2.4M5.2 12H2.8M18.5 5.5l-1.7 1.7M7.2 16.8l-1.7 1.7M18.5 18.5l-1.7-1.7M7.2 7.2L5.5 5.5"/></svg>الإعدادات</button>` : '',
    `<button class="more-item" data-action="logout"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7"><path d="M15 4h3a2 2 0 012 2v12a2 2 0 01-2 2h-3"/><path d="M10 8l-4 4 4 4M6 12h9"/></svg>تسجيل الخروج</button>`
  ].join('');
  openModal('المزيد', `<div class="more-list">${items}</div>`, '');
}

/* ---------------- start ---------------- */
initApp();
