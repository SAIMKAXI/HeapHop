// Turning values into numbers, conditions, text and other types, and the arithmetic on them.
import { MAX_STRING_CHARS } from "../../types";
import { type Expr, type TypeRef, typeText } from "../ast";
import { fault, StopSignal, unsupported } from "../errors";
import { intKind, SHORT_TYPES, toBig, toWide, WIDE_TYPES, wideArith, type WideOp } from "../numbers";
import { formatDouble } from "../recorder";
import { chr, dbl, kindOf, NULL_PTR, ptr, str, type Value, wide } from "../values";
import { fixedText, generalText } from "./number-text";
import { compileError, exprText, isIter, isK, isPtr, KIND_WORDS, type Seq } from "./support";
import { Machine } from "./machine";

export abstract class Conversions extends Machine {
  // Supplied by the layers above.
  protected abstract ref(e: Expr): string;
  protected abstract braceValue(t: TypeRef, items: Expr[], line: number): Value;
  protected abstract value(e: Expr): Value;
  protected abstract samePlace(a: string | null, b: string | null): boolean;
  protected abstract tryVarAddr(name: string): string | null;
  protected abstract slice(v: Value, type: string): Value;
  protected abstract container(t: TypeRef | null | undefined): Seq | null;
  protected abstract pointerArith(op: string, l: Value, r: Value, le: Expr, re: Expr, line: number): Value;

  /** An array used where a pointer is expected becomes a pointer to that array, as in C++ (`int* p = arr;`, `sort(arr, n)`). */
  protected decay(t: TypeRef, v: Value, e: Expr): Value {
    return t.ptr > 0 && isK(v, "arr") ? ptr(this.ref(e)) : v;
  }

  protected valueFor(t: TypeRef, e: Expr): Value {
    if (e.k === "brace") return this.braceValue(t, e.items, e.line);
    return this.decay(t, this.value(e), e);
  }

  /** Reject a value that was never initialised when the program tries to USE it. */
  protected use(v: Value, e: Expr): Value {
    if (isK(v, "uninit")) {
      throw fault("uninitialised_read", `${exprText(e)} is used here before it was given a value. In real C++ it would hold an unpredictable value.`);
    }
    return v;
  }

  protected num(v: Value, e: Expr): number {
    this.use(v, e);
    if (typeof v === "number") return v;
    if (typeof v === "boolean") return v ? 1 : 0;
    if (isK(v, "dbl")) return v.v;
    if (isK(v, "chr")) return v.c.charCodeAt(0);
    if (isK(v, "wide")) return Number(v.v);
    throw compileError(`${exprText(e)} is ${KIND_WORDS[kindOf(v)]}, but a number is needed here.`, e.line);
  }

  protected int(v: Value, e: Expr): number {
    return Math.trunc(this.num(v, e));
  }

  protected truthy(v: Value, e: Expr): boolean {
    this.use(v, e);
    if (isIter(v)) throw compileError(`${exprText(e)} is an iterator, so it cannot be used as a condition. Compare it with end(), for example it != nums.end().`, e.line);
    if (isPtr(v)) return v.a !== null;
    if (isK(v, "str") || isK(v, "obj") || isK(v, "arr")) throw compileError(`${exprText(e)} cannot be used as a condition.`, e.line);
    return this.num(v, e) !== 0;
  }

  protected equal(l: Value, r: Value): boolean {
    if (isPtr(l) || isPtr(r)) {
      const a = isPtr(l) ? l.a : l === 0 ? null : undefined;
      const b = isPtr(r) ? r.a : r === 0 ? null : undefined;
      return a !== undefined && b !== undefined && this.samePlace(a, b);
    }
    if (this.extended && isK(l, "obj") && isK(r, "obj")) {
      return l.type === r.type && Object.keys(l.f).every((k) => this.equal(l.f[k], r.f[k]));
    }
    if (this.extended && isK(l, "arr") && isK(r, "arr")) {
      return l.e.length === r.e.length && l.e.every((x, i) => this.equal(x, r.e[i]));
    }
    if (isK(l, "str") && isK(r, "str")) return l.s === r.s;
    if ((isK(l, "wide") || isK(r, "wide")) && intKind(l) && intKind(r)) return wideArith("==", l, r) === true;
    const n = (v: Value) => isK(v, "wide") ? Number(v.v) : (typeof v === "number" ? v : typeof v === "boolean" ? (v ? 1 : 0) : isK(v, "dbl") ? v.v : isK(v, "chr") ? v.c.charCodeAt(0) : NaN);
    return n(l) === n(r);
  }

