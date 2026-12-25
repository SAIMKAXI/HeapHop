// The standard containers of extended mode: vector, deque, stack, queue, set, map, priority_queue.
import { type Less, lowerBound, makeHeap, popHeap, pushHeap } from "../algorithms";
import { type ClassDef, type Expr, type TypeRef, typeText } from "../ast";
import { fault, StopSignal, unsupported } from "../errors";
import { SEQUENCES } from "../typetable";
import { copyValue, NULL_PTR, ptr, UNINIT, type Value, wide } from "../values";
import { compileError, exprText, isK, isPtr, type Seq } from "./support";
import { Objects } from "./objects";

export abstract class Containers extends Objects {
  // Supplied by the layers above.
  protected abstract less(a: Value, b: Value, line: number): boolean;
  protected abstract listFrom(type: string, items: Expr[], line: number): Value;

  /** The standard container a type names (vector<int>, map<string, int>...), or null. */
  protected container(t: TypeRef | null | undefined): Seq | null {
    if (!this.extended || !t || t.ptr > 0) return null;
    const b = this.classes.get(t.base)?.builtin;
    return b && SEQUENCES.has(b.kind) ? (b as Seq) : null;
  }

  protected kindWord(b: Seq): string {
    return b.kind === "pq" ? "priority_queue" : b.kind;
  }

  /** A new value of type `t` with nothing given: zero for numbers, an empty container, a default object. */
  protected defaultValue(t: TypeRef, line: number): Value {
    if (t.ptr > 0) return NULL_PTR;
    const cls = this.classes.get(t.base);
    if (cls) return this.lists.info(cls.name) ? this.lists.empty(cls.name) : this.makeObject(cls, true, line);
    return this.zero(t);
  }

  /** Store a default value at `addr` and run its constructor, if its class has one. */
  protected placeDefault(t: TypeRef, addr: string, line: number) {
    const cls = t.ptr === 0 ? this.classes.get(t.base) : undefined;
    if (cls && !cls.builtin && this.needsConstruct(cls)) this.construct(cls, addr, [], line);
  }

  /** One element for a container: converted to its type and copied. */
  protected element(t: TypeRef, e: Expr, line: number): Value {
    return this.copyOwned(this.coerce(t, this.use(this.valueFor(t, e), e), line), line);
  }

  /** `vector<int> v(5, 0)`, `pair<int, int> p(1, 2)`, `vector<int> w(v.begin(), v.end())`... */
  protected stlConstruct(cls: ClassDef, args: Expr[], line: number): Value {
    const b = cls.builtin!;
    if (b.kind === "pair") {
      if (args.length === 0) return this.makeObject(cls, true, line);
      if (args.length === 1) return this.coerce({ base: cls.name, ptr: 0, ref: false }, this.use(this.value(args[0]), args[0]), line);
      if (args.length !== 2) throw compileError(`${cls.name} takes two values.`, line);
      return this.braceValue({ base: cls.name, ptr: 0, ref: false }, args, line);
    }
    if (b.kind === "functor") return { k: "obj", type: cls.name, f: Object.create(null) };
    const seq = b as Seq;
    const type: TypeRef = { base: cls.name, ptr: 0, ref: false };
    if (args.length === 0) return { k: "arr", e: [], cap: 0 };
    const first = this.use(this.value(args[0]), args[0]);
    if (args.length === 2 && isPtr(first) || (args.length === 2 && isK(first, "arr") && this.isCArray(args[0]))) {
      const range = this.range(args[0], args[1], line);
      return this.fill(seq, range.items.map(copyValue), line);
    }
    if (isK(first, "arr")) {
      if (args.length !== 1) throw compileError(`${cls.name} cannot be made from these values.`, line);
      return this.copyOwned(this.coerce(type, first, line), line);
    }
    if (seq.kind !== "vector" && seq.kind !== "deque") throw compileError(`${this.kindWord(seq)} cannot be made from these values.`, line);
    const n = this.int(first, args[0]);
    if (n < 0 || n > 100000) throw fault("other", `${cls.name}(${n}) asks for more elements than HeapHop allows.`);
    if (n > this.limits.maxHeapObjects * 10) throw new StopSignal("truncated", `${cls.name}(${n}) is too large to show, so the trace stops here.`);
    const e: Value[] = [];
    for (let i = 0; i < n; i++) e.push(args.length > 1 ? this.element(seq.elem, args[1], line) : this.defaultValue(seq.elem, line));
    return { k: "arr", e, cap: n };
  }

