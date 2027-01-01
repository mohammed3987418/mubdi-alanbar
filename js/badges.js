// باجات المشاركين: أربعة في كل ورقة A4، ورمزها هو رمز بطاقة الفريق نفسه
import { CATEGORIES, TRACKS } from "./config.js";
import { h, options, arDigits } from "./ui.js";
import { qrSvg, trackUrl, codeEl } from "./card.js";

const badge = (m, r) => h("article", { class: `badge k-${r.track}` }, h("div", { class: "badge-top" }, h("img", { src: "assets/anbar-logo.webp", width: 44, height: 44, alt: "" }), h("span", {}, h("strong", {}, "مبدع الأنبار"), "محور البرمجة والروبوت")),
  h("strong", { class: "badge-name" }, m.name), h("span", {}, r.teamName ? `فريق ${r.teamName}` : r.projectTitle), h("span", {}, `${r.district}، ${CATEGORIES[r.category]}`), qrSvg(trackUrl(r.code)), codeEl(r.code), h("div", { class: "badge-track" }, TRACKS[r.track]));

export function renderBadges({ regs, content }) {
  const accepted = regs.filter((r) => r.status === "accepted"), sheet = h("div", { class: "badges" }), count = h("p", { role: "status" }), go = h("button", { class: "btn", onclick: () => print() }, "اطبع الباجات");
  const pick = (label, map) => { const s = h("select", { "aria-label": label, onchange: () => draw() }); options(s, map, label); return s; };
  const track = pick("كل المسارات", TRACKS), cat = pick("كل الفئات", CATEGORIES), place = pick("كل الأقضية", [...new Set(accepted.map((r) => r.district))].sort());
  function draw() {
    const list = accepted.filter((r) => (!track.value || r.track === track.value) && (!cat.value || r.category === cat.value) && (!place.value || r.district === place.value)).flatMap((r) => r.members.map((m) => badge(m, r)));
    const pages = [];
    for (let i = 0; i < list.length; i += 4) pages.push(h("div", { class: "badge-page" }, list.slice(i, i + 4)));
    sheet.replaceChildren(...pages);
    count.textContent = list.length ? `${arDigits(list.length)} باج في ${arDigits(pages.length)} ورقة. تظهر الورقة الأولى للمعاينة، وتُطبع كلها.` : "لا يوجد مشاركون مقبولون بهذه المواصفات.";
    go.disabled = !list.length;
  }
  draw();
  content.append(h("div", { class: "filters three" }, track, cat, place), count, h("div", { class: "actions" }, go), h("p", { class: "hint" }, "اطبع على ورق A4 بالطول وفعّل «رسومات الخلفية». قياس الباج ٩ × ١٣ سم."), sheet);
}
