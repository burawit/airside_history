/**
 * แบบฟอร์มบันทึกประวัติ (ลับ) — backend (Google Apps Script, bound to a Google Sheet)
 *
 * Setup
 *   1. Create a Google Sheet in the company account → Extensions → Apps Script → paste this file.
 *   2. Run `setup()` once (authorize). It creates the sheets People and Responses.
 *   3. Paste the staff list into People (File → Import → upload airside_people_seed.csv →
 *      "Replace current sheet" while People is selected, or copy-paste the rows under the header).
 *   4. Project Settings (⚙️) → Script Properties → add ACCESS_CODE = the code staff type to unlock the page.
 *      Keep it here, not in this file: the repo is public.
 *   5. Deploy → New deployment → Web app. Execute as: Me. Who has access: Anyone.
 *   6. Put the /exec URL into config.js (API_URL).
 *   After editing this file: Deploy → Manage deployments → Edit → Version: New version (same URL).
 *
 * API (POST, body = JSON as text/plain so the browser skips the CORS preflight)
 *   Every action except "ping" must carry { code } matching ACCESS_CODE (case-insensitive), else 401.
 *   Wrong codes are rate-limited (GATE below).
 *   { action: "people" }          → public: the picker list. NO ID numbers and no full surnames are sent — only a
 *                                   masked ID (x-xxxx-xxxxx-12-3), the first name and the surname initial.
 *   { action: "lookup", id }      → public: full 13-digit ID → that person's prefilled data + their saved answers.
 *                                   Wrong IDs are rate-limited (LOOKUP below).
 *   { action: "submit", id, data } → public: save / update one person's answers (one row per ID in Responses).
 *
 * Personal data: the sheet is private to the owner. The web page holds no personal data; a person's data is only
 * returned to someone who types that person's full ID number.
 */

const SHEET_PEOPLE = 'People';
const SHEET_RESP = 'Responses';

// Seed columns (People). dates are ISO yyyy-mm-dd (ค.ศ.)
const PEOPLE_HEADERS = [
  'id', 'title', 'first_th', 'last_th', 'first_en', 'last_en', 'sex', 'dob', 'nationality',
  'id_issue', 'id_expiry', 'phone', 'address', 'postcode', 'airports', 'division', 'position',
];

// Answer fields, numbered like the paper form. Keep in sync with FIELDS in app.js.
const FIELDS = [
  'f1_title', 'f1_title_other',
  'f2_first_th', 'f2_first_en',
  'f3_last_th', 'f3_last_en',
  'f4_other_names',
  'f5_maiden_name',
  'f6_sex',
  'f7_father',
  'f8_mother',
  'f9_marital',
  'f10_dob',
  'f11_birth_town', 'f11_birth_country',
  'f12_nationality',
  'f13_religion', 'f13_religion_other',
  'f14_id',
  'f15_id_issue', 'f15_id_expiry',
  'f16_passport_no',
  'f17_passport_country',
  'f18_passport_issue',
  'f19_passport_expiry',
  'f20_school', 'f20_education',
  'f21_phone', 'f21_mobile',
  'f22_company',
  'f23_address', 'f23_postcode',
  'f24_address', 'f24_postcode',
  'f25_first', 'f25_last', 'f25_relation', 'f25_address', 'f25_postcode', 'f25_phone',
  'f26_lat', 'f26_lng', 'f26_note',
  'f27_certify',
];
const RESP_HEADERS = ['id', 'name', 'updated_at', 'save_count'].concat(FIELDS);

const LIMITS = { text: 200, address: 400 };
const CHOICES = {
  f1_title: ['นาย', 'นางสาว', 'นาง', 'อื่น ๆ'],
  f6_sex: ['ชาย', 'หญิง'],
  f9_marital: ['โสด', 'แต่งงาน', 'หย่า', 'หม้าย'],
  f13_religion: ['พุทธ', 'คริสต์', 'อิสลาม', 'อื่น ๆ'],
};
const DATE_FIELDS = ['f10_dob', 'f15_id_issue', 'f15_id_expiry', 'f18_passport_issue', 'f19_passport_expiry'];
const ADDRESS_FIELDS = ['f23_address', 'f24_address', 'f25_address'];
const REQUIRED = ['f1_title', 'f2_first_th', 'f3_last_th', 'f6_sex', 'f7_father', 'f8_mother', 'f9_marital',
  'f10_dob', 'f12_nationality', 'f13_religion', 'f20_education', 'f21_mobile', 'f23_address', 'f24_address',
  'f25_first', 'f25_last', 'f25_relation', 'f25_phone', 'f27_certify'];
