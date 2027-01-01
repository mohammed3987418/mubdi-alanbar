import { doc, getDoc, getDocs, setDoc, collection, query, where, orderBy, writeBatch, serverTimestamp, Timestamp }
  from "../vendor/firebase-firestore-lite.js";
import { signInWithEmailAndPassword, onAuthStateChanged, signOut, sendPasswordResetEmail, createUserWithEmailAndPassword }
  from "../vendor/firebase-auth.js";
import { db, configured, openAuth, withTempAuth } from "./firebase.js";
import { DISTRICTS, TRACKS, PROJECT_TRACKS, CATEGORIES, ENTITY_TYPES, PROJECT_TYPES, SUMMARY, EXPERIENCE, STATUS, ROLES } from "./config.js";
import { h, $, options, notice, explain, NOT_CONFIGURED, fmtDate, arDigits, csvCell, downloadCsv } from "./ui.js";
import { validate, normalizePhone, isMinor, nameKey, ageOn } from "./schema.js";
import { codeEl, trackTag } from "./card.js";
import { renderJudging, canJudge, seesResults } from "./judging.js";
import { renderBackup } from "./backup.js";
import { renderSumo } from "./sumo.js";
import { renderInspections } from "./inspect.js";
import { renderSchedule, renderMessages, seesMessages } from "./schedule.js";
import { renderObjections } from "./objections.js";
import { renderBadges } from "./badges.js";
import { renderAttendance, stopCamera } from "./attendance.js";
import { renderResults, seesCertificates } from "./results.js";

const msg = $("#msg"), dlg = $("#dlg"), body = $("#dlgBody"), content = $("#content");
let auth, me, regs = [], dupes = new Map(), blobs = [], tab = "regs";
const opened = {}; // القسم المفتوح داخل كل صفحة
// اللجنتان العلمية والفنية: اطلاع وتوصية، دون وثائق شخصية أو تغيير حالة
const has = (...roles) => roles.some((x) => me.roles.includes(x));
const seesAll = () => has("admin", "head", "committee", "scientific", "technical", "department");
const coordinates = (r) => has("coordinator") && r.district === me.district;
const seesFiles = (r) => has("admin", "head", "committee", "department") || coordinates(r);
const roleText = (s) => [s.role, ...(s.extra || [])].map((x) => ROLES[x] + (x === "coordinator" ? ` ${s.district}` : "")).join("، ");
const filters = { q: "", district: "", category: "", track: "", status: "" };

// ---------- الدخول ----------
async function onUser(user) {
  me = null; regs = [];
  $("#login").hidden = !!user;
  $("#panel").hidden = true;
  $("#logout").hidden = !user;
  $("#who").textContent = "";
  if (!user) return;
  try {
    const s = await getDoc(doc(db, "staff", user.uid));
    if (!s.exists() || !s.data().active) return notice(msg, "هذا الحساب غير مضاف إلى الكادر أو موقوف. راجع مدير النظام.");
    me = { uid: user.uid, ...s.data(), roles: [s.data().role, ...(s.data().extra || [])] };
    $("#who").textContent = `${me.name}، ${roleText(me)}`;
    $("#panel").hidden = false;
    tab = "regs";
    await load();
  } catch (err) { notice(msg, explain(err)); }
}
$("#loginForm").addEventListener("submit", async (e) => {
  e.preventDefault();
  if (!auth) return;
  notice(msg, "");
  try { await signInWithEmailAndPassword(auth, $("#email").value.trim(), $("#password").value); $("#password").value = ""; }
  catch (err) {
    notice(msg, /network/.test(err.code) ? explain(err) : /too-many/.test(err.code) ? "محاولات كثيرة. انتظر قليلًا ثم حاول مجددًا."
      : "البريد أو كلمة المرور غير صحيحة.");
  }
});
$("#reset").addEventListener("click", async () => {
  const email = $("#email").value.trim();
  if (!auth) return;
  if (!email) return notice(msg, "اكتب بريدك أولًا.");
  try { await sendPasswordResetEmail(auth, email); } catch (err) { if (/network/.test(err.code)) return notice(msg, explain(err)); }
  notice(msg, "إذا كان البريد مضافًا إلى النظام فستصلك رسالة لتعيين كلمة المرور. افحص البريد غير المرغوب أيضًا.", "info");
});
$("#logout").addEventListener("click", () => { dlg.close(); notice(msg, ""); signOut(auth); });
$("#dlgClose").addEventListener("click", () => dlg.close());
dlg.addEventListener("close", () => { blobs.forEach(URL.revokeObjectURL); blobs = []; body.replaceChildren(); });

// خروج تلقائي بعد ساعة دون استخدام، لأن الحاسوب قد يكون مشتركًا
const IDLE = 60 * 60e3;
let used = Date.now();
for (const type of ["pointerdown", "keydown", "wheel", "touchstart"]) addEventListener(type, () => { used = Date.now(); }, { passive: true, capture: true });
function checkIdle() {
  if (!me || Date.now() - used < IDLE) return;
  used = Date.now();
  dlg.close();
  signOut(auth).then(() => notice(msg, "انتهت الجلسة بعد ساعة دون استخدام. ادخل مجددًا.", "info"));
}
setInterval(checkIdle, 30e3);
document.addEventListener("visibilitychange", checkIdle);