  /** Put elements into a container the way it keeps them: sorted for set and map, a heap for priority_queue. */
  protected fill(b: Seq, items: Value[], line: number): Value {
    const e: Value[] = [];
    if (b.kind === "set" || b.kind === "map") {
      for (const v of items) {
        const key = b.kind === "map" && isK(v, "obj") ? v.f.first : v;
        const at = lowerBound(e, key, (x, k) => this.less(b.kind === "map" && isK(x, "obj") ? x.f.first : x, k, line));
        const there = e[at];
        if (there !== undefined && !this.less(key, b.kind === "map" && isK(there, "obj") ? there.f.first : there, line)) continue; // already there
        e.splice(at, 0, v);
      }
      return { k: "arr", e };
    }
    e.push(...items);
    if (b.kind === "pq") makeHeap(e, this.heapLess(b, line));
    return { k: "arr", e, cap: e.length };
  }

  /** The value `{...}` stands for when it goes into a place of type `t`. */
  protected braceValue(t: TypeRef, items: Expr[], line: number): Value {
    if (t.ptr > 0 || !this.classes.get(t.base)) {
      if (items.length === 0) return this.zero(t);
      if (items.length > 1) throw compileError(`a ${typeText(t)} takes one value, but {...} gives ${items.length}.`, line);
      return this.coerce(t, this.use(this.valueFor(t, items[0]), items[0]), line);
    }
    const cls = this.classes.get(t.base)!;
    if (this.lists.info(cls.name)) return this.listFrom(cls.name, items, line);
    const b = this.container(t);
    if (b) {
      const elem = b.kind === "map" ? (b as Extract<Seq, { kind: "map" }>).elem : b.elem;
      return this.fill(b, items.map((x) => this.element(elem, x, line)), line);
    }
    if (cls.builtin?.kind === "pair") {
      if (items.length !== 2 && items.length !== 0) throw compileError(`a ${cls.name} takes two values, but {...} gives ${items.length}.`, line);
      const f: Record<string, Value> = Object.create(null);
      cls.fields.forEach((field, i) => { f[field.name] = items[i] ? this.element(field.type, items[i], line) : this.defaultValue(field.type, line); });
      return { k: "obj", type: cls.name, f };
    }
    if (items.length === 1 && cls.ctors.length === 0) {
      const v = this.use(this.value(items[0]), items[0]);
      if (isK(v, "obj") && this.isA(v.type, cls.name)) return this.slice(v, cls.name);
      return this.temporaryOf(cls, [{ k: "value", v, line }], line);
    }
    return this.temporaryOf(cls, items, line);
  }

  /** Destroy elements a container is about to remove (their destructors run while they still exist). */
  protected dropElements(addr: string, indexes: number[]) {
    const v = this.mem.read(addr) as Extract<Value, { k: "arr" }>;
    for (const i of [...indexes].reverse()) {
      const el = v.e[i];
      if ((isK(el, "obj") || isK(el, "arr")) && this.hasDestructor(el)) this.destroyValue(el, `${addr}.${i}`);
    }
  }

  /** Does destroying this value run any code (a destructor, a list's nodes)? */
  protected hasDestructor(v: Value): boolean {
    if (isK(v, "arr")) return v.e.some((x) => this.hasDestructor(x));
    if (!isK(v, "obj")) return false;
    if (this.lists.info(v.type)) return true;
    for (let c = this.classes.get(v.type); c; c = c.bases ? this.classes.get(c.bases[0]) : undefined) if (c.dtor) return true;
    return Object.keys(v.f).some((k) => this.hasDestructor(v.f[k]));
  }

