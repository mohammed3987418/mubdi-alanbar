// الفحص الفني لروبوتات السومو، كما في استمارة الفحص بورقة العمل
import { doc, getDocs, setDoc, collection, query, where, serverTimestamp } from "../vendor/firebase-firestore-lite.js";
import { db } from "./firebase.js";
import { CATEGORIES, STAGES } from "./config.js";
import { h, $, options, notice, explain, arDigits, latinDigits, fmtDate } from "./ui.js";
import { codeEl } from "./card.js";

export const MAX_WEIGHT = 2000, MAX_SIDE = 20; // مكررة في firestore.rules
const CHECKS = { start: ["الاستقلال وتأخير البدء", "يتحرك ذاتيًا بعد ٥ ثوانٍ من إشارة البدء."], safe: ["البطارية والحواف والإيقاف", "البطارية مثبتة، والأسلاك معزولة، والحواف غير حادة، ومفتاح الإيقاف سهل الوصول."],
  clean: ["خالٍ من المحظورات", "لا تحكم خارجي أو تشويش أو مقذوفات أو مواد لاصقة أو أدوات إتلاف."] };
let stage = "district";
const dec = (v) => arDigits(String(v).replace(".", "٫"));
export const inspectionText = (x) => (!x ? "لم يُفحص" : `${x.pass ? "اجتاز الفحص" : "لم يجتز الفحص"}، ${arDigits(x.weight)} غرام`);

