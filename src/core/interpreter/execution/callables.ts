// Comparing values, operators the program defines, lambdas, and the <algorithm> functions.
import {
  introsort, type Less, lowerBound, makeHeap, nextPermutation, popHeap, pushHeap, reverse, sortHeap, stableSort, upperBound,
} from "../algorithms";
import type { Expr, TypeRef } from "../ast";
import { fault } from "../errors";
import { copyValue, ptr, UNINIT, type Value, wide } from "../values";
import { compileError, exprText, isIter, isK, isPtr } from "./support";
import { Lists } from "./lists";

export abstract class Callables extends Lists {
  /** std::less: numbers, strings, pairs and vectors (element by element), objects with operator<. */
  protected less(a: Value, b: Value, line: number): boolean {
    if (isK(a, "obj") && isK(b, "obj")) {
      const cls = this.classes.get(a.type);
      if (cls?.builtin?.kind === "pair") {
        if (this.less(a.f.first, b.f.first, line)) return true;
        if (this.less(b.f.first, a.f.first, line)) return false;
        return this.less(a.f.second, b.f.second, line);
      }
      const op = this.userOperator("<", a, b, line);
      if (op !== undefined) return this.truthy(op, { k: "value", v: op, line });
      throw compileError(`${a.type} has no operator<, so two of them cannot be compared. Give it bool operator<(const ${a.type}& other) const, or pass a comparison function.`, line);
    }
    if (isK(a, "arr") && isK(b, "arr")) {
      for (let i = 0; i < Math.min(a.e.length, b.e.length); i++) {
        if (this.less(a.e[i], b.e[i], line)) return true;
        if (this.less(b.e[i], a.e[i], line)) return false;
      }
      return a.e.length < b.e.length;
    }
    const x: Expr = { k: "value", v: a, line };
    const y: Expr = { k: "value", v: b, line };
    return this.truthy(this.arith("<", this.use(a, x), this.use(b, y), x, y, line), x);
  }

  /** `a op b` with an operator the program wrote for its class (a method or a free function). */
  protected userOperator(op: string, a: Value, b: Value, line: number, aAddr?: string): Value | undefined {
    if (!isK(a, "obj")) {
      const free = this.program.functions.find((f) => f.name === `operator${op}` && f.params.length === 2);
      return free ? this.invoke(free, [{ k: "value", v: a, line }, { k: "value", v: b, line }], null, line) : undefined;
    }
    const m = this.findMethod(this.classes.get(a.type), `operator${op}`, 1);
    const free = m ? null : this.program.functions.find((f) => f.name === `operator${op}` && f.params.length === 2);
    if (free) return this.invoke(free, [{ k: "value", v: a, line, at: aAddr }, { k: "value", v: b, line }], null, line);
    if (!m) return undefined;
    if (aAddr) return this.invoke(m, [{ k: "value", v: b, line }], aAddr, line);
    return this.onTemporary(a, (addr) => this.invoke(m, [{ k: "value", v: b, line }], addr, line));
  }

  /** A comparison given to sort and the other algorithms: a function, a lambda or greater<T>(). */
  protected comparator(arg: Expr | undefined, line: number): Less<Value> {
    if (!arg) return (a, b) => this.less(a, b, line);
    const call = this.callable(arg, line);
    return (a, b) => this.truthy(call([{ k: "value", v: a, line }, { k: "value", v: b, line }]), arg);
  }

  /** Something that can be called with values: a function name, a lambda, a functor object. */
  protected callable(arg: Expr, line: number): (args: Expr[]) => Value {
    const vals = (args: Expr[]) => args;
    if (arg.k === "var" && this.tryVarAddr(arg.name) === null) {
      const fn = this.program.functions.find((f) => f.name === arg.name);
      if (!fn) throw compileError(`"${arg.name}" is not a function or a variable.`, line);
      return (args) => this.invoke(this.pickTemplate(fn, vals(args), undefined, line), vals(args), null, line);
    }
    const v = this.use(this.value(arg), arg);
    if (isK(v, "obj") && v.type === "lambda") {
      const closure = this.closures.get(v.f.id as number)!;
      return (args) => this.invoke(closure.fn, vals(args), closure.frame.thisAddr, line, closure.frame);
    }
    if (isK(v, "obj")) {
      const b = this.classes.get(v.type)?.builtin;
      if (b?.kind === "functor") {
        return ([a, c]) => {
          const [x, y] = [this.value(a), this.value(c)];
          return b.op === "<" ? this.less(x, y, line) : this.less(y, x, line);
        };
      }
      const m = this.findMethod(this.classes.get(v.type), "operator()", 2) ?? this.findMethod(this.classes.get(v.type), "operator()", 1);
      if (m) return (args) => this.onTemporary(v, (addr) => this.invoke(m, vals(args), addr, line));
    }
    throw compileError(`${exprText(arg)} cannot be called.`, line);
  }