// ---------- البيانات ----------
async function load() {
  const col = collection(db, "registrations");
  const snap = await getDocs(!seesAll() ? query(col, where("district", "==", me.district)) : col);
  regs = snap.docs.map((d) => ({ code: d.id, ...d.data() })).sort((a, b) => b.createdAt.toMillis() - a.createdAt.toMillis());
  dupes = new Map();
  for (const r of regs) for (const m of r.members) {
    const k = nameKey(m.name);
    dupes.set(k, (dupes.get(k) || new Set()).add(r.code));
  }
  render();
}
const duplicatesOf = (r) => [...new Set(r.members.flatMap((m) => [...dupes.get(nameKey(m.name))]))].filter((c) => c !== r.code);
const corrected = (r) => r.status === "incomplete" && r.correctedAt;
const visible = () => {
  const q = nameKey(filters.q).toLowerCase();
  return regs.filter((r) => ["district", "category", "track"].every((k) => !filters[k] || r[k] === filters[k])
    && (!filters.status || (filters.status === "corrected" ? corrected(r) : filters.status === "dupes" ? duplicatesOf(r).length : r.status === filters.status))
    && (!q || nameKey([r.code, r.teamName, r.entityName, r.phone, r.projectTitle, ...r.members.map((m) => m.name)].join(" ")).toLowerCase().includes(q)));
};

// ---------- العرض ----------
function render() {
  const tabs = { regs: "الطلبات", stats: "الإحصائيات", ...((canJudge(me) || seesResults(me)) && { judging: "التحكيم" }), attend: "الحضور", schedule: "المواعيد", objections: "الاعتراضات", ...(seesCertificates(me) && { results: "النتائج والشهادات" }), ...(me.role === "admin" && { staff: "الكادر", settings: "إعدادات التسجيل", backup: "نسخة احتياطية" }) };
  const button = ([k, t], cls) => h("button", { class: cls, role: "tab", "aria-selected": String(k === tab), onclick: () => { tab = k; notice(msg, ""); render(); } }, t);
  $("#tabs").replaceChildren(...Object.entries(tabs).map((x) => button(x)));
  $("#trackTabs").replaceChildren(...Object.entries(TRACKS).map((x) => button(x, "k-" + x[0])));
  stopCamera();
  content.replaceChildren();
  content.className = ["staff", "results", "settings"].includes(tab) ? "" : "panel";
  const ctx = { me, regs, content, msg, dlg, body, busy, seesAll: seesAll() };
  $("#panel [aria-selected=true]")?.scrollIntoView({ block: "nearest", inline: "center" });
  if (TRACKS[tab]) return renderTrack(tab, ctx);
  ({ regs: renderRegs, stats: renderStats, judging: () => renderJudging(ctx), attend: () => sections({ attend: ["تسجيل الحضور", renderAttendance], badges: ["باجات المشاركين", renderBadges] }, ctx),
    schedule: () => sections({ dates: ["المواعيد", renderSchedule], ...(seesMessages(me) && { messages: ["رسائل واتساب", renderMessages] }) }, ctx), objections: () => renderObjections(ctx), results: () => renderResults(ctx), staff: renderStaff, settings: renderSettings, backup: () => renderBackup({ ...ctx, csv: (list) => "\ufeff" + csvLines(list).join("\r\n") }) })[tab]();
}

// أقسام داخل الصفحة الواحدة: { المفتاح: [العنوان، دالة العرض] }
function sections(parts, ctx) {
  const view = parts[opened[tab]] ? opened[tab] : Object.keys(parts)[0], box = h("div");
  if (Object.keys(parts).length > 1) content.append(h("div", { class: "modes", role: "group", "aria-label": "القسم" }, Object.entries(parts).map(([k, [t]]) =>
    h("button", { class: "btn small " + (k === view ? "" : "alt"), "aria-pressed": String(k === view), onclick: () => { opened[tab] = k; notice(msg, ""); render(); } }, t))));
  content.append(box);
  return parts[view][1]({ ...ctx, content: box });
}

// صفحة المسار: أعداده، ثم المنافسة أو قائمة فرقه
function renderTrack(track, ctx) {
  const list = regs.filter((r) => r.track === track);
  const n = (ok) => list.filter(ok).length;
  const figure = (value, label) => h("div", {}, h("b", {}, arDigits(value)), label);
  content.append(h("div", { class: "track-head k-" + track }, h("h2", {}, TRACKS[track]), h("div", { class: "figures" },
      figure(list.length, "كل الطلبات"), figure(n((r) => r.status === "accepted"), "مقبول"), figure(n((r) => !["accepted", "rejected"].includes(r.status)), "قيد المراجعة"),
      figure(list.filter((r) => r.status === "accepted").reduce((s, r) => s + r.members.length, 0), "مشارك مقبول"))));
  return sections({ ...(track === "sumo" ? { contest: ["النزالات", renderSumo], inspect: ["الفحص الفني", renderInspections] } : (canJudge(me) || seesResults(me)) && { contest: ["التحكيم", (c) => renderJudging({ ...c, track })] }),
    teams: ["الفرق", (c) => renderTeams(track, list, c.content)] }, ctx);
}
function renderTeams(track, list, box) {
  box.append(h("div", { class: "tools" }, h("span", { class: "count" }, "اضغط على اسم الفريق لفتح طلبه."),
      h("button", { class: "btn alt small", onclick: (e) => busy(e.target, load) }, "تحديث"),
      h("button", { class: "btn alt small", onclick: () => { Object.assign(filters, { q: "", district: "", category: "", status: "", track }); tab = "regs"; render(); } }, "بحث وتصدير")),
    h("div", { class: "scroll" }, h("table", {}, h("thead", {}, h("tr", {}, ["الفريق أو المشارك", "الحالة", "الفئة", "القضاء والجهة"].map((t) => h("th", { scope: "col" }, t)))),
      h("tbody", {}, list.map((r) => h("tr", {}, h("td", {}, h("button", { class: "link", onclick: () => open(r) }, h("strong", {}, r.teamName || r.members[0].name)), r.projectTitle && h("div", {}, r.projectTitle), h("div", { class: "opt" }, codeEl(r.code))),
        h("td", {}, h("span", { class: "pill " + r.status }, STATUS[r.status]), corrected(r) && h("span", { class: "flag" }, "وصل الاستكمال")), h("td", {}, CATEGORIES[r.category]), h("td", {}, r.district, h("div", {}, r.entityName)))),
        !list.length && h("tr", {}, h("td", { colSpan: 4 }, "لم يصل أي طلب في هذا المسار بعد."))))));
}

