import { doc, getDoc } from "../vendor/firebase-firestore-lite.js";
import { db, configured } from "./firebase.js";
import { $, h, fmtDate } from "./ui.js";
import { TRACKS, TRACK_RULES } from "./config.js";

export async function registrationState() {
  const s = (await getDoc(doc(db, "settings", "public"))).data();
  if (!s) return { open: false, text: "لم يُفتح التسجيل بعد." };
  const ended = s.closesAt && s.closesAt.toDate() <= new Date();
  const open = s.open && !ended;
  let text = open ? "التسجيل مفتوح" + (s.closesAt ? ` حتى ${fmtDate(s.closesAt)}.` : ".")
    : ended ? "انتهت مدة التسجيل." : "التسجيل مغلق حاليًا.";
  if (s.message) text += " " + s.message;
  return { open, text };
}

$("#terms")?.append(...Object.entries(TRACK_RULES).map(([key, rules]) => h("article", { class: "k-" + key },
  h("h3", {}, TRACKS[key]), h("ul", {}, ...rules.map((t) => h("li", {}, t))))));

const still = $("#botsToggle");
if (still) {
  still.hidden = false;
  still.addEventListener("click", () => { still.textContent = $("#bots").classList.toggle("still") ? "شغّل الحركة" : "أوقف الحركة"; });
}

const el = $("#state");
if (el && configured) registrationState().then((s) => { el.textContent = s.text; el.classList.toggle("open", s.open); }).catch(() => {});
