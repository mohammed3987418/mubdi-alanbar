import { latinDigits } from "./ui.js";
import { PROJECT_TRACKS, SUMMARY, ENTITY_CATEGORIES, GRAD_YEARS } from "./config.js";

export function ageOn(birthDate, now = new Date()) {
  const [y, m, d] = birthDate.split("-").map(Number);
  const before = now.getMonth() + 1 < m || (now.getMonth() + 1 === m && now.getDate() < d);
  return now.getFullYear() - y - (before ? 1 : 0);
}
export const isMinor = (birthDate) => !!birthDate && ageOn(birthDate) < 18;

export function normalizePhone(v) {
  const p = latinDigits(v || "").replace(/[^\d]/g, "").replace(/^00/, "");
  return p.startsWith("964") ? "0" + p.slice(3).replace(/^0/, "") : p;
}
export const gradYears = (now = new Date()) =>
  Array.from({ length: GRAD_YEARS + 1 }, (_, i) => String(now.getUTCFullYear() - i));

// توحيد كتابة الاسم لكشف التكرار
export const nameKey = (n) => n.normalize("NFKC").replace(/[\u064B-\u065F\u0670\u0640]/g, "")
  .replace(/[أإآٱ]/g, "ا").replace(/ى/g, "ي").replace(/ة/g, "ه").replace(/\s+/g, "");

// تعيد قائمة [اسم الحقل، الرسالة]. القواعد الأساسية مفروضة أيضًا في firestore.rules
export function validate(d) {
  const e = [];
  const need = (field, ok, msg) => { if (!ok) e.push([field, msg]); };
  need("district", d.district, "اختر القضاء.");
  need("entityType", d.entityType, "اختر نوع جهة التسجيل.");
  need("entityName", d.entityName.length >= 2, "اكتب اسم جهة التسجيل.");
  need("category", d.category, "اختر الفئة.");
  if (d.category && d.entityType) need("category", ENTITY_CATEGORIES[d.entityType].includes(d.category), "هذه الفئة لا تناسب نوع جهة التسجيل.");
  need("track", d.track, "اختر المسار.");
  const project = PROJECT_TRACKS.includes(d.track);
  if (d.track && !project) need("members", d.members.length >= 2, "هذا المسار لفريق من طالبين أو ثلاثة. أضف عضوًا آخر.");
  if (d.members.length > 1) need("teamName", d.teamName.length >= 2, "اكتب اسم الفريق.");
  if (project) {
    need("projectTitle", d.projectTitle.length >= 2, "اكتب عنوان المشروع.");
    if (d.track === "systems") need("projectType", d.projectType, "اختر نوع المشروع.");
    need("projectLink", !d.projectLink || /^https:\/\/\S+$/.test(d.projectLink), "اكتب رابطًا كاملًا يبدأ بـ https://");
    for (const [k, [label]] of Object.entries(SUMMARY)) need(`summary.${k}`, d.summary[k].length >= 2, `اكتب «${label}».`);
  }
  const seen = new Set();
  d.members.forEach((m, i) => {
    need(`m${i}.name`, m.name.split(/\s+/).filter(Boolean).length >= 4, "اكتب الاسم الرباعي كاملًا.");
    const age = m.birthDate ? ageOn(m.birthDate) : NaN;
    need(`m${i}.birthDate`, age >= 5 && age <= 80, "أدخل تاريخ ميلاد صحيحًا.");
    need(`m${i}.institution`, m.institution.length >= 2, "اكتب اسم المدرسة أو الكلية.");
    need(`m${i}.stage`, m.stage, d.category === "graduate" ? "اكتب الاختصاص." : "اكتب الصف أو المرحلة.");
    if (d.category === "graduate") need(`m${i}.gradYear`, m.gradYear, "اختر سنة التخرج.");
    need(`m${i}.role`, m.role.length >= 2, "اكتب دور هذا العضو في العمل.");
    if (m.name) need(`m${i}.name`, !seen.has(nameKey(m.name)), "هذا الاسم مكرر في الفريق.");
    seen.add(nameKey(m.name));
  });
  need("phone", /^07\d{9}$/.test(d.phone), "أدخل رقم هاتف عراقيًا من ١١ رقمًا يبدأ بـ ٠٧.");
  const minor = d.members.some((m) => isMinor(m.birthDate));
  need("guardianPhone", d.guardianPhone ? /^07\d{9}$/.test(d.guardianPhone) : !minor, "أدخل هاتف ولي الأمر، فهو مطلوب عند وجود قاصر.");
  need("experience", d.experience, "اختر مستوى الخبرة.");
  return e;
}