function renderRegs() {
  const pick = (key, map, label) => {
    const s = h("select", { "aria-label": label, onchange: () => { filters[key] = s.value; rows(); } });
    options(s, map, label);
    s.value = filters[key];
    return s;
  };
  const search = h("input", { type: "search", "aria-label": "بحث", placeholder: "ابحث بالاسم أو الرقم أو الهاتف", value: filters.q,
    oninput: () => { filters.q = search.value; rows(); } });
  const count = h("span", { class: "count", role: "status" }), tbody = h("tbody"), title = h("h2", { class: "print-title" });
  content.append(
    h("div", { class: "filters" }, search, pick("district", !seesAll() ? [me.district] : DISTRICTS, "كل الأقضية"),
      pick("category", CATEGORIES, "كل الفئات"), pick("track", TRACKS, "كل المسارات"),
      pick("status", { ...STATUS, corrected: "وصل استكمالها", dupes: "فيها اسم مكرر" }, "كل الحالات")),
    h("div", { class: "tools" }, count,
      h("button", { class: "btn alt small", onclick: (e) => busy(e.target, load) }, "تحديث"),
      h("button", { class: "btn alt small", onclick: () => print() }, "طباعة القائمة"),
      has("admin", "head", "committee", "department", "coordinator") && h("button", { class: "btn alt small", onclick: exportCsv }, "تصدير إلى Excel")),
    title,
    h("div", { class: "scroll" }, h("table", {}, h("thead", {}, h("tr", {}, ["رقم الطلب", "المشاركون", "القضاء والجهة", "الفئة", "المسار", "الحالة"].map((t) => h("th", { scope: "col" }, t)))), tbody)));
  function rows() {
    const list = visible();
    count.textContent = `${arDigits(list.length)} من ${arDigits(regs.length)} طلب`;
    title.textContent = "مبدع الأنبار، قائمة طلبات محور البرمجة والروبوت" + [filters.district, CATEGORIES[filters.category], TRACKS[filters.track], STATUS[filters.status]].filter(Boolean).map((t) => "، " + t).join("");
    tbody.replaceChildren(...list.map((r) => h("tr", {},
      h("td", {}, h("button", { class: "link", onclick: () => open(r) }, codeEl(r.code))),
      h("td", {}, r.teamName && h("strong", {}, r.teamName), r.members.map((m) => h("div", {}, m.name)),
        duplicatesOf(r).length > 0 && h("span", { class: "flag" }, "اسم مكرر في طلب آخر")),
      h("td", {}, r.district, h("div", {}, r.entityName)),
      h("td", {}, CATEGORIES[r.category]), h("td", {}, trackTag(r.track)),
      h("td", {}, h("span", { class: "pill " + r.status }, STATUS[r.status]), corrected(r) && h("span", { class: "flag" }, "وصل الاستكمال")))));
    if (!list.length) tbody.append(h("tr", {}, h("td", { colSpan: 6 }, regs.length ? "لا توجد طلبات بهذه المواصفات." : "لم يصل أي طلب بعد.")));
  }
  rows();
}

function renderStats() {
  const table = (label, map, key) => h("div", {}, h("h3", {}, label), h("table", {}, h("tbody", {}, Object.entries(map).map(([k, t]) =>
    h("tr", {}, h("td", {}, t), h("td", { class: "num" }, arDigits(regs.filter((r) => r[key] === k).length)))))));
  const names = [...new Set([...(!seesAll() ? [me.district] : DISTRICTS), ...regs.map((r) => r.district)])];
  const line = (name, list) => h("tr", {}, h("td", {}, name),
    Object.keys(TRACKS).map((t) => h("td", { class: "num" }, arDigits(list.filter((r) => r.track === t).length))),
    h("td", { class: "num" }, h("strong", {}, arDigits(list.length))));
  content.append(h("div", { class: "stats" },
    h("div", {}, h("h3", {}, "الطلبات حسب القضاء والمسار"), h("div", { class: "scroll" }, h("table", {},
      h("thead", {}, h("tr", {}, h("th", {}, "القضاء"), Object.values(TRACKS).map((t) => h("th", { class: "num" }, t)), h("th", { class: "num" }, "المجموع"))),
      h("tbody", {}, names.map((d) => line(d, regs.filter((r) => r.district === d))), line("المجموع", regs))))),
    h("div", { class: "stack" }, table("حسب الحالة", STATUS, "status"), table("حسب الفئة", CATEGORIES, "category"),
      h("p", {}, `عدد المشاركين: ${arDigits(regs.reduce((n, r) => n + r.members.length, 0))}`))));
}

// ---------- تفاصيل الطلب ----------
async function busy(button, work) {
  button.disabled = true;
  try { await work(); } catch (err) { notice($("#dlgMsg") || msg, explain(err)); } finally { button.disabled = false; }
}
const kv = (rows) => h("dl", { class: "kv" }, rows.filter(([, v]) => v).map(([k, v]) => [h("dt", {}, k), h("dd", {}, v)]));