// Wrong-ID lookups: at most `maxFail` per `windowSec` in total, then lookups pause until the window passes.
const LOOKUP = { maxFail: 30, windowSec: 600 };
// Wrong access codes: same idea, counted separately.
const GATE = { maxFail: 30, windowSec: 600 };
// The access code lives in Project Settings → Script Properties (ACCESS_CODE), never in this file (public repo).
const ACCESS_CODE_PROP = 'ACCESS_CODE';

// ---------------------------------------------------------------- entry points
function doGet() {
  return json_({ ok: true, service: 'airside-history', time: new Date().toISOString() });
}

function doPost(e) {
  try {
    const req = JSON.parse((e && e.postData && e.postData.contents) || '{}');
    if (req.action !== 'ping') checkCode_(req.code);
    switch (req.action) {
      case 'people': return json_(people_());
      case 'lookup': return json_(lookup_(req.id));
      case 'submit': return json_(submit_(req.id, req.data));
      case 'ping': return json_({ ok: true });
      default: throw httpError_('unknown action', 400);
    }
  } catch (err) {
    return json_({ ok: false, error: String(err.message || err), code: err.code || 500 });
  }
}

/** Run once from the editor. Safe to run again (adds missing columns). */
function setup() {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  ensureSheet_(ss, SHEET_PEOPLE, PEOPLE_HEADERS);
  ensureSheet_(ss, SHEET_RESP, RESP_HEADERS);
  // keep IDs and phone numbers as text (no 1.23E+12, no lost leading 0)
  ss.getSheetByName(SHEET_PEOPLE).getRange('A:A').setNumberFormat('@');
  ss.getSheetByName(SHEET_PEOPLE).getRange('L:L').setNumberFormat('@');
  ss.getSheetByName(SHEET_RESP).getRange('A:A').setNumberFormat('@');
  Logger.log('Sheets ready: ' + ss.getUrl());
}

// ---------------------------------------------------------------- actions
function people_() {
  const rows = readPeople_();
  const list = rows.map(function (p) {
    return {
      ref: p.id.slice(-4),                                   // only for search; not enough to identify anyone
      mask: maskId_(p.id),
      label: (p.title || '') + p.first_th + ' ' + (p.last_th ? p.last_th.charAt(0) + '.' : ''),
      airports: p.airports || '',
    };
  });
  const done = {};
  readResponses_().forEach(function (r) { done[String(r.id)] = true; });
  rows.forEach(function (p, i) { list[i].done = !!done[p.id]; });
  list.sort(function (a, b) { return a.label.localeCompare(b.label, 'th'); });
  return { ok: true, people: list };
}

function lookup_(id) {
  id = cleanId_(id);
  checkRate_();
  const p = readPeople_().filter(function (x) { return x.id === id; })[0];
  if (!p) {
    failed_();
    throw httpError_('ไม่พบเลขบัตรประชาชนนี้ในรายชื่อ ตรวจสอบเลขอีกครั้ง', 404);
  }
  const saved = readResponses_().filter(function (r) { return String(r.id) === id; })[0] || null;
  if (saved) PHONE_FIELDS.forEach(function (f) { saved[f] = phone_(saved[f]); });
  return { ok: true, person: p, saved: saved ? pick_(saved, FIELDS.concat(['updated_at', 'save_count'])) : null };
}

