// تبويب المواعيد: توزيع أوقات الفرق، ورسائل واتساب الجاهزة
import { doc, getDoc, getDocs, setDoc, deleteDoc, collection, query, where, serverTimestamp } from "../vendor/firebase-firestore-lite.js";
import { db } from "./firebase.js";
import { CATEGORIES, TRACKS, STAGES } from "./config.js";
import { h, options, notice, explain, arDigits, latinDigits, fmtDay, fmtTime } from "./ui.js";
import { podium } from "./bracket.js";
import { codeEl, trackTag, trackUrl } from "./card.js";

const team = (r) => r.teamName || r.members[0].name;
const filters = { stage: "district", track: "", category: "", district: "" };
export const seesMessages = (me) => me.roles.some((x) => ["admin", "head", "committee", "department", "coordinator"].includes(x));

async function data({ me, seesAll }) {
  const all = (name) => getDocs(seesAll ? collection(db, name) : query(collection(db, name), where("district", "==", me.district)));
  const [s, b, j] = await Promise.all([all("schedule"), all("brackets"), getDoc(doc(db, "settings", "judging"))]);
  const finalists = new Set([...(j.data()?.finalists || []), ...b.docs.map((d) => d.data()).filter((x) => x.stage === "district").map((x) => podium(x.order, x.results).champion).filter(Boolean)]);
  return { dates: new Map(s.docs.map((d) => [d.id, d.data()])), finalists };
}
function bar(regs, redraw, keys) {
  const pick = (key, map, label) => { const s = h("select", { "aria-label": label, onchange: () => { filters[key] = s.value; redraw(); } }); options(s, map, key === "stage" ? null : label); s.value = filters[key]; if (s.selectedIndex < 0) { filters[key] = ""; s.value = ""; } return s; };
  const all = { stage: [{ district: STAGES.district, final: STAGES.final }, "المرحلة"], track: [TRACKS, "كل المسارات"], category: [CATEGORIES, "كل الفئات"], district: [[...new Set(regs.map((r) => r.district))].sort(), "كل الأقضية"] };
  return h("div", { class: "filters four" }, keys.map((k) => pick(k, ...all[k])));
}
const match = (r) => ["track", "category", "district"].every((k) => !filters[k] || r[k] === filters[k]);
const ORDER = Object.keys(TRACKS), sort = (a, b) => ORDER.indexOf(a.track) - ORDER.indexOf(b.track) || a.category.localeCompare(b.category) || team(a).localeCompare(team(b), "ar");

