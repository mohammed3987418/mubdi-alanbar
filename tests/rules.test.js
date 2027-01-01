import { test, before, after, beforeEach } from "node:test";
import { readFileSync } from "node:fs";
import { initializeTestEnvironment, assertFails, assertSucceeds } from "@firebase/rules-unit-testing";
import { doc, getDoc, getDocs, setDoc, updateDoc, deleteDoc, collection, query, where, limit, writeBatch, serverTimestamp, Timestamp, Bytes }
  from "firebase/firestore";

const CODE = "RB-ABCDE-23456", YEAR = new Date().getUTCFullYear();
let env;
const anon = () => env.unauthenticatedContext().firestore();
const as = (uid) => env.authenticatedContext(uid).firestore();
const member = (n) => ({ name: `أحمد علي حسن ${n}`, birthDate: "2010-05-01", institution: "ثانوية الرمادي", stage: "الخامس", gradYear: 0, role: "البرمجة" });
const empty = { problem: "", beneficiary: "", idea: "", needs: "" };
const full = { problem: "هدر الماء", beneficiary: "المزارع", idea: "حساس رطوبة", needs: "كهرباء" };
const reg = (over = {}) => ({
  district: "الرمادي", subdistrict: "", entityType: "school", entityName: "ثانوية الرمادي", category: "school", track: "sumo",
  teamName: "الصقور", projectTitle: "", projectType: "", projectLink: "", summary: empty, helpReceived: "", members: [member("أ"), member("ب")],
  phone: "07801234567", guardianPhone: "07701234567", supervisor: "", experience: "beginner", training: true, equipment: "",
  declared: true, status: "submitted", note: "", round: 0, correctedAt: null, correctionText: "",
  createdAt: serverTimestamp(), updatedAt: serverTimestamp(), updatedBy: "", ...over });
const file = (size = 100, type = "image/jpeg") => ({ type, data: Bytes.fromUint8Array(new Uint8Array(size)) });
const track = (over = {}) => ({ status: "submitted", note: "", track: "sumo", round: 0, correctedAt: null, updatedAt: serverTimestamp(), ...over });

function submit(db, over = {}, { code = CODE, files, noTracking } = {}) {
  const b = writeBatch(db), r = reg(over);
  b.set(doc(db, "registrations", code), r);
  if (!noTracking) b.set(doc(db, "tracking", code), track({ track: r.track }));
  for (const [id, f] of files || r.members.map((_, i) => [`id_${i}`, file()])) b.set(doc(db, "registrations", code, "files", id), f);
  return b.commit();
}
function move(db, uid, to, { note = "", round = 0, code = CODE, trackStatus = to } = {}) {
  const b = writeBatch(db), s = { note, round, correctedAt: null, updatedAt: serverTimestamp() };
  b.update(doc(db, "registrations", code), { ...s, status: to, correctionText: "", updatedBy: uid });
  b.update(doc(db, "tracking", code), { ...s, status: trackStatus });
  return b.commit();
}
function correct(db, { round = 1, text = "تم" } = {}) {
  const b = writeBatch(db), at = serverTimestamp();
  b.update(doc(db, "registrations", CODE), { correctedAt: at, correctionText: text });
  b.update(doc(db, "tracking", CODE), { correctedAt: at });
  b.set(doc(db, "registrations", CODE, "files", `r${round}_0`), file());
  return b.commit();
}
const settings = (v) => env.withSecurityRulesDisabled((c) => setDoc(doc(c.firestore(), "settings/public"), { open: true, closesAt: null, message: "", ...v }));

before(async () => {
  env = await initializeTestEnvironment({ projectId: "demo-rules", firestore: { host: "127.0.0.1", port: 8080, rules: readFileSync(new URL("../firestore.rules", import.meta.url), "utf8") } });
});
after(() => env.cleanup());
beforeEach(async () => {
  await env.clearFirestore();
  await settings({});
  await env.withSecurityRulesDisabled(async (c) => {
    const put = (id, role, district = "", active = true) => setDoc(doc(c.firestore(), "staff", id), { name: "اسم " + id, email: id + "@example.com", role, district, active });
    await Promise.all([put("admin", "admin"), put("com", "committee"), put("head", "head"), put("sci", "scientific"), put("tech", "technical"), put("dep", "department"), put("ramadi", "coordinator", "الرمادي"), put("falluja", "coordinator", "الفلوجة"), put("off", "committee", "", false)]);
  });
});

