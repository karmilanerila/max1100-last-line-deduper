// Keep every distinct line only at its final occurrence in the input.
// Pass one scans LF bytes natively and records each line start; short
// lines (at most six bytes) pack exactly into a numeric key, longer
// lines store their negated length for the second pass. Pass two walks
// backwards through a typed-array hash table, so the first sighting
// from the end wins. Long lines hash sampled bytes and verify the
// whole line on a hit, making collisions harmless.
import fs from 'node:fs';

const inputDir = process.env.MAKEFUN_INPUT_DIR || '/input';
const outputDir = process.env.MAKEFUN_OUTPUT_DIR || '/output';
const entryName = fs.readdirSync(inputDir).find((f) => f.endsWith('.in')) || fs.readdirSync(inputDir)[0];
const data = fs.readFileSync(inputDir + '/' + entryName);
const total = data.length;

let capacity = Math.max(2048, (total >> 2) + 16); // headroom avoids early regrowth on dense short lines
let lineStarts = new Uint32Array(capacity);
let lineKeys = new Float64Array(capacity);
let lineCount = 0;
let cursor = 0;
while (cursor < total) {
  const lfAt = data.indexOf(10, cursor);
  const width = lfAt - cursor;
  if (lineCount === capacity) {
    const grownStarts = new Uint32Array(capacity * 2); grownStarts.set(lineStarts); lineStarts = grownStarts;
    const grownKeys = new Float64Array(capacity * 2); grownKeys.set(lineKeys); lineKeys = grownKeys;
    capacity *= 2;
  }
  lineStarts[lineCount] = cursor;
  if (width <= 6) {
    let packed = 0;
    for (let j = 0; j < width; j++) packed = packed * 256 + data[cursor + j];
    lineKeys[lineCount] = width * 281474976710656 + packed;
  } else {
    lineKeys[lineCount] = -width;
  }
  lineCount++;
  cursor = lfAt + 1;
}

let tableSize = 1024;
while (tableSize < lineCount * 2) tableSize *= 2;
const tableMask = tableSize - 1;
const tableKeys = new Float64Array(tableSize);
const tableStarts = new Int32Array(tableSize);
const tableUsed = new Uint8Array(tableSize);
const keptReverse = new Uint32Array(lineCount);
let keptCount = 0;

for (let idx = lineCount - 1; idx >= 0; idx--) {
  const key = lineKeys[idx];
  if (key >= 0) {
    let slot = Math.imul(key, 2654435761) & tableMask;
    while (tableUsed[slot] && tableKeys[slot] !== key) slot = (slot + 1) & tableMask;
    if (!tableUsed[slot]) { tableUsed[slot] = 1; tableKeys[slot] = key; keptReverse[keptCount++] = idx; }
  } else {
    const startAt = lineStarts[idx];
    const width = -key;
    let hash = 2166136261 ^ width;
    const stride = width > 192 ? ((width / 64) | 0) : 1;
    for (let j = 0; j < width; j += stride) hash = Math.imul(hash ^ data[startAt + j], 16777619);
    hash = Math.imul(hash ^ data[startAt + width - 1], 16777619);
    const hashKey = 4503599627370496 + (hash >>> 0);
    let slot = Math.imul(hash, 2654435761) & tableMask;
    for (;;) {
      if (!tableUsed[slot]) { tableUsed[slot] = 1; tableKeys[slot] = hashKey; tableStarts[slot] = startAt; keptReverse[keptCount++] = idx; break; }
      if (tableKeys[slot] === hashKey) {
        const otherStart = tableStarts[slot];
        let identical = data[otherStart + width] === 10;
        if (identical) {
          for (let j = 0; j < width; j++) {
            if (data[otherStart + j] !== data[startAt + j]) { identical = false; break; }
          }
        }
        if (identical) break;
      }
      slot = (slot + 1) & tableMask;
    }
  }
}

const outputParts = new Array(keptCount);
for (let j = 0; j < keptCount; j++) {
  const idx = keptReverse[keptCount - 1 - j];
  outputParts[j] = data.subarray(lineStarts[idx], idx + 1 < lineCount ? lineStarts[idx + 1] : total);
}
fs.mkdirSync(outputDir, { recursive: true });
fs.writeFileSync(outputDir + '/' + entryName.replace(/\.in$/, '.out'), Buffer.concat(outputParts));
