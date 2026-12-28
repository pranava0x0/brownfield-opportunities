// Column storage for site facts: one typed array per fact, bytes of multi-byte
// values grouped by significance so the file compresses well. The build writes
// with encode(); the browser and the tests read with decode(). Ranking in the
// build runs on decoded values, so the browser recomputes the same numbers.
import {FAR} from "./engine.mjs";

// kind: d10 distance in tenths (0..6553 mi), d100 in hundredths (0..655 mi), n10 other number in tenths,
//       u16 whole number, u32 whole number, f32 real, b8 yes/no, e8 one of a list
const BYTES = {d10: 2, d100: 2, n10: 2, u16: 2, u32: 4, f32: 4, i32: 4, b8: 1, e8: 1};
const NULL16 = 65535, FAR16 = 65534, NULL32 = 4294967295, NULL8 = 255;

export function kindOf(name, sample) {
  if (typeof sample === "boolean") return "b8";
  if (typeof sample === "string") return "e8";
  if (name === "lat" || name === "lon") return "i32";
  // Plant distances are tested against a 1-mile limit, and 1.03 must not round to 1.0.
  if (/^p?ret_mi$/.test(name)) return "d100";
  if (/_mi$/.test(name)) return "d10";
  if (/_kv$|^ghi$|^nri$/.test(name)) return "n10";
  if (/_year$|_mw$|^band$|^structures$|^homes$/.test(name)) return "u16";
  if (/^pop|^labor$|_jobs$|^popd$/.test(name)) return "u32";
  return "f32";
}

function shuffle(view, width) {            // [a0 a1][b0 b1] -> [a0 b0][a1 b1]
  const n = view.length / width, out = new Uint8Array(view.length);
  for (let i = 0; i < n; i++) for (let b = 0; b < width; b++) out[b * n + i] = view[i * width + b];
  return out;
}
function unshuffle(view, width) {
  const n = view.length / width, out = new Uint8Array(view.length);
  for (let i = 0; i < n; i++) for (let b = 0; b < width; b++) out[i * width + b] = view[b * n + i];
  return out;
}

// rows: array of objects. columns: [{name, kind, values?}] (values = list for e8).
// Returns {bytes, columns} where each column gains offset and length.
export function encode(rows, columns) {
  const n = rows.length, parts = [], meta = [];
  let offset = 0;
  for (const col of columns) {
    const w = BYTES[col.kind];
    const buf = new ArrayBuffer(n * w), dv = new DataView(buf);
    for (let i = 0; i < n; i++) {
      const v = rows[i][col.name];
      const none = v === null || v === undefined || (typeof v === "number" && !Number.isFinite(v));
      switch (col.kind) {
        case "d10": dv.setUint16(i * 2, none ? NULL16 : v >= FAR ? FAR16 : Math.min(FAR16 - 1, Math.round(v * 10)), true); break;
        case "d100": dv.setUint16(i * 2, none ? NULL16 : v >= FAR ? FAR16 : Math.min(FAR16 - 1, Math.round(v * 100)), true); break;
        case "n10": dv.setUint16(i * 2, none ? NULL16 : Math.min(NULL16 - 1, Math.max(0, Math.round(v * 10))), true); break;
        case "u16": dv.setUint16(i * 2, none ? NULL16 : Math.min(NULL16 - 1, Math.max(0, Math.round(v))), true); break;
        case "u32": dv.setUint32(i * 4, none ? NULL32 : Math.min(NULL32 - 1, Math.max(0, Math.round(v))), true); break;
        case "i32": dv.setInt32(i * 4, none ? -2147483648 : Math.round(v * 1e5), true); break;
        case "f32": dv.setFloat32(i * 4, none ? NaN : v, true); break;
        case "b8": dv.setUint8(i, none ? NULL8 : v ? 1 : 0); break;
        case "e8": { const k = none ? -1 : col.values.indexOf(v); dv.setUint8(i, k < 0 ? NULL8 : k); break; }
        default: throw new Error(`unknown column kind ${col.kind}`);
      }
    }
    const bytes = w > 1 ? shuffle(new Uint8Array(buf), w) : new Uint8Array(buf);
    parts.push(bytes);
    meta.push({...col, offset, length: bytes.length});
    offset += bytes.length;
  }
  const out = new Uint8Array(offset);
  let p = 0;
  for (const b of parts) { out.set(b, p); p += b.length; }
  return {bytes: out, columns: meta};
}

// Returns {name: array}. Numbers come back as Float64Array with NaN for
// "not on record"; yes/no as Int8Array (1, 0, -1); lists as arrays of strings.
export function decode(bytes, columns, n) {
  const out = {};
  for (const col of columns) {
    const w = BYTES[col.kind];
    const raw = bytes.subarray(col.offset, col.offset + col.length);
    const dv = new DataView((w > 1 ? unshuffle(raw, w) : raw.slice()).buffer);
    if (col.kind === "b8") {
      const a = new Int8Array(n);
      for (let i = 0; i < n; i++) { const v = dv.getUint8(i); a[i] = v === NULL8 ? -1 : v; }
      out[col.name] = a; continue;
    }
    if (col.kind === "e8") {
      const a = new Array(n);
      for (let i = 0; i < n; i++) { const v = dv.getUint8(i); a[i] = v === NULL8 ? null : col.values[v]; }
      out[col.name] = a; continue;
    }
    const a = new Float64Array(n);
    for (let i = 0; i < n; i++) {
      let v;
      switch (col.kind) {
        case "d10": v = dv.getUint16(i * 2, true); v = v === NULL16 ? NaN : v === FAR16 ? FAR : v / 10; break;
        case "d100": v = dv.getUint16(i * 2, true); v = v === NULL16 ? NaN : v === FAR16 ? FAR : v / 100; break;
        case "n10": v = dv.getUint16(i * 2, true); v = v === NULL16 ? NaN : v / 10; break;
        case "u16": v = dv.getUint16(i * 2, true); v = v === NULL16 ? NaN : v; break;
        case "u32": v = dv.getUint32(i * 4, true); v = v === NULL32 ? NaN : v; break;
        case "i32": v = dv.getInt32(i * 4, true); v = v === -2147483648 ? NaN : v / 1e5; break;
        default: v = dv.getFloat32(i * 4, true);
      }
      a[i] = v;
    }
    out[col.name] = a;
  }
  return out;
}

// Site objects from decoded columns, with null for "not on record".
export function toSites(cols, n, extra = {}) {
  const names = Object.keys(cols);
  const sites = new Array(n);
  for (let i = 0; i < n; i++) {
    const s = {i};
    for (const name of names) {
      const a = cols[name], v = a[i];
      s[name] = a instanceof Int8Array ? (v === -1 ? null : v === 1) : a instanceof Float64Array ? (Number.isNaN(v) ? null : v) : v;
    }
    for (const k in extra) s[k] = extra[k][i];
    sites[i] = s;
  }
  return sites;
}

// Interleave the bits of two 16-bit numbers: nearby points get nearby keys.
export function morton(x, y) {
  const spread = v => { v &= 0xffff; v = (v | (v << 8)) & 0x00ff00ff; v = (v | (v << 4)) & 0x0f0f0f0f; v = (v | (v << 2)) & 0x33333333; return (v | (v << 1)) & 0x55555555; };
  return ((spread(y) << 1) | spread(x)) >>> 0;
}

// Which of the 256 detail files holds a site.
export const shardOf = id => { let h = 2166136261; for (let i = 0; i < id.length; i++) { h ^= id.charCodeAt(i); h = Math.imul(h, 16777619); } return ((h >>> 0) & 0x3ff).toString(16).padStart(3, "0"); };
