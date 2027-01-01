// كل النصوص تُضاف كنص خام، فلا يمكن لبيانات المتقدمين أن تُنفَّذ كشفرة
export function h(tag, props = {}, ...children) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) {
    if (v == null || v === false) continue;
    if (k.startsWith("on")) el.addEventListener(k.slice(2), v);
    else if (k === "class") el.className = v;
    else if (k in el) el[k] = v;
    else el.setAttribute(k, v);
  }
  el.append(...children.flat(3).filter((c) => c != null && c !== false));
  return el;
}
export const $ = (sel, root = document) => root.querySelector(sel);
export const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];

export const arDigits = (v) => String(v).replace(/\d/g, (d) => "٠١٢٣٤٥٦٧٨٩"[d]);
export const latinDigits = (v) => String(v)
  .replace(/[٠-٩]/g, (d) => d.charCodeAt(0) - 0x660)
  .replace(/[۰-۹]/g, (d) => d.charCodeAt(0) - 0x6f0);

const dateFmt = new Intl.DateTimeFormat("ar-IQ-u-nu-arab", { dateStyle: "long", timeStyle: "short", timeZone: "Asia/Baghdad" });
export const fmtDate = (ts) => (ts ? dateFmt.format(ts.toDate ? ts.toDate() : ts) : "");

const dayFmt = new Intl.DateTimeFormat("ar-IQ-u-nu-arab", { dateStyle: "full", timeZone: "UTC" });
export const fmtDay = (v) => dayFmt.format(new Date(v + "T00:00:00Z"));
export const fmtTime = (v) => { const [a, b] = v.split(":").map(Number); return arDigits(`${a % 12 || 12}:${String(b).padStart(2, "0")}`) + (a < 12 ? " ص" : " م"); };

export function options(select, map, placeholder) {
  const entries = Array.isArray(map) ? map.map((v) => [v, v]) : Object.entries(map);
  select.replaceChildren(
    ...(placeholder != null ? [h("option", { value: "" }, placeholder)] : []),
    ...entries.map(([v, t]) => h("option", { value: v }, t)));
}

// تُسبق القيم التي تشبه المعادلات بفاصلة عليا حتى لا ينفذها Excel
export const csvCell = (v) => `"${String(v ?? "").replace(/^[\s]*[=+\-@]/, "'$&").replace(/"/g, '""')}"`;
export function downloadCsv(name, lines) {
  const url = URL.createObjectURL(new Blob(["\ufeff" + lines.join("\r\n")], { type: "text/csv;charset=utf-8" }));
  h("a", { href: url, download: name }).click();
  setTimeout(() => URL.revokeObjectURL(url), 10000);
}

export function notice(el, text, kind = "error") {
  el.className = "notice " + kind;
  el.textContent = text;
  el.hidden = !text;
}

export const NOT_CONFIGURED = "النظام غير مربوط بقاعدة البيانات بعد. ضع إعدادات Firebase في الملف js/firebase-config.js";

export function explain(err) {
  const code = err?.code || "";
  if (code.includes("permission-denied")) return "رُفضت العملية: لا تملك صلاحية لها أو تغيّرت حالة الطلب. حدّث الصفحة وحاول مجددًا.";
  if (code.includes("unavailable") || code.includes("network") || err instanceof TypeError) return "تعذّر الاتصال. تحقق من الإنترنت ثم حاول مجددًا.";
  if (code.includes("resource-exhausted")) return "بلغ النظام حد الاستخدام اليومي. حاول مجددًا غدًا أو أبلغ اللجنة.";
  console.error(err);
  return "حدث خطأ غير متوقع. حاول مجددًا.";
}

export function normalizeCode(v) {
  const raw = latinDigits(v).toUpperCase().replace(/[^A-Z0-9]/g, "").replace(/^RB(?=.{10}$)/, "");
  return /^[2-9A-HJ-NP-Z]{10}$/.test(raw) ? `RB-${raw.slice(0, 5)}-${raw.slice(5)}` : null;
}
