// CSV column count, by the brief's scanner, byte for byte.
//
// For each LF-terminated line, output its field count in decimal + LF.
// Scanner: a double-quote toggles the in-quotes flag wherever it stands,
// EXCEPT a double-quote immediately followed by another double-quote while
// inside quotes consumes both as one literal quote and leaves the flag on.
// A comma while the flag is off is a field boundary; count = boundaries + 1
// (an empty line has 1 field). The flag resets at each line. Only LF ends a
// line; every line, the last included, ends with LF, and no line follows it.
//
// Only U+002C (comma), U+0022 (double-quote) and LF matter. In valid UTF-8
// no multibyte sequence contains those bytes, so a single pass over the raw
// bytes is exact — BOM, NUL, other separators and look-alike commas/quotes
// are ordinary bytes that change nothing.
const fs = require("node:fs");
const path = require("node:path");

// The harness mounts /input and /output (and names them in
// MAKEFUN_INPUT_DIR / MAKEFUN_OUTPUT_DIR); grade-local --driver process
// hands over those variables instead of the mounts. The ./input fallback
// only ever applies when neither is present (local runs).
const inDir =
  process.env.MAKEFUN_INPUT_DIR ||
  (fs.existsSync("/input") ? "/input" : "./input");
const outDir =
  process.env.MAKEFUN_OUTPUT_DIR ||
  (fs.existsSync("/output") ? "/output" : "./output");

const name = fs.readdirSync(inDir).find((n) => n.endsWith(".in"));
const id = name.slice(0, -3);
const buf = fs.readFileSync(path.join(inDir, name));

// Output bound: a line of L bytes (LF included) emits digits(fields) + 1
// bytes, and fields <= L, so the emission is at most 2L (worst case the
// empty line: 1 byte in, "1\n" out). Summed over lines the output never
// exceeds 2n, so one exact-size unsafe allocation up front removes the
// per-line capacity check and any growth copy; only the first o bytes are
// ever written out. (Rules cap the input at 12,000,000 bytes anyway.)
const n = buf.length;
const out = Buffer.allocUnsafe(2 * n);
let o = 0;
const digits = new Uint8Array(10);

let inQuotes = false;
let fields = 1;
for (let i = 0; i < n; i++) {
  const b = buf[i];
  // Fast path: every byte that can matter (LF 10, quote 34, comma 44) is
  // <= 44, so one comparison skips ordinary text — letters, digits and
  // all UTF-8 lead/continuation bytes — without the branch chain.
  if (b > 44) continue;
  if (b === 44) {
    if (!inQuotes) fields++;
  } else if (b === 34) {
    // Double-quote: doubled inside quotes is a literal, flag stays on;
    // any other double-quote toggles the flag.
    if (inQuotes && buf[i + 1] === 34) i++;
    else inQuotes = !inQuotes;
  } else if (b === 10) {
    // LF: emit the count, reset for the next line. Small counts (the
    // overwhelming majority of lines) take a branch instead of the
    // divide/modulo digit loop.
    if (fields < 10) {
      out[o++] = 48 + fields;
    } else if (fields < 100) {
      out[o++] = 48 + ((fields / 10) | 0);
      out[o++] = 48 + (fields % 10);
    } else {
      let v = fields;
      let d = 0;
      do {
        digits[d++] = 48 + (v % 10);
        v = (v / 10) | 0;
      } while (v > 0);
      while (d > 0) out[o++] = digits[--d];
    }
    out[o++] = 10;
    fields = 1;
    inQuotes = false;
  }
}

fs.mkdirSync(outDir, { recursive: true });
fs.writeFileSync(path.join(outDir, id + ".out"), out.subarray(0, o));
