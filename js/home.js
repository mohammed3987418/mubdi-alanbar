import { doc, getDoc } from "../vendor/firebase-firestore-lite.js";
import { db, configured } from "./firebase.js";
import { $, fmtDate } from "./ui.js";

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

const el = $("#state");
if (el && configured) registrationState().then((s) => { el.textContent = s.text; el.classList.toggle("open", s.open); }).catch(() => {});
