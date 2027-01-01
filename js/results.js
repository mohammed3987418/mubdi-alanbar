// تبويب النتائج والشهادات
import { doc, getDoc, getDocs, setDoc, collection, serverTimestamp } from "../vendor/firebase-firestore-lite.js";
import { db } from "./firebase.js";
import { CATEGORIES, TRACKS, STAGES } from "./config.js";
import { h, options, notice, explain, arDigits, fmtDate } from "./ui.js";
import { winners, publicName, PLACES } from "./winners.js";
import { certificate } from "./certificate.js";
import { getObjections } from "./objections.js";
import { trackTag } from "./card.js";

export const seesCertificates = (me) => me.roles.some((x) => ["admin", "head", "committee", "department"].includes(x));
const SIGN = "mubdi-sign";

export async function renderResults({ me, regs, content, msg, busy }) {
  const root = h("div", {}, "يجري التحميل…");
  content.append(root);
  let openCases = 0, scores, brackets, finalists, live, attended;
  async function load() {
    const [s, b, j, p, a] = await Promise.all([getDocs(collection(db, "scores")), getDocs(collection(db, "brackets")), getDoc(doc(db, "settings", "judging")), getDoc(doc(db, "settings", "results")), getDocs(collection(db, "attendance"))]);
    scores = s.docs.map((d) => d.data()); brackets = b.docs.map((d) => d.data());
    finalists = j.data()?.finalists || []; live = p.data();
    attended = new Map();
    openCases = (await getObjections({ me, seesAll: true }).catch(() => [])).filter((x) => x.status === "open").length;
    for (const d of a.docs) { const x = d.data(); attended.set(x.code, new Set([...(attended.get(x.code) || []), ...x.present])); }
  }
  const of = (stage) => winners(stage, regs, scores, finalists, brackets);

  // ---------- النشر ----------
  function publishing() {
    const box = h("div"), isLive = live?.rows.length > 0;
    const pick = h("select", { id: "rStage", onchange: () => draw() });
    options(pick, { final: "الفائزون في نهائي المحافظة", district: "المتأهلون من تصفيات الأقضية" });
    pick.value = live?.stage || (of("final").length ? "final" : "district");
    const save = async (rows, text) => { await setDoc(doc(db, "settings", "results"), { stage: pick.value, rows, at: serverTimestamp() }); await load(); show(); notice(msg, text, "info"); };
    function draw() {
      const list = of(pick.value), boxes = list.map(() => h("input", { type: "checkbox", checked: true }));
      box.replaceChildren(...[
        list.some((x) => x.pending) && h("div", { class: "notice warn" }, "بعض الفرق لم يكتمل تقييمها بعد، وقد يتغير الترتيب. راجع تبويب التحكيم قبل النشر."),
        openCases > 0 && h("div", { class: "notice warn" }, `${arDigits(openCases)} اعتراض بانتظار القرار. يُوثَّق القرار قبل اعتماد النتائج.`),
        list.length ? h("div", { class: "scroll" }, h("table", {}, h("thead", {}, h("tr", {}, ["نشر", "الفريق أو المشروع", "النتيجة", "المسار والفئة", "القضاء"].map((t) => h("th", { scope: "col" }, t)))),
          h("tbody", {}, list.map((x, i) => h("tr", {}, h("td", {}, (boxes[i].setAttribute("aria-label", `نشر ${publicName(x.reg)}`), boxes[i])), h("td", {}, h("strong", {}, publicName(x.reg))), h("td", {}, PLACES[x.place] || "متأهل"),
            h("td", {}, trackTag(x.reg.track), ` ${CATEGORIES[x.reg.category]}`), h("td", {}, x.reg.district)))))) : h("p", {}, "لا توجد نتائج مكتملة لهذه المرحلة بعد."),
        list.length > 0 && me.role === "admin" && h("div", { class: "actions" }, h("button", { class: "btn", onclick: (e) => {
          const rows = list.filter((_, i) => boxes[i].checked).map((x) => ({ track: x.reg.track, category: x.reg.category, place: x.place, team: publicName(x.reg), district: x.reg.district }));
          if (!rows.length) return notice(msg, "أشّر فريقًا واحدًا على الأقل.");
          if (confirm(`نشر ${arDigits(rows.length)} نتيجة ليراها كل زوار الموقع؟`)) busy(e.target, () => save(rows, "نُشرت النتائج في الموقع."));
        } }, isLive ? "حدّث النتائج المنشورة" : "انشر في الموقع")),
      ].filter(Boolean));
    }
    draw();
    return h("section", { class: "panel" }, h("h2", {}, "إعلان النتائج"),
      h("p", {}, "يُنشر اسم الفريق أو عنوان المشروع فقط، دون أسماء المشاركين.", me.role !== "admin" && " النشر بيد مدير النظام."),
      isLive ? h("div", { class: "livebar" }, h("span", {}, `منشور الآن: ${arDigits(live.rows.length)} نتيجة، ${STAGES[live.stage]}، منذ ${fmtDate(live.at)}.`), h("a", { href: "results.html", target: "_blank" }, "افتح صفحة النتائج"),
        me.role === "admin" && h("button", { class: "btn danger small", onclick: (e) => confirm("إخفاء النتائج من الموقع؟") && busy(e.target, () => save([], "أُخفيت النتائج من الموقع.")) }, "أخفِ النتائج")) : h("p", { class: "opt" }, "لا توجد نتائج منشورة حاليًا."),
      h("div", { class: "field short" }, h("label", { htmlFor: "rStage" }, "ما الذي تريد نشره؟"), pick), box);
  }

  // ---------- الشهادات ----------
  function certificates() {
    const sheet = h("div", { class: "certs" }), count = h("p", { role: "status" });
    let sign = {};
    try { sign = JSON.parse(localStorage.getItem(SIGN)) || {}; } catch { /* قيمة تالفة */ }
    const kind = h("select", { id: "cKind", onchange: () => draw() }), track = h("select", { id: "cTrack", onchange: () => draw() }), cat = h("select", { id: "cCat", onchange: () => draw() }), place = h("select", { id: "cPlace", onchange: () => draw() });
    options(kind, { part: "شهادة مشاركة", final: "شهادة فوز في نهائي المحافظة", district: "شهادة تأهل إلى النهائي" });
    options(track, TRACKS, "كل المسارات"); options(cat, CATEGORIES, "كل الفئات");
    options(place, [...new Set(regs.map((r) => r.district))].sort(), "كل الأقضية");
    const came = h("input", { type: "checkbox", checked: attended.size > 0, onchange: () => draw() });
    const field = (id, label, hint) => { const i = h("input", { id, maxLength: 80, value: sign[id] || "", placeholder: hint, oninput: () => { sign[id] = i.value.trim(); try { localStorage.setItem(SIGN, JSON.stringify(sign)); } catch { /* التخزين ممنوع */ } draw(); } }); return h("div", { class: "field" }, h("label", { htmlFor: id }, label), i); };
    const signs = [field("name1", "اسم الموقّع الأول", "مثال: رئيس المحور"), field("title1", "صفته", ""), field("name2", "اسم الموقّع الثاني", "اختياري"), field("title2", "صفته", "")];
    const go = h("button", { class: "btn", onclick: () => print() }, "اطبع الشهادات");
    function draw() {
      const base = kind.value === "part" ? regs.filter((r) => r.status === "accepted").map((reg) => ({ reg })) : of(kind.value);
      const list = base.filter(({ reg: r }) => (!track.value || r.track === track.value) && (!cat.value || r.category === cat.value) && (!place.value || r.district === place.value));
      const people = list.flatMap(({ reg, place: p }) => reg.members.filter((_, i) => !came.checked || attended.get(reg.code)?.has(i)).map((m) => ({ name: m.name, reg, kind: kind.value, place: p })));
      sheet.replaceChildren(...people.map((x) => certificate(x, sign)));
      count.textContent = people.length ? `${arDigits(people.length)} شهادة، واحدة لكل مشارك. تظهر الأولى هنا للمعاينة، وتُطبع كلها.` : "لا يوجد مشاركون بهذه المواصفات.";
      go.disabled = !people.length;
    }
    draw();
    return h("section", { class: "panel cert-panel" }, h("h2", {}, "الشهادات"), h("div", { class: "grid" },
      [["النوع", kind], ["المسار", track], ["الفئة", cat], ["القضاء", place]].map(([l, c]) => h("div", { class: "field" }, h("label", { htmlFor: c.id }, l), c)), signs,
      h("label", { class: "check full" }, came, "للحاضرين فقط، بحسب تبويب الحضور")), count,
      h("div", { class: "actions" }, go), h("p", { class: "hint" }, "من نافذة الطباعة اختر ورق A4 بالعرض وفعّل «رسومات الخلفية»، أو اختر «حفظ بصيغة PDF»."), sheet);
  }
  function show() { root.replaceChildren(publishing(), certificates()); }
  try { await load(); show(); } catch (err) { root.replaceChildren(); notice(msg, explain(err)); }
}
