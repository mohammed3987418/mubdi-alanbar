import { h } from "./ui.js";
import { TRACKS } from "./config.js";
import { PLACES } from "./winners.js";

const day = new Intl.DateTimeFormat("ar-IQ-u-nu-arab", { dateStyle: "long", timeZone: "Asia/Baghdad" });
const GROUP = { school: "الفئة المدرسية", university: "الفئة الجامعية", graduate: "فئة المتخرجين" };
const SVG = "http://www.w3.org/2000/svg";
// زخرفة دارة إلكترونية في الزوايا، بلون المسار
function corner(cls) {
  const svg = document.createElementNS(SVG, "svg");
  svg.setAttribute("viewBox", "0 0 200 140"); svg.setAttribute("class", "corner " + cls); svg.setAttribute("aria-hidden", "true");
  for (const [tag, attrs] of [["path", { d: "M0 24H70L96 50H150M0 48H52L84 80H118M0 72H34L58 96V128M24 0V24M110 0V22L128 40H186", fill: "none", stroke: "currentColor", "stroke-width": 4 }],
    ...[[156, 50], [124, 80], [58, 132], [190, 40]].map(([cx, cy]) => ["circle", { cx, cy, r: 6, fill: "currentColor" }])]) {
    const el = document.createElementNS(SVG, tag);
    for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, v);
    svg.append(el);
  }
  return svg;
}
export function certificate({ name, reg, kind, place }, sign, date = new Date()) {
  const title = kind === "part" ? "شهادة مشاركة" : kind === "final" ? "شهادة فوز" : "شهادة تأهل";
  const why = kind === "part" ? "تقديرًا للمشاركة في" : kind === "final" ? `لإحراز ${PLACES[place]} في نهائي المحافظة ضمن` : "للتأهل إلى نهائي المحافظة ضمن";
  const signer = (n, t) => (n || t) && h("div", {}, h("strong", {}, n), h("span", {}, t));
  return h("article", { class: `cert k-${reg.track}` }, corner("c1"), corner("c2"),
    h("div", { class: "cert-head" }, h("img", { src: "assets/anbar-logo.webp", width: 90, height: 90, alt: "" }), h("span", {}, "محافظة الأنبار", h("br"), "قسم شؤون الإبداع والابتكار")),
    h("h3", {}, title), h("p", {}, "تُمنح هذه الشهادة إلى"), h("p", { class: "cert-name" }, name),
    h("p", { class: "cert-why" }, `${why} مسار ${TRACKS[reg.track]}، ${GROUP[reg.category]}`, reg.teamName && `، مع فريق «${reg.teamName}»`, "، في محور البرمجة والروبوت من مسابقة «مبدع الأنبار»."),
    h("div", { class: "cert-foot" }, signer(sign.name1, sign.title1), h("div", {}, h("span", {}, day.format(date))), signer(sign.name2, sign.title2)));
}
