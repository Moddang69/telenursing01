/**
 * translator.js — แปลข้อความบนหน้าจอไทย → อังกฤษ ระดับ DOM (ครอบคลุมทุกหน้าโดยไม่ต้องแก้ทีละคอมโพเนนต์)
 *
 * วิธีทำงาน
 *  - พจนานุกรม: ข้อความไทยทั้งก้อน → อังกฤษ; ข้อความที่มีตัวแปรใช้ {0} {1} … (เช่น 'ลบ {0}' → 'Delete {0}')
 *  - ถ้าไม่พบทั้งก้อน จะลองแปลทีละส่วนที่คั่นด้วย " · " " — " ": " ", " (เช่น "HN: 123 · เวลา 10:30 น.")
 *  - แปลข้อความใน text node และ attribute (placeholder, aria-label, title, alt, value ของปุ่ม) + document.title
 *  - MutationObserver แปลข้อความที่ React เรนเดอร์ใหม่ทันที; เมื่อสลับกลับเป็นไทยจะคืนข้อความเดิมทั้งหมด
 *  - ข้อมูลที่ผู้ใช้/ผู้ป่วยกรอก (ชื่อ, บันทึก, ข้อความแชท) ไม่ใช่ข้อความในพจนานุกรม จึงไม่ถูกแปล; textarea/input ไม่ถูกแตะ
 *  - ใส่ translate="no" ที่ element ใดก็ได้เพื่อยกเว้นทั้งกิ่ง
 */
const THAI = /[\u0E00-\u0E7F]/;
const ATTRS = ['placeholder', 'aria-label', 'title', 'alt', 'aria-description'];
const SKIP_TAGS = new Set(['SCRIPT', 'STYLE', 'TEXTAREA', 'NOSCRIPT', 'CODE']);
const SEGMENT = /( · | — | - |: |, |\n)/;

const exact = new Map();
const patterns = []; // { re, tpl }
let lang = 'th';
let observer = null;
const tracked = new Map(); // Node|Element -> { text?: string, attrs?: {name: original} }
let pending = new Set();
let scheduled = false;
let titleOriginal = null;

// ---------- วันที่ไทย (พ.ศ.) → อังกฤษ (ค.ศ.) ----------
const MONTHS_FULL = ['มกราคม','กุมภาพันธ์','มีนาคม','เมษายน','พฤษภาคม','มิถุนายน','กรกฎาคม','สิงหาคม','กันยายน','ตุลาคม','พฤศจิกายน','ธันวาคม'];
const MONTHS_FULL_EN = ['January','February','March','April','May','June','July','August','September','October','November','December'];
const MONTHS_SHORT = ['ม.ค.','ก.พ.','มี.ค.','เม.ย.','พ.ค.','มิ.ย.','ก.ค.','ส.ค.','ก.ย.','ต.ค.','พ.ย.','ธ.ค.'];
const MONTHS_SHORT_EN = ['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'];
const WEEKDAYS = { อาทิตย์: 'Sunday', จันทร์: 'Monday', อังคาร: 'Tuesday', พุธ: 'Wednesday', พฤหัสบดี: 'Thursday', ศุกร์: 'Friday', เสาร์: 'Saturday' };
const DATE_RE = new RegExp(
  `(?:วัน(${Object.keys(WEEKDAYS).join('|')})ที่ )?(\\d{1,2}) (${[...MONTHS_FULL, ...MONTHS_SHORT.map((m) => m.replace(/\./g, '\\.'))].join('|')})(?: (\\d{4}))?`,
  'g'
);
function replaceDates(text) {
  return text.replace(DATE_RE, (_, wd, d, mon, yr) => {
    const full = MONTHS_FULL.indexOf(mon);
    const month = full >= 0 ? MONTHS_FULL_EN[full] : MONTHS_SHORT_EN[MONTHS_SHORT.indexOf(mon)];
    const year = yr ? ` ${Number(yr) > 2400 ? Number(yr) - 543 : yr}` : '';
    return `${wd ? `${WEEKDAYS[wd]}, ` : ''}${d} ${month}${year}`;
  });
}

// คำสถานะในวงเล็บที่ประกอบเป็นสตริงเดียว เช่น "100 – 125 mg/dL (ปกติ)" (ใช้ใน aria-label / ตารางสำหรับโปรแกรมอ่านหน้าจอ)
const STATUS_INLINE = { ปกติ: 'Normal', เฝ้าระวัง: 'Caution', สูง: 'High', วิกฤต: 'Critical' };
const STATUS_INLINE_RE = /\((ปกติ|เฝ้าระวัง|สูง|วิกฤต)\)/g;
const replaceStatusInline = (t) => t.replace(STATUS_INLINE_RE, (_, w) => `(${STATUS_INLINE[w]})`);

const escapeRe = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

export function registerDictionary(entries) {
  for (const [th, en] of Object.entries(entries)) {
    if (/\{\d+\}/.test(th)) {
      const parts = th.split(/\{\d+\}/).map(escapeRe);
      patterns.push({ re: new RegExp(`^${parts.join('(.+?)')}$`, 's'), tpl: en, len: th.length });
    } else {
      exact.set(th, en);
    }
  }
  patterns.sort((a, b) => b.len - a.len); // ข้อความเฉพาะเจาะจงกว่าก่อน
}

function translateCore(text, depth = 0) {
  if (exact.has(text)) return exact.get(text);
  if (depth > 3) return text;
  for (const { re, tpl } of patterns) {
    const m = text.match(re);
    if (m) return tpl.replace(/\{(\d+)\}/g, (_, i) => translateString(m[Number(i) + 1] ?? '', depth + 1));
  }
  return null;
}

