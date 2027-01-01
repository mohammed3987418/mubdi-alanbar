import { doc, getDoc, writeBatch, serverTimestamp } from "../vendor/firebase-firestore-lite.js";
import { db, configured } from "./firebase.js";
import { registrationState } from "./home.js";
import { DISTRICTS, TRACKS, TRACK_RULES, PROJECT_TRACKS, CATEGORIES, ENTITY_TYPES, ENTITY_CATEGORIES, PROJECT_TYPES, SUMMARY, EXPERIENCE } from "./config.js";
import { h, $, $$, options, notice, explain, NOT_CONFIGURED, arDigits } from "./ui.js";
import { validate, normalizePhone, isMinor, gradYears } from "./schema.js";
import { prepareFile } from "./files.js";
import { card } from "./card.js";

const form = $("#form"), result = $("#result"), button = $("#submit");
const val = (id) => $("#" + CSS.escape(id)).value.trim();
let dirty = false, pendingCode = null;

options($("#district"), DISTRICTS, "اختر القضاء");
options($("#entityType"), ENTITY_TYPES, "اختر النوع");
options($("#category"), CATEGORIES, "اختر الفئة");
options($("#track"), TRACKS, "اختر المسار");
options($("#projectType"), PROJECT_TYPES, "اختر النوع");
options($("#experience"), EXPERIENCE, "اختر المستوى");
$("#summary").append(...Object.entries(SUMMARY).map(([k, [label, hint, max]]) => {
  const id = `summary.${k}`;
  return h("div", { class: "field" }, h("label", { htmlFor: id }, label),
    h("textarea", { id, name: id, maxLength: max }), h("p", { class: "hint" }, hint));
}));

function memberBox() {
  const field = (key, label, control, hint) => h("div", { class: "field", "data-key": key },
    h("label", {}, label), control, hint && h("p", { class: "hint" }, hint));
  const box = h("div", { class: "member" },
    h("header", {}, h("h3", {}), h("button", { type: "button", class: "btn danger small", onclick: () => { box.remove(); refresh(); progress(); } }, "حذف")),
    h("div", { class: "grid" },
      field("name", "الاسم الرباعي", h("input", { maxLength: 100 })),
      field("birthDate", "تاريخ الميلاد", h("input", { type: "date" })),
      field("institution", "المدرسة أو الكلية", h("input", { maxLength: 150 })),
      field("stage", "الصف أو المرحلة", h("input", { maxLength: 60 })),
      field("gradYear", "سنة التخرج", h("select", {})),
      field("role", "دوره في العمل", h("input", { maxLength: 300 }), "مثل: البرمجة، أو التركيب، أو التصميم."),
      field("id", "البطاقة الوطنية", h("input", { type: "file", accept: "image/*,application/pdf" }), "صورة واضحة، أو PDF لا يتجاوز ٧٠٠ كيلوبايت."),
      field("consent", "موافقة ولي الأمر", h("input", { type: "file", accept: "image/*,application/pdf" }), ["مطلوبة لأن المشارك دون ١٨ سنة. ", h("a", { href: "consent.html", target: "_blank" }, "اطبع النموذج")])));
  options($("select", box), Object.fromEntries(gradYears().map((y) => [y + " ", arDigits(y)])), "اختر السنة");
  return box;
}
const boxes = () => $$(".member");
const ctl = (box, key) => $(`[data-key=${key}] input, [data-key=${key}] select`, box);