function moves(r) {
  const all = {
    verified: r.status === "nominated" ? "إعادة إلى اللجنة" : "اكتمل التدقيق، ارفع إلى اللجنة",
    nominated: "ارفع إلى القسم", accepted: "اعتماد القبول", incomplete: "طلب استكمال", rejected: "عدم قبول",
  };
  const allowed = {
    coordinator: coordinates(r) && ["submitted", "incomplete"].includes(r.status) ? ["verified", "incomplete"] : [],
    committee: r.status === "verified" ? ["nominated", "incomplete", "rejected"] : [],
    head: ["submitted", "incomplete", "verified"].includes(r.status)
      ? ["verified", "nominated", "incomplete", "rejected"].filter((s) => s !== r.status || s === "incomplete") : [],
    scientific: [], technical: [],
    department: r.status === "nominated" ? ["accepted", "verified", "rejected"] : [],
    admin: Object.keys(all).filter((s) => s !== r.status || s === "incomplete"),
  };
  return [...new Set(me.roles.flatMap((x) => allowed[x]))].map((s) => [s, all[s]]);
}

function whatsapp(r) {
  const link = new URL("track.html", location.href);
  link.search = ""; link.hash = r.code;
  const text = `السلام عليكم، بخصوص طلب التسجيل ${r.code} في مبدع الأنبار، محور البرمجة والروبوت.\nالحالة: ${STATUS[r.status]}`
    + (r.note ? `\n${r.note}` : "") + `\nالمتابعة: ${link.href}`;
  return `https://wa.me/964${r.phone.slice(1)}?text=${encodeURIComponent(text)}`;
}

function open(r) {
  $("#dlgTitle").replaceChildren("طلب ", codeEl(r.code));
  const twins = duplicatesOf(r), actions = moves(r);
  const canEdit = has("admin", "head", "committee") || (coordinates(r) && ["submitted", "incomplete"].includes(r.status));
  const note = h("textarea", { id: "note", maxLength: 1000 });
  const shots = h("div", { class: "shots" }, "يجري تحميل المرفقات…"), log = h("ul", { class: "log" });
  body.replaceChildren(...[
    h("div", { id: "dlgMsg", class: "notice", role: "alert", hidden: true }),
    twins.length > 0 && h("div", { class: "notice error" }, "أحد الأسماء مكرر في: ", twins.map((c, i) => [i ? "، " : "", codeEl(c)])),
    corrected(r) && h("div", { class: "notice warn" }, `وصل الاستكمال في ${fmtDate(r.correctedAt)}. ${r.correctionText}`),
    h("h3", {}, "الحالة"),
    kv([["الحالة", STATUS[r.status]], ["ملاحظة للمتقدم", r.note], ["تاريخ التقديم", fmtDate(r.createdAt)]]),
    h("h3", {}, "المشاركة"),
    kv([["القضاء", r.district + (r.subdistrict ? `، ${r.subdistrict}` : "")], ["جهة التسجيل", `${r.entityName} (${ENTITY_TYPES[r.entityType]})`],
      ["الفئة", CATEGORIES[r.category]], ["المسار", trackTag(r.track)], ["نوع المشاركة", r.members.length > 1 ? "جماعية" : "فردية"], ["اسم الفريق", r.teamName]]),
    PROJECT_TRACKS.includes(r.track) && h("h3", {}, "المشروع"),
    PROJECT_TRACKS.includes(r.track) && kv([["العنوان", r.projectTitle], ["النوع", PROJECT_TYPES[r.projectType]],
      ...Object.entries(SUMMARY).map(([k, [t]]) => [t, r.summary[k]]),
      ["الرابط", r.projectLink && h("a", { href: r.projectLink, target: "_blank", rel: "noopener noreferrer" }, h("bdi", {}, r.projectLink))]]),
    h("h3", {}, "المشاركون"),
    h("div", { class: "scroll" }, h("table", {}, h("thead", {}, h("tr", {}, ["الاسم", "الميلاد", r.category === "graduate" ? "الجهة والاختصاص" : "الجهة والمرحلة", "الدور"].map((t) => h("th", {}, t)))),
      h("tbody", {}, r.members.map((m, i) => h("tr", {}, h("td", {}, m.name, i === 0 && r.members.length > 1 && h("div", { class: "opt" }, "ممثل الفريق")),
        h("td", {}, h("bdi", {}, m.birthDate), h("div", {}, `${arDigits(ageOn(m.birthDate))} سنة`)),
        h("td", {}, `${m.institution}، ${m.stage}`, m.gradYear > 0 && h("div", {}, `تخرج ${arDigits(m.gradYear)}`)), h("td", {}, m.role)))))),
    h("h3", {}, seesFiles(r) ? "التواصل والاحتياجات" : "الاحتياجات"),
    kv([["الهاتف", seesFiles(r) && h("bdi", {}, r.phone)], ["هاتف ولي الأمر", seesFiles(r) && r.guardianPhone && h("bdi", {}, r.guardianPhone)], ["المشرف", r.supervisor],
      ["الخبرة", EXPERIENCE[r.experience]], ["التدريب", r.training ? "يحتاج إلى تدريب" : "لا يحتاج"], ["الأجهزة المطلوبة", r.equipment], ["المساعدة", r.helpReceived || "لم تُذكر مساعدة"]]),
    h("div", { class: "actions" }, seesFiles(r) && h("a", { class: "btn alt small", href: whatsapp(r), target: "_blank", rel: "noopener noreferrer" }, "مراسلة عبر واتساب"),
      canEdit && h("button", { class: "btn alt small", onclick: () => edit(r) }, "تصحيح البيانات"),
      me.role === "admin" && h("button", { class: "btn danger small", onclick: (e) => busy(e.target, () => remove(r)) }, "حذف الطلب")),
    seesFiles(r) && h("h3", {}, "المرفقات"), seesFiles(r) && shots,
    canJudge(me) && reviewBox(r, log),
    actions.length > 0 && h("h3", {}, "الإجراء"),
    actions.length > 0 && h("div", { class: "field" }, h("label", { htmlFor: "note" }, "ملاحظة"), note,
      h("p", { class: "hint" }, "يراها المتقدم في صفحة المتابعة. مطلوبة عند طلب الاستكمال.")),
    actions.length > 0 && h("div", { class: "actions" }, actions.map(([to, t], i) =>
      h("button", { class: "btn " + (to === "rejected" ? "danger" : i ? "alt" : ""), onclick: (e) => busy(e.target, () => move(r, to, note.value.trim())) }, t))),
    h("h3", {}, "السجل"), log,
  ].flat().filter(Boolean));
  if (!dlg.open) dlg.showModal();
  dlg.scrollTop = 0;
  if (seesFiles(r)) loadFiles(r, shots);
  loadLog(r, log);
}