test("طلب صحيح يُقبل، وبستة مرفقات بالحجم الأقصى", async () => {
  await assertSucceeds(submit(anon()));
  await assertSucceeds(submit(anon(), { members: [1, 2, 3].map(member) }, { code: "RB-ABCDE-23457",
    files: [0, 1, 2].flatMap((i) => [[`id_${i}`, file(750000)], [`consent_${i}`, file(750000)]]) }));
});
test("التسجيل المغلق أو المنتهي مرفوض", async () => {
  await settings({ open: false });
  await assertFails(submit(anon()));
  await settings({ closesAt: Timestamp.fromMillis(Date.now() - 60000) });
  await assertFails(submit(anon()));
  await settings({ closesAt: Timestamp.fromMillis(Date.now() + 3600000) });
  await assertSucceeds(submit(anon()));
});
test("شروط الفئات والمسارات", async () => {
  const p = { projectTitle: "ري ذكي", summary: full, members: [member("أ")], teamName: "" };
  const g = (y) => ({ category: "graduate", entityType: "university", members: [{ ...member("أ"), gradYear: y }, { ...member("ب"), gradYear: y }] });
  const ok = [{ track: "systems", projectType: "software", ...p }, { track: "systems", projectType: "both", projectLink: "https://github.com/a/b", ...p },
    { track: "robots", ...p }, { track: "challenge" }, g(YEAR), g(YEAR - 2), { ...g(YEAR), entityType: "forum" }];
  for (const [i, o] of ok.entries()) await assertSucceeds(submit(anon(), o, { code: "RB-AAAAA-2222" + "23456789"[i] }));
  const bad = [{ members: [member("أ")] }, { track: "systems", ...p }, { track: "systems", projectType: "software", ...p, summary: empty },
    { track: "robots", ...p, projectLink: "javascript:alert(1)" }, { projectTitle: "x y" }, g(YEAR - 3), g(YEAR + 1), g(0), { ...g(YEAR), entityType: "school" },
    { category: "university" }, { members: [1, 2, 3, 4].map(member) }, { phone: "123" }, { status: "accepted" }, { declared: false }, { extra: 1 },
    { members: [{ ...member("أ"), admin: true }, member("ب")] }, { members: [{ ...member("أ"), gradYear: YEAR }, member("ب")] },
    { createdAt: Timestamp.fromMillis(0) }];
  for (const o of bad) await assertFails(submit(anon(), o));
});
test("أثقل طلب ممكن يبقى ضمن حد التعابير، تقديمًا وتصحيحًا", async () => {
  const x = (n) => "ن".repeat(n), m = { name: x(100), birthDate: "2004-01-01", institution: x(150), stage: x(60), gradYear: YEAR, role: x(300) };
  await assertSucceeds(submit(anon(), { category: "graduate", entityType: "university", track: "systems", projectType: "both", projectTitle: x(150),
    projectLink: "https://" + "a".repeat(280), summary: { problem: x(800), beneficiary: x(400), idea: x(999) + "\n", needs: x(600) }, members: [m, m, m],
    helpReceived: x(1000), equipment: x(500), supervisor: x(100), subdistrict: x(60), entityName: x(150), teamName: x(60) }));
  await assertSucceeds(updateDoc(doc(as("ramadi"), "registrations", CODE), { members: [m, m, { ...m, role: "تركيب" }], updatedAt: serverTimestamp(), updatedBy: "ramadi" }));
  // أطول مسار: حساب بأدوار متعددة وثلاثة أعضاء
  const extra = ["scientific", "technical", "department", "committee", "coordinator"];
  await env.withSecurityRulesDisabled((c) => updateDoc(doc(c.firestore(), "staff/ramadi"), { extra: ["scientific", "technical"] }));
  await env.withSecurityRulesDisabled((c) => updateDoc(doc(c.firestore(), "staff/admin"), { extra, district: "هيت" }));
  for (const uid of ["ramadi", "admin"]) await assertSucceeds(updateDoc(doc(as(uid), "registrations", CODE), { members: [m, m, { ...m, role: "برمجة " + uid }], updatedAt: serverTimestamp(), updatedBy: uid }));
});
test("المرفقات: إلزامية ومحدودة النوع والحجم والاسم", async () => {
  const ok = [["id_0", file()], ["id_1", file()]];
  await assertFails(submit(anon(), {}, { files: [["id_0", file()]] }));
  await assertFails(submit(anon(), {}, { files: [...ok, ["consent_0", file(750001)]] }));
  await assertFails(submit(anon(), {}, { files: [...ok, ["consent_0", file(10, "text/html")]] }));
  await assertFails(submit(anon(), {}, { files: [...ok, ["other", file()]] }));
  await assertFails(submit(anon(), {}, { noTracking: true }));
  await submit(anon());
  await assertFails(setDoc(doc(anon(), "registrations", CODE, "files", "consent_0"), file()));
  await assertFails(submit(anon()));
});
test("الزائر لا يقرأ أي بيانات شخصية ولا يسرد أرقام الطلبات", async () => {
  await submit(anon());
  for (const db of [anon(), as("stranger"), as("off")]) {
    await assertFails(getDoc(doc(db, "registrations", CODE)));
    await assertFails(getDocs(collection(db, "registrations")));
    await assertFails(getDoc(doc(db, "registrations", CODE, "files", "id_0")));
    await assertFails(getDocs(collection(db, "tracking")));
    await assertFails(getDocs(collection(db, "staff")));
    await assertFails(deleteDoc(doc(db, "registrations", CODE)));
  }
  await assertSucceeds(getDoc(doc(anon(), "tracking", CODE)));
});
test("المنسق يرى قضاءه فقط", async () => {
  await submit(anon());
  await assertSucceeds(getDocs(query(collection(as("ramadi"), "registrations"), where("district", "==", "الرمادي"))));
  await assertSucceeds(getDocs(collection(as("ramadi"), "registrations", CODE, "files")));
  await assertFails(getDocs(collection(as("ramadi"), "registrations")));
  await assertFails(getDoc(doc(as("falluja"), "registrations", CODE)));
  await assertFails(getDocs(collection(as("falluja"), "registrations", CODE, "files")));
  await assertFails(move(as("falluja"), "falluja", "verified"));
  await assertSucceeds(getDocs(collection(as("com"), "registrations")));
});
test("تسلسل الاعتماد لا يُتجاوز", async () => {
  await submit(anon());
  await assertFails(move(as("ramadi"), "ramadi", "accepted"));
  await assertFails(move(as("com"), "com", "nominated"));
  await assertFails(move(as("dep"), "dep", "accepted"));
  await assertFails(move(as("ramadi"), "ramadi", "verified", { trackStatus: "accepted" }));
  await assertFails(move(as("ramadi"), "com", "verified"));
  await assertSucceeds(move(as("ramadi"), "ramadi", "verified"));
  await assertFails(move(as("ramadi"), "ramadi", "incomplete", { note: "ناقص", round: 1 }));
  await assertSucceeds(move(as("com"), "com", "nominated"));
  await assertFails(move(as("com"), "com", "accepted"));
  await assertSucceeds(move(as("dep"), "dep", "accepted"));
});
test("الاستكمال: عند الطلب فقط ومرة واحدة", async () => {
  await submit(anon());
  await assertFails(correct(anon()));
  await assertFails(move(as("ramadi"), "ramadi", "incomplete", { round: 1 }));
  await assertSucceeds(move(as("ramadi"), "ramadi", "incomplete", { note: "أرفق الموافقة", round: 1 }));
  await assertFails(correct(anon(), { round: 2 }));
  await assertFails(updateDoc(doc(anon(), "registrations", CODE), { status: "accepted" }));
  await assertSucceeds(correct(anon()));
  await assertFails(correct(anon()));
  await assertSucceeds(move(as("ramadi"), "ramadi", "incomplete", { note: "غير واضحة", round: 2 }));
  await assertSucceeds(correct(anon(), { round: 2 }));
});
test("تصحيح البيانات والحذف والسجل", async () => {
  await submit(anon());
  const edit = (uid, o) => updateDoc(doc(as(uid), "registrations", CODE), { ...o, updatedAt: serverTimestamp(), updatedBy: uid });
  await assertSucceeds(edit("ramadi", { phone: "07901234567" }));
  await assertFails(edit("ramadi", { phone: "x" }));
  await assertFails(edit("ramadi", { district: "الفلوجة" }));
  await assertSucceeds(edit("com", { district: "الفلوجة" }));
  await assertFails(edit("dep", { phone: "07901234567" }));
  const entry = (uid, name) => setDoc(doc(collection(as(uid), "registrations", CODE, "log")), { by: uid, byName: name, action: "verified", note: "", correctionText: "", at: serverTimestamp() });
  await assertSucceeds(entry("com", "اسم com"));
  await assertFails(entry("com", "منتحل"));
  await assertFails(deleteDoc(doc(as("com"), "registrations", CODE)));
  await assertSucceeds(deleteDoc(doc(as("admin"), "registrations", CODE)));
});
test("رئيس المحور: يدقق ويرفع ولا يعتمد ولا يدير النظام", async () => {
  await submit(anon());
  await assertSucceeds(getDocs(collection(as("head"), "registrations", CODE, "files")));
  await assertSucceeds(move(as("head"), "head", "verified"));
  await assertFails(move(as("head"), "head", "accepted"));
  await assertSucceeds(move(as("head"), "head", "nominated"));
  await assertFails(move(as("head"), "head", "accepted"));
  await assertFails(deleteDoc(doc(as("head"), "registrations", CODE)));
  await assertFails(getDocs(collection(as("head"), "staff")));
  await assertFails(setDoc(doc(as("head"), "staff/new"), { name: "شخص", email: "x@example.com", role: "admin", district: "", active: true }));
  await assertFails(setDoc(doc(as("head"), "settings/public"), { open: false, closesAt: null, message: "" }));
});
test("اللجنتان العلمية والفنية: اطلاع وتوصية فقط", async () => {
  await submit(anon());
  for (const uid of ["sci", "tech"]) {
    await assertSucceeds(getDocs(collection(as(uid), "registrations")));
    await assertSucceeds(setDoc(doc(collection(as(uid), "registrations", CODE, "log")), { by: uid, byName: "اسم " + uid, action: "توصية: مناسب", note: "", correctionText: "", at: serverTimestamp() }));
    await assertFails(getDoc(doc(as(uid), "registrations", CODE, "files", "id_0")));
    await assertFails(getDocs(collection(as(uid), "registrations", CODE, "files")));
    await assertFails(move(as(uid), uid, "verified"));
    await assertFails(updateDoc(doc(as(uid), "registrations", CODE), { phone: "07901234567", updatedAt: serverTimestamp(), updatedBy: uid }));
    await assertFails(deleteDoc(doc(as(uid), "registrations", CODE)));
  }
  await assertSucceeds(move(as("ramadi"), "ramadi", "verified"));
  for (const uid of ["sci", "tech"]) await assertFails(move(as(uid), uid, "nominated"));
});
test("الكادر والإعدادات للمدير وحده", async () => {
  const s = { name: "شخص", email: "x@example.com", role: "coordinator", district: "هيت", active: true };
  await assertFails(setDoc(doc(as("stranger"), "staff/stranger"), { ...s, role: "admin" }));
  await assertFails(setDoc(doc(as("com"), "staff/new"), s));
  await assertSucceeds(setDoc(doc(as("admin"), "staff/new"), s));
  for (const role of ["head", "scientific", "technical"]) await assertSucceeds(setDoc(doc(as("admin"), "staff/" + role), { ...s, role, district: "" }));
  await assertFails(setDoc(doc(as("admin"), "staff/new"), { ...s, role: "other" }));
  await assertFails(setDoc(doc(as("admin"), "staff/new"), { ...s, district: "" }));
  await assertFails(updateDoc(doc(as("admin"), "staff/admin"), { active: false }));
  const v = { open: false, closesAt: null, message: "" };
  await assertFails(setDoc(doc(as("com"), "settings/public"), v));
  await assertSucceeds(setDoc(doc(as("admin"), "settings/public"), v));
  await assertSucceeds(getDoc(doc(anon(), "settings/public")));
});

