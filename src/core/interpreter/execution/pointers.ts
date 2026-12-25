// Where things live: variables, what a pointer or an expression refers to, and pointers into arrays.
import type { Expr } from "../ast";
import { fault } from "../errors";
import { LIMIT_CONSTANTS } from "../numbers";
import { ptr, type Ptr, type Value, wide } from "../values";
import { compileError, exprText, isIter, isK, isPtr, type Seq } from "./support";
import { Conversions } from "./conversions";

export abstract class Pointers extends Conversions {
  // Supplied by the layers above.
  protected abstract mapEntry(addr: string, b: Extract<Seq, { kind: "map" }>, key: Value, create: boolean, line: number): string | null;
  protected abstract throwStd(type: string, what: string): never;
  protected abstract kindWord(b: Seq): string;

  protected varAddr(name: string, line: number): string {
    const addr = this.tryVarAddr(name);
    if (addr !== null) return addr;
    throw compileError(`"${name}" is not declared here.`, line);
  }

  /** Where a variable name refers to, in C++'s order: locals, statics, members, globals. */
  protected tryVarAddr(name: string): string | null {
    const frame = this.mem.top();
    const slot = this.mem.findSlot(frame, name);
    if (slot) return this.mem.slotAddr(frame, slot);
    for (let o = frame.outer; o; o = o.outer) {
      // a lambda uses the variables of the function it was written in
      const captured = this.mem.findSlot(o, name);
      if (captured && this.mem.frames.includes(o)) return this.mem.slotAddr(o, captured);
    }
    const local = this.staticSlots.get(`${frame.name}::${name}`);
    if (local) return local;
    if (frame.thisAddr && frame.className && this.classes.get(frame.className)?.fields.some((f) => f.name === name)) {
      return `${frame.thisAddr}.${name}`; // a member used by its bare name inside a method
    }
    for (let c = frame.className ? this.classes.get(frame.className) : undefined; c; c = c.bases ? this.classes.get(c.bases[0]) : undefined) {
      const member = this.staticSlots.get(`${c.name}::${name}`);
      if (member) return member;
    }
    if (name.includes("::")) {
      const qualified = this.staticSlots.get(name);
      if (qualified) return qualified;
    }
    if (this.hasGlobals && frame !== this.mem.frames[0]) {
      const g = this.mem.findSlot(this.mem.frames[0], name);
      if (g) return this.mem.slotAddr(this.mem.frames[0], g);
    }
    return null;
  }

  /** A named constant: an enumerator, or (extended mode) INT_MAX and the other library constants. */
  protected constant(name: string): Value | undefined {
    if (!this.extended) return undefined;
    const c = this.program.constants?.get(name);
    if (c !== undefined) return c;
    return Object.hasOwn(LIMIT_CONSTANTS, name) ? LIMIT_CONSTANTS[name] : undefined;
  }

  protected checkPointer(v: Value, e: Expr): string {
    if (isK(v, "uninit")) {
      throw fault("uninitialised_pointer", `${exprText(e)} was never given a value, so it does not point at a real object. Following it is an error.`);
    }
    if (!isPtr(v)) throw compileError(`${exprText(e)} is not a pointer, so -> and * cannot be used on it.`, e.line);
    if (v.a === null) {
      throw fault("null_dereference", `${exprText(e)} is nullptr, so there is no object to reach through it.`);
    }
    return v.a;
  }

  /** Address of the object a pointer expression points at. */
  protected pointee(e: Expr): string {
    return this.pointeeOf(this.value(e), e);
  }

  /** Same, for a value already computed. For a list iterator: the element it stands on. */
  protected pointeeOf(v: Value, e: Expr): string {
    if (isIter(v)) return this.lists.elem(v, exprText(e));
    const a = this.checkPointer(v, e);
    const target = this.mem.read(a); // faults if the memory is gone
    return isK(target, "arr") ? `${a}.0` : a; // p->x on a heap array means element 0
  }