function reviewBox(r, log) {
  const note = h("textarea", { id: "review", maxLength: 1000 });
  const send = (verdict) => async (e) => {
    const text = note.value.trim();
    if (verdict !== "مناسب" && text.length < 3) { note.focus(); return notice($("#dlgMsg"), "اكتب في الملاحظة ما يحتاج إلى مراجعة."); }
    await busy(e.target, async () => {
      await setDoc(doc(collection(db, "registrations", r.code, "log")), logEntry(`توصية ${ROLES[me.roles.find((x) => ["scientific", "technical"].includes(x))].replace("عضو ", "")}: ${verdict}`, text));
      note.value = "";
      await loadLog(r, log);
      notice($("#dlgMsg"), "سُجلت التوصية، ويراها الكادر في سجل الطلب.", "info");
      dlg.scrollTop = 0;
    });
  };
  return [h("h3", {}, "توصيتك"), h("div", { class: "field" }, h("label", { htmlFor: "review" }, "ملاحظة"), note,
    h("p", { class: "hint" }, "يراها الكادر فقط، ولا تغيّر حالة الطلب.")),
    h("div", { class: "actions" }, h("button", { class: "btn", onclick: send("مناسب") }, "مناسب"), h("button", { class: "btn alt", onclick: send("يحتاج إلى مراجعة") }, "يحتاج إلى مراجعة"))];
}

async function loadFiles(r, box) {
  try {
    const snap = await getDocs(collection(db, "registrations", r.code, "files"));
    const missing = r.members.flatMap((m, i) => (isMinor(m.birthDate) && !snap.docs.some((d) => d.id === `consent_${i}`) ? [m.name] : []));
    box.replaceChildren(...snap.docs.map((d) => {
      const f = d.data(), url = URL.createObjectURL(new Blob([f.data.toUint8Array()], { type: f.type }));
      blobs.push(url);
      const [kind, i] = d.id.split("_");
      const label = kind === "id" ? `${r.category === "graduate" ? "وثيقة التخرج" : "البطاقة الوطنية"}: ${r.members[i]?.name || ""}`
        : kind === "consent" ? `موافقة ولي الأمر: ${r.members[i]?.name || ""}` : `استكمال ${arDigits(kind.slice(1))}، ملف ${arDigits(+i + 1)}`;
      return h("figure", {}, h("a", { href: url, target: "_blank", rel: "noopener" }, f.type === "image/jpeg" ? h("img", { src: url, alt: label }) : h("span", { class: "pdf" }, "فتح PDF")),
        h("figcaption", {}, label));
    }));
    if (missing.length) box.before(h("div", { class: "notice warn" }, `لا توجد موافقة ولي أمر مرفقة مع الاستمارة لـ: ${missing.join("، ")}. تحقق من ملفات الاستكمال إن وجدت.`));
  } catch (err) { box.textContent = explain(err); }
}
async function loadLog(r, list) {
  try {
    const snap = await getDocs(query(collection(db, "registrations", r.code, "log"), orderBy("at", "desc")));
    list.replaceChildren(...snap.docs.map((d) => d.data()).map((x) => h("li", {}, h("strong", {}, STATUS[x.action] || x.action),
      x.note && ` ${x.note}`, x.correctionText && h("div", {}, `استكمال المتقدم: ${x.correctionText}`), h("small", {}, `${x.byName}، ${fmtDate(x.at)}`))));
    if (!snap.size) list.append(h("li", {}, "لا توجد إجراءات سابقة."));
  } catch (err) { list.textContent = explain(err); }
}

const logEntry = (action, note = "", correctionText = "") => ({ by: me.uid, byName: me.name, action, note, correctionText, at: serverTimestamp() });

async function move(r, to, note) {
  if (to === "incomplete" && note.length < 3) { $("#note").focus(); return notice($("#dlgMsg"), "اكتب في الملاحظة ما ينقص الطلب."); }
  if (["accepted", "rejected"].includes(to) && !confirm(`${to === "accepted" ? "اعتماد قبول" : "عدم قبول"} الطلب ${r.code}؟ سيرى المتقدم القرار فورًا.`)) return;
  const again = to === "incomplete", at = serverTimestamp(), batch = writeBatch(db);
  const shared = { status: to, note, round: r.round + (again ? 1 : 0), correctedAt: again ? null : r.correctedAt, updatedAt: at };
  batch.update(doc(db, "registrations", r.code), { ...shared, correctionText: again ? "" : r.correctionText, updatedBy: me.uid });
  batch.update(doc(db, "tracking", r.code), shared);
  batch.set(doc(collection(db, "registrations", r.code, "log")), logEntry(to, note, corrected(r) ? r.correctionText : ""));
  await batch.commit();
  await reopen(r.code, "حُفظ الإجراء.");
}
async function reopen(code, text) {
  await load();
  open(regs.find((x) => x.code === code));
  notice($("#dlgMsg"), text, "info");
}

