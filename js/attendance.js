// تبويب الحضور: مسح رمز بطاقة الفريق أو كتابة رقمه
import { doc, getDocs, setDoc, deleteDoc, collection, query, where, serverTimestamp } from "../vendor/firebase-firestore-lite.js";
import { db } from "./firebase.js";
import { CATEGORIES, TRACKS, STAGES } from "./config.js";
import { h, $, options, notice, explain, arDigits, fmtDate, normalizeCode } from "./ui.js";
import { codeEl, trackTag } from "./card.js";

let stage = "district", stop = () => {};
export const stopCamera = () => stop();
const team = (r) => r.teamName || r.members[0].name;
// البطاقة تحمل رابط المتابعة، والرقم بعد علامة #
export const codeFromQr = (text) => normalizeCode(String(text).split("#").pop());

export async function renderAttendance({ me, regs, seesAll, content, msg, dlg, body, busy }) {
  const accepted = regs.filter((r) => r.status === "accepted"), root = h("div", {}, "يجري التحميل…");
  content.append(root);
  let here = new Map(), filter = "", district = "";
  async function load() {
    const snap = await getDocs(seesAll ? collection(db, "attendance") : query(collection(db, "attendance"), where("district", "==", me.district)));
    here = new Map(snap.docs.map((d) => [d.id, d.data()]));
  }
  const at = (r) => here.get(`${stage}_${r.code}`);

  const pick = h("select", { id: "aStage", onchange: () => { stage = pick.value; rows(); } });
  options(pick, { district: STAGES.district, final: STAGES.final }); pick.value = stage;
  const place = h("select", { "aria-label": "القضاء", onchange: () => { district = place.value; rows(); } });
  options(place, [...new Set(accepted.map((r) => r.district))].sort(), "كل الأقضية");
  const only = h("select", { "aria-label": "الحضور", onchange: () => { filter = only.value; rows(); } });
  options(only, { yes: "الحاضرون", no: "لم يحضروا" }, "الكل");
  const code = h("input", { id: "aCode", dir: "ltr", autocomplete: "off", placeholder: "RB-XXXXX-XXXXX" }), video = h("video", { muted: true, playsInline: true, "aria-label": "صورة الكاميرا" });
  const cam = h("button", { type: "button", class: "btn", onclick: () => (video.srcObject ? stop() : scan()) }, "امسح رمز QR"), view = h("div", { class: "scanner", hidden: true }, video);
  const count = h("p", { class: "tally-line", role: "status" }), tbody = h("tbody");

  function find(text, scanned) {
    const c = codeFromQr(text);
    if (!c) return notice(msg, scanned ? "هذا الرمز ليس بطاقة تسجيل في مبدع الأنبار." : "اكتب الرقم كاملًا، وصيغته RB ثم عشرة رموز.");
    const r = regs.find((x) => x.code === c);
    if (!r) return notice(msg, seesAll ? `لا يوجد طلب بالرقم ${c}. اضغط «تحديث» في تبويب الطلبات إذا كان جديدًا.` : `الطلب ${c} غير موجود في قضاء ${me.district}.`);
    if (r.status !== "accepted") return notice(msg, `${team(r)}: الطلب غير معتمد، فلا يُسجَّل حضوره.`);
    notice(msg, "");
    checkIn(r);
  }
  function checkIn(r) {
    const old = at(r), boxes = r.members.map((m, i) => h("input", { type: "checkbox", checked: old ? old.present.includes(i) : true }));
    const save = h("button", { class: "btn" }, old ? "احفظ التعديل" : "سجّل الحضور");
    $("#dlgTitle").replaceChildren(team(r), " ", codeEl(r.code));
    body.replaceChildren(h("div", { id: "dlgMsg", class: "notice", role: "alert", hidden: true }),
      old && h("div", { class: "notice warn" }, `سُجل حضور هذا الفريق في ${fmtDate(old.at)}، سجّله ${old.byName}.`) || "",
      h("p", {}, trackTag(r.track), ` ${CATEGORIES[r.category]}، ${r.district}`),
      h("form", { onsubmit: (e) => { e.preventDefault(); busy(save, async () => {
        const present = boxes.flatMap((b, i) => (b.checked ? [i] : []));
        if (!present.length) return notice($("#dlgMsg"), "أشّر عضوًا حاضرًا واحدًا على الأقل.");
        await setDoc(doc(db, "attendance", `${stage}_${r.code}`), { stage, code: r.code, district: r.district, present, by: me.uid, byName: me.name, at: serverTimestamp() });
        await load(); rows(); dlg.close(); code.value = "";
        notice(msg, `سُجل حضور ${team(r)}: ${arDigits(present.length)} من ${arDigits(r.members.length)}.`, "info");
      }); } }, h("h3", {}, "الأعضاء الحاضرون"), h("div", { class: "cases col" }, r.members.map((m, i) => h("label", { class: "check" }, boxes[i], m.name))),
        h("div", { class: "actions" }, save, old && (me.roles.some((x) => ["admin", "head"].includes(x)) || old.by === me.uid) && h("button", { type: "button", class: "btn danger", onclick: (e) => busy(e.target, async () => {
          await deleteDoc(doc(db, "attendance", `${stage}_${r.code}`)); await load(); rows(); dlg.close(); notice(msg, "أُلغي تسجيل الحضور.", "info");
        }) }, "ألغِ التسجيل"))));
    if (!dlg.open) dlg.showModal();
  }

  async function scan() {
    if (!navigator.mediaDevices?.getUserMedia) return notice(msg, "هذا المتصفح لا يتيح الكاميرا. اكتب رقم الطلب بدلًا منها.");
    cam.disabled = true;
    try {
      const [, stream] = await Promise.all([import("../vendor/jsqr.js"), navigator.mediaDevices.getUserMedia({ video: { facingMode: "environment", width: { ideal: 1280 } } })]);
      let live = true;
      stop = () => { live = false; stream.getTracks().forEach((t) => t.stop()); video.srcObject = null; view.hidden = true; cam.textContent = "امسح رمز QR"; stop = () => {}; };
      if (!root.isConnected) return stop();
      video.srcObject = stream; view.hidden = false; cam.textContent = "أوقف الكاميرا"; notice(msg, "");
      await video.play();
      const canvas = document.createElement("canvas"), g = canvas.getContext("2d", { willReadFrequently: true });
      const tick = () => {
        if (!live) return;
        if (!root.isConnected) return stop();
        if (video.videoWidth) {
          const k = Math.min(1, 720 / Math.max(video.videoWidth, video.videoHeight));
          canvas.width = video.videoWidth * k; canvas.height = video.videoHeight * k;
          g.drawImage(video, 0, 0, canvas.width, canvas.height);
          const hit = self.jsQR(g.getImageData(0, 0, canvas.width, canvas.height).data, canvas.width, canvas.height, { inversionAttempts: "dontInvert" });
          if (hit?.data) { stop(); navigator.vibrate?.(80); return find(hit.data, true); }
        }
        setTimeout(tick, 120);
      };
      tick();
    } catch (err) {
      stop();
      notice(msg, err.name === "NotAllowedError" ? "لم تسمح للموقع باستخدام الكاميرا. اسمح بها من إعدادات المتصفح، أو اكتب رقم الطلب."
        : err.name === "NotFoundError" ? "لا توجد كاميرا في هذا الجهاز. اكتب رقم الطلب." : explain(err));
    } finally { cam.disabled = false; }
  }

  function rows() {
    const list = accepted.filter((r) => !district || r.district === district), came = list.filter(at);
    count.replaceChildren(h("strong", {}, arDigits(came.length)), ` من ${arDigits(list.length)} فريقًا حضر، وعدد المشاركين الحاضرين `, h("strong", {}, arDigits(came.reduce((n, r) => n + at(r).present.length, 0))), ".");
    const shown = list.filter((r) => !filter || (filter === "yes") === !!at(r));
    tbody.replaceChildren(...shown.map((r) => h("tr", {}, h("td", {}, h("strong", {}, team(r)), h("div", { class: "opt" }, codeEl(r.code))),
      h("td", {}, at(r) ? h("button", { class: "link", onclick: () => checkIn(r) }, `حضر ${arDigits(at(r).present.length)} من ${arDigits(r.members.length)}`) : h("button", { class: "btn small", onclick: () => checkIn(r) }, "سجّل الحضور")),
      h("td", {}, trackTag(r.track), h("div", {}, CATEGORIES[r.category])), h("td", {}, r.district))));
    if (!shown.length) tbody.append(h("tr", {}, h("td", { colSpan: 4 }, accepted.length ? "لا توجد فرق بهذه المواصفات." : "لا توجد فرق مقبولة بعد.")));
  }
  try {
    await load();
    root.replaceChildren(h("div", { class: "pickbar" }, h("div", { class: "field" }, h("label", { htmlFor: "aStage" }, "المرحلة"), pick),
        h("form", { class: "codebox", onsubmit: (e) => { e.preventDefault(); find(code.value); } }, h("div", { class: "field" }, h("label", { htmlFor: "aCode" }, "رقم الطلب"), code), h("button", { class: "btn alt" }, "ابحث")), cam),
      view, count, h("div", { class: "filters two" }, place, only),
      h("div", { class: "scroll" }, h("table", {}, h("thead", {}, h("tr", {}, ["الفريق أو المشارك", "الحضور", "المسار والفئة", "القضاء"].map((t) => h("th", { scope: "col" }, t)))), tbody)));
    rows();
  } catch (err) { root.replaceChildren(); notice(msg, explain(err)); }
}