function submit_(id, d) {
  id = cleanId_(id);
  if (!d || typeof d !== 'object') throw httpError_('ข้อมูลไม่ถูกต้อง', 400);
  checkRate_();
  const p = readPeople_().filter(function (x) { return x.id === id; })[0];
  if (!p) { failed_(); throw httpError_('ไม่พบเลขบัตรประชาชนนี้ในรายชื่อ', 404); }

  const rec = {};
  FIELDS.forEach(function (f) {
    let v = d[f] == null ? '' : String(d[f]).trim();
    const max = ADDRESS_FIELDS.indexOf(f) >= 0 ? LIMITS.address : LIMITS.text;
    if (v.length > max) throw httpError_('ข้อความยาวเกินไป (' + f + ')', 400);
    if (CHOICES[f] && v && CHOICES[f].indexOf(v) < 0) throw httpError_('ค่าที่เลือกไม่ถูกต้อง (' + f + ')', 400);
    if (DATE_FIELDS.indexOf(f) >= 0 && v && !/^\d{4}-\d{2}-\d{2}$/.test(v)) throw httpError_('วันที่ไม่ถูกต้อง (' + f + ')', 400);
    rec[f] = v;
  });
  rec.f14_id = id;
  PHONE_FIELDS.forEach(function (f) { rec[f] = phone_(rec[f]); });
  if (rec.f26_lat && !(Math.abs(Number(rec.f26_lat)) <= 90)) throw httpError_('ละติจูดไม่ถูกต้อง', 400);
  if (rec.f26_lng && !(Math.abs(Number(rec.f26_lng)) <= 180)) throw httpError_('ลองจิจูดไม่ถูกต้อง', 400);
  const missing = REQUIRED.filter(function (f) { return !rec[f]; });
  if (missing.length) throw httpError_('กรอกข้อมูลไม่ครบ: ' + missing.join(', '), 400);

  const lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    const ss = SpreadsheetApp.getActiveSpreadsheet();
    const sh = ensureSheet_(ss, SHEET_RESP, RESP_HEADERS);
    const values = sh.getDataRange().getValues();
    const h = values[0].map(String);
    let row = -1;
    for (let r = 1; r < values.length; r++) if (String(values[r][h.indexOf('id')]) === id) { row = r; break; }
    const prevCount = row > 0 ? Number(values[row][h.indexOf('save_count')]) || 0 : 0;
    const full = Object.assign({}, rec, {
      id: id,
      name: (p.title || '') + p.first_th + ' ' + p.last_th,
      updated_at: Utilities.formatDate(new Date(), 'Asia/Bangkok', 'yyyy-MM-dd HH:mm:ss'),
      save_count: prevCount + 1,
    });
    const out = h.map(function (k) { return full[k] == null ? '' : full[k]; });
    const target = row > 0 ? row + 1 : sh.getLastRow() + 1;
    sh.getRange(target, 1, 1, h.length).setNumberFormat('@').setValues([out]);
    return { ok: true, updated_at: full.updated_at, save_count: full.save_count };
  } finally {
    lock.releaseLock();
  }
}

// ---------------------------------------------------------------- helpers
function readPeople_() {
  const sh = SpreadsheetApp.getActiveSpreadsheet().getSheetByName(SHEET_PEOPLE);
  if (!sh) throw httpError_('ยังไม่ได้ตั้งค่าชีต People (รัน setup)', 500);
  const values = sh.getDataRange().getValues();
  const h = values.shift().map(String);
  return values.map(function (row) {
    const o = {};
    h.forEach(function (k, i) {
      let v = row[i];
      if (v instanceof Date) v = Utilities.formatDate(v, 'Asia/Bangkok', 'yyyy-MM-dd');
      o[k] = v == null ? '' : String(v).trim();
    });
    o.id = o.id.replace(/\D/g, '');
    o.phone = phone_(o.phone);
    return o;
  }).filter(function (o) { return /^\d{13}$/.test(o.id); });
}

function readResponses_() {
  const sh = SpreadsheetApp.getActiveSpreadsheet().getSheetByName(SHEET_RESP);
  if (!sh || sh.getLastRow() < 2) return [];
  const values = sh.getDataRange().getValues();
  const h = values.shift().map(String);
  return values.map(function (row) {
    const o = {};
    h.forEach(function (k, i) {
      let v = row[i];
      if (v instanceof Date) v = Utilities.formatDate(v, 'Asia/Bangkok', 'yyyy-MM-dd');
      o[k] = v == null ? '' : String(v);
    });
    return o;
  });
}

function ensureSheet_(ss, name, headers) {
  let sh = ss.getSheetByName(name);
  if (!sh) sh = ss.insertSheet(name);
  if (sh.getLastRow() === 0) {
    sh.getRange(1, 1, 1, headers.length).setValues([headers]).setFontWeight('bold');
    sh.setFrozenRows(1);
    return sh;
  }
  const have = sh.getRange(1, 1, 1, Math.max(1, sh.getLastColumn())).getValues()[0].map(String);
  const add = headers.filter(function (k) { return have.indexOf(k) < 0; });
  if (add.length) sh.getRange(1, have.length + 1, 1, add.length).setValues([add]).setFontWeight('bold');
  return sh;
}