  /** `m[key]`: the address of the value for `key`, made with a default value when it is missing. */
  protected mapEntry(addr: string, b: Extract<Seq, { kind: "map" }>, key: Value, create: boolean, line: number): string | null {
    const arr = this.mem.read(addr) as Extract<Value, { k: "arr" }>;
    const k = this.coerce(b.key, key, line);
    const keyOf = (x: Value) => (isK(x, "obj") ? x.f.first : x);
    const at = lowerBound(arr.e, k, (x, y) => this.less(keyOf(x), y, line));
    if (at < arr.e.length && !this.less(k, keyOf(arr.e[at]), line)) return `${addr}.${at}`;
    if (!create) return null;
    const f: Record<string, Value> = Object.create(null);
    f.first = copyValue(k);
    f.second = this.defaultValue(b.value, line);
    const e = [...arr.e];
    e.splice(at, 0, { k: "obj", type: b.elem.base, f });
    this.mem.write(addr, { k: "arr", e });
    this.placeDefault(b.value, `${addr}.${at}.second`, line);
    return `${addr}.${at}`;
  }

  /** Where a key is (or would go) in a set or map: its index, and whether it is there. */
  protected findKey(addr: string, b: Seq, key: Value, line: number): { at: number; found: boolean } {
    const arr = this.mem.read(addr) as Extract<Value, { k: "arr" }>;
    const keyOf = (x: Value) => (b.kind === "map" && isK(x, "obj") ? x.f.first : x);
    const k = b.kind === "map" ? this.coerce((b as Extract<Seq, { kind: "map" }>).key, key, line) : this.coerce(b.elem, key, line);
    const at = lowerBound(arr.e, k, (x, y) => this.less(keyOf(x), y, line));
    return { at, found: at < arr.e.length && !this.less(k, keyOf(arr.e[at]), line) };
  }

  /** The comparator a priority_queue orders its heap with. */
  protected heapLess(b: Extract<Seq, { kind: "pq" }>, line: number): Less<Value> {
    if (!b.cmp) return (x, y) => this.less(x, y, line);
    if (/^greater</.test(b.cmp)) return (x, y) => this.less(y, x, line);
    const cls = this.classes.get(b.cmp);
    const m = cls ? this.findMethod(cls, "operator()", 2) : null;
    if (!m) throw compileError(`${b.cmp} needs a bool operator()(a, b) to order the priority_queue.`, line);
    return (x, y) => this.truthy(this.invoke(m, [{ k: "value", v: x, line }, { k: "value", v: y, line }], null, line), { k: "value", v: false, line });
  }

