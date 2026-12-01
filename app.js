/* แบบฟอร์มบันทึกประวัติ — GitHub Pages front end. Talks to apps-script/Code.gs (see README). */
(function () {
  'use strict';

  const CFG = Object.assign({
    API_URL: '', AIRPORT_TITLE: '', COMPANY_NAME: 'บริษัท วิทยุการบินแห่งประเทศไทย จำกัด', AIRPORT_FILTER: '',
    EDUCATION: [], RELATIONS: [],
  }, window.APP_CONFIG || {});
  const DEMO = !CFG.API_URL;

  // Keep in sync with FIELDS / CHOICES / REQUIRED in Code.gs
  const FIELDS = [
    'f1_title', 'f1_title_other', 'f2_first_th', 'f2_first_en', 'f3_last_th', 'f3_last_en', 'f4_other_names',
    'f5_maiden_name', 'f6_sex', 'f7_father', 'f8_mother', 'f9_marital', 'f10_dob', 'f11_birth_town',
    'f11_birth_country', 'f12_nationality', 'f13_religion', 'f13_religion_other', 'f14_id', 'f15_id_issue',
    'f15_id_expiry', 'f16_passport_no', 'f17_passport_country', 'f18_passport_issue', 'f19_passport_expiry',
    'f20_school', 'f20_education', 'f21_phone', 'f21_mobile', 'f22_company', 'f23_address', 'f23_postcode',
    'f24_address', 'f24_postcode', 'f25_first', 'f25_last', 'f25_relation', 'f25_address', 'f25_postcode',
    'f25_phone', 'f26_lat', 'f26_lng', 'f26_note', 'f27_certify',
  ];
  const CHOICES = {
    f1_title: ['นาย', 'นางสาว', 'นาง', 'อื่น ๆ'],
    f6_sex: ['ชาย', 'หญิง'],
    f9_marital: ['โสด', 'แต่งงาน', 'หย่า', 'หม้าย'],
    f13_religion: ['พุทธ', 'คริสต์', 'อิสลาม', 'อื่น ๆ'],
  };
  const REQUIRED = {
    f1_title: 'คำนำหน้า (ข้อ 1)', f2_first_th: 'ชื่อ (ข้อ 2)', f3_last_th: 'นามสกุล (ข้อ 3)', f6_sex: 'เพศ (ข้อ 6)',
    f7_father: 'ชื่อบิดา (ข้อ 7)', f8_mother: 'ชื่อมารดา (ข้อ 8)', f9_marital: 'สถานภาพสมรส (ข้อ 9)',
    f10_dob: 'วันเกิด (ข้อ 10)', f12_nationality: 'สัญชาติ (ข้อ 12)', f13_religion: 'ศาสนา (ข้อ 13)', f20_education: 'วุฒิการศึกษา (ข้อ 20)',
    f21_mobile: 'โทรศัพท์มือถือ (ข้อ 21)', f23_address: 'ที่อยู่ปัจจุบัน (ข้อ 23)', f24_address: 'ที่อยู่ถาวร (ข้อ 24)',
    f25_first: 'ชื่อผู้ติดต่อฉุกเฉิน (ข้อ 25)', f25_last: 'นามสกุลผู้ติดต่อฉุกเฉิน (ข้อ 25)',
    f25_relation: 'ความสัมพันธ์ (ข้อ 25)', f25_phone: 'โทรศัพท์ผู้ติดต่อฉุกเฉิน (ข้อ 25)', f27_certify: 'คำรับรอง (ข้อ 27)',
  };
  const TH_MONTHS = ['มกราคม', 'กุมภาพันธ์', 'มีนาคม', 'เมษายน', 'พฤษภาคม', 'มิถุนายน', 'กรกฎาคม', 'สิงหาคม',
    'กันยายน', 'ตุลาคม', 'พฤศจิกายน', 'ธันวาคม'];

  const $ = (s, root) => (root || document).querySelector(s);
  const $$ = (s, root) => Array.from((root || document).querySelectorAll(s));
  const form = $('#hist-form');
  const el = (name) => form.elements[name];
  const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

  let people = [];
  let picked = null;   // entry from the picker list
  let currentId = '';  // verified 13-digit ID
  let accessCode = ''; // shared code typed at the gate (checked by the server on every call)
  const CODE_KEY = 'airside_access_code';
  const normCode = (s) => String(s || '').trim().toUpperCase();
  const store = {
    get() { try { return sessionStorage.getItem(CODE_KEY) || ''; } catch (e) { return ''; } },
    set(v) { try { if (v) sessionStorage.setItem(CODE_KEY, v); else sessionStorage.removeItem(CODE_KEY); } catch (e) { /* private mode */ } },
  };

  // ------------------------------------------------------------------ Thai ID
  const digits = (s) => String(s || '').replace(/\D/g, '');
  function idOk(s) {
    if (!/^\d{13}$/.test(s)) return false;
    let sum = 0;
    for (let i = 0; i < 12; i++) sum += Number(s[i]) * (13 - i);
    return (11 - (sum % 11)) % 10 === Number(s[12]);
  }
  function fmtId(s) {
    const d = digits(s).slice(0, 13);
    const parts = [d.slice(0, 1), d.slice(1, 5), d.slice(5, 10), d.slice(10, 12), d.slice(12, 13)].filter(Boolean);
    return parts.join('-');
  }
  const maskId = (id) => 'x-xxxx-xxxxx-' + id.slice(10, 12) + '-' + id.slice(12);

  // ------------------------------------------------------------------ API
  const CALL_TIMEOUT_MS = 45000;
  async function call(action, payload) {
    const body = Object.assign({ action, code: accessCode }, payload || {});
    let data;
    if (DEMO) {
      data = await demo(action, body);
    } else {
      let res;
      // never wait forever: a hung request used to leave the button greyed out with no message
      const ctl = typeof AbortController === 'function' ? new AbortController() : null;
      const timer = ctl && setTimeout(() => ctl.abort(), CALL_TIMEOUT_MS);
      const timedOut = (e) => e && e.name === 'AbortError';
      try {
        try {
          // text/plain body = "simple" request, so Apps Script needs no CORS preflight
          res = await fetch(CFG.API_URL, { method: 'POST', body: JSON.stringify(body), signal: ctl ? ctl.signal : undefined });
        } catch (e) {
          throw new Error(timedOut(e) ? 'เซิร์ฟเวอร์ไม่ตอบสนอง กรุณาลองใหม่อีกครั้ง' : 'เชื่อมต่อเซิร์ฟเวอร์ไม่ได้ ตรวจสอบอินเทอร์เน็ตแล้วลองใหม่');
        }
        try { data = await res.json(); } catch (e) {
          throw new Error(timedOut(e) ? 'เซิร์ฟเวอร์ไม่ตอบสนอง กรุณาลองใหม่อีกครั้ง' : 'เซิร์ฟเวอร์ตอบกลับไม่ถูกต้อง (ตรวจสอบ API_URL และการ deploy)');
        }
      } finally {
        if (timer) clearTimeout(timer);
      }
    }
    if (!data.ok) {
      if (data.code === 401) lock(data.error); // code changed or wrong → back to the gate
      throw new Error(data.error || 'เกิดข้อผิดพลาด');
    }
    return data;
  }

  // Demo backend: two made-up people (valid check digits), nothing is stored.
  const demo = (() => {
    const mk = (base) => { let s = 0; for (let i = 0; i < 12; i++) s += Number(base[i]) * (13 - i); return base + ((11 - (s % 11)) % 10); };
    const seed = [
      { id: mk('110000000001'), title: 'นาย', first_th: 'สมมติ', last_th: 'ทดสอบระบบ', first_en: 'Sommut', last_en: 'Todsob',
        sex: 'ชาย', dob: '1990-05-14', nationality: 'ไทย', id_issue: '2022-01-10', id_expiry: '2030-05-13',
        phone: '0812345678', address: '99 หมู่ที่ 1 ตำบลตัวอย่าง อำเภอเมืองเชียงราย จังหวัดเชียงราย', postcode: '57000', airports: 'ทชร' },
      { id: mk('310000000002'), title: 'นางสาว', first_th: 'ตัวอย่าง', last_th: 'ใจดี', first_en: 'Tuayang', last_en: 'Jaidee',
        sex: 'หญิง', dob: '1995-11-02', nationality: 'ไทย', id_issue: '2021-03-01', id_expiry: '2029-11-01',
        phone: '0898765432', address: '1/2 ถนนตัวอย่าง ตำบลเวียง อำเภอเมืองเชียงราย จังหวัดเชียงราย', postcode: '57000', airports: 'ทชร' },
    ];
    const saved = {};
    return async function (action, p) {
      await new Promise((r) => setTimeout(r, 250));
      if (normCode(p.code) !== 'DEMO') return { ok: false, code: 401, error: 'รหัสเข้าใช้งานไม่ถูกต้อง (โหมดทดลองใช้รหัส demo)' };
      if (action === 'people') {
        return { ok: true, people: seed.map((x) => ({ ref: x.id.slice(-4), mask: maskId(x.id),
          label: x.title + x.first_th + ' ' + x.last_th.charAt(0) + '.', airports: x.airports, done: !!saved[x.id] })) };
      }
      const person = seed.find((x) => x.id === p.id);
      if (!person) throw new Error('ไม่พบเลขบัตรประชาชนนี้ในรายชื่อ ตรวจสอบเลขอีกครั้ง');
      if (action === 'lookup') return { ok: true, person, saved: saved[p.id] || null };
      if (action === 'submit') {
        const now = new Date().toLocaleString('th-TH');
        saved[p.id] = Object.assign({}, p.data, { updated_at: now, save_count: ((saved[p.id] || {}).save_count || 0) + 1 });
        return { ok: true, updated_at: now, save_count: saved[p.id].save_count };
      }
      throw new Error('unknown action');
    };
  })();

  // ------------------------------------------------------------------ step 1: picker
  const search = $('#who-search');
  const list = $('#who-list');
  let active = -1;
  let shown = [];

  function showError(where, msg) { const e = $(where); e.textContent = msg || ''; e.hidden = !msg; }
  function showStatus(where, msg) { const e = $(where); if (e) { e.textContent = msg || ''; e.hidden = !msg; } }

  // Any unexpected script error: say so on screen instead of silently doing nothing.
  function showCrash(msg) {
    const target = !form.hidden ? '#form-error' : !$('#step-who').hidden ? '#who-error'
      : !$('#step-done').hidden ? '#done-error' : '#gate-error';
    showError(target, 'เกิดข้อผิดพลาดในหน้าเว็บ กรุณารีเฟรชแล้วลองใหม่ (' + msg + ')');
  }
  window.addEventListener('error', (e) => showCrash(e.message || 'error'));
  window.addEventListener('unhandledrejection', (e) => showCrash((e.reason && e.reason.message) || String(e.reason)));

  function renderList() {
    const q = search.value.trim().toLowerCase();
    const qd = digits(q);
    shown = people.filter((p) => {
      if (!q) return true;
      if (qd && qd.length <= 4 && p.ref.endsWith(qd)) return true;
      return p.label.toLowerCase().includes(q);
    }).slice(0, 50);
    active = shown.length ? 0 : -1;
    list.innerHTML = shown.length
      ? shown.map((p, i) => `<li role="option" data-i="${i}" aria-selected="${i === active}">
          <span>${esc(p.label)} ${p.done ? '<span class="tag">✓ บันทึกแล้ว</span>' : ''}</span>
          <span class="mask">${esc(p.mask)}</span></li>`).join('')
      : `<li class="empty">${/^\d{13}$/.test(qd) ? 'กด Enter เพื่อเปิดแบบฟอร์มด้วยเลขนี้' : 'ไม่พบชื่อ'}</li>`;
    list.hidden = false;
    search.setAttribute('aria-expanded', 'true');
  }
  function closeList() { list.hidden = true; search.setAttribute('aria-expanded', 'false'); }
  function moveActive(d) {
    if (!shown.length) return;
    active = (active + d + shown.length) % shown.length;
    $$('li', list).forEach((li, i) => li.setAttribute('aria-selected', String(i === active)));
    const li = list.children[active];
    if (li) li.scrollIntoView({ block: 'nearest' });
  }
  function choose(p) {
    picked = p;
    search.value = p.label;
    closeList();
    $('#picked').innerHTML = `${esc(p.label)} <span class="muted">${esc(p.mask)}</span>`;
    $('#verify').hidden = false;
    $('#verify-id').value = '';
    $('#verify-hint').textContent = '';
    showError('#who-error', '');
    $('#verify-id').focus();
  }

  search.addEventListener('focus', renderList);
  search.addEventListener('input', () => { picked = null; $('#verify').hidden = true; renderList(); });
  search.addEventListener('keydown', (e) => {
    if (e.key === 'ArrowDown') { e.preventDefault(); if (list.hidden) renderList(); else moveActive(1); }
    else if (e.key === 'ArrowUp') { e.preventDefault(); moveActive(-1); }
    else if (e.key === 'Escape') closeList();
    else if (e.key === 'Enter') {
      e.preventDefault();
      const d = digits(search.value);
      if (/^\d{13}$/.test(d)) { closeList(); open(d); return; }
      if (shown[active]) choose(shown[active]);
    }
  });
  list.addEventListener('mousedown', (e) => {
    const li = e.target.closest('li[data-i]');
    if (li) { e.preventDefault(); choose(shown[Number(li.dataset.i)]); }
  });
  document.addEventListener('click', (e) => { if (!$('#combo').contains(e.target)) closeList(); });

  const verifyId = $('#verify-id');
  verifyId.addEventListener('input', () => {
    verifyId.value = fmtId(verifyId.value);
    const d = digits(verifyId.value);
    let hint = '';
    if (d.length === 13) {
      if (!idOk(d)) hint = 'เลขบัตรไม่ถูกต้อง (ตรวจหลักสุดท้าย)';
      else if (picked && maskId(d) !== picked.mask) hint = 'เลขท้ายไม่ตรงกับชื่อที่เลือก';
      else hint = '✓ เลขถูกต้อง';
    }
    $('#verify-hint').textContent = hint;
  });
  verifyId.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); $('#verify-btn').click(); } });
  $('#verify-btn').addEventListener('click', () => {
    const d = digits(verifyId.value);
    if (!idOk(d)) { showError('#who-error', 'กรอกเลขบัตรประชาชน 13 หลักให้ถูกต้อง'); return; }
    if (picked && maskId(d) !== picked.mask) { showError('#who-error', 'เลขบัตรไม่ตรงกับชื่อที่เลือก'); return; }
    open(d);
  });

  async function open(id) {
    if (!idOk(id)) { showError('#who-error', 'เลขบัตรประชาชนไม่ถูกต้อง'); return; }
    const btn = $('#verify-btn');
    if (opening) return; // a second tap while waiting would start a second lookup
    opening = true;
    btn.disabled = true;
    btn.textContent = 'กำลังเปิดแบบฟอร์ม…';
    showError('#who-error', '');
    showStatus('#who-status', 'กำลังโหลดข้อมูลของท่าน อาจใช้เวลาสักครู่…');
    try {
      const r = await call('lookup', { id });
      currentId = id;
      fillForm(r.person, r.saved);
      $('#step-who').hidden = true;
      $('#step-done').hidden = true;
      form.hidden = false;
      window.scrollTo(0, 0);
    } catch (err) {
      showError('#who-error', err.message || String(err));
    } finally {
      opening = false;
      btn.disabled = false;
      btn.textContent = 'เปิดแบบฟอร์ม';
      showStatus('#who-status', '');
    }
  }
  let opening = false;

  // ------------------------------------------------------------------ step 2: form
  function buildRadios() {
    $$('.radios[data-name]').forEach((box) => {
      const name = box.dataset.name;
      box.innerHTML = CHOICES[name].map((v) => `<label><input type="radio" name="${name}" value="${esc(v)}"> ${esc(v)}</label>`).join('');
    });
    $('#edu-list').innerHTML = CFG.EDUCATION.map((v) => `<option value="${esc(v)}">`).join('');
    $('#rel-list').innerHTML = CFG.RELATIONS.map((v) => `<option value="${esc(v)}">`).join('');
  }

  function setVal(name, v) {
    const f = el(name);
    if (!f) return;
    if (f instanceof RadioNodeList) { f.value = v || ''; return; }
    if (f.type === 'checkbox') { f.checked = !!v; return; }
    f.value = v == null ? '' : v;
  }
  function getVal(name) {
    const f = el(name);
    if (!f) return '';
    if (f instanceof RadioNodeList) return f.value || '';
    if (f.type === 'checkbox') return f.checked ? f.value : '';
    return f.value.trim();
  }

  function fillForm(p, saved) {
    form.reset();
    $$('.prefilled', form).forEach((x) => x.classList.remove('prefilled'));
    $$('.invalid', form).forEach((x) => x.classList.remove('invalid'));
    showError('#form-error', '');

    const title = p.title === 'น.ส.' ? 'นางสาว' : p.title;
    const base = {
      f1_title: CHOICES.f1_title.includes(title) ? title : (title ? 'อื่น ๆ' : ''),
      f1_title_other: CHOICES.f1_title.includes(title) ? '' : title,
      f2_first_th: p.first_th, f2_first_en: p.first_en, f3_last_th: p.last_th, f3_last_en: p.last_en,
      f6_sex: p.sex || (title === 'นาย' ? 'ชาย' : (title === 'นาง' || title === 'นางสาว') ? 'หญิง' : ''),
      f10_dob: p.dob, f11_birth_country: 'ไทย', f12_nationality: p.nationality || 'ไทย', f14_id: fmtId(p.id),
      f15_id_issue: p.id_issue, f15_id_expiry: p.id_expiry, f21_mobile: p.phone, f22_company: CFG.COMPANY_NAME,
      f23_address: p.address, f23_postcode: p.postcode,
    };
    // mark fields that came from the staff list so people know to check them
    Object.keys(base).forEach((k) => {
      setVal(k, base[k]);
      const f = el(k);
      if (base[k] && f && !(f instanceof RadioNodeList) && f.type !== 'checkbox' && !f.readOnly) f.classList.add('prefilled');
    });
    const data = saved || {};
    if (saved) FIELDS.forEach((k) => { if (data[k] !== '' && data[k] != null && k !== 'f14_id') setVal(k, data[k]); });

    // ข้อ 24: same as ข้อ 23 unless a different address was saved
    const sameAs23 = (a, p) => !saved || !data[a] || (data[a] === data.f23_address && (data[p] || '') === (data.f23_postcode || ''));
    form.elements.addr24_mode.value = sameAs23('f24_address', 'f24_postcode') ? 'same' : 'new';
    form.elements.addr25_mode.value = sameAs23('f25_address', 'f25_postcode') ? 'same' : 'new';

    const note = $('#saved-note');
    if (saved) {
      note.innerHTML = `ท่านเคยบันทึกไว้แล้วเมื่อ <strong>${esc(saved.updated_at)}</strong> — แก้ไขได้ แล้วกดบันทึกอีกครั้ง`;
      note.hidden = false;
    } else {
      note.innerHTML = 'ช่องสีฟ้าอ่อนเติมจากข้อมูลที่มีอยู่แล้ว ตรวจสอบให้ถูกต้อง แล้วกรอกช่องที่เหลือ';
      note.hidden = false;
    }
    syncAll();
  }

  function syncAll() {
    el('f1_title_other').hidden = getVal('f1_title') !== 'อื่น ๆ';
    el('f13_religion_other').hidden = getVal('f13_religion') !== 'อื่น ๆ';
    $('#addr24-fields').hidden = form.elements.addr24_mode.value === 'same';
    $('#addr25-fields').hidden = form.elements.addr25_mode.value === 'same';
    $$('.be', form).forEach((h) => { h.textContent = thaiDate(el(h.dataset.for).value); });
    updateMap();
  }
  form.addEventListener('input', syncAll);
  form.addEventListener('change', (e) => {
    const m = /^addr(24|25)_mode$/.exec(e.target.name || '');
    if (m && e.target.value === 'new') {
      syncAll();
      const a = el(`f${m[1]}_address`);
      if (!a.value) a.focus();
    }
    syncAll();
  });

  function thaiDate(iso) {
    const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso || '');
    return m ? `${Number(m[3])} ${TH_MONTHS[Number(m[2]) - 1]} พ.ศ. ${Number(m[1]) + 543}` : '';
  }

  // ------------------------------------------------------------------ ข้อ 26 map
  function parseLatLng(text) {
    const s = decodeURIComponent(String(text || ''));
    const pats = [/!3d(-?\d+\.\d+)!4d(-?\d+\.\d+)/, /@(-?\d+\.\d+),\s*(-?\d+\.\d+)/, /[?&](?:q|query|ll|destination)=(-?\d+\.\d+),\s*(-?\d+\.\d+)/,
      /(-?\d{1,2}\.\d{3,})\s*[, ]\s*(-?\d{1,3}\.\d{3,})/];
    for (const re of pats) {
      const m = re.exec(s);
      if (m && Math.abs(+m[1]) <= 90 && Math.abs(+m[2]) <= 180) return [(+m[1]).toFixed(6), (+m[2]).toFixed(6)];
    }
    return null;
  }
  $('#map-paste').addEventListener('input', (e) => {
    const v = e.target.value.trim();
    if (!v) { $('#map-hint').textContent = ''; return; }
    const ll = parseLatLng(v);
    if (ll) { setVal('f26_lat', ll[0]); setVal('f26_lng', ll[1]); clearAccuracy(); setHint('✓ ได้พิกัดแล้ว — ' + FIX_TIP); syncAll(); }
    else if (/goo\.gl|maps\.app/.test(v)) setHint('ลิงก์แบบสั้นอ่านพิกัดไม่ได้ — เปิดลิงก์ใน Google Maps แล้วคัดลอกตัวเลขพิกัดมาวางแทน');
    else setHint('ไม่พบพิกัดในข้อความนี้');
  });

  const FIX_TIP = 'ถ้าหมุดยังไม่ตรงบ้าน ลากหมุดไปวางบนหลังคาบ้าน หรือแตะบนแผนที่ตรงบ้าน';
  const setHint = (msg) => { $('#map-hint').textContent = msg; };

  // GPS: phones often return a rough first fix, so listen for up to 10 s and keep the most accurate reading.
  let geoWatch = null;
  $('#geo-btn').addEventListener('click', () => {
    if (!navigator.geolocation) { setHint('เบราว์เซอร์นี้หาตำแหน่งไม่ได้'); return; }
    if (geoWatch !== null) return;
    const btn = $('#geo-btn');
    let best = null;
    const finish = () => {
      if (geoWatch !== null) navigator.geolocation.clearWatch(geoWatch);
      geoWatch = null;
      clearTimeout(stopTimer);
      btn.disabled = false;
      btn.textContent = 'ใช้ตำแหน่งปัจจุบันของฉัน';
      if (best) setHint(`✓ ได้ตำแหน่งแล้ว (คลาดเคลื่อนประมาณ ${Math.round(best.accuracy)} ม.) — ${FIX_TIP}`);
    };
    btn.disabled = true;
    btn.textContent = 'กำลังหาตำแหน่ง…';
    $('#map-paste').value = '';
    setHint('กำลังหาตำแหน่ง… ถ้าอยู่ในบ้าน ไปใกล้หน้าต่างหรือออกไปนอกบ้านจะแม่นขึ้น');
    const stopTimer = setTimeout(finish, 10000);
    geoWatch = navigator.geolocation.watchPosition((pos) => {
      const c = pos.coords;
      if (best && c.accuracy >= best.accuracy) return;
      best = { lat: c.latitude, lng: c.longitude, accuracy: c.accuracy };
      setVal('f26_lat', best.lat.toFixed(6));
      setVal('f26_lng', best.lng.toFixed(6));
      lastPin = '';            // treat as a new location → recenter the map on it
      syncAll();
      showAccuracy(best);
      setHint(`กำลังหาตำแหน่งที่แม่นขึ้น… ตอนนี้คลาดเคลื่อนประมาณ ${Math.round(best.accuracy)} ม.`);
      if (best.accuracy <= 15) finish();
    }, (err) => {
      if (best) { finish(); return; }
      finish();
      setHint(err.code === 1 ? 'ไม่ได้อนุญาตให้ใช้ตำแหน่ง — แตะบนแผนที่ตรงบ้าน หรือวางพิกัดจาก Google Maps แทนได้'
        : 'หาตำแหน่งไม่ได้ ลองใหม่ หรือแตะบนแผนที่ตรงบ้านแทน');
    }, { enableHighAccuracy: true, timeout: 15000, maximumAge: 0 });
  });

  // Map: Leaflet (loaded from cdnjs in index.html). Satellite by default so people can find their own roof.
  const MAP_HOME = [19.3, 99.4];   // northern Thailand (เชียงราย / เชียงใหม่) until a location is chosen
  const MAP_HOME_ZOOM = 8;
  const PIN_ZOOM = 18;
  const mapBox = $('#map');
  let map = null;
  let pin = null;
  let accCircle = null;
  let lastPin = '';                // "lat,lng" the pin was last placed at

  function initMap() {
    if (!window.L) {
      mapBox.innerHTML = '<p class="map-fail">โหลดแผนที่ไม่ได้ — กดปุ่มด้านบน หรือกรอก / วางพิกัดแทนได้</p>';
      mapBox.style.height = 'auto';
      return;
    }
    const esri = (path) => L.tileLayer(`https://server.arcgisonline.com/ArcGIS/rest/services/${path}/MapServer/tile/{z}/{y}/{x}`,
      { maxZoom: 20, maxNativeZoom: 19, attribution: 'ภาพ © Esri' });
    const satellite = L.layerGroup([esri('World_Imagery'), esri('Reference/World_Transportation'),
      esri('Reference/World_Boundaries_and_Places')]);
    const street = L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png',
      { maxZoom: 20, maxNativeZoom: 19, attribution: '© OpenStreetMap' });
    map = L.map(mapBox, { center: MAP_HOME, zoom: MAP_HOME_ZOOM, layers: [satellite], scrollWheelZoom: false });
    L.control.layers({ 'ดาวเทียม': satellite, 'แผนที่ถนน': street }, null, { collapsed: false, position: 'topright' }).addTo(map);
    map.on('click', (e) => placePin(e.latlng, 'tap'));
    // The form starts hidden (0×0 map). When it appears, fix the size and recenter.
    let wasEmpty = true;
    if ('ResizeObserver' in window) {
      new ResizeObserver(() => {
        const empty = mapBox.clientWidth === 0;
        map.invalidateSize(false);
        if (wasEmpty && !empty) recenter();
        wasEmpty = empty;
      }).observe(mapBox);
    }
  }

  const PIN_SVG = '<svg width="36" height="48" viewBox="0 0 36 48" aria-hidden="true">'
    + '<path d="M18 47C18 47 34 28.5 34 17A16 16 0 1 0 2 17C2 28.5 18 47 18 47Z" fill="#c8102e" stroke="#fff" stroke-width="2.5"/>'
    + '<circle cx="18" cy="17" r="6" fill="#fff"/></svg>';

  function ensurePin(latlng) {
    if (pin) { pin.setLatLng(latlng); return; }
    pin = L.marker(latlng, {
      draggable: true, autoPan: true, keyboard: true, title: 'ลากเพื่อย้ายหมุด',
      icon: L.divIcon({ className: 'pin', html: PIN_SVG, iconSize: [36, 48], iconAnchor: [18, 46] }),
    }).addTo(map);
    pin.on('dragend', () => placePin(pin.getLatLng(), 'drag'));
  }

  // From the map (drag / tap): write the fields, don't move the view.
  function placePin(latlng, how) {
    const lat = latlng.lat.toFixed(6);
    const lng = latlng.lng.toFixed(6);
    setVal('f26_lat', lat);
    setVal('f26_lng', lng);
    lastPin = `${lat},${lng}`;
    ensurePin(latlng);
    clearAccuracy();
    $('#map-paste').value = '';   // the pasted text no longer matches the pin
    setHint(how === 'drag' ? '✓ ย้ายหมุดแล้ว — ตรวจว่าหมุดอยู่บนบ้านของท่าน' : '✓ วางหมุดแล้ว — ลากหมุดเพื่อปรับให้ตรงบ้านได้');
    syncAll();
  }

  function showAccuracy(p) {
    if (!map) return;
    clearAccuracy();
    accCircle = L.circle([p.lat, p.lng], { radius: p.accuracy, color: '#1d6fd8', weight: 1, fillOpacity: 0.12, interactive: false }).addTo(map);
  }
  function clearAccuracy() { if (accCircle) { accCircle.remove(); accCircle = null; } }

  function recenter() {
    if (!map) return;
    if (pin) map.setView(pin.getLatLng(), Math.max(map.getZoom(), PIN_ZOOM - 1));
    else map.setView(MAP_HOME, MAP_HOME_ZOOM);
  }

  // From the fields (typed, pasted, GPS, saved data): move the pin and center on it.
  function updateMap() {
    if (!map) return;
    const lat = Number(getVal('f26_lat'));
    const lng = Number(getVal('f26_lng'));
    const ok = getVal('f26_lat') && getVal('f26_lng') && Math.abs(lat) <= 90 && Math.abs(lng) <= 180;
    if (!ok) {
      if (pin) { pin.remove(); pin = null; map.setView(MAP_HOME, MAP_HOME_ZOOM); } // e.g. next person's empty form
      clearAccuracy();
      lastPin = '';
      return;
    }
    const key = `${lat.toFixed(6)},${lng.toFixed(6)}`;
    if (key === lastPin) return;
    lastPin = key;
    ensurePin([lat, lng]);
    map.setView([lat, lng], Math.max(map.getZoom(), PIN_ZOOM));
  }
  initMap();

  // ------------------------------------------------------------------ submit
  function collect() {
    const d = {};
    FIELDS.forEach((k) => { d[k] = getVal(k); });
    d.f14_id = currentId;
    if (form.elements.addr24_mode.value === 'same') { d.f24_address = d.f23_address; d.f24_postcode = d.f23_postcode; }
    if (form.elements.addr25_mode.value === 'same') { d.f25_address = d.f23_address; d.f25_postcode = d.f23_postcode; }
    if (d.f1_title !== 'อื่น ๆ') d.f1_title_other = '';
    if (d.f13_religion !== 'อื่น ๆ') d.f13_religion_other = '';
    return d;
  }

  function validate(d) {
    const errs = [];
    $$('.invalid', form).forEach((x) => x.classList.remove('invalid'));
    const bad = (name, msg) => {
      errs.push(msg);
      const f = el(name);
      if (f && !(f instanceof RadioNodeList)) f.classList.add('invalid');
      else $$(`[data-name="${name}"] label`, form).forEach((x) => x.classList.add('invalid'));
    };
    Object.keys(REQUIRED).forEach((k) => { if (!d[k]) bad(k === 'f24_address' && form.elements.addr24_mode.value === 'same' ? 'f23_address' : k, REQUIRED[k]); });
    if (d.f1_title === 'อื่น ๆ' && !d.f1_title_other) bad('f1_title_other', 'ระบุคำนำหน้า (ข้อ 1)');
    if (form.elements.addr25_mode.value === 'new' && !d.f25_address) bad('f25_address', 'ที่อยู่ผู้ติดต่อฉุกเฉิน (ข้อ 25)');
    if (d.f13_religion === 'อื่น ๆ' && !d.f13_religion_other) bad('f13_religion_other', 'ระบุศาสนา (ข้อ 13)');
    ['f21_mobile', 'f25_phone'].forEach((k) => { if (d[k] && digits(d[k]).length < 9) bad(k, 'หมายเลขโทรศัพท์ไม่ถูกต้อง'); });
    ['f23_postcode', 'f24_postcode', 'f25_postcode'].forEach((k) => { if (d[k] && !/^\d{5}$/.test(d[k])) bad(k, 'รหัสไปรษณีย์ต้องเป็นตัวเลข 5 หลัก'); });
    return errs;
  }

  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    const d = collect();
    const errs = validate(d);
    if (errs.length) {
      showError('#form-error', 'กรุณากรอก: ' + Array.from(new Set(errs)).join(', '));
      const first = $('.invalid', form);
      if (first) first.scrollIntoView({ behavior: 'smooth', block: 'center' });
      return;
    }
    const btn = $('#submit-btn');
    btn.disabled = true;
    btn.textContent = 'กำลังบันทึก…';
    showError('#form-error', '');
    try {
      const r = await call('submit', { id: currentId, data: d });
      lastSavedAt = r.updated_at;
      form.hidden = true;
      $('#done-text').textContent = `${d.f1_title === 'อื่น ๆ' ? d.f1_title_other : d.f1_title}${d.f2_first_th} ${d.f3_last_th} · บันทึกเมื่อ ${r.updated_at}`;
      $('#step-done').hidden = false;
      window.scrollTo({ top: 0, behavior: 'smooth' });
      const me = people.find((p) => p.mask === maskId(currentId));
      if (me) me.done = true;
    } catch (err) {
      showError('#form-error', err.message);
    } finally {
      btn.disabled = false;
      btn.textContent = 'บันทึกข้อมูล';
    }
  });

  function backToPicker() {
    form.hidden = true;
    $('#step-done').hidden = true;
    $('#step-who').hidden = false;
    currentId = '';
    search.value = '';
    $('#verify').hidden = true;
    search.focus();
  }
  $('#back-btn').addEventListener('click', backToPicker);
  // "แก้ไขข้อมูลอีกครั้ง": the form still holds what was just saved, so reopen it as is.
  // (It used to call open(), whose loading text and errors went to the hidden picker → looked frozen.)
  let lastSavedAt = '';
  $('#edit-btn').addEventListener('click', () => {
    if (!currentId) { backToPicker(); return; }
    $('#step-done').hidden = true;
    form.hidden = false;
    showError('#form-error', '');
    const note = $('#saved-note');
    note.innerHTML = `ท่านบันทึกไว้แล้วเมื่อ <strong>${esc(lastSavedAt)}</strong> — แก้ไขได้ แล้วกดบันทึกอีกครั้ง`;
    note.hidden = false;
    syncAll();
    window.scrollTo(0, 0);
  });

  // ------------------------------------------------------------------ step 0: access code
  const gateCode = $('#gate-code');
  const gateBtn = $('#gate-btn');

  function lock(msg) {
    accessCode = '';
    store.set('');
    people = [];
    currentId = '';
    form.hidden = true;
    $('#step-done').hidden = true;
    $('#step-who').hidden = true;
    $('#step-gate').hidden = false;
    showError('#gate-error', msg || '');
    gateCode.focus();
  }

  async function unlock(code, quiet) {
    code = normCode(code);
    if (!code) { showError('#gate-error', 'กรุณากรอกรหัสเข้าใช้งาน'); gateCode.focus(); return; }
    if (gateBtn.disabled) return; // already checking
    gateBtn.disabled = true;
    gateBtn.textContent = 'กำลังตรวจสอบ…';
    showError('#gate-error', '');
    accessCode = code;
    try {
      const r = await call('people'); // the server checks the code here
      store.set(code);
      people = (r.people || []).filter((p) => !CFG.AIRPORT_FILTER || String(p.airports || '').includes(CFG.AIRPORT_FILTER));
      search.placeholder = `พิมพ์ชื่อ หรือเลขท้ายบัตร… (${people.length} คน)`;
      $('#step-gate').hidden = true;
      $('#step-who').hidden = false;
      gateCode.value = '';
      search.focus();
    } catch (err) {
      if (accessCode) {           // not a 401 (lock() already cleared it): network/server problem
        accessCode = '';
        if (!quiet) showError('#gate-error', 'เปิดไม่ได้: ' + err.message);
      } else if (quiet) {
        showError('#gate-error', '');
      }
      $('#step-gate').hidden = false;
      $('#step-who').hidden = true;
    } finally {
      gateBtn.disabled = false;
      gateBtn.textContent = 'เข้าใช้งาน';
    }
  }

  gateBtn.addEventListener('click', () => unlock(gateCode.value));
  gateCode.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); unlock(gateCode.value); } });

  // ------------------------------------------------------------------ init
  function init() {
    $('#airport-title').textContent = 'สำหรับขอบัตรรักษาความปลอดภัย ' + (CFG.AIRPORT_TITLE || '');
    $('#demo-banner').hidden = !DEMO;
    buildRadios();
    const saved = store.get();
    if (saved) unlock(saved, true); // same tab reloaded: don't ask again
    else gateCode.focus();
  }
  init();
})();