async function remove(r) {
  if (!confirm(`حذف الطلب ${r.code} وكل مرفقاته نهائيًا؟ لا يمكن التراجع.`)) return;
  const batch = writeBatch(db);
  for (const sub of ["files", "log"]) (await getDocs(collection(db, "registrations", r.code, sub))).forEach((d) => batch.delete(d.ref));
  (await getDocs(query(collection(db, "scores"), where("code", "==", r.code)))).forEach((d) => batch.delete(d.ref));
  (await getDocs(query(collection(db, "objections"), where("code", "==", r.code)))).forEach((d) => batch.delete(d.ref));
  for (const s of ["district", "final"]) for (const name of ["attendance", "inspections", "schedule"]) batch.delete(doc(db, name, `${s}_${r.code}`));
  batch.delete(doc(db, "tracking", r.code));
  batch.delete(doc(db, "registrations", r.code));
  await batch.commit();
  dlg.close();
  await load();
  notice(msg, `حُذف الطلب ${r.code}.`, "info");
}

// ---------- تصحيح البيانات ----------
function edit(r) {
  const controls = {};
  const text = (key, label, value, max, area) => {
    controls[key] = h(area ? "textarea" : "input", { id: "ed-" + key, value, maxLength: max });
    return h("div", { class: "field" }, h("label", { htmlFor: "ed-" + key }, label), controls[key]);
  };
  const select = (key, label, map, value) => {
    controls[key] = h("select", { id: "ed-" + key });
    options(controls[key], map);
    controls[key].value = value;
    return h("div", { class: "field" }, h("label", { htmlFor: "ed-" + key }, label), controls[key]);
  };
  const project = PROJECT_TRACKS.includes(r.track);
  const save = h("button", { class: "btn" }, "حفظ التصحيح");
  body.replaceChildren(h("div", { id: "dlgMsg", class: "notice", role: "alert", hidden: true }),
    h("form", { class: "grid", onsubmit: (e) => { e.preventDefault(); busy(save, submit); } },
      has("admin", "head", "committee") && select("district", "القضاء", [...new Set([...DISTRICTS, r.district])], r.district),
      text("subdistrict", "الناحية", r.subdistrict, 60), select("entityType", "نوع الجهة", ENTITY_TYPES, r.entityType),
      text("entityName", "اسم الجهة", r.entityName, 150), text("teamName", "اسم الفريق", r.teamName, 60),
      project && text("projectTitle", "عنوان المشروع", r.projectTitle, 150),
      r.track === "systems" && select("projectType", "نوع المشروع", PROJECT_TYPES, r.projectType),
      project && text("projectLink", "رابط المشروع", r.projectLink, 290),
      project && Object.entries(SUMMARY).map(([k, [t, , max]]) => text(`summary.${k}`, t, r.summary[k], max, true)),
      r.members.map((m, i) => [h("h3", { class: "full" }, `المشارك ${arDigits(i + 1)}`),
        text(`m${i}.name`, "الاسم الرباعي", m.name, 100), text(`m${i}.birthDate`, "تاريخ الميلاد (سنة-شهر-يوم)", m.birthDate, 10),
        text(`m${i}.institution`, "المدرسة أو الكلية", m.institution, 150), text(`m${i}.stage`, "الصف أو المرحلة أو الاختصاص", m.stage, 60),
        text(`m${i}.role`, "الدور", m.role, 300)]),
      h("h3", { class: "full" }, "التواصل"), text("phone", "الهاتف", r.phone, 20), text("guardianPhone", "هاتف ولي الأمر", r.guardianPhone, 20),
      text("supervisor", "المشرف", r.supervisor, 100), text("equipment", "الأجهزة المطلوبة", r.equipment, 500, true),
      text("helpReceived", "المساعدة", r.helpReceived, 1000, true),
      h("div", { class: "actions full" }, save, h("button", { type: "button", class: "btn alt", onclick: () => open(r) }, "إلغاء"))));
  dlg.scrollTop = 0;

  async function submit() {
    const v = (k, old) => (controls[k] ? controls[k].value.trim() : old);
    const d = { district: v("district", r.district), subdistrict: v("subdistrict"), entityType: v("entityType"), entityName: v("entityName"), teamName: v("teamName"),
      projectTitle: v("projectTitle", ""), projectType: v("projectType", ""), projectLink: v("projectLink", ""),
      summary: Object.fromEntries(Object.keys(SUMMARY).map((k) => [k, v(`summary.${k}`, "")])),
      members: r.members.map((m, i) => ({ ...m, ...Object.fromEntries(["name", "birthDate", "institution", "stage", "role"].map((k) => [k, v(`m${i}.${k}`)])) })),
      phone: normalizePhone(v("phone")), guardianPhone: normalizePhone(v("guardianPhone")), supervisor: v("supervisor"), equipment: v("equipment"), helpReceived: v("helpReceived") };
    const errors = validate({ ...r, ...d });
    if (d.members.some((m) => !/^\d{4}-\d{2}-\d{2}$/.test(m.birthDate))) errors.unshift(["", "اكتب تاريخ الميلاد بصيغة 2010-05-21."]);
    if (errors.length) { dlg.scrollTop = 0; return notice($("#dlgMsg"), [...new Set(errors.map((e) => e[1]))].join("\n")); }
    const batch = writeBatch(db);
    batch.update(doc(db, "registrations", r.code), { ...d, updatedAt: serverTimestamp(), updatedBy: me.uid });
    batch.set(doc(collection(db, "registrations", r.code, "log")), logEntry("تصحيح البيانات"));
    await batch.commit();
    await reopen(r.code, "حُفظ التصحيح.");
  }
}