  /** Address of an lvalue expression. */
  protected ref(e: Expr): string {
    switch (e.k) {
      case "var": return this.varAddr(e.name, e.line);
      case "member": return `${e.arrow ? this.pointee(e.obj) : this.ref(e.obj)}.${e.field}`;
      case "deref": return this.pointee(e.e);
      case "value":
        if (e.at) return e.at;
        throw compileError("this expression cannot be assigned to or have its address taken.", e.line);
      case "mcall": {
        if (this.extended && ["front", "back", "top", "at"].includes(e.method)) {
          // v.back() = 5;  s.top()++;  m.at(k) += 1;
          const la = e.arrow ? this.pointee(e.obj) : this.ref(e.obj);
          const placed = this.mem.typeAt(la);
          const box = placed && !placed.isArray ? this.container(placed.type) : null;
          if (box) {
            if (e.method === "at") {
              const key = this.use(this.value(e.args[0]), e.args[0]);
              if (box.kind === "map") {
                const where = this.mapEntry(la, box as Extract<Seq, { kind: "map" }>, key, false, e.line);
                if (!where) return this.throwStd("out_of_range", "map::at");
                return `${where}.second`;
              }
              const i = this.int(key, e.args[0]);
              const n = (this.mem.read(la) as Extract<Value, { k: "arr" }>).e.length;
              if (i < 0 || i >= n) return this.throwStd("out_of_range", `vector::_M_range_check: __n (which is ${i < 0 ? BigInt.asUintN(64, BigInt(i)).toString() : i}) >= this->size() (which is ${n})`);
              return `${la}.${i}`;
            }
            return this.elementAddr(la, box, e.method, exprText(e.obj), e.line);
          }
        }
        // nums.front() = 5;  nums.back() += 1;
        const la = e.arrow ? this.pointee(e.obj) : this.ref(e.obj);
        const target = this.mem.read(la);
        if (isK(target, "obj") && this.lists.info(target.type) && (e.method === "front" || e.method === "back") && e.args.length === 0) {
          return this.lists.endRef(la, e.method === "front" ? "head" : "tail", e.method, exprText(e.obj));
        }
        throw compileError("this expression cannot be assigned to or have its address taken.", e.line);
      }
      case "index": {
        const base = this.value(e.arr);
        if (this.extended && isK(base, "arr")) {
          const at = this.ref(e.arr);
          const placed = this.mem.typeAt(at);
          const box = placed && !placed.isArray ? this.container(placed.type) : null;
          if (box?.kind === "map") return `${this.mapEntry(at, box as Extract<Seq, { kind: "map" }>, this.use(this.value(e.idx), e.idx), true, e.line)}.second`;
          if (box && box.kind !== "vector" && box.kind !== "deque") throw compileError(`a ${this.kindWord(box)} has no [ ]; use its methods instead.`, e.line);
        }
        const i = this.int(this.value(e.idx), e.idx);
        if (isK(base, "arr") || isK(base, "str")) return `${this.ref(e.arr)}.${i}`;
        const a = this.checkPointer(base, e.arr);
        if (isK(this.mem.read(a), "arr")) return `${a}.${i}`;
        if (this.extended) {
          const at = this.elemPos(a);
          if (at) {
            const j = at.i + i;
            if (j < 0 || j >= at.len) throw fault("out_of_bounds", `${exprText(e.arr)}[${i}] is index ${j} of an array of ${at.len} element${at.len === 1 ? "" : "s"}, outside it.`);
            return `${at.arr}.${j}`;
          }
        }
        if (i === 0) return a;
        throw fault("out_of_bounds", `${exprText(e.arr)} points at a single object, not an array, so index ${i} is outside it.`);
      }
      default:
        throw compileError("this expression cannot be assigned to or have its address taken.", e.line);
    }
  }

  /** `v[i]`, `s.top()`, `m[key]`...: the address of an element. */
  protected elementAddr(addr: string, b: Seq, which: string, name: string, line: number): string {
    const arr = this.mem.read(addr) as Extract<Value, { k: "arr" }>;
    const n = arr.e.length;
    const empty = () => fault("out_of_bounds", `${name}.${which}() is used on an empty ${this.kindWord(b)}, so there is no element to give back.`);
    switch (which) {
      case "front": if (n === 0) throw empty(); return `${addr}.0`;
      case "back": if (n === 0) throw empty(); return `${addr}.${n - 1}`;
      case "top":
        if (n === 0) throw empty();
        return b.kind === "pq" ? `${addr}.0` : `${addr}.${n - 1}`;
    }
    throw compileError(`${which}() is not a method of ${this.kindWord(b)}.`, line);
  }

  /** Is this expression a C array (not a vector), so it can stand for a pointer to its first element? */
  protected isCArray(e: Expr): boolean {
    try { return this.mem.typeAt(this.ref(e))?.isArray === true; } catch { return false; }
  }

  /** Where a pointer stands in an array: the array's address, the index and the array's length. */
  protected elemPos(a: string): { arr: string; i: number; len: number } | null {
    let v: Value | undefined;
    try { v = this.mem.peek(a); } catch { v = undefined; }
    if (v !== undefined && isK(v, "arr")) return { arr: a, i: 0, len: v.e.length };
    const cut = a.lastIndexOf(".");
    if (cut < 0 || !/^-?\d+$/.test(a.slice(cut + 1))) return null;
    let parent: Value;
    try { parent = this.mem.peek(a.slice(0, cut)); } catch { return null; }
    if (!isK(parent, "arr")) return null;
    return { arr: a.slice(0, cut), i: Number(a.slice(cut + 1)), len: parent.e.length };
  }