function refresh() {
  const type = $("#entityType").value, cat = $("#category");
  for (const o of cat.options) o.disabled = !!o.value && !!type && !ENTITY_CATEGORIES[type].includes(o.value);
  if (cat.selectedOptions[0]?.disabled) cat.value = "";
  if (type === "school") { cat.value = "school"; clearError(cat); }
  const graduate = cat.value === "graduate", track = $("#track").value;
  const rules = $("#trackRules");
  rules.hidden = !track;
  if (track && rules.dataset.track !== track) {
    rules.dataset.track = track;
    rules.replaceChildren(h("p", { class: "label" }, `شروط ${TRACKS[track]}`), h("ul", {}, ...TRACK_RULES[track].map((t) => h("li", {}, t))));
  }
  $("#project").hidden = !PROJECT_TRACKS.includes(track);
  $("#projectType").closest(".field").hidden = track !== "systems";
  if (track && !PROJECT_TRACKS.includes(track) && boxes().length < 2) $("#members").append(memberBox());

  const list = boxes();
  list.forEach((box, i) => {
    $("h3", box).textContent = i === 0 ? (list.length > 1 ? "ممثل الفريق" : "المشارك") : `العضو ${["", "الثاني", "الثالث"][i]}`;
    $("header button", box).hidden = i === 0;
    for (const el of $$("[data-key]", box)) {
      const c = $("input,select", el);
      c.id = c.name = `m${i}.${el.dataset.key}`;
      $("label", el).htmlFor = c.id;
    }
    const label = (key, text) => { $(`[data-key=${key}] label`, box).textContent = text; };
    label("stage", graduate ? "الاختصاص" : "الصف أو المرحلة");
    label("id", graduate ? "وثيقة التخرج" : "البطاقة الوطنية");
    $("[data-key=gradYear]", box).hidden = !graduate;
    $("[data-key=consent]", box).hidden = !isMinor(ctl(box, "birthDate").value);
  });
  $("#addMember").hidden = list.length >= 3;
  $("#teamOpt").hidden = list.length > 1;
}

function collect() {
  const track = val("track"), project = PROJECT_TRACKS.includes(track), graduate = val("category") === "graduate";
  const p = (id) => (project ? val(id) : "");
  return {
    district: val("district"), subdistrict: val("subdistrict"), entityType: val("entityType"),
    entityName: val("entityName"), category: val("category"), track, teamName: val("teamName"),
    projectTitle: p("projectTitle"), projectType: track === "systems" ? val("projectType") : "", projectLink: p("projectLink"),
    summary: Object.fromEntries(Object.keys(SUMMARY).map((k) => [k, p(`summary.${k}`)])),
    helpReceived: val("helpReceived"),
    members: boxes().map((b) => {
      const v = (k) => ctl(b, k).value.trim();
      return { name: v("name").replace(/\s+/g, " "), birthDate: v("birthDate"), institution: v("institution"),
        stage: v("stage"), gradYear: graduate ? Number(v("gradYear")) : 0, role: v("role") };
    }),
    phone: normalizePhone(val("phone")), guardianPhone: normalizePhone(val("guardianPhone")),
    supervisor: val("supervisor"), experience: val("experience"),
    training: $("#training").checked, equipment: val("equipment"),
  };
}

function showErrors(errors) {
  $$("[aria-invalid]", form).forEach((c) => { c.removeAttribute("aria-invalid"); c.removeAttribute("aria-describedby"); });
  $$(".err.auto", form).forEach((e) => e.remove());
  for (const id of ["members", "declared"]) $("#err-" + id).hidden = true;
  let first;
  for (const [field, msg] of errors) {
    const fixed = $("#err-" + CSS.escape(field)), control = $("#" + CSS.escape(field));
    if (fixed) { fixed.textContent = msg; fixed.hidden = false; }
    else if (control && !control.hasAttribute("aria-invalid")) {
      const e = h("p", { class: "err auto", id: "e-" + field }, msg);
      control.after(e);
      control.setAttribute("aria-invalid", "true");
      control.setAttribute("aria-describedby", e.id);
    }
    first ||= field === "members" ? $("#addMember") : control;
  }
  first?.focus();
}

function clearError(c) {
  c.removeAttribute("aria-invalid");
  c.removeAttribute("aria-describedby");
  $("#e-" + CSS.escape(c.id))?.remove();
}

