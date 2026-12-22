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
        s.accounts = Array.isArray(s.accounts) ? s.accounts : [];
        return s;
      }
    }
  } catch (e) { /* ignore */ }
  const fresh = {
    clients: [], bookings: [], payments: [], accounts: [],
    trips: (window.TRIPS_SEED || []).slice(),
    meta: { lastBackup: null },
    settings: { supportWhatsapp: '201016311869', supportPhone: '01016311869', supportEmail: 'es12233566@gmail.com', payment: { vodafone: '01027003721', instapay: 'abdoessam780@instapay', branchNote: 'هتدفع في الفرع عند وصولك، والمكتب بيأكد الدفع بعد كده.' } }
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

/* ---------------- customer account ---------------- */
const ACC_KEY = 'traveldesk.account';

function currentAccount() {
  try {
    const id = localStorage.getItem(ACC_KEY);
    if (!id) return null;
    return (state.accounts || []).find((a) => a.id === id) || null;
  } catch (e) { return null; }
}
function setAccount(id) {
  try { if (id) localStorage.setItem(ACC_KEY, id); else localStorage.removeItem(ACC_KEY); } catch (e) { /* ignore */ }
  renderAccountBtn();
}
function renderAccountBtn() {
  const btn = document.getElementById('accountBtn');
  if (!btn) return;
  const acc = currentAccount();
  btn.textContent = acc ? acc.name.split(' ')[0] + ' — حسابي' : 'دخول / حساب جديد';
}

/* ضغط أي صورة قبل الحفظ (WebP بحد أقصى 1000px) */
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

/* ---------------- sheets ---------------- */
function openSheet(title, body, foot) {
  $('#bookTitle').textContent = title;
  $('#bookBody').innerHTML = body;
  $('#bookFoot').innerHTML = foot || '';
  $('#bookBackdrop').hidden = false;
  document.body.style.overflow = 'hidden';
}

function openAuth(mode) {
  const isLogin = mode !== 'register';
  openSheet(isLogin ? 'تسجيل الدخول' : 'حساب جديد', `
    <div class="auth-switch">
      <button class="${isLogin ? 'active' : ''}" data-auth="login">دخول</button>
      <button class="${isLogin ? '' : 'active'}" data-auth="register">حساب جديد</button>
    </div>
    <form id="authForm" class="form-grid" novalidate>
      ${isLogin ? '' : `<div class="field full"><label>الاسم بالكامل</label><input name="name" required></div>`}
      <div class="field ${isLogin ? 'full' : ''}"><label>${isLogin ? 'الموبايل أو الإيميل' : 'رقم الموبايل'}</label><input name="phone" dir="ltr" placeholder="${isLogin ? '01xxxxxxxxx أو name@mail.com' : '01xxxxxxxxx'}"></div>
      <div class="field ${isLogin ? 'full' : ''}"><label>كلمة المرور</label><input name="password" type="password" dir="ltr" required></div>
      ${isLogin ? '' : `<div class="field"><label>الإيميل (اختياري)</label><input name="email" type="email" dir="ltr"></div>
      <div class="field"><label>الرقم القومي (اختياري)</label><input name="nationalId" inputmode="numeric" maxlength="14" dir="ltr"></div>`}
      <div class="form-error" id="authError"></div>
    </form>
    <p class="book-note">حسابك بيخلي المكتب يشوف بياناتك وطلباتك، وتقدر تتابع حالة الدفع من هنا.</p>
  `, `<button class="btn btn-primary" id="authSubmit">${isLogin ? 'دخول' : 'إنشاء الحساب'}</button>
      <button class="btn" id="authCancel">إلغاء</button>`);

  $('#authCancel').addEventListener('click', closeBooking);
  document.querySelectorAll('[data-auth]').forEach((b) => b.addEventListener('click', () => openAuth(b.dataset.auth)));
  $('#authSubmit').addEventListener('click', () => {
    const f = $('#authForm');
    const d = Object.fromEntries(new FormData(f).entries());
    const err = $('#authError');
    const fail = (m) => { err.textContent = m; err.classList.add('show'); };
    const ident = String(d.phone || '').trim();
    const phone = ident.replace(/[^\d+]/g, '');
    const email = String(d.email || '').trim().toLowerCase();
    if (!d.password || d.password.length < 4) return fail('كلمة المرور 4 حروف على الأقل.');

    if (isLogin) {
      const isMail = ident.includes('@');
      const acc = (state.accounts || []).find((a) => a.password === d.password && (isMail ? (a.email || '').toLowerCase() === ident.toLowerCase() : a.phone === phone));
      if (!acc) return fail('البيانات غير صحيحة — راجع الرقم/الإيميل وكلمة المرور.');
      setAccount(acc.id);
      closeBooking();
      if (pendingTrip) { const id = pendingTrip; pendingTrip = null; openBooking(id); }
      return;
    }
    if (!phone && !email) return fail('اكتب رقم موبايل أو إيميل.');
    if (phone && !/^\+?\d{10,15}$/.test(phone)) return fail('رقم الموبايل غير صحيح.');
    if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return fail('صيغة الإيميل غير صحيحة.');
    if (phone && (state.accounts || []).some((a) => a.phone === phone)) return fail('الرقم ده مسجل بالفعل — سجّل دخول.');
    if (email && (state.accounts || []).some((a) => (a.email || '').toLowerCase() === email)) return fail('الإيميل ده مسجل بالفعل — سجّل دخول.');
    const acc = { id: uid('acc'), name: String(d.name || '').trim(), phone, email: email, nationalId: String(d.nationalId || '').trim(), password: d.password, createdAt: todayISO() };
    state.accounts.push(acc);
    save();
    setAccount(acc.id);
    closeBooking();
    if (pendingTrip) { const id = pendingTrip; pendingTrip = null; openBooking(id); }
  });
}

function openMyAccount() {
  const acc = currentAccount();
  if (!acc) { openAuth('login'); return; }
  const mine = state.bookings.filter((b) => b.accountId === acc.id);
  const pay = (state.settings && state.settings.payment) || { vodafone: '01027003721', instapay: 'abdoessam780@instapay', branchNote: 'هتدفع في الفرع عند وصولك.' };
  openSheet('حسابي', `
    <div class="acc-head">
      <div><strong>${esc(acc.name)}</strong><span dir="ltr">${esc(acc.phone)}</span></div>
      <button class="btn btn-sm" id="accLogout">خروج</button>
    </div>
    <div class="acc-rows">
      <div><span>الرقم القومي</span><b dir="ltr">${esc(acc.nationalId || '—')}</b></div>
      <div><span>الإيميل</span><b dir="ltr">${esc(acc.email || '—')}</b></div>
    </div>
    <h4 class="acc-title">طلباتي (${mine.length})</h4>
    ${mine.length ? mine.map((b) => `<div class="acc-booking">
        <div><strong>${esc(b.destination)}</strong><span>${esc(b.ref)} · ${b.pax} أفراد · ${money(b.total)}</span></div>
        <span class="badge badge-blue">${b.status === 'new' ? 'جديد' : b.status === 'confirmed' ? 'مؤكد' : b.status === 'completed' ? 'مكتمل' : 'ملغي'}</span>
      </div>`).join('') : '<p class="muted" style="font-size:12.5px">مفيش طلبات لحد الآن.</p>'}
    <div class="pay-box">
      <strong>طرق الدفع</strong>
      <p>فودافون كاش: <b dir="ltr">${esc(pay.vodafone || '—')}</b></p>
      <p>إنستاباي: <b dir="ltr">${esc(pay.instapay || '—')}</b></p>
      <span>${esc(pay.branchNote || '')}</span>
    </div>
  `, `<button class="btn btn-primary" id="accClose">تم</button>`);
  $('#accClose').addEventListener('click', closeBooking);
  $('#accLogout').addEventListener('click', () => { setAccount(null); closeBooking(); renderTrips(); });
}

/* ---------------- booking sheet ---------------- */
let activeTripId = null;
let pendingTrip = null;
let passportImage = null;
let proofImage = null;

function openBooking(tripId) {
  const t = state.trips.find((x) => x.id === tripId);
  if (!t || t.seats <= 0) return;
  const acc = currentAccount();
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
        <input name="name" value="${acc ? esc(acc.name) : ''}" placeholder="مثال: أحمد محمود" autocomplete="name" required>
      </div>
      <div class="field">
        <label>رقم الموبايل / واتساب</label>
        <input name="phone" value="${acc ? esc(acc.phone) : ''}" placeholder="01xxxxxxxxx" inputmode="tel" autocomplete="tel" dir="ltr" required>
      </div>
      <div class="field">
        <label>الرقم القومي</label>
        <input name="nationalId" value="${acc ? esc(acc.nationalId || '') : ''}" placeholder="14 رقم" inputmode="numeric" maxlength="14" dir="ltr">
      </div>
      <div class="field">
        <label>عدد الأفراد</label>
        <input name="pax" type="number" min="1" max="${t.seats}" value="1" inputmode="numeric" required>
      </div>
      <div class="field full">
        <label>هتروح الفرع؟</label>
        <div class="branch-choice">
          <label class="radio-pill"><input type="radio" name="branch" value="yes" checked> هروح الفرع بنفسي</label>
          <label class="radio-pill"><input type="radio" name="branch" value="no"> مش هروح — محتاج رفع صورة الجواز</label>
        </div>
      </div>
      <div class="field full" id="passportField" hidden>
        <label>صورة الجواز (بتتضغط تلقائيًا)</label>
        <input name="passport" type="file" accept="image/*" id="passportInput">
        <div class="passport-preview" id="passportPreview"></div>
      </div>
      <div class="field full">
        <label>طريقة الدفع</label>
        <div class="branch-choice pay-choice">
          <label class="radio-pill"><input type="radio" name="pay" value="branch" checked> الدفع في الفرع</label>
          <label class="radio-pill"><input type="radio" name="pay" value="vodafone"> فودافون كاش</label>
          <label class="radio-pill"><input type="radio" name="pay" value="instapay"> إنستاباي</label>
        </div>
        <div class="pay-hint" id="payHint"></div>
      </div>
      <div class="field full" id="proofField" hidden>
        <label>إثبات الدفع (سكرين شوت التحويل — بيتضغط تلقائيًا)</label>
        <input type="file" accept="image/*" id="proofInput">
        <div class="passport-preview" id="proofPreview"></div>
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

  passportImage = null;
  const togglePassport = () => {
    const no = document.querySelector('input[name="branch"]:checked').value === 'no';
    $('#passportField').hidden = !no;
  };
  document.querySelectorAll('input[name="branch"]').forEach((r) => r.addEventListener('change', togglePassport));
  togglePassport();
  proofImage = null;
  const payCfg = (state.settings && state.settings.payment) || {};
  const refreshPay = () => {
    const v = (document.querySelector('input[name="pay"]:checked') || {}).value || 'branch';
    const isBranch = v === 'branch';
    $('#proofField').hidden = isBranch;
    $('#payHint').innerHTML = isBranch
      ? `<span>${esc(payCfg.branchNote || 'هتدفع في الفرع عند وصولك.')}</span>`
      : v === 'vodafone'
        ? `<span>حوّل على فودافون كاش <b dir="ltr">${esc(payCfg.vodafone || '')}</b> وارفع صورة التحويل.</span>`
        : `<span>حوّل على إنستاباي <b dir="ltr">${esc(payCfg.instapay || '')}</b> وارفع صورة التحويل.</span>`;
  };
  document.querySelectorAll('input[name="pay"]').forEach((r) => r.addEventListener('change', refreshPay));
  refreshPay();
  $('#proofInput').addEventListener('change', async (e) => {
    const f = e.target.files && e.target.files[0];
    if (!f) { proofImage = null; $('#proofPreview').innerHTML = ''; return; }
    try {
      const out = await compressImage(f, 1000, 0.7);
      proofImage = out;
      $('#proofPreview').innerHTML = `<img src="${out.dataUrl}" alt="إثبات الدفع" width="${out.width}" height="${out.height}"><span>تم الضغط: ${Math.round(out.dataUrl.length * 0.75 / 1024)} كيلوبايت</span>`;
    } catch (err) { proofImage = null; $('#proofPreview').innerHTML = '<span class="text-red">الصورة غير صالحة.</span>'; }
  });

  $('#passportInput').addEventListener('change', async (e) => {
    const f = e.target.files && e.target.files[0];
    if (!f) { passportImage = null; $('#passportPreview').innerHTML = ''; return; }
    try {
      const out = await compressImage(f, 1000, 0.7);
      passportImage = out;
      $('#passportPreview').innerHTML = `<img src="${out.dataUrl}" alt="صورة الجواز" width="${out.width}" height="${out.height}"><span>تم الضغط: ${Math.round(out.dataUrl.length * 0.75 / 1024)} كيلوبايت</span>`;
    } catch (err) {
      passportImage = null;
      $('#passportPreview').innerHTML = '<span class="text-red">الصورة غير صالحة — جرّب صورة تانية.</span>';
    }
  });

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
  const account = currentAccount();
  const err = $('#bookError');
  const fail = (m) => { err.textContent = m; err.classList.add('show'); };
  const pax = Number(data.pax || 0);
  const phone = String(data.phone || '').replace(/[^\d+]/g, '');

  if (!data.name || data.name.trim().length < 3) return fail('اكتب اسمك بالكامل.');
  if (!/^(\+?\d{10,15})$/.test(phone)) return fail('رقم الموبايل غير صحيح — اكتبه 11 رقم مثل 01012345678.');
  if (!pax || pax < 1) return fail('عدد الأفراد لازم يكون فرد واحد على الأقل.');
  if (pax > trip.seats) return fail('المتاح ' + trip.seats + ' مكان بس على الرحلة دي.');
  const branch = (document.querySelector('input[name="branch"]:checked') || {}).value === 'yes';
  const nationalId = String(data.nationalId || '').trim();
  if (nationalId && !/^\d{14}$/.test(nationalId)) return fail('الرقم القومي لازم 14 رقم.');
  if (!branch && !passportImage) return fail('لازم ترفع صورة الجواز لو مش هتروح الفرع.');
  const payMethod = (document.querySelector('input[name="pay"]:checked') || {}).value || 'branch';
  if (payMethod !== 'branch' && !proofImage) return fail('ارفع صورة إثبات التحويل بعد ما تحوّل المبلغ.');

  const name = data.name.trim();
  let client = state.clients.find((c) => String(c.phone).replace(/[^\d]/g, '') === phone.replace(/[^\d]/g, ''));
  if (!client) {
    client = { id: uid('c'), name, phone, email: (account && account.email) || '', nationalId, notes: 'طلب حجز من الموقع', createdAt: todayISO() };
    state.clients.push(client);
  } else if (nationalId && !client.nationalId) {
    client.nationalId = nationalId;
  }

  const total = trip.pricePerPerson * pax;
  const ref = nextRef();
  const booking = {
    id: uid('b'),
    ref,
    clientId: client.id,
    accountId: account ? account.id : '',
    nationalId,
    branch,
    passport: passportImage ? { dataUrl: passportImage.dataUrl, width: passportImage.width, height: passportImage.height } : null,
    paymentMethod: payMethod,
    paymentProof: proofImage ? { dataUrl: proofImage.dataUrl, width: proofImage.width, height: proofImage.height } : null,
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
      <p class="success-note">${payMethod === 'branch'
        ? 'هتدفع في الفرع عند وصولك. المكتب هيتواصل معاك على ' + esc(phone) + ' لتأكيد الحجز.'
        : 'تم استلام إثبات التحويل، والمكتب هيراجعه ويأكد الدفع. المكتب هيتواصل معاك على ' + esc(phone) + '.'} احتفظ برقم الطلب للمتابعة.</p>
    </div>`;
  $('#bookFoot').innerHTML = `<button class="btn btn-primary" id="bookAnother">حجز رحلة تانية</button>
    <button class="btn" id="closeSuccess">تم</button>`;
  $('#bookAnother').addEventListener('click', () => { closeBooking(); renderTrips(); });
  $('#closeSuccess').addEventListener('click', () => { closeBooking(); renderTrips(); });
}

/* ---------------- wiring ---------------- */
document.addEventListener('click', (e) => {
  const bookBtn = e.target.closest('[data-book]');
  if (bookBtn && !bookBtn.disabled) {
    if (!currentAccount()) { pendingTrip = bookBtn.dataset.book; openAuth('register'); return; }
    openBooking(bookBtn.dataset.book);
  }
});
document.getElementById('accountBtn').addEventListener('click', () => {
  if (currentAccount()) openMyAccount(); else openAuth('login');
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
renderAccountBtn();
firstPaintReady();