export async function renderSchedule(ctx) {
  const { me, regs, content, msg, busy } = ctx, root = h("div", {}, "يجري التحميل…"), accepted = regs.filter((r) => r.status === "accepted");
  content.append(root);
  const boss = me.roles.some((x) => ["admin", "head"].includes(x)), may = (r) => boss || (me.roles.includes("coordinator") && filters.stage === "district" && r.district === me.district);
  let dates, finalists;
  const day = h("input", { id: "sDay", type: "date" }), from = h("input", { id: "sFrom", type: "time", value: "09:00" }), each = h("input", { id: "sEach", inputMode: "numeric", value: "10" }), place = h("input", { id: "sPlace", maxLength: 150, placeholder: "مثال: قاعة منتدى الرمادي" });
  const load = async () => { ({ dates, finalists } = await data(ctx)); };
  function show() {
    const at = (r) => dates.get(`${filters.stage}_${r.code}`), pool = accepted.filter((r) => match(r) && (filters.stage === "district" || finalists.has(r.code)));
    const list = pool.sort((a, b) => { const x = at(a), y = at(b); return x && y ? (x.day + x.time).localeCompare(y.day + y.time) || sort(a, b) : !!y - !!x || sort(a, b); });
    const boxes = list.map((r) => h("input", { type: "checkbox", "aria-label": `اختيار ${team(r)}`, checked: may(r) && !at(r), disabled: !may(r), onchange: () => sync() })), chosen = () => list.filter((_, i) => boxes[i].checked), any = list.some(may);
    const everyone = h("input", { type: "checkbox", "aria-label": "اختيار الكل", onchange: () => { boxes.forEach((b) => { if (!b.disabled) b.checked = everyone.checked; }); sync(); } });
    const go = h("button", { class: "btn", onclick: (e) => busy(e.target, assign) }), clear = h("button", { class: "btn danger", onclick: (e) => confirm(`مسح مواعيد ${arDigits(chosen().filter(at).length)} فريق؟`) && busy(e.target, wipe) }, "امسح مواعيد المؤشَّرين");
    const sync = () => { const n = chosen().length; go.textContent = `حدّد موعد ${arDigits(n)} فريق`; go.disabled = !n; clear.disabled = !chosen().some(at); };
    // كل فريق كتابة مستقلة، على دفعات صغيرة
    const inChunks = async (items, work) => { for (let i = 0; i < items.length; i += 10) await Promise.all(items.slice(i, i + 10).map(work)); };
    async function assign() {
      const gap = Number(latinDigits(each.value)), [hh, mm] = from.value.split(":").map(Number), teams = chosen(), last = hh * 60 + mm + gap * (teams.length - 1);
      if (!day.value || !from.value) return notice(msg, "اختر اليوم ووقت البداية.");
      if (!Number.isInteger(gap) || gap < 0 || gap > 240) return notice(msg, "اكتب المدة بين فريق وآخر بالدقائق، أو صفرًا ليكون الموعد واحدًا.");
      if (place.value.trim().length < 2) return notice(msg, "اكتب المكان.");
      if (last >= 1440) return notice(msg, "الأوقات تتجاوز منتصف الليل. اختر فرقًا أقل أو قلّل المدة.");
      const over = teams.filter(at).length;
      if (over && !confirm(`${arDigits(over)} من هذه الفرق له موعد سابق. هل تريد استبداله؟`)) return;
      const jobs = teams.map((r, i) => { const t = hh * 60 + mm + gap * i; return { r, time: `${String(Math.floor(t / 60)).padStart(2, "0")}:${String(t % 60).padStart(2, "0")}` }; });
      try { await inChunks(jobs, ({ r, time }) => setDoc(doc(db, "schedule", `${filters.stage}_${r.code}`), { stage: filters.stage, code: r.code, district: r.district, day: day.value, time, place: place.value.trim(), by: me.uid, at: serverTimestamp() })); } finally { await load(); show(); }
      notice(msg, `حُدد موعد ${arDigits(teams.length)} فريق، ويظهر لكل فريق في صفحة متابعة طلبه.`, "info");
    }
    async function wipe() { const n = chosen().filter(at); try { await inChunks(n, (r) => deleteDoc(doc(db, "schedule", `${filters.stage}_${r.code}`))); } finally { await load(); show(); } notice(msg, `مُسح موعد ${arDigits(n.length)} فريق.`, "info"); }
    sync();
    const f = (id, t, c) => h("div", { class: "field" }, h("label", { htmlFor: id }, t), c);
    root.replaceChildren(...[bar(accepted, show, ["stage", "track", "category", "district"]),
      any && h("div", { class: "control" }, h("h3", {}, "تحديد المواعيد"), h("p", {}, "أشّر الفرق في الجدول، فتأخذ أوقاتًا متتالية بترتيب ظهورها."), h("div", { class: "grid" }, f("sDay", "اليوم", day), f("sPlace", "المكان", place), f("sFrom", "وقت أول فريق", from), f("sEach", "الدقائق بين فريق وآخر", each)), h("div", { class: "row" }, go, clear)),
      h("div", { class: "tools" }, h("span", { class: "count" }, `${arDigits(list.filter(at).length)} من ${arDigits(list.length)} فريق له موعد.`), h("button", { class: "btn alt small", onclick: (e) => busy(e.target, async () => { await load(); show(); }) }, "تحديث"), h("button", { class: "btn alt small", onclick: () => print() }, "طباعة الجدول")),
      h("h2", { class: "print-title" }, `مبدع الأنبار، جدول المواعيد، ${STAGES[filters.stage]}`),
      h("div", { class: "scroll" }, h("table", {}, h("thead", {}, h("tr", {}, h("th", { class: "no-print" }, any && everyone), ["الفريق أو المشارك", "الموعد", "المكان", "المسار والفئة", "القضاء"].map((t) => h("th", { scope: "col" }, t)))),
        h("tbody", {}, list.map((r, i) => { const x = at(r); return h("tr", {}, h("td", { class: "no-print" }, boxes[i]), h("td", {}, h("strong", {}, team(r)), h("div", { class: "opt" }, codeEl(r.code))), h("td", {}, x ? [h("strong", {}, fmtTime(x.time)), h("div", {}, fmtDay(x.day))] : h("span", { class: "opt" }, "لم يُحدد")), h("td", {}, x?.place), h("td", {}, trackTag(r.track), h("div", {}, CATEGORIES[r.category])), h("td", {}, r.district)); }),
          !list.length && h("tr", {}, h("td", { colSpan: 6 }, filters.stage === "final" ? "لم يُعتمد متأهلون إلى النهائي بهذه المواصفات بعد." : "لا توجد فرق مقبولة بهذه المواصفات.")))))].filter(Boolean));
  }
  try { await load(); show(); } catch (err) { root.replaceChildren(); notice(msg, explain(err)); }
}

