/** A small zip reader and writer, for files that need no squeezing (pictures already are). Any zip program opens what this makes. */
const table = Array.from({ length: 256 }, (_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c >>> 0; });
export function crc32(b: Uint8Array) {
  let c = 0xffffffff;
  for (let i = 0; i < b.length; i++) c = table[(c ^ b[i]) & 255] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

export function zip(files: { name: string; bytes: Uint8Array }[]): Uint8Array {
  const enc = new TextEncoder(), named = files.map((f) => ({ ...f, n: enc.encode(f.name), crc: crc32(f.bytes) }));
  const size = named.reduce((t, f) => t + 30 + 46 + 2 * f.n.length + f.bytes.length, 22);
  if (size > 0xffffffff || files.length > 65000) throw new Error('too big');
  const out = new Uint8Array(size), v = new DataView(out.buffer);
  let at = 0;
  const starts: number[] = [];
  /** what both of a file's headers share */
  const head = (f: (typeof named)[number], o: number) => {
    v.setUint16(o, 20, true); v.setUint16(o + 2, 0x0800, true); // names are UTF-8
    v.setUint16(o + 8, 0x21, true); v.setUint16(o + 6, 0, true);
    v.setUint32(o + 10, f.crc, true); v.setUint32(o + 14, f.bytes.length, true); v.setUint32(o + 18, f.bytes.length, true); v.setUint16(o + 22, f.n.length, true);
  };
  for (const f of named) {
    starts.push(at);
    v.setUint32(at, 0x04034b50, true); head(f, at + 4);
    out.set(f.n, at + 30); out.set(f.bytes, at + 30 + f.n.length);
    at += 30 + f.n.length + f.bytes.length;
  }
  const dir = at;
  named.forEach((f, i) => {
    v.setUint32(at, 0x02014b50, true); v.setUint16(at + 4, 20, true); head(f, at + 6); v.setUint32(at + 42, starts[i], true);
    out.set(f.n, at + 46);
    at += 46 + f.n.length;
  });
  v.setUint32(at, 0x06054b50, true); v.setUint16(at + 8, named.length, true); v.setUint16(at + 10, named.length, true); v.setUint32(at + 12, at - dir, true); v.setUint32(at + 16, dir, true);
  return out;
}

/** What's in a zip made that way. Anything out of place, and it's refused whole. */
export function unzip(b: Uint8Array): Map<string, Uint8Array> {
  const v = new DataView(b.buffer, b.byteOffset, b.byteLength), dec = new TextDecoder(), out = new Map<string, Uint8Array>();
  let end = b.length - 22;
  while (end >= 0 && end > b.length - 66000 && v.getUint32(end, true) !== 0x06054b50) end--;
  if (end < 0 || v.getUint32(end, true) !== 0x06054b50) throw new Error('not a board');
  const count = v.getUint16(end + 10, true);
  let at = v.getUint32(end + 16, true);
  for (let i = 0; i < count; i++) {
    if (v.getUint32(at, true) !== 0x02014b50 || v.getUint16(at + 10, true) !== 0) throw new Error('not a board');
    const crc = v.getUint32(at + 16, true), size = v.getUint32(at + 24, true), n = v.getUint16(at + 28, true), more = v.getUint16(at + 30, true) + v.getUint16(at + 32, true), from = v.getUint32(at + 42, true);
    const name = dec.decode(b.subarray(at + 46, at + 46 + n)), start = from + 30 + v.getUint16(from + 26, true) + v.getUint16(from + 28, true);
    if (start + size > b.length) throw new Error('cut short');
    const bytes = b.subarray(start, start + size);
    if (crc32(bytes) !== crc) throw new Error('damaged');
    out.set(name, bytes);
    at += 46 + n + more;
  }
  return out;
}