// ---------- التصدير ----------
const exportCsv = () => downloadCsv("registrations.csv", csvLines(visible()));
function csvLines(list) {
  const phone = (v) => (v ? `"=""${v}"""` : ""); // يحفظ الصفر الأول
  const head = ["رقم الطلب", "الحالة", "القضاء", "الناحية", "نوع الجهة", "اسم الجهة", "الفئة", "المسار", "الفريق", "عنوان المشروع", "نوع المشروع",
    "الاسم", "الصفة", "تاريخ الميلاد", "المدرسة أو الكلية", "المرحلة أو الاختصاص", "سنة التخرج", "الدور", "الهاتف", "هاتف ولي الأمر", "المشرف", "الخبرة", "التدريب", "الأجهزة", "تاريخ التقديم"];
  const lines = list.flatMap((r) => r.members.map((m, i) => [r.code, STATUS[r.status], r.district, r.subdistrict, ENTITY_TYPES[r.entityType], r.entityName,
    CATEGORIES[r.category], TRACKS[r.track], r.teamName, r.projectTitle, PROJECT_TYPES[r.projectType], m.name, i ? "عضو" : "ممثل", m.birthDate, m.institution, m.stage,
    m.gradYear || "", m.role].map(csvCell).concat(phone(r.phone), phone(r.guardianPhone),
    [r.supervisor, EXPERIENCE[r.experience], r.training ? "نعم" : "لا", r.equipment, r.createdAt.toDate().toISOString().slice(0, 10)].map(csvCell)).join(",")));
  return [head.map(csvCell).join(","), ...lines];
}

// ---------- الكادر ----------
async function renderStaff() {
  const name = h("input", { id: "sName", maxLength: 100 }), email = h("input", { id: "sEmail", type: "email", maxLength: 200 });
  const role = h("select", { id: "sRole", onchange: () => { place.hidden = role.value !== "coordinator"; } }), district = h("select", { id: "sDistrict" });
  options(role, Object.fromEntries(Object.entries(ROLES).reverse()));
  options(district, DISTRICTS);
  const field = (label, c) => h("div", { class: "field" }, h("label", { htmlFor: c.id }, label), c);
  const place = field("القضاء", district), add = h("button", { class: "btn" }, "أضف الحساب");
  const cards = h("div", { class: "people" });
  content.append(h("section", { class: "panel" }, h("h2", {}, "إضافة حساب"),
    h("form", { class: "grid", onsubmit: (e) => { e.preventDefault(); busy(add, create); } }, field("الاسم", name), field("البريد الإلكتروني", email), field("الدور", role), place,
      h("div", { class: "full" }, add, h("p", { class: "hint" }, "تصل صاحب الحساب رسالة ليعيّن كلمة المرور بنفسه.")))),
    h("section", { class: "panel" }, h("h2", {}, "الحسابات"), cards));

  async function create() {
    const data = { name: name.value.trim(), email: email.value.trim().toLowerCase(), role: role.value, district: role.value === "coordinator" ? district.value : "", active: true };
    if (data.name.length < 2 || !/^\S+@\S+\.\S+$/.test(data.email)) return notice(msg, "اكتب الاسم وبريدًا إلكترونيًا صحيحًا.");
    const secret = btoa(String.fromCharCode(...crypto.getRandomValues(new Uint8Array(24))));
    try {
      await withTempAuth(async (temp) => {
        const { user } = await createUserWithEmailAndPassword(temp, data.email, secret + "aA1!");
        try { await setDoc(doc(db, "staff", user.uid), data); } catch (err) { await user.delete(); throw err; }
      });
    } catch (err) {
      if (/email-already-in-use/.test(err.code)) return notice(msg, "هذا البريد له حساب سابق. فعّله من القائمة أدناه، أو أضفه من Firebase Console كما في ملف README.");
      throw err;
    }
    await sendPasswordResetEmail(auth, data.email);
    notice(msg, `أُضيف حساب ${data.name}، وأُرسلت إليه رسالة تعيين كلمة المرور.`, "info");
    name.value = email.value = "";
    await list();
  }
  function roleEditor(ref, s, self) {
    const old = s.extra || [], pick = h("select", { "aria-label": `الدور الأساسي لـ ${s.name}` }), where = h("select", { "aria-label": `قضاء ${s.name}` });
    options(pick, ROLES); pick.value = s.role;
    options(where, [...new Set([...DISTRICTS, s.district].filter(Boolean))]); if (s.district) where.value = s.district;
    const boxes = Object.keys(ROLES).filter((k) => k !== "admin").map((k) => h("input", { type: "checkbox", value: k, checked: old.includes(k), onchange: () => sync() }));
    const extra = () => boxes.filter((b) => b.checked && b.value !== pick.value).map((b) => b.value);
    const more = h("summary", {});
    const keep = h("button", { class: "btn small", hidden: true, onclick: (e) => busy(e.target, async () => {
      const next = { ...s, role: pick.value, extra: extra() };
      next.district = [next.role, ...next.extra].includes("coordinator") ? where.value : "";
      await setDoc(ref, next);
      if (self) { me = { uid: me.uid, ...next, roles: [next.role, ...next.extra] }; $("#who").textContent = `${me.name}، ${roleText(me)}`; render(); }
      else await list();
      notice(msg, `حُفظت أدوار ${s.name}.`, "info");
    }) }, "حفظ الأدوار");
    function sync() {
      const now = extra();
      boxes.forEach((b) => { b.closest("label").hidden = b.value === pick.value; });
      where.hidden = ![pick.value, ...now].includes("coordinator");
      more.textContent = now.length ? `أدوار إضافية: ${now.map((k) => ROLES[k]).join("، ")}` : "أدوار إضافية";
      keep.hidden = pick.value === s.role && [...now].sort().join() === [...old].sort().join() && (where.hidden || where.value === s.district);
    }
    const fold = h("details", {}, more, boxes.map((b) => h("label", { class: "check" }, b, ROLES[b.value])));
    pick.onchange = where.onchange = sync;
    sync();
    return h("div", { class: "role" }, self ? h("strong", {}, ROLES[s.role]) : pick, fold, where, keep);
  }
  async function list() {
    const snap = await getDocs(collection(db, "staff"));
    cards.replaceChildren(...snap.docs.sort((a, b) => Object.keys(ROLES).indexOf(a.data().role) - Object.keys(ROLES).indexOf(b.data().role)).map((d) => {
      const s = d.data();
      return h("article", { class: "person" + (s.active ? "" : " off") }, h("div", {}, h("h3", {}, s.name), h("bdi", {}, s.email), !s.active && h("span", { class: "pill rejected" }, "موقوف")), roleEditor(d.ref, s, d.id === me.uid),
        h("div", {}, d.id !== me.uid ? h("button", { class: "btn alt small", onclick: (e) => busy(e.target, async () => { await setDoc(d.ref, { ...s, active: !s.active }); await list(); }) }, s.active ? "إيقاف" : "تفعيل") : h("span", { class: "opt" }, "حسابك")));
    }));
  }
  try { await list(); } catch (err) { notice(msg, explain(err)); }
}

