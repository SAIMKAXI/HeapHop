// Doubles as text, digit for digit as glibc's printf and cout write them.
import { formatDouble } from "../recorder";

/**
 * round(|v| * 10^k) exactly, ties to even, as glibc's printf rounds: from the double's exact
 * binary value, so 91.25 with one decimal gives 91.2 (JS's toFixed would give 91.3).
 */
export function exactScaled(v: number, k: number): bigint {
  const view = new DataView(new ArrayBuffer(8));
  view.setFloat64(0, Math.abs(v));
  const hi = view.getUint32(0), lo = view.getUint32(4);
  const expBits = (hi >>> 20) & 0x7ff;
  let mant = (BigInt(hi & 0xfffff) << BigInt(32)) | BigInt(lo);
  let e: number;
  if (expBits === 0) e = -1074;
  else { mant |= BigInt(1) << BigInt(52); e = expBits - 1075; }
  const ten = BigInt(10);
  let num = mant * (k >= 0 ? ten ** BigInt(k) : BigInt(1));
  let den = k < 0 ? ten ** BigInt(-k) : BigInt(1);
  if (e >= 0) num <<= BigInt(e); else den <<= BigInt(-e);
  let q = num / den;
  const twice = (num % den) * BigInt(2);
  if (twice > den || (twice === den && q % BigInt(2) === BigInt(1))) q += BigInt(1);
  return q;
}

export const signOf = (v: number) => (v < 0 || Object.is(v, -0) ? "-" : "");

/** printf("%.*f"): a double with `p` digits after the point. */
export function fixedText(v: number, p: number): string {
  if (!Number.isFinite(v)) return formatDouble(v);
  const places = Math.min(Math.max(p, 0), 60);
  let digits = exactScaled(v, places).toString();
  if (places > 0) {
    digits = digits.padStart(places + 1, "0");
    digits = `${digits.slice(0, -places)}.${digits.slice(-places)}`;
  }
  return signOf(v) + digits;
}

/** printf("%.*g"), which cout uses for doubles by default: `p` significant digits, no trailing zeros. */
export function generalText(v: number, p: number): string {
  if (!Number.isFinite(v)) return formatDouble(v);
  const digits = Math.min(Math.max(p === 0 ? 1 : p, 1), 60);
  if (v === 0) return `${signOf(v)}0`;
  let exp = Math.floor(Math.log10(Math.abs(v)));
  let q = exactScaled(v, digits - 1 - exp);
  const ten = BigInt(10);
  if (q >= ten ** BigInt(digits)) { exp++; q = exactScaled(v, digits - 1 - exp); }
  else if (q < ten ** BigInt(digits - 1)) { exp--; q = exactScaled(v, digits - 1 - exp); }
  const d = q.toString();
  const trim = (t: string) => (t.includes(".") ? t.replace(/\.?0+$/, "") : t);
  if (exp < -4 || exp >= digits) {
    const m = trim(d.length > 1 ? `${d[0]}.${d.slice(1)}` : d);
    return `${signOf(v)}${m}e${exp < 0 ? "-" : "+"}${String(Math.abs(exp)).padStart(2, "0")}`;
  }
  const places = digits - 1 - exp;
  const padded = d.padStart(places + 1, "0");
  return signOf(v) + trim(places > 0 ? `${padded.slice(0, -places)}.${padded.slice(-places)}` : padded);
}
