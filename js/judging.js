// تبويب التحكيم: بطاقة للحكم، ونتائج ومراحل لإدارة المحور
import { doc, getDoc, getDocs, setDoc, deleteDoc, collection, query, where, serverTimestamp } from "../vendor/firebase-firestore-lite.js";
import { db } from "./firebase.js";
import { TRACKS, CATEGORIES, CRITERIA, PASS_MARK, STAGES } from "./config.js";
import { h, $, options, notice, explain, arDigits, latinDigits, csvCell, downloadCsv } from "./ui.js";
import { standings, qualifiers, sum } from "./scoring.js";
import { codeEl, trackTag } from "./card.js";

export const canJudge = (me) => me.roles.some((x) => ["scientific", "technical"].includes(x));
export const seesResults = (me) => me.roles.some((x) => ["admin", "head", "committee", "department"].includes(x));
const num = (v) => arDigits(String(Math.round(v * 100) / 100).replace(".", "٫"));
const team = (r) => r.teamName || r.members[0].name;
const filters = { track: "", category: "", district: "" };
let view = "", mode = "results";

// track: يحصر العرض في مسار واحد داخل صفحته
export async function renderJudging({ me, regs, content, msg, dlg, body, busy, track = "" }) {
  const root = h("div", {}, "يجري التحميل…");
  content.append(root);
  let state, scores;
  async function load() {
    const col = collection(db, "scores");
    const [s, list] = await Promise.all([getDoc(doc(db, "settings", "judging")), getDocs(!seesResults(me) ? query(col, where("by", "==", me.uid)) : col)]);
    state = s.data() || { stage: "closed", finalists: [] };
    scores = list.docs.map((d) => ({ id: d.id, ...d.data() }));
    show();
  }
  // من يجمع بين الإدارة والتحكيم ينتقل بين النتائج وبطاقاته
  function show() {
    const both = canJudge(me) && seesResults(me);
    (canJudge(me) && (!both || mode === "cards") ? judge : results)();
    if (both) root.prepend(h("div", { class: "modes", role: "group", "aria-label": "العرض" }, [["results", "إدارة التحكيم والنتائج"], ["cards", "بطاقاتي"]].map(([k, t]) =>
      h("button", { class: "btn small " + (k === mode ? "" : "alt"), "aria-pressed": String(k === mode), onclick: () => { mode = k; notice(msg, ""); show(); } }, t))));
  }
  const entrants = regs.filter((r) => r.status === "accepted" && CRITERIA[r.track] && (!track || r.track === track));

  function filterBar(list, redraw) {
    const pick = (key, map, label) => {
      const s = h("select", { "aria-label": label, onchange: () => { filters[key] = s.value; redraw(); } });
      options(s, map, label); s.value = filters[key];
      if (s.selectedIndex < 0) { s.value = ""; filters[key] = ""; }
      return s;
    };
    return h("div", { class: "filters " + (track ? "two" : "three") }, !track && pick("track", Object.fromEntries(Object.keys(CRITERIA).map((t) => [t, TRACKS[t]])), "كل المسارات"),
      pick("category", CATEGORIES, "كل الفئات"), pick("district", [...new Set(list.map((r) => r.district))].sort(), "كل الأقضية"));
  }
  const match = (r) => Object.entries({ ...filters, track: track || filters.track }).every(([k, v]) => !v || r[k] === v);
  const refresh = () => h("button", { class: "btn alt small", onclick: (e) => busy(e.target, load) }, "تحديث");
  function openDialog(r, ...parts) {
    $("#dlgTitle").replaceChildren(team(r), " ", codeEl(r.code));
    body.replaceChildren(h("div", { id: "dlgMsg", class: "notice", role: "alert", hidden: true }), ...parts.flat().filter(Boolean));
    if (!dlg.open) dlg.showModal();
    dlg.scrollTop = 0;
  }

  // ---------- الحكم ----------
  function judge() {
    const stage = state.stage, mine = new Map(scores.filter((s) => s.stage === stage && s.by === me.uid).map((s) => [s.code, s]));
    if (stage === "closed") return root.replaceChildren(h("div", { class: "notice warn" }, "التحكيم مغلق حاليًا. يفتحه رئيس المحور أو مدير النظام."), h("div", { class: "tools" }, refresh()));
    const list = entrants.filter((r) => stage !== "final" || state.finalists.includes(r.code));
    const tbody = h("tbody"), count = h("span", { class: "count", role: "status" });
    root.replaceChildren(h("h2", {}, STAGES[stage]),
      h("p", { class: "hint" }, (seesResults(me) ? "أكمل بطاقاتك قبل الاطلاع على النتائج حتى يبقى تقييمك مستقلًا. إذا" : "قيّم وحدك، ولا تظهر لك درجات الحكام الآخرين. إذا") + " أشرفت على المشروع أو لك صلة بالفريق فلا تقيّمه وأبلغ رئيس المحور."),
      filterBar(list, rows), h("div", { class: "tools" }, count, refresh()),
      h("div", { class: "scroll" }, h("table", {}, h("thead", {}, h("tr", {}, ["الفريق أو المشارك", "درجتك", "المسار والفئة", "القضاء"].map((t) => h("th", { scope: "col" }, t)))), tbody)));
    rows();
    function rows() {
      const shown = list.filter(match);
      count.textContent = `قيّمت ${arDigits(shown.filter((r) => mine.has(r.code)).length)} من ${arDigits(shown.length)}`;
      tbody.replaceChildren(...shown.map((r) => h("tr", {},
        h("td", {}, h("strong", {}, team(r)), r.projectTitle && h("div", {}, r.projectTitle), h("div", { class: "opt" }, codeEl(r.code))),
        h("td", {}, mine.has(r.code) && h("strong", { class: "mark" }, num(mine.get(r.code).total)),
          h("button", { class: "btn small " + (mine.has(r.code) ? "alt" : ""), onclick: () => card(r, mine.get(r.code)) }, mine.has(r.code) ? "تعديل" : "قيّم")),
        h("td", {}, trackTag(r.track), h("div", {}, CATEGORIES[r.category])), h("td", {}, r.district))));
      if (!shown.length) tbody.append(h("tr", {}, h("td", { colSpan: 4 }, "لا توجد فرق مقبولة بهذه المواصفات.")));
    }
  }

  function card(r, old) {
    const rules = CRITERIA[r.track], fields = {}, total = h("output", { class: "total" });
    const read = () => Object.fromEntries(Object.keys(rules).map((k) => [k, fields[k].read()]));
    const sync = () => { const m = Object.values(read()).filter((v) => v !== null && !Number.isNaN(v)); total.textContent = `المجموع ${num(m.reduce((a, b) => a + b, 0))} من ١٠٠`; };
    const note = h("textarea", { id: "jNote", maxLength: 1000, value: old?.note || "" }), save = h("button", { class: "btn" }, "احفظ الدرجات");
    const rowsEl = Object.entries(rules).map(([k, [label, hint, max, cases]]) => {
      if (cases) { // حالات اختبار بالنجاح أو الإخفاق فقط
        const boxes = Array.from({ length: cases }, (_, i) => h("input", { type: "checkbox", checked: old ? i < old.marks[k] / (max / cases) : false, onchange: sync }));
        fields[k] = { read: () => boxes.filter((b) => b.checked).length * (max / cases), el: boxes[0] };
        return h("fieldset", { class: "crit" }, h("legend", {}, label, h("span", { class: "opt" }, ` من ${arDigits(max)}`)), h("p", { class: "hint" }, hint),
          h("div", { class: "cases" }, boxes.map((b, i) => h("label", { class: "check" }, b, `نجحت الحالة ${arDigits(i + 1)}`))));
      }
      const input = h("input", { id: "j-" + k, inputMode: "decimal", autocomplete: "off", value: old ? String(old.marks[k]) : "", "aria-describedby": "jh-" + k, oninput: () => { input.removeAttribute("aria-invalid"); sync(); } });
      fields[k] = { el: input, max, label, read: () => { const v = latinDigits(input.value).trim().replace(/[٫,،]/, "."); return v === "" ? null : Number(v); } };
      return h("div", { class: "crit" }, h("label", { htmlFor: input.id }, label, h("span", { class: "opt" }, ` من ${arDigits(max)}`)), input, h("p", { class: "hint", id: "jh-" + k }, hint));
    });
    openDialog(r, h("p", {}, `${TRACKS[r.track]}، ${CATEGORIES[r.category]}، ${r.district}`), r.projectTitle && h("p", {}, h("strong", {}, r.projectTitle), r.summary.idea && `: ${r.summary.idea}`),
      h("form", { class: "marks", onsubmit: (e) => { e.preventDefault(); busy(save, submit); } }, rowsEl,
        h("div", { class: "field" }, h("label", { htmlFor: "jNote" }, "أهم ملاحظة لتطوير المشروع ", h("span", { class: "opt" }, "(اختياري)")), note),
        h("div", { class: "sum" }, total, save)));
    sync();
    async function submit() {
      const marks = read(), bad = Object.keys(marks).filter((k) => marks[k] === null || Number.isNaN(marks[k]) || marks[k] < 0 || marks[k] > rules[k][2] || marks[k] * 2 % 1);
      if (bad.length) {
        bad.forEach((k) => fields[k].el.setAttribute("aria-invalid", "true"));
        fields[bad[0]].el.focus();
        return notice($("#dlgMsg"), `راجع الدرجات: ${bad.map((k) => `${rules[k][0]} (من ٠ إلى ${arDigits(rules[k][2])})`).join("، ")}. تُقبل الأعداد الصحيحة وأنصافها.`);
      }
      await setDoc(doc(db, "scores", `${state.stage}_${r.code}_${me.uid}`), { stage: state.stage, code: r.code, track: r.track, by: me.uid, byName: me.name, marks, total: sum(marks), note: note.value.trim(), at: serverTimestamp() });
      await load();
      dlg.close();
      notice(msg, `حُفظت درجة ${team(r)}: ${num(sum(marks))} من ١٠٠.`, "info");
    }
  }

  // ---------- النتائج ----------
  function results() {
    view ||= state.stage === "final" ? "final" : "district";
    const box = h("div"), runs = me.roles.some((x) => ["admin", "head"].includes(x));
    const pickView = h("select", { "aria-label": "المرحلة", onchange: () => { view = pickView.value; draw(); } });
    options(pickView, { district: STAGES.district, final: STAGES.final }); pickView.value = view;
    const title = h("h2", { class: "print-title" });
    const label = (x) => (x.mark === null ? (x.cards.length ? "بانتظار حكم ثانٍ" : "لم يُقيَّم") : x.leads ? (view === "final" ? "الأول" : "متأهل") : view === "district" && x.mark < PASS_MARK ? "دون حد التأهل" : "");
    root.replaceChildren(runs && !track ? control() : h("p", {}, "التحكيم الآن: ", h("strong", {}, STAGES[state.stage]), runs && ". تُفتح المراحل وتُغلق من تبويب «التحكيم»، وتشمل المسارات الثلاثة."),
      h("div", { class: "stage-pick" }, h("strong", {}, "عرض النتائج"), pickView), filterBar(entrants, draw),
      h("div", { class: "tools" }, h("span", { class: "count" }, `نتائج أولية. حد التأهل ${arDigits(PASS_MARK)} درجة، وتلزم بطاقتا حكمين.`), refresh(),
        h("button", { class: "btn alt small", onclick: () => print() }, "طباعة النتائج"), h("button", { class: "btn alt small", onclick: csv }, "تصدير إلى Excel")), title, box);
    draw();
    function groups() { return standings(regs.filter(match), scores, view, state.finalists); }
    function draw() {
      title.textContent = `مبدع الأنبار، محور البرمجة والروبوت، ${track ? TRACKS[track] + "، " : ""}نتائج ${STAGES[view]}`;
      const list = groups();
      box.replaceChildren(...list.map((g) => h("section", { class: "group" },
        h("h3", {}, trackTag(g.track), " ", [CATEGORIES[g.category], g.district].filter(Boolean).join("، ")),
        g.pending > 0 && g.pending < g.rows.length && h("p", { class: "hint" }, `الترتيب غير نهائي: بقي ${arDigits(g.pending)} بلا نتيجة.`),
        g.tie && h("p", { class: "flag" }, view === "final" ? "تعادل في الصدارة، وتحسمه اللجنة." : "تعادل في الصدارة، فيتأهل المتعادلون معًا ما لم تحسمه اللجنة."),
        h("div", { class: "scroll" }, h("table", {}, h("thead", {}, h("tr", {}, ["الترتيب", "الفريق أو المشارك", "القضاء", "بطاقات الحكام", "النتيجة", ""].map((t) => h("th", { scope: "col" }, t)))),
          h("tbody", {}, g.rows.map((x) => h("tr", {}, h("td", { class: "num" }, x.rank ? arDigits(x.rank) : "–"),
            h("td", {}, h("button", { class: "link", onclick: () => cards(x) }, team(x.reg)), x.reg.projectTitle && h("div", {}, x.reg.projectTitle)), h("td", {}, x.reg.district),
            h("td", {}, x.cards.map((c) => num(c.total)).join("، ") || "–"), h("td", {}, h("strong", {}, x.mark === null ? "–" : num(x.mark))),
            h("td", {}, label(x) && h("span", { class: "pill " + (x.leads ? "accepted" : "") }, label(x)))))))))));
      if (!list.length) box.append(h("p", {}, view === "final" && !state.finalists.length ? "لم يبدأ النهائي بعد." : "لا توجد فرق مقبولة بهذه المواصفات. تدخل الفرق إلى التحكيم بعد اعتماد قبولها."));
    }
    function cards(x) {
      const rules = CRITERIA[x.reg.track];
      openDialog(x.reg, h("p", {}, `${TRACKS[x.reg.track]}، ${CATEGORIES[x.reg.category]}، ${x.reg.district}`),
        !x.cards.length && h("p", {}, "لم تصل أي بطاقة بعد."),
        x.cards.length > 0 && h("div", { class: "scroll" }, h("table", {}, h("thead", {}, h("tr", {}, h("th", {}, "المعيار"), x.cards.map((c) => h("th", {}, c.byName)))),
          h("tbody", {}, Object.entries(rules).map(([k, [t, , max]]) => h("tr", {}, h("td", {}, `${t} (${arDigits(max)})`), x.cards.map((c) => h("td", {}, num(c.marks[k]))))),
            h("tr", {}, h("td", {}, h("strong", {}, "المجموع")), x.cards.map((c) => h("td", {}, h("strong", {}, num(c.total))))),
            x.cards.some((c) => c.note) && h("tr", {}, h("td", {}, "الملاحظة"), x.cards.map((c) => h("td", {}, c.note))),
            me.role === "admin" && h("tr", {}, h("td", {}, "إلغاء البطاقة"), x.cards.map((c) => h("td", {}, h("button", { class: "btn danger small", onclick: (e) => {
              if (confirm(`إلغاء بطاقة ${c.byName} لفريق ${team(x.reg)} نهائيًا؟`)) busy(e.target, async () => { await deleteDoc(doc(db, "scores", c.id)); dlg.close(); await load(); notice(msg, "أُلغيت البطاقة.", "info"); });
            } }, "إلغاء"))))))),
        x.mark !== null && h("p", {}, h("strong", {}, `النتيجة ${num(x.mark)}`), x.cards.length === 2 ? "، وهي متوسط الحكمين." : "، وهي الدرجة الوسطى."));
    }
    function csv() {
      const head = ["المرحلة", "المسار", "الفئة", "القضاء", "الترتيب", "رقم الطلب", "الفريق أو المشارك", "عنوان المشروع", "عدد الحكام", "درجات الحكام", "النتيجة", "الحالة"];
      downloadCsv(`results-${view}.csv`, [head.map(csvCell).join(","), ...groups().flatMap((g) => g.rows.map((x) => [STAGES[view], TRACKS[g.track], CATEGORIES[g.category], x.reg.district, x.rank ?? "", x.reg.code, team(x.reg),
        x.reg.projectTitle, x.cards.length, x.cards.map((c) => c.total).join("، "), x.mark ?? "", label(x)].map(csvCell).join(",")))]);
    }
  }

  function control() {
    const set = async (next, text) => { await setDoc(doc(db, "settings", "judging"), next); if (next.stage !== "closed") view = next.stage; await load(); notice(msg, text, "info"); };
    const btn = (text, work, cls = "") => h("button", { class: "btn small " + cls, onclick: (e) => busy(e.target, work) }, text);
    const box = h("div", { class: "control" });
    const main = () => box.replaceChildren(h("p", {}, "التحكيم الآن: ", h("strong", {}, STAGES[state.stage])), h("div", { class: "row" },
      state.stage !== "district" && btn("افتح تصفيات الأقضية", () => set({ ...state, stage: "district" }, "فُتحت التصفيات، ويستطيع الحكام إدخال الدرجات."), state.stage === "final" ? "alt" : ""),
      state.stage !== "final" && h("button", { class: "btn small alt", onclick: choose }, "جهّز النهائي"),
      state.stage !== "closed" && btn("أغلق التحكيم", () => set({ ...state, stage: "closed" }, "أُغلق التحكيم، ولا يمكن تغيير الدرجات."), "danger")));
    function choose() {
      const auto = qualifiers(regs, scores), byCode = new Map(entrants.map((r) => [r.code, r]));
      const list = [...new Set([...auto, ...state.finalists])].filter((c) => byCode.has(c)).map((c) => byCode.get(c));
      const pending = standings(regs, scores, "district").reduce((n, g) => n + g.pending, 0);
      const boxes = list.map((r) => h("input", { type: "checkbox", checked: auto.includes(r.code), value: r.code }));
      box.replaceChildren(h("h3", {}, "المتأهلون إلى النهائي"),
        pending > 0 && h("p", { class: "flag" }, `تنبيه: ${arDigits(pending)} من الفرق المقبولة بلا نتيجة في التصفيات.`),
        list.length ? h("div", { class: "cases" }, list.map((r, i) => h("label", { class: "check" }, boxes[i], `${team(r)}، ${TRACKS[r.track]}، ${CATEGORIES[r.category]}، ${r.district}`)))
          : h("p", {}, "لا يوجد متأهلون بعد. يتأهل أعلى فريق في كل فئة بالقضاء إذا بلغ حد التأهل بتقييم حكمين."),
        h("div", { class: "row" }, list.length > 0 && btn("افتح النهائي", async () => {
          const finalists = boxes.filter((b) => b.checked).map((b) => b.value);
          if (!finalists.length) return notice(msg, "اختر فريقًا واحدًا على الأقل.");
          await set({ stage: "final", finalists }, "فُتح النهائي بدرجات جديدة تبدأ من الصفر.");
        }), h("button", { class: "btn small alt", onclick: main }, "رجوع")));
    }
    main();
    return box;
  }
  try { await load(); } catch (err) { root.replaceChildren(); notice(msg, explain(err)); }
}
