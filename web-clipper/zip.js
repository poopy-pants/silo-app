// A small zip writer. Pictures are already squeezed, so everything goes in as it is.
const table = Array.from({ length: 256 }, (_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c >>> 0; });
const crc32 = (b) => { let c = 0xffffffff; for (let i = 0; i < b.length; i++) c = table[(c ^ b[i]) & 255] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };

export function zip(files) {
  const enc = new TextEncoder(), all = files.map((f) => ({ ...f, n: enc.encode(f.name), crc: crc32(f.bytes) }));
  const out = new Uint8Array(all.reduce((t, f) => t + 76 + 2 * f.n.length + f.bytes.length, 22)), v = new DataView(out.buffer), starts = [];
  let at = 0;
  const head = (f, o) => { v.setUint16(o, 20, true); v.setUint16(o + 2, 0x0800, true); v.setUint16(o + 8, 0x21, true); v.setUint32(o + 10, f.crc, true); v.setUint32(o + 14, f.bytes.length, true); v.setUint32(o + 18, f.bytes.length, true); v.setUint16(o + 22, f.n.length, true); };
  for (const f of all) { starts.push(at); v.setUint32(at, 0x04034b50, true); head(f, at + 4); out.set(f.n, at + 30); out.set(f.bytes, at + 30 + f.n.length); at += 30 + f.n.length + f.bytes.length; }
  const dir = at;
  all.forEach((f, i) => { v.setUint32(at, 0x02014b50, true); v.setUint16(at + 4, 20, true); head(f, at + 6); v.setUint32(at + 42, starts[i], true); out.set(f.n, at + 46); at += 46 + f.n.length; });
  v.setUint32(at, 0x06054b50, true); v.setUint16(at + 8, all.length, true); v.setUint16(at + 10, all.length, true); v.setUint32(at + 12, at - dir, true); v.setUint32(at + 16, dir, true);
  return out;
}