  /** fixed, setprecision(2), setw(5), left... (<iomanip>): change how cout prints. True when `e` was one. */
  protected manipulator(e: Expr): boolean {
    const io = this.io;
    if (e.k === "var" && this.tryVarAddr(e.name) === null) {
      switch (e.name) {
        case "fixed": io.fixed = true; return true;
        case "defaultfloat": io.fixed = false; return true;
        case "scientific": throw unsupported("cout << scientific", e.line, "Use fixed or the default format.");
        case "left": io.left = true; return true;
        case "right": io.left = false; return true;
        case "boolalpha": io.boolalpha = true; return true;
        case "noboolalpha": io.boolalpha = false; return true;
        case "showpoint": case "noshowpoint": case "flush": return true;
      }
      return false;
    }
    if (e.k === "call" && !this.program.functions.some((f) => f.name === e.name)) {
      const arg = () => this.use(this.value(e.args[0]), e.args[0]);
      switch (e.name) {
        case "setprecision": io.precision = this.int(arg(), e.args[0]); return true;
        case "setw": io.width = this.int(arg(), e.args[0]); return true;
        case "setfill": { const c = arg(); io.fill = isK(c, "chr") ? c.c : String.fromCharCode(this.int(c, e.args[0])); return true; }
      }
    }
    return false;
  }

  /** What `cout << v` prints with the stream's current settings. */
  protected formatted(v: Value): string {
    const io = this.io;
    let text: string;
    if (isK(v, "dbl")) text = io.fixed ? fixedText(v.v, io.precision) : generalText(v.v, io.precision);
    else if (typeof v === "boolean" && io.boolalpha) text = v ? "true" : "false";
    else text = this.printed(v);
    if (io.width > text.length) text = io.left ? text + io.fill.repeat(io.width - text.length) : io.fill.repeat(io.width - text.length) + text;
    io.width = 0; // setw lasts for one value
    return text;
  }

  /** Text that `cout << v` prints. */
  protected printed(v: Value): string {
    if (typeof v === "number") return String(v);
    if (typeof v === "boolean") return v ? "1" : "0";
    switch (v.k) {
      case "dbl": return formatDouble(v.v);
      case "chr": return v.c;
      case "str": return v.s;
      case "wide": return v.v.toString();
      case "ptr": {
        if (v.iter) throw compileError("cout cannot print an iterator. Print the element it stands on with *it.", this.line);
        if (v.a === null) return "0";
        const n = Number(v.a.split(".")[0].slice(1));
        return `0x${(n * 0x100).toString(16)}`;
      }
      default: throw compileError("cout cannot print a whole object or array. Print its members one at a time.", this.line);
    }
  }

  /** Short text for a value in a "call" label. */
  protected brief(v: Value): string {
    if (isIter(v) && v.a === null) return "end()";
    if (isPtr(v)) return v.a === null ? "nullptr" : `→${v.a.replace(/\./g, "_")}`;
    if (isK(v, "uninit")) return "?";
    if (isK(v, "obj")) return v.type;
    if (isK(v, "arr")) return "array";
    if (isK(v, "str")) return JSON.stringify(v.s);
    if (isK(v, "chr")) return `'${v.c}'`;
    if (typeof v === "boolean") return String(v);
    if (isK(v, "wide")) return v.v.toString();
    return this.printed(v);
  }

  /** Convert a value to the declared type of the place it is stored in. */
  protected coerce(t: TypeRef, v: Value, line: number): Value {
    if (isK(v, "uninit")) return v;
    if (this.extended && t.base === "auto" && t.ptr === 0) return v; // a lambda's auto parameter
    const bad = () => compileError(`a ${typeText({ ...t, ref: false })} cannot hold ${isIter(v) ? `a ${v.iter}::iterator` : KIND_WORDS[kindOf(v)]}.`, line);
    const iterOf = this.lists.iteratorOf(t);
    if (iterOf) {
      if (isIter(v) && v.iter === iterOf) return v;
      throw bad();
    }
    if (isIter(v)) throw bad();
    if (t.ptr > 0) {
      if (isPtr(v)) return v;
      if (v === 0) return NULL_PTR;
      // const char* name = "Ali";  a C string is kept as the text itself
      if (this.extended && t.ptr === 1 && t.base === "char" && isK(v, "str")) return v;
      throw bad();
    }
    const numeric = typeof v === "number" || typeof v === "boolean" || isK(v, "dbl") || isK(v, "chr") || isK(v, "wide");
    const n = typeof v === "number" ? v : typeof v === "boolean" ? (v ? 1 : 0) : isK(v, "dbl") ? v.v : isK(v, "chr") ? v.c.charCodeAt(0) : isK(v, "wide") ? Number(v.v) : 0;
    if (this.extended) {
      if (Object.hasOwn(WIDE_TYPES, t.base)) { if (!numeric) throw bad(); return toWide(v, t.base); }
      if (Object.hasOwn(SHORT_TYPES, t.base)) {
        if (!numeric) throw bad();
        const x = Number(BigInt.asIntN(32, toBig(v)));
        return SHORT_TYPES[t.base][1] ? x & 0xffff : (x << 16) >> 16;
      }
      if (this.program.enums?.has(t.base)) { if (!numeric) throw bad(); return Number(BigInt.asIntN(32, toBig(v))); }
    }
    switch (t.base) {
      case "int": if (!numeric) throw bad(); return isK(v, "wide") ? Number(BigInt.asIntN(32, v.v)) : Math.trunc(n) | 0;
      case "double": case "float": if (!numeric) throw bad(); return dbl(n);
      case "bool": if (isPtr(v)) return v.a !== null; if (!numeric) throw bad(); return n !== 0;
      case "char": if (!numeric) throw bad(); return isK(v, "chr") ? v : chr(String.fromCharCode(Number(BigInt.asUintN(8, toBig(v)))));
      case "string": if (isK(v, "str")) return v; if (isK(v, "chr")) return str(v.c); throw bad();
      case "void": throw bad();
      default:
        if (isK(v, "obj") && v.type === t.base) return v;
        if (this.extended && isK(v, "obj") && this.isA(v.type, t.base)) return this.slice(v, t.base);
        if (this.extended && isK(v, "arr") && this.container(t)) return v;
        throw bad();
    }
  }

