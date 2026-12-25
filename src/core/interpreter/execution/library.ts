// Standard library functions, string methods and reading with cin.
import { MAX_STRING_CHARS } from "../../types";
import { type Expr, typeText } from "../ast";
import { fault, StopSignal, unsupported } from "../errors";
import { toBig } from "../numbers";
import { chr, copyValue, dbl, str, UNINIT, type Value, wide } from "../values";
import { fixedText } from "./number-text";
import { ExitSignal, ThrowSignal } from "./signals";
import { compileError, exprText, isIter, isK, isPtr } from "./support";
import { Callables } from "./callables";

/** glibc's ctype classes, so isdigit('5') gives 2048 as it does with g++ on Linux. */
const CTYPE: Record<string, [number, (c: string) => boolean]> = {
  isupper: [256, (c) => c >= "A" && c <= "Z"],
  islower: [512, (c) => c >= "a" && c <= "z"],
  isalpha: [1024, (c) => /[A-Za-z]/.test(c)],
  isdigit: [2048, (c) => c >= "0" && c <= "9"],
  isxdigit: [4096, (c) => /[0-9A-Fa-f]/.test(c)],
  isspace: [8192, (c) => /[ \t\n\v\f\r]/.test(c)],
  isprint: [16384, (c) => c >= " " && c <= "~"],
  isgraph: [32768, (c) => c > " " && c <= "~"],
  isblank: [1, (c) => c === " " || c === "\t"],
  iscntrl: [2, (c) => c < " " || c === "\x7f"],
  ispunct: [4, (c) => /[!-\/:-@[-`{-~]/.test(c)],
  isalnum: [8, (c) => /[A-Za-z0-9]/.test(c)],
};

/** <cmath> functions that take and give doubles. */
const MATH: Record<string, (...x: number[]) => number> = {
  sqrt: Math.sqrt, cbrt: Math.cbrt, pow: Math.pow, exp: Math.exp, log: Math.log, log2: Math.log2, log10: Math.log10,
  floor: Math.floor, ceil: Math.ceil, round: (x) => (x < 0 ? -Math.round(-x) : Math.round(x)), trunc: Math.trunc,
  fabs: Math.abs, fmod: (a, b) => a % b, hypot: Math.hypot, sin: Math.sin, cos: Math.cos, tan: Math.tan,
  atan: Math.atan, atan2: Math.atan2, fmax: Math.max, fmin: Math.min,
};

export abstract class Library extends Callables {
  /** Read one value from the program input into an lvalue. Returns the text that was consumed. */
  protected readInput(target: Expr, wholeLine: boolean, line: number): string {
    const addr = this.ref(target);
    const t = this.mem.typeAt(addr);
    const out = (what: string) => new StopSignal("truncated",
      `Line ${line} waits for input (${exprText(target)}), but ${what}. Put the values the program should read in the "Program input" box, in order, and run again.`);
    if (!t || t.isArray) throw compileError(`cin cannot read into ${exprText(target)}.`, line);
    const base = t.type.ptr > 0 ? "pointer" : t.type.base;

    if (wholeLine) {
      if (base !== "string") throw compileError("getline needs a string variable.", line);
      const text = this.stdin.line();
      if (text === null) throw out("the input box has no more lines");
      this.mem.write(addr, str(text));
      return text;
    }
    if (base === "char") {
      const c = this.stdin.char();
      if (c === null) throw out("the input box has no more values");
      this.mem.write(addr, chr(c));
      return c;
    }
    const token = this.stdin.token();
    if (token === null) throw out("the input box has no more values");
    switch (base) {
      case "string":
        this.mem.write(addr, str(token));
        return token;
      case "int": case "bool": {
        if (!/^[+-]?\d+$/.test(token)) throw out(`the next input is "${token}", which is not a whole number`);
        const n = parseInt(token, 10);
        this.mem.write(addr, base === "bool" ? n !== 0 : n | 0);
        return token;
      }
      case "long": case "long long": case "unsigned int": case "unsigned long": case "unsigned long long": case "size_t":
      case "short": case "unsigned short": {
        if (!this.extended) break;
        if (!/^[+-]?\d+$/.test(token)) throw out(`the next input is "${token}", which is not a whole number`);
        this.mem.write(addr, this.coerce(t.type, wide(BigInt(token), 64, false), line));
        return token;
      }
      case "double": case "float": {
        if (!/^[+-]?(\d+\.?\d*|\.\d+)$/.test(token)) throw out(`the next input is "${token}", which is not a number`);
        this.mem.write(addr, dbl(parseFloat(token)));
        return token;
      }
    }
    throw compileError(`cin cannot read a ${typeText({ ...t.type, ref: false })}.`, line);
  }

  /** The standard functions lab code uses (std::max in the AVL lab, swap in sorting). A program's own function of the same name wins. */
  protected library(e: Extract<Expr, { k: "call" }>): Value | undefined {
    if (["next", "prev", "advance", "distance", "find"].includes(e.name)) {
      const result = this.iteratorLibrary(e);
      if (result !== undefined) return result;
    }
    if (this.extended) {
      const result = this.extendedLibrary(e);
      if (result !== undefined) return result;
    }
    if (this.extended && (e.name === "max" || e.name === "min") && e.args.length === 1 && e.args[0].k === "brace") {
      // max({a, b, c})
      const items = e.args[0].items.map((x) => this.use(this.value(x), x));
      if (items.length === 0) throw compileError(`${e.name}({}) needs at least one value.`, e.line);
      return items.reduce((best, x) => (e.name === "max" ? this.less(best, x, e.line) : this.less(x, best, e.line)) ? x : best);
    }
    const LIBRARY: Record<string, number> = { max: 2, min: 2, abs: 1, swap: 2 };
    const arity = Object.hasOwn(LIBRARY, e.name) ? LIBRARY[e.name] : undefined;
    if (arity === undefined) return undefined;
    if (e.args.length !== arity) throw compileError(`${e.name}() takes ${arity} argument${arity === 1 ? "" : "s"}.`, e.line);
    const [a, b] = e.args;
    if (e.name === "swap") {
      const [ra, rb] = [this.ref(a), this.ref(b)];
      const [va, vb] = [this.mem.read(ra), this.mem.read(rb)];
      this.mem.write(ra, copyValue(vb));
      this.mem.write(rb, copyValue(va));
      return UNINIT;
    }
    const x = this.use(this.value(a), a);
    if (e.name === "abs" && isK(x, "wide")) return wide(x.v < BigInt(0) ? -x.v : x.v, x.bits, x.u);
    if (e.name === "abs") return isK(x, "dbl") ? dbl(Math.abs(x.v)) : Math.abs(this.num(x, a)) | 0;
    const y = this.use(this.value(b), b);
    // Like std::max and std::min: on a tie the first argument is returned.
    if (this.extended) {
      const later = this.truthy(this.arith(e.name === "max" ? "<" : ">", x, y, a, b, e.line), a);
      return later ? y : x;
    }
    const [nx, ny] = [this.num(x, a), this.num(y, b)];
    return (e.name === "max" ? ny > nx : ny < nx) ? y : x;
  }

  /** The standard functions only the extended mode knows: <cmath>, <cctype>, <cstdlib>, <string>... */
  protected extendedLibrary(e: Extract<Expr, { k: "call" }>): Value | undefined {
    const n = e.name;
    const arg = (i: number) => {
      if (!e.args[i]) throw compileError(`${n}() needs more arguments.`, e.line);
      return this.use(this.value(e.args[i]), e.args[i]);
    };
    if (Object.hasOwn(MATH, n)) return dbl(MATH[n](...e.args.map((x, i) => this.num(arg(i), x))));
    if (Object.hasOwn(CTYPE, n)) {
      const c = String.fromCharCode(this.int(arg(0), e.args[0]) & 0xff);
      const [bit, test] = CTYPE[n];
      return test(c) ? bit : 0;
    }
    switch (n) {
      case "toupper": case "tolower": {
        const code = this.int(arg(0), e.args[0]);
        const c = String.fromCharCode(code & 0xff);
        return /[a-zA-Z]/.test(c) ? (n === "toupper" ? c.toUpperCase() : c.toLowerCase()).charCodeAt(0) : code;
      }
      case "rand": return this.random.next();
      case "srand": this.random.seed(Number(BigInt.asUintN(32, toBig(arg(0))))); return UNINIT;
      case "time": return wide(BigInt(Math.floor(Date.now() / 1000)), 64, false);
      case "exit": throw new ExitSignal(e.args.length > 0 ? this.int(arg(0), e.args[0]) : 0);
      case "to_string": {
        const v = arg(0);
        if (isK(v, "dbl")) return str(fixedText(v.v, 6));
        if (isK(v, "chr")) return str(String(v.c.charCodeAt(0)));
        return str(isK(v, "wide") ? v.v.toString() : String(this.num(v, e.args[0])));
      }
      case "stoi": case "stol": case "stoll": case "atoi": case "stoul": case "stoull": {
        const v = arg(0);
        const t = isK(v, "str") ? v.s : "";
        const m = /^\s*([+-]?\d+)/.exec(t);
        if (!m) return this.throwStd("invalid_argument", n);
        const big = BigInt(m[1]);
        if (n === "stoi" || n === "atoi") {
          if (big > BigInt(2147483647) || big < BigInt(-2147483648)) return this.throwStd("out_of_range", n);
          return Number(big);
        }
        return wide(big, 64, n.includes("u"));
      }
      case "stod": case "stof": case "atof": {
        const v = arg(0);
        const f = parseFloat(isK(v, "str") ? v.s : "");
        if (Number.isNaN(f)) return this.throwStd("invalid_argument", n);
        return dbl(f);
      }
      case "getline": {
        // while (getline(cin, line))
        if (e.args.length !== 2 || e.args[0].k !== "var" || e.args[0].name !== "cin") throw unsupported("getline from anything other than cin", e.line);
        if (this.cinFailed) return false;
        const addr = this.ref(e.args[1]);
        const line = this.stdin.line();
        if (line === null) { this.cinFailed = true; return false; }
        this.mem.write(addr, str(line));
        this.step("input", e.line, `${this.srcLine(e.line)}  ←  ${line === "" ? "(empty line)" : line}`, { input: line });
        return true;
      }
      case "cin.clear": this.cinFailed = false; return UNINIT;
      case "make_pair": {
        if (e.args.length !== 2) throw compileError("make_pair() takes two values.", e.line);
        const [a, b] = [arg(0), arg(1)];
        const ta = e.args[0].k === "string" ? { base: "string", ptr: 0, ref: false } : this.exprType(e.args[0]) ?? this.typeOfValue(a);
        const tb = e.args[1].k === "string" ? { base: "string", ptr: 0, ref: false } : this.exprType(e.args[1]) ?? this.typeOfValue(b);
        const name = `pair<${typeText({ ...ta, ref: false })}, ${typeText({ ...tb, ref: false })}>`;
        const cls = this.classes.get(name)!;
        const f: Record<string, Value> = Object.create(null);
        f.first = this.coerce(cls.fields[0].type, copyValue(a), e.line);
        f.second = this.coerce(cls.fields[1].type, copyValue(b), e.line);
        return { k: "obj", type: name, f };
      }
      case "gcd": case "__gcd": case "lcm": {
        let [a, b] = [Math.abs(this.int(arg(0), e.args[0])), Math.abs(this.int(arg(1), e.args[1]))];
        const [x, y] = [a, b];
        while (b) [a, b] = [b, a % b];
        return n === "lcm" ? (a === 0 ? 0 : (x / a) * y) : a;
      }
      case "distance": {
        const [a, b] = [arg(0), arg(1)];
        if (isPtr(a) && isPtr(b)) return this.pointerArith("-", b, a, e.args[1], e.args[0], e.line);
        return undefined;
      }
      case "next": case "prev": {
        const a = arg(0);
        if (!isPtr(a) || isIter(a)) return undefined;
        const k = e.args[1] ? this.int(arg(1), e.args[1]) : 1;
        return this.pointerArith(n === "next" ? "+" : "-", a, k, e.args[0], e.args[1] ?? { k: "int", v: 1, line: e.line }, e.line);
      }
    }
    return undefined;
  }

  /** Throw one of the standard exceptions (out_of_range, invalid_argument...) the way the library does. */
  protected throwStd(type: string, what: string): never {
    const f: Record<string, Value> = Object.create(null);
    f.message = str(what);
    throw new ThrowSignal({ k: "obj", type, f }, { base: type, ptr: 0, ref: false }, this.line);
  }

  /** string methods the extended mode has: s.push_back('x'), s.substr(1, 3), s.find("ab")... */
  protected stringMethod(e: Extract<Expr, { k: "mcall" }>, s: string, temporary: boolean): Value {
    const arg = (i: number) => this.use(this.value(e.args[i]), e.args[i]);
    const text = (v: Value, at: Expr) => (isK(v, "str") ? v.s : isK(v, "chr") ? v.c : (() => { throw compileError(`${exprText(at)} is not a string or a character.`, e.line); })());
    const npos = wide(BigInt(2) ** BigInt(64) - BigInt(1), 64, true);
    const index = (v: Value | undefined, at: Expr | undefined, max: number) => {
      if (v === undefined) return undefined;
      const n = this.num(v, at!);
      return n > max ? max : n;
    };
    const change = (next: string): Value => {
      if (temporary) throw compileError(`${e.method}() changes the string, so it needs a string variable.`, e.line);
      if (next.length > MAX_STRING_CHARS) throw new StopSignal("truncated", `The string grew past ${MAX_STRING_CHARS} characters, so the trace stops here.`);
      this.mem.write(this.ref(e.obj), str(next));
      return UNINIT;
    };
    const outOfRange = (what: string) => this.throwStd("out_of_range", what);
    switch (e.method) {
      case "push_back": return change(s + text(arg(0), e.args[0]));
      case "append": return change(s + text(arg(0), e.args[0]));
      case "pop_back":
        if (s.length === 0) throw fault("out_of_bounds", `${exprText(e.obj)}.pop_back() is called on an empty string.`);
        return change(s.slice(0, -1));
      case "clear": return change("");
      case "front": case "back":
        if (s.length === 0) throw fault("out_of_bounds", `${exprText(e.obj)}.${e.method}() is called on an empty string.`);
        return chr(e.method === "front" ? s[0] : s[s.length - 1]);
      case "at": {
        const i = this.num(arg(0), e.args[0]);
        if (i < 0 || i >= s.length) return outOfRange(`basic_string::at: __n (which is ${i}) >= this->size() (which is ${s.length})`);
        return chr(s[i]);
      }
      case "substr": {
        const pos = e.args.length > 0 ? this.num(arg(0), e.args[0]) : 0;
        if (pos > s.length) return outOfRange(`basic_string::substr: __pos (which is ${pos}) > this->size() (which is ${s.length})`);
        const len = e.args.length > 1 ? index(arg(1), e.args[1], s.length)! : s.length;
        return str(s.substr(pos, len));
      }
      case "find": case "rfind": {
        const needle = text(arg(0), e.args[0]);
        const from = e.args.length > 1 ? this.num(arg(1), e.args[1]) : undefined;
        const at = e.method === "find" ? s.indexOf(needle, from ?? 0) : s.lastIndexOf(needle, from ?? Infinity);
        return at < 0 ? npos : wide(BigInt(at), 64, true);
      }
      case "insert": {
        const pos = this.num(arg(0), e.args[0]);
        if (pos > s.length) return outOfRange(`basic_string::insert: __pos (which is ${pos}) > this->size() (which is ${s.length})`);
        return change(s.slice(0, pos) + text(arg(1), e.args[1]) + s.slice(pos));
      }
      case "erase": {
        const pos = e.args.length > 0 ? this.num(arg(0), e.args[0]) : 0;
        if (pos > s.length) return outOfRange(`basic_string::erase: __pos (which is ${pos}) > this->size() (which is ${s.length})`);
        const len = e.args.length > 1 ? index(arg(1), e.args[1], s.length)! : s.length;
        return change(s.slice(0, pos) + s.slice(pos + len));
      }
      case "c_str": case "data": return str(s);
      case "compare": {
        const o = text(arg(0), e.args[0]);
        return s < o ? -1 : s > o ? 1 : 0;
      }
      default: throw unsupported(`The string method ${e.method}()`, e.line);
    }
  }

  /**
   * `while (cin >> x)`: read like `cin >> x;`, but at the end of the input, or when the text
   * is not a number, give false instead of stopping, as a real stream does.
   */
  protected cinRead(e: Extract<Expr, { k: "cinRead" }>): boolean {
    if (this.cinFailed) return false;
    const consumed: string[] = [];
    for (const target of e.targets) {
      const got = this.readInputSoft(target, e.line);
      if (got === null) { this.cinFailed = true; break; }
      consumed.push(got);
    }
    if (consumed.length > 0) {
      this.line = e.line;
      const shown = consumed.join(" ");
      this.step("input", e.line, `${this.srcLine(e.line)}  ←  ${shown}`, { input: shown });
    }
    return !this.cinFailed;
  }

  /** One read for cinRead: the text consumed, or null if the read failed. */
  protected readInputSoft(target: Expr, line: number): string | null {
    const at = this.stdin.mark();
    try {
      return this.readInput(target, false, line);
    } catch (err) {
      if (!(err instanceof StopSignal)) throw err;
      // A word where a number was expected: C++ stores 0 and leaves the word unread.
      const addr = this.ref(target);
      const t = this.mem.typeAt(addr);
      this.stdin.reset(at);
      const next = this.stdin.token();
      this.stdin.reset(at);
      if (next !== null && t && t.type.ptr === 0 && t.type.base !== "string") this.mem.write(addr, this.coerce(t.type, 0, line));
      return null;
    }
  }
}
