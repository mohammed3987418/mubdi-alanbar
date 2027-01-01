import qrcode from "../vendor/qrcode.js";
import { h } from "./ui.js";
import { TRACKS } from "./config.js";

export function qrSvg(text) {
  const qr = qrcode(0, "M");
  qr.addData(text);
  qr.make();
  const n = qr.getModuleCount(), NS = "http://www.w3.org/2000/svg";
  let d = "";
  for (let r = 0; r < n; r++) for (let c = 0; c < n; c++) if (qr.isDark(r, c)) d += `M${c} ${r}h1v1h-1z`;
  const svg = document.createElementNS(NS, "svg");
  svg.setAttribute("viewBox", `-2 -2 ${n + 4} ${n + 4}`);
  svg.setAttribute("role", "img");
  svg.setAttribute("aria-label", "رمز QR لمتابعة الطلب");
  const path = document.createElementNS(NS, "path");
  path.setAttribute("d", d);
  path.setAttribute("fill", "#17324d");
  svg.append(path);
  return svg;
}

export const trackTag = (track) => h("span", { class: "tag k-" + track }, TRACKS[track]);
export const codeEl = (code) => h("bdi", { class: "code" }, code);

// الرقم بعد # لا يُرسل إلى الخادم
export function trackUrl(code) {
  const url = new URL("track.html", location.href);
  url.search = "";
  url.hash = code;
  return url.href;
}
export function card(code, rows, track = "") {
  return h("div", { class: "card" + (track && ` k-${track}`) },
    h("div", { class: "top" }, h("img", { src: "assets/anbar-logo.webp", width: 56, height: 56, alt: "شعار محافظة الأنبار" }), "مبدع الأنبار، محور البرمجة والروبوت"),
    h("dl", {}, h("dt", {}, "رقم الطلب"), h("dd", {}, codeEl(code)),
      rows.filter(([, v]) => v).map(([k, v]) => [h("dt", {}, k), h("dd", {}, v)])),
    qrSvg(trackUrl(code)));
}