export function translateString(input, depth = 0) {
  if (typeof input !== 'string' || !THAI.test(input)) return input;
  const lead = input.match(/^\s*/)[0];
  const trail = input.match(/\s*$/)[0];
  let text = input.trim();
  if (!text) return input;

  // วันที่ไทย → อังกฤษก่อน (ปี พ.ศ. → ค.ศ.) แล้วค่อยแปลส่วนที่เหลือ
  const dated = replaceStatusInline(replaceDates(text));
  const datesChanged = dated !== text;
  if (datesChanged) {
    if (!THAI.test(dated)) return lead + dated + trail;
    text = dated;
  }

  const whole = translateCore(text, depth);
  if (whole != null) return lead + whole + trail;

  // แปลทีละส่วน (คงตัวคั่นเดิม)
  const segs = text.split(SEGMENT);
  if (segs.length > 1) {
    let changed = false;
    const out = segs.map((s, i) => {
      if (i % 2 === 1 || !THAI.test(s)) return s; // ตัวคั่น/ไม่มีไทย
      const t = translateCore(s.trim(), depth + 1);
      if (t == null) return s;
      changed = true;
      return s.replace(s.trim(), t);
    });
    if (changed) return lead + out.join('') + trail;
  }
  return datesChanged ? lead + text + trail : input; // อย่างน้อยวันที่ถูกแปลงแล้ว
}

const skipped = (el) => !el || SKIP_TAGS.has(el.tagName) || el.closest?.('[translate="no"]');
// attribute (placeholder/aria-label ฯลฯ) แปลได้แม้เป็น textarea — ข้ามเฉพาะกิ่งที่ระบุ translate="no"
const attrSkipped = (el) => !el || el.closest?.('[translate="no"]');

function applyText(node) {
  if (skipped(node.parentElement)) return;
  const cur = node.nodeValue;
  if (!THAI.test(cur)) return;
  const next = translateString(cur);
  if (next !== cur) {
    tracked.set(node, { ...(tracked.get(node) || {}), text: cur });
    node.nodeValue = next;
  }
}

function applyAttrs(el) {
  if (attrSkipped(el)) return;
  for (const name of ATTRS) {
    const cur = el.getAttribute(name);
    if (cur && THAI.test(cur)) {
      const next = translateString(cur);
      if (next !== cur) {
        const rec = tracked.get(el) || {};
        rec.attrs = { ...(rec.attrs || {}), [name]: cur };
        tracked.set(el, rec);
        el.setAttribute(name, next);
      }
    }
  }
  if (el.tagName === 'INPUT' && ['button', 'submit', 'reset'].includes(el.type) && THAI.test(el.value)) {
    const next = translateString(el.value);
    if (next !== el.value) { tracked.set(el, { ...(tracked.get(el) || {}), value: el.value }); el.value = next; }
  }
}

function walk(root) {
  if (root.nodeType === Node.TEXT_NODE) { applyText(root); return; }
  if (root.nodeType !== Node.ELEMENT_NODE || skipped(root)) return;
  applyAttrs(root);
  const w = document.createTreeWalker(root, NodeFilter.SHOW_ELEMENT | NodeFilter.SHOW_TEXT);
  let n = w.nextNode();
  while (n) {
    // applyText/applyAttrs ตรวจการยกเว้น (translate="no", textarea ฯลฯ) จากบรรพบุรุษเองอยู่แล้ว
    // ห้ามใช้ w.nextSibling() เพื่อข้ามกิ่ง: คืน null เมื่อไม่มีพี่น้องถัดไป ทำให้การไล่ DOM จบก่อนเวลา
    if (n.nodeType === Node.TEXT_NODE) applyText(n);
    else applyAttrs(n);
    n = w.nextNode();
  }
}

function applyTitle() {
  if (titleOriginal == null || THAI.test(document.title)) {
    titleOriginal = document.title;
    document.title = translateString(titleOriginal);
  }
}

function flush() {
  scheduled = false;
  const batch = pending; pending = new Set();
  observer?.disconnect(); // ไม่ให้การแก้ไขของเราเองกลับมาเป็น mutation
  batch.forEach((n) => { if (n.isConnected) walk(n); });
  applyTitle();
  attach();
  if (tracked.size > 4000) for (const k of tracked.keys()) if (!k.isConnected) tracked.delete(k);
}

function schedule(node) {
  pending.add(node);
  if (!scheduled) { scheduled = true; requestAnimationFrame(flush); }
}

function attach() {
  observer?.observe(document.body, { childList: true, subtree: true, characterData: true, attributes: true, attributeFilter: ATTRS });
}

function start() {
  observer = new MutationObserver((muts) => {
    for (const m of muts) {
      if (m.type === 'childList') m.addedNodes.forEach((n) => schedule(n));
      else if (m.type === 'characterData') schedule(m.target);
      else schedule(m.target);
    }
  });
  observer.disconnect();
  walk(document.body);
  applyTitle();
  attach();
}

function stop() {
  observer?.disconnect(); observer = null; pending = new Set();
  for (const [node, rec] of tracked) {
    if (!node.isConnected) continue;
    if (rec.text != null) node.nodeValue = rec.text;
    if (rec.attrs) Object.entries(rec.attrs).forEach(([k, v]) => node.setAttribute(k, v));
    if (rec.value != null) node.value = rec.value;
  }
  tracked.clear();
  if (titleOriginal != null) { document.title = titleOriginal; titleOriginal = null; }
}

/** เปิด/ปิดการแปล (เรียกจาก AccessibilityContext) */
export function setTranslatorLanguage(next) {
  if (next === lang) return;
  lang = next;
  if (lang === 'en') start(); else stop();
}

export const isEnglish = () => lang === 'en';