test("التحكيم: بطاقة صحيحة من حكم وفي المرحلة المفتوحة فقط", async () => {
  await submit(anon(), { track: "robots", projectTitle: "ذراع", summary: full });
  const C2 = "RB-ABCDE-23457";
  await submit(anon(), { track: "challenge" }, { code: C2 });
  const marks = { impact: 15, originality: 20.5, performance: 30, testing: 10, discussion: 15 }, S = "scores";
  const put = (uid, over = {}, id) => { const d = { stage: "district", code: CODE, track: "robots", by: uid, byName: "اسم " + uid, marks, total: 90.5, note: "", at: serverTimestamp(), ...over };
    return setDoc(doc(as(uid), S, id || `${d.stage}_${d.code}_${uid}`), d); };
  const stage = (uid, v) => setDoc(doc(as(uid), "settings/judging"), v);
  const status = (code, s) => env.withSecurityRulesDisabled((c) => updateDoc(doc(c.firestore(), "registrations", code), { status: s }));
  await assertFails(put("sci"));
  for (const uid of ["sci", "com", "dep", "ramadi"]) await assertFails(stage(uid, { stage: "district", finalists: [] }));
  await assertFails(stage("head", { stage: "other", finalists: [] }));
  await assertSucceeds(stage("head", { stage: "district", finalists: [] }));
  await assertFails(put("sci")); // الطلب غير مقبول بعد
  await status(CODE, "accepted"); await status(C2, "accepted");
  await assertSucceeds(put("sci"));
  await assertSucceeds(put("sci", { marks: { ...marks, impact: 0 }, total: 75.5 }));
  await assertSucceeds(put("tech"));
  for (const uid of ["admin", "head", "com", "dep", "ramadi"]) await assertFails(put(uid));
  const bad = [{ total: 91 }, { marks: { ...marks, impact: 16 }, total: 91.5 }, { marks: { ...marks, impact: -1 }, total: 74.5 }, { marks: { ...marks, impact: 14.3 }, total: 89.8 },
    { marks: { ...marks, extra: 1 } }, { track: "systems" }, { by: "tech" }, { byName: "غيري" }, { stage: "final" }, { at: Timestamp.fromMillis(0) }, { code: "RB-ZZZZZ-ZZZZZ" }];
  for (const over of bad) await assertFails(put("sci", over));
  await assertFails(put("sci", {}, `district_${CODE}_tech`));
  const ch = { results: 40, logic: 20, understanding: 15, usability: 10, discussion: 10, improvement: 5 };
  await assertSucceeds(put("sci", { code: C2, track: "challenge", marks: ch, total: 100 }));
  await assertFails(put("sci", { code: C2, track: "challenge", marks: { ...ch, results: 35 }, total: 95 }));
  // استقلال الحكام
  await assertSucceeds(getDocs(query(collection(as("sci"), S), where("by", "==", "sci"))));
  await assertFails(getDocs(collection(as("sci"), S)));
  await assertFails(getDoc(doc(as("sci"), S, `district_${CODE}_tech`)));
  for (const db of [anon(), as("ramadi"), as("off")]) await assertFails(getDocs(collection(db, S)));
  for (const uid of ["admin", "head", "com", "dep"]) await assertSucceeds(getDocs(collection(as(uid), S)));
  await assertFails(getDoc(doc(anon(), "settings/judging")));
  // النهائي للمتأهلين فقط، والإغلاق يجمّد الدرجات
  await assertSucceeds(stage("admin", { stage: "final", finalists: [CODE] }));
  await assertFails(put("sci"));
  await assertSucceeds(put("sci", { stage: "final" }));
  await assertFails(put("sci", { stage: "final", code: C2, track: "challenge", marks: ch, total: 100 }));
  await assertSucceeds(stage("admin", { stage: "closed", finalists: [CODE] }));
  await assertFails(put("sci", { stage: "final" }));
  await assertFails(put("sci", { stage: "closed" }));
  await assertFails(deleteDoc(doc(as("sci"), S, `district_${CODE}_sci`)));
  await assertFails(deleteDoc(doc(as("head"), S, `district_${CODE}_sci`)));
  await assertSucceeds(deleteDoc(doc(as("admin"), S, `district_${CODE}_sci`)));
});

