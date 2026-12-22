'use strict';

/* =========================================================
   واجهة العميل — احجز رحلتك
   تقرأ وتحفظ في نفس مخزن بيانات المكتب (localStorage)
   ========================================================= */

const KEY = 'traveldesk.v1';
const TYPES = { tour: 'رحلة سياحية', hotel: 'حجز فندق', flight: 'طيران' };
const TYPE_CLASS = { tour: 'type-tour', hotel: 'type-hotel', flight: 'type-flight' };

const $ = (sel, root = document) => root.querySelector(sel);
const moneyFmt = new Intl.NumberFormat('en-US');
const money = (n) => moneyFmt.format(Math.round(Number(n) || 0)) + ' ج.م';
const uid = (p) => p + '-' + Math.random().toString(36).slice(2, 8) + Date.now().toString(36).slice(-3);
const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

function todayISO() {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}
function fmtDate(iso) {
  if (!iso) return '—';
  const [y, m, d] = iso.split('-');
  return `${d}/${m}/${y}`;
}
function addDays(iso, days) {
  const d = new Date(iso + 'T00:00:00');
  d.setDate(d.getDate() + Number(days || 0));
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

/* ---------------- state ---------------- */
function loadState() {
  try {
    const raw = localStorage.getItem(KEY);
    if (raw) {
      const s = JSON.parse(raw);
      if (s && Array.isArray(s.bookings)) {
        s.clients = Array.isArray(s.clients) ? s.clients : [];
        s.payments = Array.isArray(s.payments) ? s.payments : [];
        s.trips = Array.isArray(s.trips) && s.trips.length ? s.trips : (window.TRIPS_SEED || []).slice();
        return s;
      }
    }
  } catch (e) { /* ignore */ }
  const fresh = {
    clients: [], bookings: [], payments: [],
    trips: (window.TRIPS_SEED || []).slice(),
    meta: { lastBackup: null },
    settings: { supportWhatsapp: '201016311869', supportPhone: '01016311869', supportEmail: 'es12233566@gmail.com' }
  };
  try { localStorage.setItem(KEY, JSON.stringify(fresh)); } catch (e) { /* ignore */ }
  return fresh;
}
let state = loadState();
function save() {
  try { localStorage.setItem(KEY, JSON.stringify(state)); } catch (e) { /* ignore */ }
}

function nextRef() {
  const nums = state.bookings.map((b) => parseInt(String(b.ref).replace(/\D/g, ''), 10) || 0);
  return 'TR-' + (Math.max(1000, ...nums) + 1);
}

/* ---------------- trips ---------------- */
function renderTrips() {
  const trips = state.trips || [];
  const el = $('#trips');
  $('#tripsCount').textContent = trips.filter((t) => t.seats > 0).length;
  el.innerHTML = trips.map((t) => {
    const soldOut = !t.seats || t.seats <= 0;
    return `<article class="trip-card ${soldOut ? 'sold-out' : ''}">
      ${t.image ? `<img class="trip-img" src="${t.image}" width="800" height="500" alt="${esc(t.destination)}" loading="lazy" decoding="async">` : ''}
      <div class="trip-body">
      <div class="trip-top">
        <span class="type-tag"><span class="type-dot ${TYPE_CLASS[t.type]}"></span>${TYPES[t.type] || ''}</span>
        <span class="badge ${soldOut ? 'badge-red' : 'badge-green'}">${soldOut ? 'اكتمل العدد' : t.seats + ' مكان متاح'}</span>
      </div>
      <h3 class="trip-title">${esc(t.destination)}</h3>
      <p class="trip-summary">${esc(t.summary || '')}</p>
      <ul class="trip-meta">
        <li><span>السفر</span><strong>${fmtDate(t.departDate)}</strong></li>
        <li><span>المدة</span><strong>${t.nights} ليالٍ</strong></li>
        <li><span>للفرد</span><strong>${money(t.pricePerPerson)}</strong></li>
      </ul>
      <div class="trip-foot">
        <div class="trip-price"><strong>${money(t.pricePerPerson)}</strong><span>للفرد</span></div>
        <button class="btn btn-primary" data-book="${t.id}" ${soldOut ? 'disabled' : ''}>${soldOut ? 'غير متاح' : 'احجز الرحلة'}</button>
      </div>
      </div>
    </article>`;
  }).join('');
}

/* ---------------- booking sheet ---------------- */
let activeTripId = null;

function openBooking(tripId) {
  const t = state.trips.find((x) => x.id === tripId);
  if (!t || t.seats <= 0) return;
  activeTripId = tripId;
  $('#bookTitle').textContent = 'طلب حجز — ' + t.destination;
  $('#bookBody').innerHTML = `
    <div class="book-trip">
      <div>
        <strong>${esc(t.destination)}</strong>
        <span>${TYPES[t.type]} · ${fmtDate(t.departDate)} · ${t.nights} ليالٍ</span>
      </div>
      <div class="book-trip-price"><strong>${money(t.pricePerPerson)}</strong><span>للفرد</span></div>
    </div>
    <form id="bookForm" class="form-grid" novalidate>
      <div class="field full">
        <label>الاسم بالكامل</label>
        <input name="name" placeholder="مثال: أحمد محمود" autocomplete="name" required>
      </div>
      <div class="field">
        <label>رقم الموبايل / واتساب</label>
        <input name="phone" placeholder="01xxxxxxxxx" inputmode="tel" autocomplete="tel" dir="ltr" required>
      </div>
      <div class="field">
        <label>عدد الأفراد</label>
        <input name="pax" type="number" min="1" max="${t.seats}" value="1" inputmode="numeric" required>
      </div>
      <div class="field full">
        <label>ملاحظات (اختياري)</label>
        <textarea name="notes" placeholder="أي طلبات خاصة: غرفة عائلية، ترتيب مواصلات..."></textarea>
      </div>
      <div class="book-total" id="bookTotal"></div>
      <div class="form-error" id="bookError"></div>
    </form>
    <p class="book-note">الطلب مش نهائي — المكتب هيكلمك على الرقم اللي كتبته لتأكيد التفاصيل والدفع.</p>`;
  $('#bookFoot').innerHTML = `<button class="btn btn-primary" id="sendRequest">إرسال طلب الحجز</button>
    <button class="btn" id="cancelBook">إلغاء</button>`;
  $('#bookBackdrop').hidden = false;
  document.body.style.overflow = 'hidden';

  const refreshTotal = () => {
    const pax = Math.max(1, Math.min(Number($('#bookForm').pax.value) || 1, t.seats));
    $('#bookTotal').innerHTML = `<span>الإجمالي التقديري</span><strong>${money(t.pricePerPerson * pax)}</strong><span class="muted">(${pax} × ${money(t.pricePerPerson)})</span>`;
  };
  refreshTotal();
  $('#bookForm').pax.addEventListener('input', refreshTotal);

  $('#cancelBook').addEventListener('click', closeBooking);
  $('#sendRequest').addEventListener('click', submitRequest);
  setTimeout(() => $('#bookForm').name.focus(), 60);
}

function closeBooking() {
  $('#bookBackdrop').hidden = true;
  document.body.style.overflow = '';
  activeTripId = null;
}

function submitRequest() {
  const form = $('#bookForm');
  const data = Object.fromEntries(new FormData(form).entries());
  const trip = state.trips.find((x) => x.id === activeTripId);
  const err = $('#bookError');
  const fail = (m) => { err.textContent = m; err.classList.add('show'); };
  const pax = Number(data.pax || 0);
  const phone = String(data.phone || '').replace(/[^\d+]/g, '');

  if (!data.name || data.name.trim().length < 3) return fail('اكتب اسمك بالكامل.');
  if (!/^(\+?\d{10,15})$/.test(phone)) return fail('رقم الموبايل غير صحيح — اكتبه 11 رقم مثل 01012345678.');
  if (!pax || pax < 1) return fail('عدد الأفراد لازم يكون فرد واحد على الأقل.');
  if (pax > trip.seats) return fail('المتاح ' + trip.seats + ' مكان بس على الرحلة دي.');

  const name = data.name.trim();
  let client = state.clients.find((c) => String(c.phone).replace(/[^\d]/g, '') === phone.replace(/[^\d]/g, ''));
  if (!client) {
    client = { id: uid('c'), name, phone, email: '', notes: 'طلب حجز من الموقع', createdAt: todayISO() };
    state.clients.push(client);
  }

  const total = trip.pricePerPerson * pax;
  const ref = nextRef();
  const booking = {
    id: uid('b'),
    ref,
    clientId: client.id,
    type: trip.type,
    destination: trip.destination,
    departDate: trip.departDate,
    returnDate: addDays(trip.departDate, trip.nights),
    pax,
    total,
    status: 'new',
    source: 'website',
    notes: [data.notes && data.notes.trim() ? data.notes.trim() : '', 'طلب من الموقع'].filter(Boolean).join(' — '),
    createdAt: todayISO()
  };
  state.bookings.push(booking);
  trip.seats = Math.max(0, trip.seats - pax);
  save();

  $('#bookTitle').textContent = 'تم استلام طلبك';
  $('#bookBody').innerHTML = `
    <div class="book-success">
      <div class="success-icon">
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M4.5 12.5l5 5 10-10"/></svg>
      </div>
      <h3>تم استلام طلب الحجز</h3>
      <p>رقم الطلب <strong dir="ltr">${esc(ref)}</strong></p>
      <div class="success-box">
        <div><span>الرحلة</span><strong>${esc(trip.destination)}</strong></div>
        <div><span>السفر</span><strong>${fmtDate(trip.departDate)}</strong></div>
        <div><span>عدد الأفراد</span><strong>${pax}</strong></div>
        <div><span>الإجمالي التقديري</span><strong>${money(total)}</strong></div>
      </div>
      <p class="success-note">المكتب هيتواصل معاك على <b dir="ltr">${esc(phone)}</b> لتأكيد الحجز وتفاصيل الدفع. احتفظ برقم الطلب للمتابعة.</p>
    </div>`;
  $('#bookFoot').innerHTML = `<button class="btn btn-primary" id="bookAnother">حجز رحلة تانية</button>
    <button class="btn" id="closeSuccess">تم</button>`;
  $('#bookAnother').addEventListener('click', () => { closeBooking(); renderTrips(); });
  $('#closeSuccess').addEventListener('click', () => { closeBooking(); renderTrips(); });
}

/* ---------------- wiring ---------------- */
document.addEventListener('click', (e) => {
  const bookBtn = e.target.closest('[data-book]');
  if (bookBtn && !bookBtn.disabled) openBooking(bookBtn.dataset.book);
});
$('#bookClose').addEventListener('click', closeBooking);
$('#bookBackdrop').addEventListener('click', (e) => { if (e.target.id === 'bookBackdrop') closeBooking(); });
document.addEventListener('keydown', (e) => { if (e.key === 'Escape') closeBooking(); });

renderTrips();

/* ---------------- splash & first paint ---------------- */
const bootAt = (window.performance && performance.now) ? performance.now() : 0;

function hideSplash() {
  const sp = document.getElementById('splash');
  if (!sp) return;
  sp.classList.add('hide');
  setTimeout(() => { if (sp.parentNode) sp.remove(); }, 420);
}

function firstPaintReady() {
  const el = document.getElementById('trips');
  if (el) el.setAttribute('aria-busy', 'false');

  /* نخفي شاشة التحميل بعد ما التنسيق والبيانات يجهزوا — وبحد أقصى بسيط */
  const minWait = Math.max(0, 260 - (((window.performance && performance.now) ? performance.now() : 0) - bootAt));
  let done = false;
  const finish = () => { if (done) return; done = true; setTimeout(hideSplash, minWait); };

  const links = Array.from(document.querySelectorAll('link[rel="stylesheet"]'));
  let pending = 0;
  links.forEach((l) => {
    if (l.sheet) return;
    pending++;
    l.addEventListener('load', () => { if (--pending === 0) finish(); }, { once: true });
    l.addEventListener('error', () => { if (--pending === 0) finish(); }, { once: true });
  });
  if (pending === 0) finish();
  setTimeout(finish, 1800);
}

/* لو التحميل اتأخر: رسالة واضحة بدل شاشة واقفة */
setTimeout(() => {
  const slow = document.getElementById('splashSlow');
  if (slow) slow.classList.add('show');
}, 2200);

/* شبكة أمان: الشاشة تختفي على أي حال حتى لو حصل خطأ */
setTimeout(hideSplash, 2500);

renderTrips();
firstPaintReady();