  protected arith(op: string, l: Value, r: Value, le: Expr, re: Expr, line: number): Value {
    if (isK(l, "str") || isK(r, "str")) {
      const text = (v: Value, e: Expr) => {
        if (isK(v, "str")) return v.s;
        if (isK(v, "chr")) return v.c;
        throw compileError(`${exprText(e)} cannot be joined to a string with ${op}.`, line);
      };
      if (op === "+") {
        const [a, b] = [text(l, le), text(r, re)];
        if (a.length + b.length > MAX_STRING_CHARS) {
          throw new StopSignal("truncated", `The string grew past ${MAX_STRING_CHARS} characters, so the trace stops here.`);
        }
        return str(a + b);
      }
      if (isK(l, "str") && isK(r, "str")) {
        switch (op) {
          case "<": return l.s < r.s;
          case ">": return l.s > r.s;
          case "<=": return l.s <= r.s;
          case ">=": return l.s >= r.s;
        }
      }
      throw compileError(`the operator ${op} does not work on strings.`, line);
    }
    if (isIter(l) || isIter(r)) throw compileError(`a list iterator cannot be used with ${op}. Move it one element at a time with ++it or --it, or use std::next(it).`, line);
    if ((isPtr(l) || isPtr(r)) && this.extended) return this.pointerArith(op, l, r, le, re, line);
    if (isPtr(l) || isPtr(r)) throw unsupported("Pointer arithmetic and ordering comparisons between pointers", line, "Use an index (p[i]) or walk the list with ->next.");
    const real = isK(l, "dbl") || isK(r, "dbl");
    if (!real && (isK(l, "wide") || isK(r, "wide"))) {
      this.num(l, le); this.num(r, re); // reports a value that is not a number
      const result = wideArith(op as WideOp, l, r);
      if (result === null) throw fault("division_by_zero", op === "%" ? "This takes a remainder of division by zero." : "This divides by zero.");
      return result;
    }
    const a = this.num(l, le);
    const b = this.num(r, re);
    switch (op) {
      case "+": return real ? dbl(a + b) : (a + b) | 0;
      case "-": return real ? dbl(a - b) : (a - b) | 0;
      case "*": return real ? dbl(a * b) : Math.imul(a, b);
      case "/":
        if (real) return dbl(a / b);
        if (b === 0) throw fault("division_by_zero", "This divides by zero.");
        return Math.trunc(a / b);
      case "%":
        if (real) throw compileError("% needs whole numbers on both sides.", line);
        if (b === 0) throw fault("division_by_zero", "This takes a remainder of division by zero.");
        return a % b;
      case "<": return a < b;
      case ">": return a > b;
      case "<=": return a <= b;
      case ">=": return a >= b;
    }
    throw compileError(`unknown operator ${op}.`, line);
  }

  /** An integer literal: an int, unless it has a suffix (5u, 10LL) or does not fit in one. */
  protected intLiteral(e: Extract<Expr, { k: "int" }>): Value {
    const text = e.text;
    if (!text) return e.v;
    const digits = text.replace(/[lLuU]+$/, "");
    const big = BigInt(digits);
    const suffix = text.slice(digits.length).toLowerCase();
    const u = suffix.includes("u");
    const long = suffix.includes("l");
    if (!u && !long) return big <= BigInt(2147483647) ? Number(big) : wide(big, 64, false);
    if (u && !long && big <= BigInt(4294967295)) return wide(big, 32, true);
    return wide(big, 64, u);
  }

  /** Is the class `type` the class `base`, or derived from it? */
  protected isA(type: string, base: string): boolean {
    for (let c: string | undefined = type; c; c = this.classes.get(c)?.bases?.[0]) if (c === base) return true;
    return false;
  }
}