export async function renderInspections({ me, regs, seesAll, content, msg, dlg, body, busy }) {
  const root = h("div", {}, "يجري التحميل…");
  content.append(root);
  const teams = regs.filter((r) => r.track === "sumo" && r.status === "accepted").sort((a, b) => a.district.localeCompare(b.district, "ar") || a.teamName.localeCompare(b.teamName, "ar"));
  const may = (r) => me.roles.some((x) => ["admin", "head", "committee", "technical"].includes(x)) || (me.roles.includes("coordinator") && r.district === me.district);
  let done = new Map();
  const of = (r) => done.get(`${stage}_${r.code}`);
  async function load() {
    const snap = await getDocs(seesAll ? collection(db, "inspections") : query(collection(db, "inspections"), where("district", "==", me.district)));
    done = new Map(snap.docs.map((d) => [d.id, d.data()]));
    show();
  }
  function show() {
    const pick = h("select", { id: "iStage", onchange: () => { stage = pick.value; show(); } });
    options(pick, { district: STAGES.district, final: STAGES.final }); pick.value = stage;
    const n = (ok) => arDigits(teams.filter((r) => of(r) && of(r).pass === ok).length);
    root.replaceChildren(h("div", { class: "pickbar" }, h("div", { class: "field" }, h("label", { htmlFor: "iStage" }, "المرحلة"), pick),
        h("button", { class: "btn alt small", onclick: (e) => busy(e.target, load) }, "تحديث"), h("button", { class: "btn alt small", onclick: () => print() }, "طباعة السجل")),
      h("h2", { class: "print-title" }, `مبدع الأنبار، سجل الفحص الفني للسومو، ${STAGES[stage]}`),
      h("p", { class: "tally-line" }, "اجتاز ", h("strong", {}, n(true)), ` من ${arDigits(teams.length)} فريقًا، ويحتاج إلى إعادة فحص `, h("strong", {}, n(false)), "."),
      stage === "final" && h("p", { class: "opt" }, "يُعاد الفحص في النهائي، فلا تنتقل إليه نتائج القضاء.") || "",
      h("div", { class: "scroll" }, h("table", {}, h("thead", {}, h("tr", {}, ["الفريق", "القرار", "الوزن", "الطول × العرض", "القضاء والفئة", "الفاحص"].map((t) => h("th", { scope: "col" }, t)))),
        h("tbody", {}, teams.map((r) => { const x = of(r); return h("tr", {}, h("td", {}, h("strong", {}, r.teamName), h("div", { class: "opt" }, codeEl(r.code))),
          h("td", {}, x && h("span", { class: "pill " + (x.pass ? "accepted" : "rejected") }, x.pass ? "اجتاز" : "إعادة فحص"), " ", may(r) && h("button", { class: x ? "link" : "btn small", onclick: () => inspect(r) }, x ? "تعديل" : "افحص")),
          h("td", {}, x ? `${arDigits(x.weight)} غرام` : ""), h("td", {}, x ? `${dec(x.length)} × ${dec(x.width)} سم` : ""), h("td", {}, r.district, h("div", {}, CATEGORIES[r.category])), h("td", {}, x && [x.byName, h("div", { class: "opt" }, fmtDate(x.at))])); }),
          !teams.length && h("tr", {}, h("td", { colSpan: 6 }, "لا توجد فرق سومو مقبولة بعد."))))));
  }
  function inspect(r) {
    const old = of(r), field = (id, label, hint, v) => { const i = h("input", { id, inputMode: "decimal", autocomplete: "off", dir: "ltr", value: v ?? "", oninput: () => verdict() }); return [i, h("div", { class: "field" }, h("label", { htmlFor: id }, label), i, h("p", { class: "hint" }, hint))]; };
    const [weight, wf] = field("iW", "الوزن بالغرام", "٢٠٠٠ كحد أقصى مع البطارية وكل الملحقات.", old?.weight), [length, lf] = field("iL", "الطول بالسنتيمتر", "٢٠ كحد أقصى.", old?.length), [width, df] = field("iD", "العرض بالسنتيمتر", "٢٠ كحد أقصى.", old?.width);
    const boxes = Object.fromEntries(Object.keys(CHECKS).map((k) => [k, h("input", { type: "checkbox", checked: !!old?.[k], onchange: () => verdict() })]));
    const note = h("input", { id: "iNote", maxLength: 500, value: old?.note || "" }), result = h("p", { class: "total", role: "status" }), save = h("button", { class: "btn" }, "احفظ الفحص");
    const num = (i) => { const t = latinDigits(i.value).replace(/[٫,]/g, ".").trim(); return /^\d{1,5}(\.\d{1,2})?$/.test(t) ? Number(t) : NaN; };
    function read() {
      const d = { weight: num(weight), length: num(length), width: num(width), ...Object.fromEntries(Object.entries(boxes).map(([k, b]) => [k, b.checked])) };
      const full = Number.isInteger(d.weight) && d.weight > 0 && d.weight <= 20000 && [d.length, d.width].every((v) => v > 0 && v <= 200);
      const why = full ? [d.weight > MAX_WEIGHT && "الوزن", d.length > MAX_SIDE && "الطول", d.width > MAX_SIDE && "العرض", ...Object.keys(CHECKS).map((k) => !d[k] && CHECKS[k][0])].filter(Boolean) : [];
      return { d, full, why };
    }
    function verdict() { const { full, why } = read(); result.textContent = !full ? "اكتب الوزن والطول والعرض." : why.length ? `إعادة فحص، والسبب: ${why.join("، ")}.` : "مؤهل للمنافسة."; }
    verdict();
    $("#dlgTitle").replaceChildren(`فحص ${r.teamName} `, codeEl(r.code));
    body.replaceChildren(h("div", { id: "dlgMsg", class: "notice", role: "alert", hidden: true }), h("p", {}, `${STAGES[stage]}، ${r.district}، ${CATEGORIES[r.category]}`),
      h("form", { class: "grid", onsubmit: (e) => { e.preventDefault(); const { d, full, why } = read();
        if (!full) return notice($("#dlgMsg"), "اكتب الوزن بالغرام دون كسور، والطول والعرض بالسنتيمتر.");
        busy(save, async () => { await setDoc(doc(db, "inspections", `${stage}_${r.code}`), { stage, code: r.code, district: r.district, ...d, pass: !why.length, note: note.value.trim(), by: me.uid, byName: me.name, at: serverTimestamp() });
          await load(); dlg.close(); notice(msg, `${r.teamName}: ${why.length ? "يحتاج إلى إعادة فحص" : "اجتاز الفحص"}.`, "info"); }); } },
        wf, lf, df, h("div", { class: "cases col full" }, Object.entries(CHECKS).map(([k, [t, d]]) => h("label", { class: "check" }, boxes[k], h("span", {}, t, h("span", { class: "hint" }, " " + d))))),
        h("div", { class: "field full" }, h("label", { htmlFor: "iNote" }, "ملاحظة ", h("span", { class: "opt" }, "(اختياري)")), note), h("div", { class: "sum full" }, result, save)));
    dlg.showModal(); weight.focus();
  }
  try { await load(); } catch (err) { root.replaceChildren(); notice(msg, explain(err)); }
}
