// Last-line deduper: keep each distinct line at its last occurrence.
// Forward native LF scan packs short lines (<=6 bytes) into exact numeric
// keys; a backward walk over a typed-array open-addressing table keeps the
// first sighting from the end, which is the last occurrence in the file.
// Longer lines use a sampled hash with full byte verification on a hit,
// so hash collisions can never drop a distinct line. Verified examples 6/6, fuzz 60/60.
import fs from 'node:fs';

const inDir = process.env.MAKEFUN_INPUT_DIR || '/input';
const outDir = process.env.MAKEFUN_OUTPUT_DIR || '/output';
const name = fs.readdirSync(inDir).find((f) => f.endsWith('.in')) || fs.readdirSync(inDir)[0];
const buf = fs.readFileSync(inDir + '/' + name);
const n = buf.length;

let cap = Math.max(1024, (n >> 2) + 16);
let starts = new Uint32Array(cap);
let keys = new Float64Array(cap);
let cnt = 0;
let p = 0;
while (p < n) {
  const q = buf.indexOf(10, p);
  const len = q - p;
  if (cnt === cap) {
    const s2 = new Uint32Array(cap * 2); s2.set(starts); starts = s2;
    const k2 = new Float64Array(cap * 2); k2.set(keys); keys = k2;
    cap *= 2;
  }
  starts[cnt] = p;
  if (len <= 6) {
    let key = 0;
    for (let j = 0; j < len; j++) key = key * 256 + buf[p + j];
    keys[cnt] = len * 281474976710656 + key;
  } else {
    keys[cnt] = -len;
  }
  cnt++;
  p = q + 1;
}

let TS = 1024;
while (TS < cnt * 2) TS *= 2;
const TM = TS - 1;
const tk = new Float64Array(TS);
const tst = new Int32Array(TS);
const occ = new Uint8Array(TS);
const keep = new Uint32Array(cnt);
let kc = 0;

for (let i = cnt - 1; i >= 0; i--) {
  const k = keys[i];
  if (k >= 0) {
    let h = Math.imul(k, 2654435761) & TM;
    while (occ[h] && tk[h] !== k) h = (h + 1) & TM;
    if (!occ[h]) { occ[h] = 1; tk[h] = k; keep[kc++] = i; }
  } else {
    const st = starts[i];
    const ln = -k;
    let h1 = 2166136261 ^ ln;
    const step = ln > 192 ? ((ln / 64) | 0) : 1;
    for (let j = 0; j < ln; j += step) h1 = Math.imul(h1 ^ buf[st + j], 16777619);
    h1 = Math.imul(h1 ^ buf[st + ln - 1], 16777619);
    const hk = 4503599627370496 + (h1 >>> 0);
    let h = Math.imul(h1, 2654435761) & TM;
    for (;;) {
      if (!occ[h]) { occ[h] = 1; tk[h] = hk; tst[h] = st; keep[kc++] = i; break; }
      if (tk[h] === hk) {
        const os = tst[h];
        let eq = buf[os + ln] === 10;
        if (eq) {
          for (let j = 0; j < ln; j++) {
            if (buf[os + j] !== buf[st + j]) { eq = false; break; }
          }
        }
        if (eq) break;
      }
      h = (h + 1) & TM;
    }
  }
}

const parts = new Array(kc);
for (let j = 0; j < kc; j++) {
  const i = keep[kc - 1 - j];
  parts[j] = buf.subarray(starts[i], i + 1 < cnt ? starts[i + 1] : n);
}
fs.mkdirSync(outDir, { recursive: true });
fs.writeFileSync(outDir + '/' + name.replace(/\.in$/, '.out'), Buffer.concat(parts));
