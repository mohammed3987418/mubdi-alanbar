// كاتب ZIP بسيط دون ضغط، فالمرفقات صور مضغوطة أصلًا
const TABLE = Uint32Array.from({ length: 256 }, (_, n) => { for (let k = 0; k < 8; k++) n = n & 1 ? 0xedb88320 ^ (n >>> 1) : n >>> 1; return n; });
export function crc32(bytes) {
  let c = -1;
  for (let i = 0; i < bytes.length; i++) c = TABLE[(c ^ bytes[i]) & 255] ^ (c >>> 8);
  return (c ^ -1) >>> 0;
}
// entries: [[المسار، نص أو Uint8Array]]، وتعيد أجزاء تصلح لـ Blob
export function zip(entries, now = new Date()) {
  const enc = new TextEncoder(), parts = [], central = [];
  const time = (now.getHours() << 11) | (now.getMinutes() << 5) | (now.getSeconds() >> 1), date = ((now.getFullYear() - 1980) << 9) | ((now.getMonth() + 1) << 5) | now.getDate();
  let offset = 0, dir = 0;
  const block = (size, fields) => { const v = new DataView(new ArrayBuffer(size)); let p = 0; for (const [n, x] of fields) { if (n === 2) v.setUint16(p, x, true); else v.setUint32(p, x, true); p += n; } return new Uint8Array(v.buffer); };
  for (const [path, content] of entries) {
    const name = enc.encode(path), data = typeof content === "string" ? enc.encode(content) : content;
    const meta = [[2, 20], [2, 0x800], [2, 0], [2, time], [2, date], [4, crc32(data)], [4, data.length], [4, data.length], [2, name.length], [2, 0]];
    const local = block(30, [[4, 0x04034b50], ...meta]);
    parts.push(local, name, data);
    const head = block(46, [[4, 0x02014b50], [2, 20], ...meta, [2, 0], [2, 0], [2, 0], [4, 0], [4, offset]]);
    central.push(head, name);
    offset += local.length + name.length + data.length;
    dir += head.length + name.length;
  }
  return [...parts, ...central, block(22, [[4, 0x06054b50], [2, 0], [2, 0], [2, entries.length], [2, entries.length], [4, dir], [4, offset], [2, 0]])];
}
// اسم مجلد مقبول في ويندوز
export const safeName = (v) => v.replace(/[\\/:*?"<>|\u0000-\u001f\u200e\u200f\u202a-\u202e\u2066-\u2069]/g, " ").replace(/\s+/g, " ").trim().slice(0, 60).replace(/[. ]+$/, "");