// ---------- الإعدادات ----------
async function renderSettings() {
  let s;
  try { s = (await getDoc(doc(db, "settings", "public"))).data() || { open: false, closesAt: null, message: "" }; }
  catch (err) { return notice(msg, explain(err)); }
  const BAGHDAD = 3 * 3600e3; // توقيت بغداد ثابت +٣
  const isOpen = h("input", { type: "checkbox", checked: s.open });
  const closes = h("input", { id: "closes", type: "datetime-local", value: s.closesAt ? new Date(s.closesAt.toMillis() + BAGHDAD).toISOString().slice(0, 16) : "" });
  const message = h("textarea", { id: "message", maxLength: 500, value: s.message });
  const phone = h("input", { id: "cphone", type: "tel", inputMode: "tel", value: s.phone || "", placeholder: "07XXXXXXXXX" }), districtAt = h("input", { id: "districtAt", type: "date", value: s.districtAt || "" }), finalAt = h("input", { id: "finalAt", type: "date", value: s.finalAt || "" }), save = h("button", { class: "btn" }, "حفظ الإعدادات");
  content.append(h("form", { class: "panel grid", onsubmit: (e) => { e.preventDefault(); const tel = normalizePhone(phone.value);
    if (tel && !/^07\d{9}$/.test(tel)) return notice(msg, "رقم التواصل يجب أن يكون ١١ رقمًا ويبدأ بـ ٠٧.");
    busy(save, async () => {
    const closesAt = closes.value ? Timestamp.fromMillis(Date.parse(closes.value + "Z") - BAGHDAD) : null;
    await setDoc(doc(db, "settings", "public"), { open: isOpen.checked, closesAt, message: message.value.trim(), phone: tel, districtAt: districtAt.value, finalAt: finalAt.value });
    const ended = closesAt && closesAt.toMillis() <= Date.now();
    notice(msg, !isOpen.checked ? "حُفظت الإعدادات. التسجيل مغلق." : ended ? "حُفظت الإعدادات، لكن موعد الإغلاق مضى فالتسجيل مغلق." : "حُفظت الإعدادات. التسجيل مفتوح.", ended ? "warn" : "info");
  }); } },
    h("label", { class: "check full" }, isOpen, "التسجيل مفتوح"),
    h("div", { class: "field" }, h("label", { htmlFor: "closes" }, "يُغلق تلقائيًا في"), closes, h("p", { class: "hint" }, "بتوقيت بغداد. اتركه فارغًا لإغلاق يدوي.")),
    h("div", { class: "field" }, h("label", { htmlFor: "cphone" }, "رقم التواصل ", h("span", { class: "opt" }, "(يظهر لكل الزوار)")), phone),
    h("div", { class: "field" }, h("label", { htmlFor: "districtAt" }, "موعد تصفيات الأقضية ", h("span", { class: "opt" }, "(اختياري)")), districtAt),
    h("div", { class: "field" }, h("label", { htmlFor: "finalAt" }, "موعد نهائي المحافظة ", h("span", { class: "opt" }, "(اختياري)")), finalAt),
    h("div", { class: "field full" }, h("label", { htmlFor: "message" }, "إعلان يظهر في الموقع"), message),
    h("div", { class: "full" }, save)));
}

if (!configured) { $("#login").hidden = false; notice(msg, NOT_CONFIGURED); }
else { auth = openAuth(); onAuthStateChanged(auth, onUser); }