// ---------- الرسائل ----------
const HELLO = "السلام عليكم، مسابقة مبدع الأنبار، محور البرمجة والروبوت.\n", LINK = "\nالمتابعة: {الرابط}";
const KINDS = {
  accepted: ["قبول الطلب", HELLO + "نبارك لكم قبول طلب {الفريق}. ستصلكم المواعيد لاحقًا. احتفظوا ببطاقة التسجيل وأحضروها يوم المنافسة." + LINK],
  date: ["موعد الفريق", HELLO + "موعد {الفريق} في {المرحلة}: {الموعد}.\nالمكان: {المكان}.\nيرجى الحضور قبل الموعد مع بطاقة التسجيل." + LINK],
  qualified: ["التأهل إلى النهائي", HELLO + "نبارك تأهل {الفريق} إلى نهائي المحافظة. ستصلكم المواعيد لاحقًا." + LINK],
  incomplete: ["تذكير بالاستكمال", HELLO + "طلب {الفريق} يحتاج إلى استكمال: {الملاحظة}\nأرسلوا المطلوب من صفحة المتابعة." + LINK],
  custom: ["رسالة أخرى", HELLO + "إلى {الفريق}: " + LINK],
};
const SENT = "mubdi-sent";
let kind = "accepted";
const texts = Object.fromEntries(Object.entries(KINDS).map(([k, [, t]]) => [k, t]));
export async function renderMessages(ctx) {
  const { regs, content, msg, busy } = ctx, root = h("div", {}, "يجري التحميل…");
  content.append(root);
  let dates, finalists, sent = {};
  try { sent = JSON.parse(localStorage.getItem(SENT)) || {}; } catch { /* قيمة تالفة */ }
  const load = async () => { ({ dates, finalists } = await data(ctx)); };
  function show() {
    const at = (r) => dates.get(`${filters.stage}_${r.code}`), fits = { accepted: (r) => r.status === "accepted", date: (r) => r.status === "accepted" && at(r), qualified: (r) => r.status === "accepted" && finalists.has(r.code), incomplete: (r) => r.status === "incomplete" && !r.correctedAt, custom: (r) => r.status === "accepted" }[kind];
    const pick = h("select", { id: "mKind", onchange: () => { kind = pick.value; show(); } }); options(pick, Object.fromEntries(Object.entries(KINDS).map(([k, [t]]) => [k, t]))); pick.value = kind;
    const text = h("textarea", { id: "mText", maxLength: 1500, rows: 6, value: texts[kind], oninput: () => { texts[kind] = text.value; rows(); } }), count = h("span", { class: "count", role: "status" }), tbody = h("tbody");
    const list = regs.filter((r) => match(r) && fits(r)).sort(sort), mark = (r) => `${kind}${kind === "date" ? `_${filters.stage}_${at(r).day}_${at(r).time}` : ""}_${r.code}`;
    const fill = (r) => { const x = at(r), v = { "الفريق": r.teamName ? `فريق ${r.teamName}` : r.projectTitle || r.members[0].name, "المرحلة": STAGES[filters.stage], "الموعد": x ? `${fmtDay(x.day)}، الساعة ${fmtTime(x.time)}` : "لم يُحدد بعد", "المكان": x?.place || "يُعلن لاحقًا", "الملاحظة": r.note || "", "الرابط": trackUrl(r.code) }; return text.value.replace(/\{([^{}]+)\}/g, (all, k) => v[k] ?? all); };
    function rows() {
      count.textContent = `${arDigits(list.filter((r) => sent[mark(r)]).length)} من ${arDigits(list.length)} فُتحت رسالته من هذا الجهاز.`;
      tbody.replaceChildren(...list.map((r) => h("tr", {}, h("td", {}, h("strong", {}, team(r)), h("div", { class: "opt" }, `${r.district}، ${TRACKS[r.track]}`)), h("td", {}, h("bdi", {}, r.phone)),
        h("td", {}, h("a", { class: "btn small" + (sent[mark(r)] ? " alt" : ""), href: `https://wa.me/964${r.phone.slice(1)}?text=${encodeURIComponent(fill(r))}`, target: "_blank", rel: "noopener noreferrer", onclick: () => { sent[mark(r)] = 1; try { localStorage.setItem(SENT, JSON.stringify(sent)); } catch { /* التخزين ممنوع */ } setTimeout(rows); } }, sent[mark(r)] ? "افتحها مجددًا" : "افتح واتساب")))));
      if (!list.length) tbody.append(h("tr", {}, h("td", { colSpan: 3 }, kind === "date" ? "لا توجد فرق لها موعد في هذه المرحلة. حدد المواعيد أولًا." : "لا توجد فرق لهذه الرسالة.")));
    }
    rows();
    root.replaceChildren(h("div", { class: "field short" }, h("label", { htmlFor: "mKind" }, "نوع الرسالة"), pick), bar(regs, show, kind === "date" ? ["stage", "track", "category", "district"] : ["track", "category", "district"]),
      h("div", { class: "field" }, h("label", { htmlFor: "mText" }, "نص الرسالة"), text, h("p", { class: "hint" }, "عدّل النص كما تريد. الكلمات بين القوسين { } تتبدل تلقائيًا لكل فريق.")),
      h("div", { class: "tools" }, count, h("button", { class: "btn alt small", onclick: (e) => busy(e.target, async () => { await load(); show(); }) }, "تحديث")),
      h("p", { class: "hint" }, "يفتح الزر واتساب والرسالة مكتوبة، ثم تضغط أنت إرسال."),
      h("div", { class: "scroll" }, h("table", {}, h("thead", {}, h("tr", {}, ["الفريق أو المشارك", "الهاتف", "الرسالة"].map((t) => h("th", { scope: "col" }, t)))), tbody)));
  }
  try { await load(); show(); } catch (err) { root.replaceChildren(); notice(msg, explain(err)); }
}