function newCode() {
  const abc = "23456789ABCDEFGHJKLMNPQRSTUVWXYZ"; // ٣٢ رمزًا، دون الرموز المتشابهة 0 و1 وI وO
  const s = [...crypto.getRandomValues(new Uint8Array(10))].map((b) => abc[b % 32]).join("");
  return `RB-${s.slice(0, 5)}-${s.slice(5)}`;
}

async function send(data) {
  const files = [];
  for (const [i, box] of boxes().entries()) {
    files.push([`id_${i}`, await prepareFile(ctl(box, "id").files[0])]);
    if (isMinor(data.members[i].birthDate)) files.push([`consent_${i}`, await prepareFile(ctl(box, "consent").files[0])]);
  }
  // إذا انقطع الاتصال بعد وصول الطلب، لا نسجله مرتين
  if (pendingCode && (await getDoc(doc(db, "tracking", pendingCode))).exists()) return pendingCode;
  const code = pendingCode = newCode();
  saveDraft();
  const now = serverTimestamp(), batch = writeBatch(db);
  batch.set(doc(db, "registrations", code), { ...data, declared: true, status: "submitted", note: "", round: 0,
    correctedAt: null, correctionText: "", createdAt: now, updatedAt: now, updatedBy: "" });
  batch.set(doc(db, "tracking", code), { status: "submitted", note: "", track: data.track, round: 0, correctedAt: null, updatedAt: now });
  for (const [id, file] of files) batch.set(doc(db, "registrations", code, "files", id), file);
  await batch.commit();
  return code;
}

function finish(code, data) {
  dirty = false;
  clearDraft();
  $("#draft").hidden = true;
  form.hidden = true;
  $("#top").hidden = true;
  const done = $("#done");
  done.append(h("h2", {}, "وصل طلبك"),
    h("p", {}, "احفظ رقم الطلب أو اطبع البطاقة، فهو الطريقة الوحيدة لمتابعة الطلب واستكمال النواقص. لا تشاركه مع غير أعضاء الفريق."),
    card(code, [["المسار", TRACKS[data.track]], ["الفريق", data.teamName], ["الممثل", data.members[0].name], ["القضاء", data.district]], data.track),
    h("p", {}, "الرقم يؤكد استلام الاستمارة فقط، ويتأكد القبول عند صدور القوائم المعتمدة."),
    h("div", { class: "actions" }, h("button", { class: "btn", onclick: () => print() }, "اطبع البطاقة"),
      h("a", { class: "btn alt", href: "track.html#" + code }, "تابع الطلب")));
  done.hidden = false;
  done.focus();
  scrollTo(0, 0);
}

// ---------- حفظ الاستمارة في هذا الجهاز: النصوص فقط، دون المرفقات والإقرار ----------
const DRAFT = "mubdi-draft", KEEP = 7 * 864e5;
let draftTimer;
const fields = () => $$("input,select,textarea", form).filter((c) => c.id && c.type !== "file" && c.id !== "declared");
function saveDraft() {
  clearTimeout(draftTimer);
  const values = Object.fromEntries(fields().map((c) => [c.id, c.type === "checkbox" ? c.checked : c.value]));
  try { localStorage.setItem(DRAFT, JSON.stringify({ at: Date.now(), members: boxes().length, code: pendingCode, values })); } catch { /* التخزين ممنوع في هذا المتصفح */ }
}
function clearDraft() { clearTimeout(draftTimer); try { localStorage.removeItem(DRAFT); } catch { /* التخزين ممنوع */ } }
function restoreDraft() {
  let d;
  try { d = JSON.parse(localStorage.getItem(DRAFT)); } catch { return; }
  if (!d?.values || !(Date.now() - d.at < KEEP)) return clearDraft();
  while (boxes().length < Math.min(d.members, 3)) $("#members").append(memberBox());
  refresh();
  for (const c of fields()) if (Object.hasOwn(d.values, c.id)) { if (c.type === "checkbox") c.checked = d.values[c.id]; else c.value = d.values[c.id]; }
  pendingCode = d.code || null;
  dirty = true;
  $("#draft").className = "notice warn";
  $("#draft").replaceChildren(h("p", {}, "استرجعنا ما كتبته سابقًا من هذا الجهاز. أعد إرفاق الوثائق وتأشير الإقرار قبل الإرسال."),
    h("button", { type: "button", class: "btn alt small", onclick: () => { if (confirm("مسح كل ما كُتب والبدء من جديد؟")) { clearDraft(); dirty = false; location.reload(); } } }, "امسح وابدأ من جديد"));
  $("#draft").hidden = false;
}