test("الأدوار الإضافية تجمع الصلاحيات ولا تتجاوزها", async () => {
  const s = { name: "اسم admin", email: "admin@example.com", role: "admin", district: "", active: true };
  const own = (v) => setDoc(doc(as("admin"), "staff/admin"), { ...s, ...v });
  await assertSucceeds(own({ extra: ["scientific", "head"] }));
  await assertSucceeds(own({ extra: ["coordinator"], district: "هيت" }));
  await assertFails(own({ extra: ["coordinator"] }));
  await assertFails(own({ extra: ["scientific"], role: "head" }));
  await assertFails(own({ extra: ["scientific"], active: false }));
  await assertFails(own({ extra: ["admin"] })); await assertFails(own({ extra: ["other"] })); await assertFails(own({ extra: "head" }));
  for (const uid of ["head", "sci"]) await assertFails(updateDoc(doc(as(uid), "staff", uid), { extra: ["committee"] }));
  const com = { name: "اسم com", email: "com@example.com", role: "committee", district: "", active: true };
  await assertFails(setDoc(doc(as("admin"), "staff/com"), { ...com, extra: ["admin"] }));
  // منسق الفلوجة وهو أيضًا في اللجنة العلمية: يرى الكل، ويدقق قضاءه فقط، ولا يفتح مرفقات غيره
  await assertSucceeds(setDoc(doc(as("admin"), "staff/falluja"), { name: "اسم falluja", email: "falluja@example.com", role: "coordinator", district: "الفلوجة", active: true, extra: ["scientific"] }));
  const C2 = "RB-ABCDE-23457";
  await submit(anon()); await submit(anon(), { district: "الفلوجة" }, { code: C2 });
  await assertSucceeds(getDocs(collection(as("falluja"), "registrations")));
  await assertFails(getDocs(collection(as("falluja"), "registrations", CODE, "files")));
  await assertSucceeds(getDocs(collection(as("falluja"), "registrations", C2, "files")));
  await assertFails(move(as("falluja"), "falluja", "verified"));
  const fix = (code, v) => updateDoc(doc(as("falluja"), "registrations", code), { ...v, updatedAt: serverTimestamp(), updatedBy: "falluja" });
  await assertFails(fix(CODE, { phone: "07901234567" })); await assertSucceeds(fix(C2, { phone: "07901234567" })); await assertFails(fix(C2, { district: "الرمادي" }));
  await assertSucceeds(move(as("falluja"), "falluja", "verified", { code: C2 }));
  await assertFails(move(as("falluja"), "falluja", "nominated", { code: C2 }));
  // المدير الحكم: يفتح المرحلة ويدخل بطاقة
  await assertSucceeds(own({ extra: ["technical"] }));
  await submit(anon(), { track: "robots", projectTitle: "ذراع", summary: full }, { code: "RB-ABCDE-23458" });
  await env.withSecurityRulesDisabled((c) => updateDoc(doc(c.firestore(), "registrations/RB-ABCDE-23458"), { status: "accepted" }));
  await assertSucceeds(setDoc(doc(as("admin"), "settings/judging"), { stage: "district", finalists: [] }));
  await assertSucceeds(setDoc(doc(as("admin"), "scores/district_RB-ABCDE-23458_admin"), { stage: "district", code: "RB-ABCDE-23458", track: "robots", by: "admin", byName: "اسم admin",
    marks: { impact: 1, originality: 1, performance: 1, testing: 1, discussion: 1 }, total: 5, note: "", at: serverTimestamp() }));
});

