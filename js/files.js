import { Bytes } from "../vendor/firebase-firestore-lite.js";
import { PDF_MAX, IMAGE_TARGET } from "./config.js";

const toJpeg = (canvas, q) => new Promise((r) => canvas.toBlob(r, "image/jpeg", q));

async function compress(file) {
  let bmp;
  try { bmp = await createImageBitmap(file, { imageOrientation: "from-image" }); }
  catch { throw new Error(`تعذّر فتح الصورة «${file.name}». استخدم صورة JPG أو PNG.`); }
  let best;
  for (const side of [1600, 1300, 1000]) {
    const k = Math.min(1, side / Math.max(bmp.width, bmp.height));
    const c = document.createElement("canvas");
    c.width = Math.max(1, Math.round(bmp.width * k));
    c.height = Math.max(1, Math.round(bmp.height * k));
    const g = c.getContext("2d");
    g.fillStyle = "#fff";
    g.fillRect(0, 0, c.width, c.height);
    g.drawImage(bmp, 0, 0, c.width, c.height);
    for (const q of [0.8, 0.65, 0.5]) {
      best = await toJpeg(c, q);
      if (best.size <= IMAGE_TARGET) { bmp.close(); return best; }
    }
  }
  bmp.close();
  if (best.size > PDF_MAX) throw new Error(`الصورة «${file.name}» كبيرة جدًا. التقط صورة للوثيقة وحدها.`);
  return best;
}

// يحوّل الملف المختار إلى مستند جاهز للحفظ
export async function prepareFile(file) {
  let blob = file, type = "image/jpeg";
  if (file.type === "application/pdf" || /\.pdf$/i.test(file.name)) {
    if (file.size > PDF_MAX) throw new Error(`ملف PDF «${file.name}» أكبر من ٧٠٠ كيلوبايت. صغّره أو أرفق صورة للوثيقة.`);
    if (!file.size) throw new Error(`الملف «${file.name}» فارغ.`);
    type = "application/pdf";
  } else blob = await compress(file);
  return { type, data: Bytes.fromUint8Array(new Uint8Array(await blob.arrayBuffer())) };
}
