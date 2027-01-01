// تبويب الاعتراضات: تسجيل الواقعة ووقتها، ثم قرار اللجنة وسببه
import { doc, getDocs, setDoc, updateDoc, deleteDoc, collection, query, where, serverTimestamp, Timestamp } from "../vendor/firebase-firestore-lite.js";
import { db } from "./firebase.js";
import { STAGES } from "./config.js";
import { h, $, options, notice, explain, arDigits, fmtDate } from "./ui.js";
import { codeEl, trackTag } from "./card.js";

const limitOf = (track) => (track === "sumo" ? 5 : 30); // بالدقائق، من إعلان النتيجة
const RESULT = { open: "بانتظار القرار", accepted: "قُبل الاعتراض", rejected: "رُفض الاعتراض" };
const PILL = { open: "incomplete", accepted: "accepted", rejected: "rejected" };
const team = (r) => r.teamName || r.members[0].name;
export async function getObjections({ me, seesAll }) {
  const snap = await getDocs(seesAll ? collection(db, "objections") : query(collection(db, "objections"), where("district", "==", me.district)));
  return snap.docs.map((d) => ({ id: d.id, ...d.data() }));
}

export async function renderObjections({ me, regs, seesAll, content, msg, dlg, body, busy }) {
  const root = h("div", {}, "يجري التحميل…");
  content.append(root);
  const byCode = new Map(regs.map((r) => [r.code, r])), decides = me.roles.some((x) => ["admin", "head", "committee"].includes(x));
  const minutes = (x) => Math.floor((x.filedAt.toMillis() - x.announcedAt.toMillis()) / 6e4), late = (x) => minutes(x) > limitOf(byCode.get(x.code)?.track);
  const accepted = regs.filter((r) => r.status === "accepted").sort((a, b) => team(a).localeCompare(team(b), "ar"));
  let list = [];
  async function load() { list = (await getObjections({ me, seesAll })).sort((a, b) => (b.status === "open") - (a.status === "open") || b.at.toMillis() - a.at.toMillis()); show(); }
  function show() {
    const open = list.filter((x) => x.status === "open").length;
    root.replaceChildren(h("div", { class: "tools" }, h("span", { class: "count", role: "status" }, open ? `${arDigits(open)} بانتظار القرار.` : "لا اعتراضات بانتظار القرار."),
        h("button", { class: "btn alt small", onclick: (e) => busy(e.target, load) }, "تحديث"), list.length > 0 && h("button", { class: "btn alt small", onclick: () => print() }, "طباعة السجل") || "", h("button", { class: "btn small", disabled: !accepted.length, onclick: () => file() }, "سجّل اعتراضًا")),
      h("h2", { class: "print-title" }, "مبدع الأنبار، سجل الاعتراضات"),
      h("p", { class: "hint" }, "مهلة الاعتراض ٥ دقائق من إعلان نتيجة النزال في السومو، و٣٠ دقيقة من إعلان النتائج الأولية في باقي المسارات."),
      ...list.map((x) => { const r = byCode.get(x.code); return h("article", { class: "case" }, h("div", { class: "case-head" }, h("h3", {}, r ? team(r) : x.code), h("span", { class: "pill " + PILL[x.status] }, RESULT[x.status]), late(x) && h("span", { class: "pill rejected" }, "خارج المهلة")),
        h("p", { class: "opt" }, r && trackTag(r.track), ` ${STAGES[x.stage]}، ${x.district}. قُدّم في ${fmtDate(x.filedAt)}، بعد ${arDigits(minutes(x))} دقيقة من إعلان النتيجة. سجّله ${x.byName}.`),
        h("p", {}, h("strong", {}, "الواقعة: "), x.incident), x.rule && h("p", {}, h("strong", {}, "القاعدة محل الاعتراض: "), x.rule),
        x.status !== "open" && h("p", {}, h("strong", {}, "القرار وسببه: "), x.decision, h("span", { class: "opt" }, ` ${x.decidedByName}، ${fmtDate(x.decidedAt)}`)),
        h("div", { class: "actions" }, decides && h("button", { class: "btn small" + (x.status === "open" ? "" : " alt"), onclick: () => decide(x, r) }, x.status === "open" ? "سجّل القرار" : "عدّل القرار"),
          me.role === "admin" && h("button", { class: "btn danger small", onclick: (e) => confirm("حذف هذا الاعتراض نهائيًا؟") && busy(e.target, async () => { await deleteDoc(doc(db, "objections", x.id)); await load(); notice(msg, "حُذف الاعتراض.", "info"); }) }, "حذف"))); }),
      !list.length ? h("p", {}, "لم يُسجَّل أي اعتراض.") : "");
  }
  const dialog = (title, ...parts) => { $("#dlgTitle").replaceChildren(...[title].flat()); body.replaceChildren(h("div", { id: "dlgMsg", class: "notice", role: "alert", hidden: true }), ...parts); dlg.showModal(); };
  const local = (d) => new Date(d.getTime() + 3 * 36e5).toISOString().slice(0, 16), parse = (v) => (v ? Timestamp.fromDate(new Date(v + ":00+03:00")) : null);
  function file() {
    const who = h("select", { id: "oTeam", onchange: () => hint() }), stage = h("select", { id: "oStage" }), told = h("input", { id: "oTold", type: "datetime-local" }), when = h("input", { id: "oWhen", type: "datetime-local", value: local(new Date()), onchange: () => hint() });
    told.addEventListener("change", () => hint());
    options(who, Object.fromEntries(accepted.map((r) => [r.code, `${team(r)}، ${r.district}`])), "اختر الفريق"); options(stage, { district: STAGES.district, final: STAGES.final });
    const incident = h("textarea", { id: "oText", maxLength: 1000 }), rule = h("input", { id: "oRule", maxLength: 300 }), info = h("p", { class: "hint full", role: "status" }), save = h("button", { class: "btn" }, "سجّل الاعتراض");
    function hint() { const r = byCode.get(who.value), a = parse(told.value), b = parse(when.value); if (!r || !a || !b) return void (info.textContent = ""); const m = Math.floor((b.toMillis() - a.toMillis()) / 6e4), l = limitOf(r.track); info.textContent = m < 0 ? "وقت التقديم يسبق إعلان النتيجة." : m > l ? `قُدّم بعد ${arDigits(m)} دقيقة، والمهلة ${arDigits(l)}. يُسجَّل ويظهر أنه خارج المهلة.` : `ضمن المهلة (${arDigits(l)} دقيقة).`; }
    dialog("تسجيل اعتراض", h("form", { class: "grid", onsubmit: (e) => { e.preventDefault(); const r = byCode.get(who.value), a = parse(told.value), b = parse(when.value);
      if (!r || !a || !b) return notice($("#dlgMsg"), "اختر الفريق واكتب الوقتين."); if (b.toMillis() < a.toMillis()) return notice($("#dlgMsg"), "وقت التقديم يسبق إعلان النتيجة."); if (incident.value.trim().length < 5) return notice($("#dlgMsg"), "اكتب الواقعة.");
      busy(save, async () => { await setDoc(doc(collection(db, "objections")), { stage: stage.value, code: r.code, district: r.district, announcedAt: a, filedAt: b, incident: incident.value.trim(), rule: rule.value.trim(), status: "open", decision: "", by: me.uid, byName: me.name, at: serverTimestamp() }); await load(); dlg.close(); notice(msg, "سُجل الاعتراض، وهو بانتظار قرار اللجنة.", "info"); }); } },
      [["oTeam", "الفريق", who], ["oStage", "المرحلة", stage], ["oTold", "وقت إعلان النتيجة", told], ["oWhen", "وقت تقديم الاعتراض", when]].map(([id, t, c]) => h("div", { class: "field" }, h("label", { htmlFor: id }, t), c)), info,
      h("div", { class: "field full" }, h("label", { htmlFor: "oText" }, "الواقعة"), incident), h("div", { class: "field full" }, h("label", { htmlFor: "oRule" }, "القاعدة محل الاعتراض ", h("span", { class: "opt" }, "(اختياري)")), rule), h("div", { class: "actions full" }, save)));
  }
  function decide(x, r) {
    const text = h("textarea", { id: "oDec", maxLength: 1000, value: x.decision });
    const send = (status) => (e) => { if (text.value.trim().length < 3) return notice($("#dlgMsg"), "اكتب القرار وسببه."); busy(e.target, async () => { await updateDoc(doc(db, "objections", x.id), { status, decision: text.value.trim(), decidedBy: me.uid, decidedByName: me.name, decidedAt: serverTimestamp() }); await load(); dlg.close(); notice(msg, "حُفظ القرار.", "info"); }); };
    dialog(["اعتراض ", r ? team(r) : codeEl(x.code)], h("p", {}, x.incident), h("p", { class: "hint" }, "تنظر في الاعتراض لجنة مستقلة عن حكام النزال. القرار لا يغيّر النتيجة تلقائيًا، فعدّلها من جدول السومو أو التحكيم إذا قُبل الاعتراض."),
      h("div", { class: "field" }, h("label", { htmlFor: "oDec" }, "القرار وسببه"), text), h("div", { class: "actions" }, h("button", { class: "btn", onclick: send("accepted") }, "قبول الاعتراض"), h("button", { class: "btn danger", onclick: send("rejected") }, "رفض الاعتراض")));
  }
  try { await load(); } catch (err) { root.replaceChildren(); notice(msg, explain(err)); }
}
