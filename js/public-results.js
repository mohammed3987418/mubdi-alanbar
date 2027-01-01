import { doc, getDoc } from "../vendor/firebase-firestore-lite.js";
import { db, configured } from "./firebase.js";
import { TRACKS, CATEGORIES, STAGES } from "./config.js";
import { h, $, notice, explain, fmtDate, NOT_CONFIGURED } from "./ui.js";

const PLACE = { 1: "الأول", 2: "الثاني", 3: "الثالث" };
async function show() {
  const d = (await getDoc(doc(db, "settings", "results"))).data();
  if (!d?.rows.length) return notice($("#msg"), "لم تُعلن النتائج بعد. ستظهر هنا عند اعتمادها.", "info");
  const groups = Object.keys(TRACKS).map((t) => [t, d.rows.filter((r) => r.track === t)]).filter(([, l]) => l.length);
  $("#results").append(h("p", { class: "stamp" }, h("strong", {}, d.stage === "final" ? STAGES.final : "المتأهلون إلى نهائي المحافظة"), ` أُعلنت في ${fmtDate(d.at)}.`),
    ...groups.map(([t, list]) => h("section", { class: `win k-${t}` }, h("h2", {}, TRACKS[t]), h("div", { class: "win-cats" },
      Object.keys(CATEGORIES).map((c) => [c, list.filter((r) => r.category === c)]).filter(([, l]) => l.length).map(([c, l]) => h("div", {}, h("h3", {}, CATEGORIES[c] === "متخرج" ? "المتخرجون" : `الفئة ال${CATEGORIES[c]}`),
        h("ol", {}, l.map((r) => h("li", { class: r.place === 1 ? "first" : "" }, r.place > 0 && h("span", { class: "place" }, PLACE[r.place]), h("strong", {}, r.team), h("span", {}, r.district))))))))));
}
if (!configured) notice($("#msg"), NOT_CONFIGURED);
else show().catch((err) => notice($("#msg"), explain(err)));