  /** The standard algorithms: sort, reverse, find, max_element, accumulate, lower_bound... */
  protected algorithm(e: Extract<Expr, { k: "call" }>): Value | undefined {
    const ALGOS = new Set(["sort", "stable_sort", "reverse", "find", "find_if", "count", "count_if", "max_element", "min_element",
      "accumulate", "fill", "binary_search", "lower_bound", "upper_bound", "next_permutation", "prev_permutation", "iota",
      "unique", "make_heap", "push_heap", "pop_heap", "sort_heap", "all_of", "any_of", "none_of", "for_each", "copy", "is_sorted"]);
    if (!ALGOS.has(e.name) || e.args.length < 2) return undefined;
    if (e.name === "find" && isIter(this.value(e.args[0]))) return undefined; // std::find on a list: the list code
    const line = e.line;
    const r = this.range(e.args[0], e.args[1], line);
    const pos = (k: number) => ptr(`${r.arr}.${r.i + k}`);
    const third = () => {
      if (!e.args[2]) throw compileError(`${e.name}() needs a third argument.`, line);
      return this.use(this.value(e.args[2]), e.args[2]);
    };
    const less = () => this.comparator(e.args[e.name === "binary_search" || e.name === "lower_bound" || e.name === "upper_bound" ? 3 : 2], line);
    const elemType = (): TypeRef => this.mem.typeAt(`${r.arr}.0`)?.type ?? { base: "int", ptr: 0, ref: false };
    const items = [...r.items];
    switch (e.name) {
      case "sort": introsort(items, less()); this.writeRange(r, items); return UNINIT;
      case "stable_sort": stableSort(items, less()); this.writeRange(r, items); return UNINIT;
      case "reverse": reverse(items); this.writeRange(r, items); return UNINIT;
      case "make_heap": makeHeap(items, less()); this.writeRange(r, items); return UNINIT;
      case "push_heap": pushHeap(items, less()); this.writeRange(r, items); return UNINIT;
      case "pop_heap": popHeap(items, less()); this.writeRange(r, items); return UNINIT;
      case "sort_heap": sortHeap(items, less()); this.writeRange(r, items); return UNINIT;
      case "next_permutation": case "prev_permutation": {
        const lt = less();
        const done = nextPermutation(items, e.name === "next_permutation" ? lt : (a, b) => lt(b, a));
        this.writeRange(r, items);
        return done;
      }
      case "is_sorted": { const lt = less(); return items.every((x, k) => k === 0 || !lt(x, items[k - 1])); }
      case "find": {
        const want = third();
        const k = items.findIndex((x) => this.equal(x, want));
        return pos(k < 0 ? items.length : k);
      }
      case "count": { const want = third(); return wide(BigInt(items.filter((x) => this.equal(x, want)).length), 64, false); }
      case "find_if": case "count_if": case "all_of": case "any_of": case "none_of": case "for_each": {
        if (!e.args[2]) throw compileError(`${e.name}() needs a function as its third argument.`, line);
        const f = this.callable(e.args[2], line);
        if (e.name === "for_each") {
          items.forEach((_, k) => {
            const at = `${r.arr}.${r.i + k}`;
            f([{ k: "value", v: this.mem.read(at), line, at }]);
          });
          return UNINIT;
        }
        const test = (x: Value) => this.truthy(f([{ k: "value", v: x, line }]), e.args[2]);
        if (e.name === "find_if") { const k = items.findIndex(test); return pos(k < 0 ? items.length : k); }
        if (e.name === "count_if") return wide(BigInt(items.filter(test).length), 64, false);
        if (e.name === "all_of") return items.every(test);
        if (e.name === "any_of") return items.some(test);
        return !items.some(test);
      }
      case "max_element": case "min_element": {
        if (items.length === 0) return pos(0);
        const lt = less();
        let best = 0;
        for (let k = 1; k < items.length; k++) {
          if (e.name === "max_element" ? lt(items[best], items[k]) : lt(items[k], items[best])) best = k;
        }
        return pos(best);
      }
      case "accumulate": {
        let total = third();
        const t = this.thrownType(e.args[2], total);
        const x: Expr = { k: "value", v: UNINIT, line };
        for (const item of items) {
          total = e.args[3] ? this.callable(e.args[3], line)([{ k: "value", v: total, line }, { k: "value", v: item, line }]) : this.arith("+", total, this.use(item, x), x, x, line);
          total = this.coerce(t, total, line);
        }
        return total;
      }
      case "fill": {
        const v = third();
        const t = elemType();
        this.writeRange(r, items.map(() => this.copyOwned(this.coerce(t, v, line), line)));
        return UNINIT;
      }
      case "iota": {
        let v = third();
        const t = elemType();
        const out: Value[] = [];
        const x: Expr = { k: "value", v: UNINIT, line };
        for (let k = 0; k < items.length; k++) { out.push(this.coerce(t, v, line)); v = this.arith("+", v, 1, x, x, line); }
        this.writeRange(r, out);
        return UNINIT;
      }
      case "binary_search": case "lower_bound": case "upper_bound": {
        const want = third();
        const lt = less();
        if (e.name === "upper_bound") return pos(upperBound(items, want, lt));
        const k = lowerBound(items, want, lt);
        if (e.name === "lower_bound") return pos(k);
        return k < items.length && !lt(want, items[k]);
      }
      case "unique": {
        const out: Value[] = [];
        for (const x of items) if (out.length === 0 || !this.equal(out[out.length - 1], x)) out.push(x);
        this.writeRange(r, [...out, ...items.slice(out.length)]);
        return pos(out.length);
      }
      case "copy": {
        const dest = this.use(this.value(e.args[2]), e.args[2]);
        if (!isPtr(dest) || dest.a === null) throw compileError("copy() needs an iterator or pointer to copy into.", line);
        const d = this.elemPos(dest.a);
        if (!d || d.i + items.length > d.len) throw fault("out_of_bounds", "copy() would write past the end of its destination.");
        this.writeRange({ arr: d.arr, i: d.i }, items.map(copyValue));
        return ptr(`${d.arr}.${d.i + items.length}`);
      }
    }
    return undefined;
  }
}