test("جدول السومو: المدير ورئيس المحور، والمنسق لقضائه", async () => {
  const b = (uid, over = {}, id) => { const d = { stage: "district", category: "school", district: "الرمادي", order: [CODE, ""], names: {}, results: {}, by: uid, at: serverTimestamp(), ...over };
    return setDoc(doc(as(uid), "brackets", id || `${d.stage}_${d.category}_${d.district}`), d); };
  for (const uid of ["admin", "head", "ramadi"]) await assertSucceeds(b(uid));
  for (const uid of ["com", "sci", "tech", "dep", "falluja", "off"]) await assertFails(b(uid));
  await assertSucceeds(b("head", { stage: "final", district: "" }));
  await assertFails(b("ramadi", { stage: "final", district: "" }));
  for (const over of [{ stage: "final" }, { district: "" }, { order: [CODE] }, { by: "x" }, { category: "x" }, { extra: 1 }]) await assertFails(b("head", over));
  await assertFails(b("ramadi", {}, "district_school_الفلوجة"));
  await assertSucceeds(updateDoc(doc(as("ramadi"), "brackets/district_school_الرمادي"), { "results.r0m0": { w: 0, s: "2-0", note: "" }, by: "ramadi", at: serverTimestamp() }));
  await assertFails(updateDoc(doc(as("falluja"), "brackets/district_school_الرمادي"), { results: {}, by: "falluja", at: serverTimestamp() }));
  await assertSucceeds(getDocs(query(collection(as("ramadi"), "brackets"), where("district", "==", "الرمادي"))));
  await assertFails(getDocs(collection(as("ramadi"), "brackets"))); await assertSucceeds(getDocs(collection(as("sci"), "brackets")));
  await assertFails(getDoc(doc(anon(), "brackets/district_school_الرمادي")));
  await assertFails(deleteDoc(doc(as("ramadi"), "brackets/district_school_الرمادي"))); await assertSucceeds(deleteDoc(doc(as("head"), "brackets/district_school_الرمادي")));
});
test("الحضور: للمقبولين، وبحسب القضاء", async () => {
  const a = (uid, over = {}, id) => { const d = { stage: "district", code: CODE, district: "الرمادي", present: [0, 1], by: uid, byName: "اسم " + uid, at: serverTimestamp(), ...over };
    return setDoc(doc(as(uid), "attendance", id || `${d.stage}_${d.code}`), d); };
  await submit(anon());
  await assertFails(a("ramadi"));
  await env.withSecurityRulesDisabled((c) => updateDoc(doc(c.firestore(), "registrations", CODE), { status: "accepted" }));
  for (const uid of ["admin", "sci", "ramadi"]) await assertSucceeds(a(uid));
  await assertFails(a("falluja")); await assertFails(a("falluja", { district: "الفلوجة" })); await assertFails(a("off"));
  for (const over of [{ present: [] }, { present: [3] }, { byName: "x" }, { stage: "x" }, { by: "admin" }]) await assertFails(a("ramadi", over));
  await assertFails(a("ramadi", {}, "final_" + CODE));
  await assertFails(getDocs(collection(anon(), "attendance"))); await assertFails(getDocs(collection(as("falluja"), "attendance")));
  await assertFails(deleteDoc(doc(as("sci"), "attendance", "district_" + CODE))); await assertSucceeds(deleteDoc(doc(as("ramadi"), "attendance", "district_" + CODE)));
});
test("النتائج المعلنة وبيانات التواصل للمدير وحده", async () => {
  const d = (over = {}) => ({ stage: "final", rows: [{ track: "sumo", category: "school", place: 1, team: "الصقور", district: "هيت" }], at: serverTimestamp(), ...over });
  await assertSucceeds(getDoc(doc(anon(), "settings/results")));
  await assertSucceeds(setDoc(doc(as("admin"), "settings/results"), d()));
  await assertSucceeds(getDoc(doc(anon(), "settings/results")));
  for (const db of [anon(), as("head"), as("com")]) await assertFails(setDoc(doc(db, "settings/results"), d()));
  await assertFails(setDoc(doc(as("admin"), "settings/results"), d({ extra: 1 })));
  await assertSucceeds(setDoc(doc(as("admin"), "settings/results"), d({ rows: [] })));
  const s = (over) => setDoc(doc(as("admin"), "settings/public"), { open: true, closesAt: null, message: "", ...over });
  await assertSucceeds(s({})); await assertSucceeds(s({ phone: "07801234567", districtAt: "2027-06-10", finalAt: "" }));
  for (const over of [{ phone: "123" }, { districtAt: "غدًا" }, { finalAt: 5 }]) await assertFails(s(over));
});