  /** `p + n`, `p - n`, `p - q`, `p < q` for pointers into an array. */
  protected pointerArith(op: string, l: Value, r: Value, le: Expr, re: Expr, line: number): Value {
    if (isPtr(l) && isPtr(r)) {
      const [a, b] = [l.a === null ? null : this.elemPos(l.a), r.a === null ? null : this.elemPos(r.a)];
      if (["<", ">", "<=", ">="].includes(op) && l.a !== null && r.a !== null && (!a || !b || a.arr !== b.arr) && l.a === r.a) {
        return op === "<=" || op === ">=";
      }
      if (!a || !b || a.arr !== b.arr) throw fault("other", `${exprText(le)} and ${exprText(re)} do not point into the same array, so they cannot be ${op === "-" ? "subtracted" : "compared"}.`);
      switch (op) {
        case "-": return wide(BigInt(a.i - b.i), 64, false);
        case "<": return a.i < b.i;
        case ">": return a.i > b.i;
        case "<=": return a.i <= b.i;
        case ">=": return a.i >= b.i;
      }
      throw compileError(`two pointers cannot be used with ${op}.`, line);
    }
    if (op !== "+" && op !== "-") throw compileError(`a pointer cannot be used with ${op}.`, line);
    if (!isPtr(l) && op === "-") throw compileError("a pointer cannot be subtracted from a number.", line);
    const [p, pe, ne] = isPtr(l) ? [l, le, re] : [r as Ptr, re, le];
    const n = this.int(isPtr(l) ? r : l, ne) * (op === "-" ? -1 : 1);
    if (p.a === null) throw fault("null_dereference", `${exprText(pe)} is nullptr, so there is no array to move along.`);
    const at = this.elemPos(p.a);
    if (!at) {
      if (n === 0) return p;
      throw fault("out_of_bounds", `${exprText(pe)} points at a single object, not into an array, so moving it ${n} place${Math.abs(n) === 1 ? "" : "s"} leaves that object.`);
    }
    const j = at.i + n;
    // g++ lets a loop step one place before the first element (for (p = a + 4; p >= a; p--)), so -1 is allowed too
    if (j < -1 || j > at.len) {
      throw fault("out_of_bounds", `${exprText(pe)} ${op} ${Math.abs(n)} would point at index ${j}, outside the array of ${at.len} element${at.len === 1 ? "" : "s"} (a pointer may stand on 0 to ${at.len}, where ${at.len} is one past the end).`);
    }
    return ptr(`${at.arr}.${j}`);
  }

  /** The same address written two ways (an array, and its element 0) compares equal. */
  protected samePlace(a: string | null, b: string | null): boolean {
    if (a === b) return true;
    if (a === null || b === null || !this.extended) return false;
    const [pa, pb] = [this.elemPos(a), this.elemPos(b)];
    return !!pa && !!pb && pa.arr === pb.arr && pa.i === pb.i;
  }

  /** The elements from `first` up to (not including) `last`: pointers, iterators or arrays. */
  protected range(first: Expr, last: Expr, line: number): { arr: string; i: number; j: number; items: Value[] } {
    const at = (x: Expr) => {
      const v = this.use(this.valueFor({ base: "", ptr: 1, ref: false }, x), x);
      if (!isPtr(v) || v.a === null) throw compileError(`${exprText(x)} is not an iterator or a pointer into an array.`, line);
      const p = this.elemPos(v.a);
      if (!p) throw compileError(`${exprText(x)} does not point into an array or a container.`, line);
      return p;
    };
    const a = at(first);
    const b = at(last);
    if (a.arr !== b.arr) throw fault("other", `${exprText(first)} and ${exprText(last)} are not in the same array or container.`);
    if (b.i < a.i) throw fault("other", `${exprText(last)} comes before ${exprText(first)}, so they are not a range.`);
    const whole = this.mem.read(a.arr) as Extract<Value, { k: "arr" }>;
    return { arr: a.arr, i: a.i, j: b.i, items: whole.e.slice(a.i, b.i) };
  }

  /** Write elements back after an algorithm moved them. */
  protected writeRange(r: { arr: string; i: number }, items: Value[]) {
    const whole = this.mem.read(r.arr) as Extract<Value, { k: "arr" }>;
    const e = [...whole.e];
    items.forEach((v, k) => { e[r.i + k] = v; });
    this.mem.write(r.arr, whole.cap === undefined ? { k: "arr", e } : { k: "arr", e, cap: whole.cap });
  }
}