form.addEventListener("input", (e) => {
  dirty = true;
  clearTimeout(draftTimer);
  draftTimer = setTimeout(saveDraft, 500);
  clearError(e.target);
  if (e.target.id === "declared") $("#err-declared").hidden = true;
});
form.addEventListener("change", () => { refresh(); progress(); if (dirty) saveDraft(); });
addEventListener("pagehide", () => { if (dirty) saveDraft(); });
$("#addMember").addEventListener("click", () => { $("#members").append(memberBox()); refresh(); progress(); ctl(boxes().at(-1), "name").focus(); });
addEventListener("beforeunload", (e) => { if (dirty) e.preventDefault(); });

function problems(data) {
  const errors = validate(data);
  boxes().forEach((box, i) => {
    if (!ctl(box, "id").files.length) errors.push([`m${i}.id`, data.category === "graduate" ? "أرفق وثيقة التخرج." : "أرفق صورة البطاقة الوطنية."]);
    if (isMinor(data.members[i].birthDate) && !ctl(box, "consent").files.length) errors.push([`m${i}.consent`, "أرفق موافقة ولي الأمر."]);
  });
  if (!$("#declared").checked) errors.push(["declared", "يلزم الإقرار لإرسال الطلب."]);
  return errors;
}

// شريط الأقسام: تكتمل علامة القسم عندما لا يبقى فيه حقل ناقص
function progress() {
  const bad = new Set(problems(collect()).map(([f]) => $("#" + CSS.escape(f === "members" ? "addMember" : f))?.closest("fieldset")));
  $("#rail").replaceChildren(...$$("fieldset", form).filter((f) => !f.hidden).map((f, i) => {
    f.id ||= "part" + i;
    const done = !bad.has(f);
    return h("li", { class: done ? "done" : "" }, h("a", { href: "#" + f.id }, $("legend", f).textContent, done && h("span", { class: "sr" }, " (مكتمل)")));
  }));
}

form.addEventListener("submit", async (e) => {
  e.preventDefault();
  if (button.disabled) return;
  const data = collect(), errors = problems(data);
  showErrors(errors);
  if (errors.length) return notice(result, "الطلب لم يُرسل. صحّح الحقول المؤشرة بالأحمر ثم أعد الإرسال.");
  button.disabled = true;
  button.textContent = "يجري الإرسال…";
  notice(result, "يجري تجهيز المرفقات وإرسال الطلب. لا تغلق الصفحة.", "info");
  try { finish(await send(data), data); }
  catch (err) {
    const denied = err?.code?.includes("permission-denied");
    notice(result, denied ? "لم يُقبل الطلب. قد يكون التسجيل أُغلق للتو، حدّث الصفحة للتأكد."
      : err?.code || err instanceof TypeError ? explain(err) : err.message);
  } finally { button.disabled = false; button.textContent = "أرسل الطلب"; }
});

if (!configured) notice($("#top"), NOT_CONFIGURED);
else {
  $("#members").append(memberBox());
  restoreDraft();
  const wanted = new URLSearchParams(location.search).get("track");
  if (Object.hasOwn(TRACKS, wanted)) $("#track").value = wanted;
  refresh();
  progress();
  registrationState().then((s) => { notice($("#top"), s.text, s.open ? "info" : "warn"); form.hidden = !s.open; if (!s.open) $("#draft").hidden = true; })
    .catch((err) => notice($("#top"), explain(err)));
}