const accept = () => env.withSecurityRulesDisabled((c) => updateDoc(doc(c.firestore(), "registrations", CODE), { status: "accepted" }));
test("الفحص الفني: النجاح يتبع القياسات", async () => {
  const w = (uid, over = {}) => { const d = { stage: "district", code: CODE, district: "الرمادي", weight: 2000, length: 20, width: 19.5, start: true, safe: true, clean: true, pass: true, note: "", by: uid, byName: "اسم " + uid, at: serverTimestamp(), ...over };
    return setDoc(doc(as(uid), "inspections", `${d.stage}_${d.code}`), d); };
  await submit(anon());
  await assertFails(w("tech"));
  await accept();
  for (const uid of ["admin", "head", "com", "tech", "ramadi"]) await assertSucceeds(w(uid));
  for (const uid of ["sci", "dep", "falluja", "off"]) await assertFails(w(uid));
  for (const over of [{ weight: 2001 }, { length: 20.1 }, { width: 21 }, { safe: false }, { pass: false }, { weight: 0, pass: true }, { weight: "1" }, { extra: 1 }]) await assertFails(w("tech", over));
  await assertSucceeds(w("tech", { weight: 2100, pass: false }));
  await assertFails(getDoc(doc(anon(), "inspections", "district_" + CODE))); await assertFails(getDocs(collection(as("falluja"), "inspections")));
  await assertSucceeds(getDocs(query(collection(as("ramadi"), "inspections"), where("district", "==", "الرمادي"))));
});
test("المواعيد: يقرأها صاحب الرقم ولا تُسرد للزوار", async () => {
  const w = (uid, over = {}) => { const d = { stage: "district", code: CODE, district: "الرمادي", day: "2027-06-10", time: "09:30", place: "قاعة المنتدى", by: uid, at: serverTimestamp(), ...over };
    return setDoc(doc(as(uid), "schedule", `${d.stage}_${d.code}`), d); };
  await submit(anon()); await assertFails(w("admin")); await accept();
  for (const uid of ["admin", "head", "ramadi"]) await assertSucceeds(w(uid));
  for (const uid of ["com", "sci", "falluja", "off"]) await assertFails(w(uid));
  await assertFails(w("ramadi", { stage: "final" })); await assertSucceeds(w("head", { stage: "final" }));
  for (const over of [{ day: "غدًا" }, { time: "25:00" }, { place: "" }, { note: "x" }, { district: "الفلوجة" }]) await assertFails(w("admin", over));
  await assertSucceeds(getDoc(doc(anon(), "schedule", "district_" + CODE))); await assertSucceeds(getDoc(doc(anon(), "schedule", "district_RB-ZZZZZ-22222")));
  await assertFails(getDocs(collection(anon(), "schedule"))); await assertSucceeds(getDocs(collection(as("sci"), "schedule")));
  await assertFails(deleteDoc(doc(as("ramadi"), "schedule", "final_" + CODE))); await assertSucceeds(deleteDoc(doc(as("ramadi"), "schedule", "district_" + CODE)));
});
test("الاعتراضات: تسجيل ثم قرار موثّق", async () => {
  const t = (m) => Timestamp.fromMillis(Date.now() + m * 6e4);
  const w = (uid, over = {}) => setDoc(doc(collection(as(uid), "objections"), "o1"), { stage: "district", code: CODE, district: "الرمادي", announcedAt: t(-4), filedAt: t(0), incident: "خروج متزامن", rule: "", status: "open", decision: "", by: uid, byName: "اسم " + uid, at: serverTimestamp(), ...over });
  const decide = (uid, over = {}) => updateDoc(doc(as(uid), "objections/o1"), { status: "accepted", decision: "تُعاد الجولة", decidedBy: uid, decidedByName: "اسم " + uid, decidedAt: serverTimestamp(), ...over });
  await submit(anon()); await accept();
  for (const over of [{ status: "accepted" }, { incident: "" }, { filedAt: t(-9) }, { district: "الفلوجة" }]) await assertFails(w("ramadi", over));
  await assertFails(w("falluja")); await assertSucceeds(w("ramadi"));
  for (const uid of ["ramadi", "sci", "off"]) await assertFails(decide(uid));
  await assertFails(decide("com", { decision: "" })); await assertFails(decide("com", { incident: "تغيير النص" }));
  await assertSucceeds(decide("com"));
  await assertFails(getDoc(doc(anon(), "objections/o1"))); await assertFails(deleteDoc(doc(as("head"), "objections/o1"))); await assertSucceeds(deleteDoc(doc(as("admin"), "objections/o1")));
});
test("شاشة العرض: يقرأها الجميع ويكتبها من يدير القرعة", async () => {
  const id = "district_school_الرمادي", w = (uid, over = {}, at = id) => setDoc(doc(as(uid), "displays", at), { stage: "district", category: "school", district: "الرمادي", order: ["1", "2"], names: { 1: "الصقور", 2: "النسور" }, results: {}, now: null, by: uid, at: serverTimestamp(), ...over });
  for (const uid of ["admin", "head", "ramadi"]) await assertSucceeds(w(uid));
  for (const uid of ["com", "sci", "falluja", "off"]) await assertFails(w(uid));
  await assertFails(w("admin", { codes: [CODE] })); await assertFails(w("admin", {}, "x")); await assertFails(setDoc(doc(anon(), "displays", id), {}));
  await assertSucceeds(getDoc(doc(anon(), "displays", id))); await assertFails(getDocs(collection(anon(), "displays"))); await assertSucceeds(getDocs(query(collection(anon(), "displays"), limit(40))));
  await assertSucceeds(getDocs(collection(as("ramadi"), "displays")));
  await assertFails(deleteDoc(doc(as("falluja"), "displays", id))); await assertSucceeds(deleteDoc(doc(as("ramadi"), "displays", id)));
});
test("حساب غريب أنشأ نفسه لا يصل إلى شيء ولا يرقّي نفسه", async () => {
  await submit(anon());
  const db = as("stranger"), me = doc(db, "staff/stranger"), role = (role) => ({ name: "غريب", email: "x@example.com", role, district: "الرمادي", active: true });
  for (const r of ["admin", "head", "coordinator"]) await assertFails(setDoc(me, role(r)));
  for (const c of ["registrations", "scores", "staff", "attendance", "brackets", "inspections", "schedule", "objections", "tracking"]) await assertFails(getDocs(collection(db, c)));
  for (const p of [`registrations/${CODE}`, `registrations/${CODE}/files/id_0`, "staff/admin", "settings/judging"]) await assertFails(getDoc(doc(db, p)));
  for (const p of ["settings/public", "settings/results", "settings/other", "anything/x"]) await assertFails(setDoc(doc(db, p), { open: true }));
  // الكادر لا يرقّي نفسه ولا يقرأ حسابات غيره
  for (const uid of ["head", "com", "sci", "dep", "ramadi"]) {
    await assertFails(updateDoc(doc(as(uid), "staff", uid), { role: "admin" })); await assertFails(updateDoc(doc(as(uid), "staff", uid), { extra: ["head"] }));
    await assertFails(getDocs(collection(as(uid), "staff")));
  }
  await assertFails(getDoc(doc(as("falluja"), `registrations/${CODE}`))); await assertFails(getDoc(doc(as("falluja"), `registrations/${CODE}/files/id_0`)));
  for (const uid of ["sci", "tech"]) await assertFails(getDoc(doc(as(uid), `registrations/${CODE}/files/id_0`)));
});
test("الروابط غير الآمنة والحقول الزائدة مرفوضة", async () => {
  const p = { track: "systems", projectTitle: "ري", projectType: "both", summary: full };
  for (const projectLink of ["javascript:alert(1)", "http://x.com", "data:text/html,x", "https://a b"]) await assertFails(submit(anon(), { ...p, projectLink }));
  await assertFails(submit(anon(), { isAdmin: true })); await assertFails(submit(anon(), { status: "accepted" }));
  await assertFails(submit(anon(), {}, { files: [["id_0", file(100, "text/html")], ["id_1", file()]] }));
  await assertFails(submit(anon(), {}, { files: [["id_0", file(100, "image/svg+xml")], ["id_1", file()]] }));
});