function cleanId_(id) {
  const s = String(id || '').replace(/\D/g, '');
  if (!/^\d{13}$/.test(s) || !thaiIdOk_(s)) throw httpError_('เลขบัตรประชาชนไม่ถูกต้อง', 400);
  return s;
}

function thaiIdOk_(s) {
  let sum = 0;
  for (let i = 0; i < 12; i++) sum += Number(s[i]) * (13 - i);
  return (11 - (sum % 11)) % 10 === Number(s[12]);
}

// Phone columns the sheet tends to turn into numbers (0812345678 → 812345678).
const PHONE_FIELDS = ['f21_phone', 'f21_mobile', 'f25_phone'];

/** Put back a leading 0 that a number-formatted cell dropped. Anything that isn't plain digits is left alone. */
function phone_(v) {
  const s = String(v == null ? '' : v).trim();
  if (!/^\d+$/.test(s)) return s;
  if (s.length === 9 && /^[689]/.test(s)) return '0' + s;      // mobile 08x/09x/06x
  if (s.length === 8 && /^[2-7]/.test(s)) return '0' + s;      // landline 02x–07x
  if (s.length === 11 && /^66/.test(s)) return '0' + s.slice(2); // 66xxxxxxxxx → 0xxxxxxxxx
  return s;
}

/**
 * Run once from the editor: makes phone columns plain text and restores lost leading zeros
 * in People (phone) and Responses (f21_phone, f21_mobile, f25_phone).
 */
function fixPhones() {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  [[SHEET_PEOPLE, ['phone']], [SHEET_RESP, PHONE_FIELDS]].forEach(function (job) {
    const sh = ss.getSheetByName(job[0]);
    if (!sh || sh.getLastRow() < 1) return;
    const h = sh.getRange(1, 1, 1, sh.getLastColumn()).getValues()[0].map(String);
    job[1].forEach(function (k) {
      const c = h.indexOf(k) + 1;
      if (!c) return;
      sh.getRange(1, c, sh.getMaxRows(), 1).setNumberFormat('@');
      if (sh.getLastRow() < 2) return;
      const rng = sh.getRange(2, c, sh.getLastRow() - 1, 1);
      rng.setValues(rng.getValues().map(function (r) { return [phone_(r[0])]; }));
    });
  });
  Logger.log('Phone columns fixed');
}

function maskId_(id) { return 'x-xxxx-xxxxx-' + id.slice(10, 12) + '-' + id.slice(12); }

function checkRate_() {
  const n = Number(CacheService.getScriptCache().get('fail') || 0);
  if (n >= LOOKUP.maxFail) throw httpError_('มีการกรอกเลขผิดหลายครั้ง กรุณาลองใหม่ในอีก 10 นาที', 429);
}

const normCode_ = function (s) { return String(s || '').trim().toUpperCase(); };

function checkCode_(code) {
  const expected = normCode_(PropertiesService.getScriptProperties().getProperty(ACCESS_CODE_PROP));
  if (!expected) throw httpError_('ยังไม่ได้ตั้งรหัสเข้าใช้งาน (Script Property: ACCESS_CODE)', 500);
  const c = CacheService.getScriptCache();
  const n = Number(c.get('codefail') || 0);
  if (n >= GATE.maxFail) throw httpError_('กรอกรหัสผิดหลายครั้ง กรุณาลองใหม่ในอีก 10 นาที', 429);
  if (normCode_(code) !== expected) {
    c.put('codefail', String(n + 1), GATE.windowSec);
    throw httpError_('รหัสเข้าใช้งานไม่ถูกต้อง', 401);
  }
}

function failed_() {
  const c = CacheService.getScriptCache();
  c.put('fail', String(Number(c.get('fail') || 0) + 1), LOOKUP.windowSec);
}

function pick_(o, keys) {
  const r = {};
  keys.forEach(function (k) { r[k] = o[k] == null ? '' : o[k]; });
  return r;
}

function httpError_(message, code) {
  const e = new Error(message);
  e.code = code;
  return e;
}

function json_(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(ContentService.MimeType.JSON);
}
