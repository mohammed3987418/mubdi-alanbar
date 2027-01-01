// تبويب نزالات السومو: قرعة وجدول وتسجيل نتائج
import { doc, getDocs, setDoc, updateDoc, deleteField, collection, query, where, serverTimestamp } from "../vendor/firebase-firestore-lite.js";
import { db } from "./firebase.js";
import { CATEGORIES, STAGES } from "./config.js";
import { h, $, options, notice, explain, arDigits, fmtDate } from "./ui.js";
import { draw, rounds, podium, after, roundName, bracketId } from "./bracket.js";
import { codeEl } from "./card.js";

const SCORES = { "2-0": "٢–٠", "2-1": "٢–١", wo: "انسحاب أو استبعاد" };
let chosen = "";

export async function renderSumo({ me, regs, seesAll, content, msg, dlg, body, busy }) {
  const root = h("div", {}, "يجري التحميل…");
  content.append(root);
  const sumo = regs.filter((r) => r.track === "sumo" && r.status === "accepted");
  const runs = (district) => me.roles.some((x) => ["admin", "head"].includes(x)) || (me.roles.includes("coordinator") && !!district && district === me.district);
  let brackets, arrived;

  async function load() {
    const mine = (name) => getDocs(seesAll ? collection(db, name) : query(collection(db, name), where("district", "==", me.district)));
    const [b, a] = await Promise.all([mine("brackets"), mine("attendance")]);
    brackets = new Map(b.docs.map((d) => [d.id, d.data()]));
    arrived = new Set(a.docs.map((d) => d.id));
    show();
  }
  function contests() {
    const list = new Map();
    const add = (stage, category, district) => { const id = bracketId(stage, category, district); if (!list.has(id)) list.set(id, { id, stage, category, district }); };
    for (const r of [...sumo].sort((a, b) => a.district.localeCompare(b.district, "ar"))) add("district", r.category, r.district);
    for (const b of brackets.values()) add(b.stage, b.category, b.district);
    if (seesAll) for (const c of Object.keys(CATEGORIES)) if (sumo.some((r) => r.category === c)) add("final", c, "");
    return [...list.values()].map((c) => ({ ...c, teams: teamsOf(c), label: [c.stage === "final" ? STAGES.final : c.district, CATEGORIES[c.category]].join("، ") }));
  }
  // النهائي لأبطال الأقضية، والتصفيات للفرق المقبولة في القضاء
  function teamsOf(c) {
    if (c.stage === "district") return sumo.filter((r) => r.category === c.category && r.district === c.district);
    const champs = [...brackets.values()].filter((b) => b.stage === "district" && b.category === c.category).map((b) => podium(b.order, b.results).champion);
    return sumo.filter((r) => champs.includes(r.code));
  }

  function show() {
    const list = contests();
    if (!list.length) return root.replaceChildren(h("p", {}, "لا توجد فرق سومو مقبولة بعد. يظهر الفريق هنا بعد اعتماد قبوله."));
    if (!list.some((c) => c.id === chosen)) chosen = list[0].id;
    const c = list.find((x) => x.id === chosen), b = brackets.get(c.id);
    const pick = h("select", { id: "contest", onchange: () => { chosen = pick.value; notice(msg, ""); show(); } });
    options(pick, Object.fromEntries(list.map((x) => {
      const bx = brackets.get(x.id), champ = bx && podium(bx.order, bx.results).champion;
      return [x.id, `${x.label} (${champ ? "البطل: " + bx.names[champ] : bx ? "جارية" : "قبل القرعة"})`];
    })));
    pick.value = c.id;
    root.replaceChildren(
      h("div", { class: "pickbar" }, h("div", { class: "field" }, h("label", { htmlFor: "contest" }, "المنافسة"), pick),
        h("button", { class: "btn alt small", onclick: (e) => busy(e.target, load) }, "تحديث"),
        b && h("button", { class: "btn alt small", onclick: () => print() }, "طباعة الجدول")),
      h("h2", { class: "print-title" }, `مبدع الأنبار، بطولة السومو، ${c.label}`),
      ...(b ? table(c, b) : prepare(c)));
  }

  // ---------- القرعة ----------
  function prepare(c) {
    if (!runs(c.district)) return [h("p", {}, "لم تُجرَ القرعة بعد.")];
    if (!c.teams.length) return [h("p", {}, c.stage === "final" ? "لم يتحدد بطل أي قضاء بعد. ينتقل الأبطال إلى هنا بعد حسم نزالاتهم." : "لا توجد فرق مقبولة في هذه الفئة.")];
    const boxes = c.teams.map((r) => h("input", { type: "checkbox", value: r.code, checked: true, onchange: () => sync() }));
    const go = h("button", { class: "btn", onclick: (e) => busy(e.target, start) }, "أجرِ القرعة"), count = h("p", { role: "status" });
    const sync = () => { const n = boxes.filter((x) => x.checked).length; count.textContent = n === 1 ? "فريق واحد فقط: يتأهل بعد الفحص دون لقب محلي." : `${arDigits(n)} فرق في القرعة، و${arDigits(Math.max(n - 1, 0))} نزالات.`; go.disabled = !n; };
    sync();
    async function start() {
      const teams = c.teams.filter((r) => boxes.some((x) => x.checked && x.value === r.code));
      await setDoc(doc(db, "brackets", c.id), { stage: c.stage, category: c.category, district: c.district, order: draw(teams.map((r) => r.code)),
        names: Object.fromEntries(teams.map((r) => [r.code, r.teamName + (c.stage === "final" ? `، ${r.district}` : "")])), results: {}, by: me.uid, at: serverTimestamp() });
      await load();
      $(".bracket", root)?.classList.add("fresh");
      notice(msg, "أُجريت القرعة وحُفظ الجدول.", "info");
    }
    return [h("div", { class: "control" }, h("h3", {}, "الفرق التي اجتازت الفحص الفني"),
      h("p", {}, "ألغِ تأشير كل فريق لم يحضر أو لم يجتز الفحص: ٢٠ × ٢٠ سم، ووزن إلى ٢٠٠٠ غرام."),
      h("div", { class: "cases" }, c.teams.map((r, i) => h("label", { class: "check" }, boxes[i], h("span", {}, r.teamName, c.stage === "final" && `، ${r.district}`,
        h("span", { class: "opt" }, arrived.has(`${c.stage}_${r.code}`) ? " حضر" : " لم يُسجَّل حضوره"))))), count, h("div", { class: "row" }, go))];
  }

  // ---------- الجدول ----------
  function table(c, b) {
    const all = rounds(b.order, b.results), name = (code) => b.names[code] || code, { champion } = podium(b.order, b.results), canRun = runs(c.district);
    const alone = b.order.filter(Boolean).length === 1, missing = c.teams.filter((r) => !b.order.includes(r.code));
    const side = (m, code, i) => h("div", { class: "side" + (m.winner && m.winner === code ? " won" : m.winner && code ? " lost" : "") },
      h("span", {}, code ? name(code) : m.bye ? "عبور مباشر" : "بانتظار الفائز"), m.res && m.res.s !== "wo" && h("b", {}, arDigits(m.res.w === i ? 2 : m.res.s[2])));
    return [
      champion && h("div", { class: "champ" }, h("span", {}, alone ? (c.stage === "final" ? "يقدّم عرضًا دون لقب" : "متأهل دون لقب محلي") : c.stage === "final" ? "بطل المحافظة" : "بطل القضاء"), h("strong", {}, name(champion))),
      missing.length > 0 && !Object.keys(b.results).length && h("div", { class: "notice warn" }, `فرق خارج هذه القرعة: ${missing.map((r) => r.teamName).join("، ")}.`),
      !alone && canRun && h("p", { class: "hint" }, "اضغط على النزال لتسجيل نتيجته. ينتقل الفائز تلقائيًا."),
      !alone && h("div", { class: "scroll" }, h("div", { class: "bracket" }, all.map((list, r) => h("div", { class: "round" }, h("h3", {}, roundName(r, all.length)),
        h("div", { class: "games" }, list.map((m, i) => {
          const ready = canRun && m.a && m.b, kids = [side(m, m.a, 0), side(m, m.b, 1), m.res?.s === "wo" && h("small", {}, SCORES.wo), m.res?.note && h("small", {}, m.res.note)];
          return h("div", { class: "slot" }, ready ? h("button", { class: "game", "aria-label": `${name(m.a)} ضد ${name(m.b)}، ${m.res ? "تعديل النتيجة" : "تسجيل النتيجة"}`, onclick: () => record(c, b, m, all.length) }, kids)
            : h("div", { class: "game" + (m.bye ? " bye" : "") }, kids));
        })))))),
      h("p", { class: "opt" }, `أُجريت القرعة أو عُدّل الجدول في ${fmtDate(b.at)}.`),
      me.roles.some((x) => ["admin", "head"].includes(x)) || canRun ? h("div", { class: "actions" }, h("button", { class: "btn danger small", onclick: (e) => {
        if (confirm(Object.keys(b.results).length ? "إعادة القرعة تمسح كل نتائج هذا الجدول. هل تريد المتابعة؟" : "إلغاء هذه القرعة والبدء من جديد؟")) { brackets.delete(c.id); show(); notice(msg, "اختر الفرق ثم أجرِ القرعة. الجدول السابق يبقى محفوظًا حتى تُجري القرعة الجديدة.", "info"); }
      } }, "إعادة القرعة")) : null,
    ].filter(Boolean);
  }

  function record(c, b, m, total) {
    const name = (i) => b.names[[m.a, m.b][i]], pick = h("select", { id: "gWin" }), note = h("input", { id: "gNote", maxLength: 200, value: m.res?.note || "" }), save = h("button", { class: "btn" }, "احفظ النتيجة");
    options(pick, Object.fromEntries([0, 1].flatMap((i) => Object.entries(SCORES).map(([s, t]) => [`${i}|${s}`, s === "wo" ? `فوز ${name(i)} بانسحاب المنافس أو استبعاده` : `فوز ${name(i)} ${t}`]))), "اختر النتيجة");
    if (m.res) pick.value = `${m.res.w}|${m.res.s}`;
    const later = after(m.key, total).filter((k) => b.results[k]);
    const write = async (res, text) => {
      const same = res && m.res && res.w === m.res.w, data = { [`results.${m.key}`]: res || deleteField(), by: me.uid, at: serverTimestamp() };
      if (!same && later.length) {
        if (!confirm(`تغيير الفائز يلغي نتائج ${arDigits(later.length)} من النزالات اللاحقة. هل تريد المتابعة؟`)) return;
        for (const k of later) data[`results.${k}`] = deleteField();
      }
      await updateDoc(doc(db, "brackets", c.id), data);
      await load();
      dlg.close();
      notice(msg, text, "info");
    };
    $("#dlgTitle").textContent = `${name(0)} ضد ${name(1)}`;
    body.replaceChildren(h("div", { id: "dlgMsg", class: "notice", role: "alert", hidden: true }),
      h("p", {}, "يفوز بالنزال أول فريق يحرز نقطتين، والجولة ٦٠ ثانية كحد أقصى. إذا تكرر التعادل فالنقطة للروبوت الأقل وزنًا، ثم القرعة."),
      h("p", {}, "الفريقان: ", codeEl(m.a), " و", codeEl(m.b)),
      h("form", { class: "grid", onsubmit: (e) => { e.preventDefault(); if (!pick.value) return notice($("#dlgMsg"), "اختر النتيجة.");
        const [w, s] = pick.value.split("|"); busy(save, () => write({ w: Number(w), s, note: note.value.trim() }, `سُجل فوز ${name(w)}.`)); } },
        h("div", { class: "field full" }, h("label", { htmlFor: "gWin" }, "النتيجة"), pick),
        h("div", { class: "field full" }, h("label", { htmlFor: "gNote" }, "ملاحظة ", h("span", { class: "opt" }, "(اختياري، مثل سبب الحسم)")), note),
        h("div", { class: "actions full" }, save, m.res && h("button", { type: "button", class: "btn danger", onclick: (e) => busy(e.target, () => write(null, "مُسحت النتيجة.")) }, "امسح النتيجة"))));
    dlg.showModal();
  }
  try { await load(); } catch (err) { root.replaceChildren(); notice(msg, explain(err)); }
}
