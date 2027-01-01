import { doc, getDoc, writeBatch, serverTimestamp } from "../vendor/firebase-firestore-lite.js";
import { db, configured } from "./firebase.js";
import { TRACKS, STATUS, STAGES } from "./config.js";
import { h, $, notice, explain, NOT_CONFIGURED, normalizeCode, fmtDate, fmtDay, fmtTime } from "./ui.js";
import { prepareFile } from "./files.js";
import { card } from "./card.js";

const msg = $("#msg"), view = $("#view");
const TEXT = {
  submitted: "وصل الطلب، وهو بانتظار تدقيق منسق القضاء.",
  incomplete: "الطلب يحتاج إلى استكمال. اقرأ المطلوب أدناه ثم أرسله من هنا.",
  verified: "اكتمل تدقيق الطلب في القضاء، وهو لدى لجنة المحور.",
  nominated: "رفعت اللجنة الطلب إلى قسم شؤون الإبداع والابتكار للاعتماد.",
  accepted: "قُبل الطلب ضمن القوائم المعتمدة. ستبلّغك جهة التسجيل بالمواعيد.",
  rejected: "لم يُقبل الطلب.",
};

function stages(status) {
  const names = [["استلام الطلب", "وصلت الاستمارة"], ["تدقيق القضاء", "يراجعها منسق القضاء"], ["لجنة المحور", "تراجع القوائم"], ["اعتماد القسم", "القرار النهائي"]];
  const at = { submitted: 1, incomplete: 1, verified: 2, nominated: 3, accepted: 4 }[status];
  return h("ol", { class: "stages" }, names.map(([n, d], i) =>
    h("li", { class: i < at ? "done" : i === at ? "now" + (status === "incomplete" ? " wait" : "") : "", "aria-current": i === at ? "step" : null }, h("strong", {}, n),
      h("span", {}, i < at ? "اكتملت" : i === at ? (status === "incomplete" ? "بانتظار استكمالك" : "جارية الآن") : d))));
}

function correctionForm(code, round) {
  const text = h("textarea", { id: "ctext", maxLength: 1000 });
  const files = h("input", { id: "cfiles", type: "file", multiple: true, accept: "image/*,application/pdf" });
  const button = h("button", { class: "btn" }, "أرسل الاستكمال");
  return h("form", { class: "grid", onsubmit: async (e) => {
    e.preventDefault();
    if (!text.value.trim() && !files.files.length) return notice(msg, "اكتب التصحيح أو أرفق ملفًا.");
    if (files.files.length > 5) return notice(msg, "يمكن إرفاق خمسة ملفات كحد أقصى.");
    button.disabled = true;
    notice(msg, "يجري الإرسال…", "info");
    try {
      const batch = writeBatch(db), at = serverTimestamp();
      for (const [i, f] of [...files.files].entries())
        batch.set(doc(db, "registrations", code, "files", `r${round}_${i}`), await prepareFile(f));
      batch.update(doc(db, "registrations", code), { correctedAt: at, correctionText: text.value.trim() });
      batch.update(doc(db, "tracking", code), { correctedAt: at });
      await batch.commit();
      await show(code);
      notice(msg, "وصل الاستكمال، وسيراجعه المنسق.", "info");
    } catch (err) {
      button.disabled = false;
      notice(msg, err?.code || err instanceof TypeError ? explain(err) : err.message);
    }
  } },
    h("div", { class: "field full" }, h("label", { htmlFor: "ctext" }, "التصحيح أو التوضيح"), text),
    h("div", { class: "field full" }, h("label", { htmlFor: "cfiles" }, "المرفقات المطلوبة"), files,
      h("p", { class: "hint" }, "إلى خمسة ملفات، صور أو PDF. يُرسل الاستكمال مرة واحدة، فتأكد من شموله كل المطلوب.")),
    h("div", { class: "full" }, button));
}

async function show(code) {
  view.replaceChildren();
  notice(msg, "");
  const snap = await getDoc(doc(db, "tracking", code));
  if (!snap.exists()) return notice(msg, "لا يوجد طلب بهذا الرقم. تأكد من كتابته كما ظهر لك.");
  const t = snap.data();
  history.replaceState(null, "", "#" + code);
  // الموعد إضافة للصفحة، فلا يمنع تعذّره عرض الحالة
  const dates = t.status !== "accepted" ? [] : (await Promise.all(["final", "district"].map((s) => getDoc(doc(db, "schedule", `${s}_${code}`)).then((d) => d.data()).catch(() => null)))).filter(Boolean);
  view.append(...[
    card(code, [["المسار", TRACKS[t.track]], ["الحالة", STATUS[t.status]], ["آخر تحديث", fmtDate(t.updatedAt)]], t.track),
    t.status !== "rejected" && stages(t.status),
    h("p", { class: "verdict " + t.status }, t.status === "incomplete" && t.correctedAt ? `أرسلت الاستكمال في ${fmtDate(t.correctedAt)}، وهو بانتظار مراجعة المنسق.` : TEXT[t.status]),
    dates.length > 0 && h("div", { class: "dates" }, dates.map((d) => h("div", {}, h("h2", {}, `موعدكم في ${STAGES[d.stage]}`), h("p", {}, h("strong", {}, `${fmtDay(d.day)}، الساعة ${fmtTime(d.time)}`)), h("p", {}, `المكان: ${d.place}`)))),
    t.note && h("div", { class: "notice " + (t.status === "incomplete" ? "warn" : "info") }, t.note),
    t.status === "incomplete" && !t.correctedAt && correctionForm(code, t.round),
    t.status === "accepted" && h("p", { class: "hint" }, "احضر معك هذه البطاقة مطبوعة أو على الهاتف، فرمزها يُمسح لتسجيل حضور الفريق."),
    h("div", { class: "actions" }, h("button", { class: "btn alt", onclick: () => print() }, "اطبع البطاقة")),
  ].filter(Boolean));
}

async function submit(e) {
  e?.preventDefault();
  if (!configured) return notice(msg, NOT_CONFIGURED);
  const code = normalizeCode($("#code").value);
  if (!code) { view.replaceChildren(); return notice(msg, "اكتب الرقم كاملًا، وصيغته RB ثم عشرة رموز."); }
  $("#code").value = code;
  try { await show(code); } catch (err) { notice(msg, explain(err)); }
}
$("#find").addEventListener("submit", submit);
function fromHash() { if (location.hash.length > 1) { $("#code").value = decodeURIComponent(location.hash.slice(1)); submit(); } }
addEventListener("hashchange", fromHash);
fromHash();