  protected containerMethod(e: Extract<Expr, { k: "mcall" }>, addr: string, b: Seq): Value {
    const name = exprText(e.obj);
    const kind = this.kindWord(b);
    const line = e.line;
    const arr = () => this.mem.read(addr) as Extract<Value, { k: "arr" }>;
    const put = (els: Value[], cap?: number) => this.mem.write(addr, cap === undefined ? { k: "arr", e: els } : { k: "arr", e: els, cap });
    const argc = (n: number, m = n) => {
      if (e.args.length < n || e.args.length > m) throw compileError(`${name}.${e.method}() takes ${n === m ? n : `${n} to ${m}`} argument${m === 1 ? "" : "s"}.`, line);
    };
    const size = (n: number) => wide(BigInt(n), 64, true);
    const elem = b.kind === "map" ? (b as Extract<Seq, { kind: "map" }>).elem : b.elem;
    const fresh = () => {
      // push_back(x) / emplace_back(a, b)
      if (e.method.startsWith("emplace") && (e.args.length !== 1 || this.classes.get(elem.base)?.builtin?.kind === "pair")) return this.braceValue(elem, e.args, line);
      argc(1);
      return this.element(elem, e.args[0], line);
    };
    const grow = (n: number, cap: number | undefined) => {
      // libstdc++: a full vector doubles its capacity (at least to the size needed)
      const c = cap ?? arr().e.length;
      return n <= c ? c : Math.max(n, c * 2, 1);
    };
    const position = (x: Expr) => {
      const v = this.use(this.value(x), x);
      if (!isPtr(v) || v.a === null) throw compileError(`${exprText(x)} is not an iterator of ${name}.`, line);
      const at = this.elemPos(v.a);
      if (!at || at.arr !== addr) throw compileError(`${exprText(x)} is not an iterator of ${name}.`, line);
      return at.i;
    };
    const it = (i: number) => ptr(`${addr}.${i}`);
    const common = (): Value | undefined => {
      switch (e.method) {
        case "size": argc(0); return size(arr().e.length);
        case "empty": argc(0); return arr().e.length === 0;
        case "swap": {
          argc(1);
          const other = this.ref(e.args[0]);
          const mine = this.mem.read(addr);
          this.mem.write(addr, this.mem.read(other));
          this.mem.write(other, mine);
          return UNINIT;
        }
      }
      return undefined;
    };
    const shared = common();
    if (shared !== undefined) return shared;

    if (b.kind === "stack" || b.kind === "queue" || b.kind === "pq") {
      switch (e.method) {
        case "push": case "emplace": {
          const els = [...arr().e, fresh()];
          if (b.kind === "pq") pushHeap(els, this.heapLess(b, line));
          put(els);
          return UNINIT;
        }
        case "pop": {
          argc(0);
          const els = [...arr().e];
          if (els.length === 0) throw fault("out_of_bounds", `${name}.pop() is used on an empty ${kind}. In real C++ that is undefined behaviour; check ${name}.empty() first.`);
          this.dropElements(addr, [b.kind === "stack" ? els.length - 1 : 0]);
          if (b.kind === "pq") { popHeap(els, this.heapLess(b, line)); els.pop(); }
          else if (b.kind === "stack") els.pop();
          else els.shift();
          put(els);
          return UNINIT;
        }
        case "top": case "front": case "back":
          argc(0);
          if ((b.kind === "queue") === (e.method === "top") || (b.kind !== "queue" && e.method !== "top")) {
            throw compileError(`${kind} has no ${e.method}()${b.kind === "queue" ? "; use front() or back()" : "; use top()"}.`, line);
          }
          return this.mem.read(this.elementAddr(addr, b, e.method, name, line));
      }
      throw unsupported(`${kind}::${e.method}()`, line);
    }

    if (b.kind === "set" || b.kind === "map") {
      const keyArg = () => { argc(1); return this.use(this.value(e.args[0]), e.args[0]); };
      switch (e.method) {
        case "insert": case "emplace": {
          let v: Value;
          if (b.kind === "map" && e.args.length === 2) v = this.braceValue(elem, e.args, line);
          else { argc(1); v = this.element(elem, e.args[0], line); }
          const key = b.kind === "map" && isK(v, "obj") ? v.f.first : v;
          const { at, found } = this.findKey(addr, b, key, line);
          if (!found) { const els = [...arr().e]; els.splice(at, 0, v); put(els); }
          return !found;
        }
        case "erase": {
          argc(1);
          const x = this.use(this.value(e.args[0]), e.args[0]);
          if (isPtr(x)) {
            const i = position(e.args[0]);
            const els = [...arr().e];
            if (i >= els.length) throw fault("out_of_bounds", `${name}.erase() is given end(), which is not an element.`);
            els.splice(i, 1);
            put(els);
            return it(i);
          }
          const { at, found } = this.findKey(addr, b, x, line);
          if (found) { const els = [...arr().e]; els.splice(at, 1); put(els); }
          return size(found ? 1 : 0);
        }
        case "count": { const { found } = this.findKey(addr, b, keyArg(), line); return size(found ? 1 : 0); }
        case "contains": { const { found } = this.findKey(addr, b, keyArg(), line); return found; }
        case "find": { const { at, found } = this.findKey(addr, b, keyArg(), line); return it(found ? at : arr().e.length); }
        case "lower_bound": case "upper_bound": {
          const { at, found } = this.findKey(addr, b, keyArg(), line);
          return it(e.method === "upper_bound" && found ? at + 1 : at);
        }
        case "at": {
          if (b.kind !== "map") break;
          const where = this.mapEntry(addr, b as Extract<Seq, { kind: "map" }>, keyArg(), false, line);
          if (!where) return this.throwStd("out_of_range", "map::at");
          return this.mem.read(`${where}.second`);
        }
        case "clear": argc(0); put([]); return UNINIT;
        case "begin": case "cbegin": argc(0); return it(0);
        case "end": case "cend": argc(0); return it(arr().e.length);
      }
      throw unsupported(`${kind}::${e.method}()`, line);
    }

    // vector, deque
    const v = arr();
    switch (e.method) {
      case "push_back": case "emplace_back": {
        const x = fresh();
        const cur = arr();
        put([...cur.e, x], grow(cur.e.length + 1, cur.cap));
        return UNINIT;
      }
      case "push_front": case "emplace_front": {
        if (b.kind !== "deque") break;
        const x = fresh();
        put([x, ...arr().e]);
        return UNINIT;
      }
      case "pop_back": case "pop_front": {
        argc(0);
        if (e.method === "pop_front" && b.kind !== "deque") break;
        if (v.e.length === 0) throw fault("out_of_bounds", `${name}.${e.method}() is used on an empty ${kind}. In real C++ that is undefined behaviour; check ${name}.empty() first.`);
        const i = e.method === "pop_back" ? v.e.length - 1 : 0;
        this.dropElements(addr, [i]);
        const els = [...arr().e];
        els.splice(i, 1);
        put(els, v.cap);
        return UNINIT;
      }
      case "front": case "back": argc(0); return this.mem.read(this.elementAddr(addr, b, e.method, name, line));
      case "at": {
        argc(1);
        const i = this.int(this.use(this.value(e.args[0]), e.args[0]), e.args[0]);
        if (i < 0 || i >= v.e.length) {
          const n = i < 0 ? BigInt.asUintN(64, BigInt(i)).toString() : String(i);
          return this.throwStd("out_of_range", `vector::_M_range_check: __n (which is ${n}) >= this->size() (which is ${v.e.length})`);
        }
        return this.mem.read(`${addr}.${i}`);
      }
      case "clear": argc(0); this.dropElements(addr, v.e.map((_, k) => k)); put([], v.cap); return UNINIT;
      case "capacity": argc(0); return size(v.cap ?? v.e.length);
      case "reserve": {
        argc(1);
        const n = this.int(this.use(this.value(e.args[0]), e.args[0]), e.args[0]);
        put([...v.e], Math.max(n, v.cap ?? v.e.length));
        return UNINIT;
      }
      case "shrink_to_fit": argc(0); put([...v.e], v.e.length); return UNINIT;
      case "resize": {
        argc(1, 2);
        const n = this.int(this.use(this.value(e.args[0]), e.args[0]), e.args[0]);
        if (n < 0 || n > 100000) throw fault("other", `${name}.resize(${n}) asks for more elements than HeapHop allows.`);
        const els = v.e.slice(0, n);
        const old = v.e.length;
        while (els.length < n) els.push(e.args[1] ? this.element(elem, e.args[1], line) : this.defaultValue(elem, line));
        const cap = v.cap ?? old;
        put(els, n > cap ? Math.max(n, old + Math.max(old, n - old)) : cap);
        for (let i = old; i < n && !e.args[1]; i++) this.placeDefault(elem, `${addr}.${i}`, line);
        return UNINIT;
      }
      case "assign": {
        argc(2);
        const a0 = this.use(this.value(e.args[0]), e.args[0]);
        let els: Value[];
        if (isPtr(a0)) els = this.range(e.args[0], e.args[1], line).items.map(copyValue);
        else {
          const n = this.int(a0, e.args[0]);
          els = [];
          for (let i = 0; i < n; i++) els.push(this.element(elem, e.args[1], line));
        }
        put(els, Math.max(els.length, v.cap ?? 0));
        return UNINIT;
      }
      case "begin": case "cbegin": argc(0); return it(0);
      case "end": case "cend": argc(0); return it(v.e.length);
      case "insert": {
        argc(2, 3);
        const i = position(e.args[0]);
        const els = [...v.e];
        if (e.args.length === 3) {
          const n = this.int(this.use(this.value(e.args[1]), e.args[1]), e.args[1]);
          const x = this.element(elem, e.args[2], line);
          for (let k = 0; k < n; k++) els.splice(i, 0, copyValue(x));
        } else {
          els.splice(i, 0, this.element(elem, e.args[1], line));
        }
        put(els, grow(els.length, v.cap));
        return it(i);
      }
      case "erase": {
        argc(1, 2);
        const i = position(e.args[0]);
        const j = e.args.length === 2 ? position(e.args[1]) : i + 1;
        if (i >= v.e.length || j > v.e.length || j < i) throw fault("out_of_bounds", `${name}.erase() is given a position outside the ${kind}.`);
        this.dropElements(addr, Array.from({ length: j - i }, (_, k) => i + k));
        const els = [...arr().e];
        els.splice(i, j - i);
        put(els, v.cap);
        return it(i);
      }
    }
    throw unsupported(`${kind}::${e.method}()`, line);
  }
}
