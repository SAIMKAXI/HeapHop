// Declaring variables: plain, static, auto and structured bindings.
import type { Declarator, TypeRef } from "../ast";
import { unsupported } from "../errors";
import { copyValue, kindOf, UNINIT, type Value } from "../values";
import { compileError, isK, isPtr, KIND_WORDS } from "./support";
import { Expressions } from "./expressions";

export abstract class Declarations extends Expressions {
  protected declare(d: Declarator) {
    if (d.isStatic && this.extended) return this.declareStatic(d);
    if (d.name.includes("::") && this.extended) {
      // int Counter::count = 0;  the definition of a static member, made before main starts
      const addr = this.staticSlots.get(d.name);
      if (!addr) throw compileError(`"${d.name}" is not a static member declared in its class.`, d.line);
      if (d.init) this.mem.write(addr, this.coerce(d.type, this.value(d.init), d.line));
      return;
    }
    if (this.extended && d.bindings) return this.declareBindings(d);
    if (this.extended && d.type.ref && d.init) {
      // int& x = v[i];  a second name for a variable that exists
      let target: string | null = null;
      try { target = this.ref(d.init); } catch { target = null; }
      if (target) {
        const placed = this.mem.typeAt(target);
        const type = d.type.base === "auto" ? { ...(placed?.type ?? { base: "int", ptr: 0, ref: false }), ref: true } : d.type;
        this.mem.declare(d.name, type, placed?.isArray ?? false, UNINIT, target);
        return;
      }
      // const int& x = 5;  a reference to a temporary: it holds the value
      d = { ...d, type: { ...d.type, ref: false } };
    }
    if (d.type.base === "auto") return this.declareAuto(d);
    const t = d.type;
    // Globals have static storage, so C++ fills them with zeros; locals start unknown.
    const global = this.hasGlobals && this.mem.frames.length === 1;
    const blank = (ty: TypeRef) => (global ? this.zero(ty) : this.fresh(ty));
    const cls = t.ptr === 0 ? this.classes.get(t.base) : undefined;

    if (this.extended && cls?.builtin && cls.builtin.kind !== "exception" && !this.lists.info(cls.name) && d.arraySize === null && d.initList === null) {
      // vector<int> v(5, 0);  map<string, int> m;  pair<int, int> p = {1, 2};
      const v = d.init ? this.owned(d.init, this.coerce(t, this.use(this.valueFor(t, d.init), d.init), d.line), d.line)
        : this.stlConstruct(cls, d.ctorArgs ?? [], d.line);
      this.mem.declare(d.name, t, false, v);
      return;
    }

    if (cls && this.lists.info(cls.name) && d.arraySize === null && d.arraySize2 === null) {
      let v: Value;
      if (d.initList) v = this.listFrom(cls.name, d.initList, d.line);
      else if (d.init) v = this.owned(d.init, this.coerce(t, this.value(d.init), d.line), d.line);
      else v = this.listCtor(cls.name, d.ctorArgs ?? [], d.line);
      this.mem.declare(d.name, t, false, v);
      return;
    }

    if (d.arraySize2 !== null) {
      if (cls) throw unsupported("A two-dimensional array of objects", d.line);
      const rows = d.arraySize ? this.int(this.value(d.arraySize), d.arraySize) : d.initRows!.length;
      const cols = this.int(this.value(d.arraySize2), d.arraySize2);
      if (rows < 0 || cols < 0 || rows * cols > 1000) throw compileError(`the array "${d.name}" has an unsupported size (${rows} by ${cols}).`, d.line);
      if (d.initRows && d.initRows.length > rows) throw compileError(`too many rows for the array "${d.name}".`, d.line);
      const filled = d.initRows !== null || d.initList !== null;
      const grid: Value[] = Array.from({ length: rows }, (_, r) => {
        const init = d.initRows?.[r];
        if (init && init.length > cols) throw compileError(`row ${r} of "${d.name}" has too many values.`, d.line);
        return { k: "arr", e: Array.from({ length: cols }, (_, c) => (init && c < init.length ? this.coerce(t, this.value(init[c]), d.line) : filled ? this.zero(t) : blank(t))) };
      });
      this.mem.declare(d.name, t, true, { k: "arr", e: grid });
      return;
    }

    if (d.arraySize !== null || d.initList !== null) {
      const n = d.arraySize ? this.int(this.value(d.arraySize), d.arraySize) : d.initList!.length;
      if (n < 0 || n > 1000) throw compileError(`the array "${d.name}" has an unsupported size (${n}).`, d.line);
      const init = d.initList;
      if (init && init.length > n) throw compileError(`too many values for the array "${d.name}".`, d.line);
      const e: Value[] = [];
      for (let i = 0; i < n; i++) {
        if (init && i < init.length) e.push(this.coerce(t, this.value(init[i]), d.line));
        else if (cls) e.push(this.makeObject(cls, global, d.line));
        else e.push(init ? this.zero(t) : blank(t));
      }
      const slot = this.mem.declare(d.name, t, true, { k: "arr", e });
      if (cls && this.needsConstruct(cls)) {
        const base = this.mem.slotAddr(this.mem.top(), slot);
        for (let i = 0; i < n; i++) this.construct(cls, `${base}.${i}`, [], d.line);
      }
      return;
    }

    if (cls) {
      if (this.extended) this.checkConcrete(cls, d.line);
      if (d.init) {
        let v = this.valueFor(t, d.init);
        if (this.extended && isK(v, "obj") && v.type !== cls.name && this.isA(v.type, cls.name)) v = this.slice(v, cls.name);
        if (!isK(v, "obj") || v.type !== cls.name) throw compileError(`"${d.name}" is a ${cls.name}, but it is given ${KIND_WORDS[kindOf(v)]}.`, d.line);
        this.mem.declare(d.name, t, false, this.owned(d.init, v, d.line));
        return;
      }
      const slot = this.mem.declare(d.name, t, false, this.makeObject(cls, global, d.line));
      this.construct(cls, this.mem.slotAddr(this.mem.top(), slot), d.ctorArgs ?? [], d.line);
      this.line = d.line;
      return;
    }

    const initExpr = d.init ?? (d.ctorArgs?.length === 1 ? d.ctorArgs[0] : null); // `int x(5);`
    const v = initExpr ? this.coerce(t, this.valueFor(t, initExpr), d.line) : blank(t);
    this.mem.declare(d.name, t, false, copyValue(v));
  }

  /**
   * `static int count = 0;` in a function: made (and initialised) the first time the line
   * runs, then kept in the globals frame and shared by every later call.
   */
  protected declareStatic(d: Declarator) {
    const frame = this.mem.top();
    const key = `${frame.name}::${d.name}`;
    if (this.staticSlots.has(key)) return;
    const globals = this.mem.frames[0];
    const v = d.init ? copyValue(this.coerce(d.type, this.valueFor(d.type, d.init), d.line))
      : d.arraySize ? { k: "arr" as const, e: Array.from({ length: this.int(this.value(d.arraySize), d.arraySize) }, () => this.zero(d.type)) }
      : this.zero(d.type);
    const slot = this.mem.declareIn(globals, key, d.type, d.arraySize !== null, v);
    this.staticSlots.set(key, this.mem.slotAddr(globals, slot));
  }

  /** `auto it = nums.begin();`, `auto n = nums.size();`: the type comes from the value. */
  protected declareAuto(d: Declarator) {
    const init = d.init ?? d.ctorArgs![0];
    const v = this.use(this.value(init), init);
    let type: TypeRef;
    if (isPtr(v) && v.iter !== undefined) type = { base: `${v.iter}::iterator`, ptr: 0, ref: false };
    else if (typeof v === "number") type = { base: "int", ptr: 0, ref: false };
    else if (typeof v === "boolean") type = { base: "bool", ptr: 0, ref: false };
    else {
      switch (v.k) {
        case "dbl": type = { base: "double", ptr: 0, ref: false }; break;
        case "chr": type = { base: "char", ptr: 0, ref: false }; break;
        case "str": type = { base: "string", ptr: 0, ref: false }; break;
        case "obj": type = { base: v.type, ptr: 0, ref: false }; break;
        case "wide": type = { base: v.bits === 64 ? (v.u ? "unsigned long" : "long long") : v.u ? "unsigned int" : "int", ptr: 0, ref: false }; break;
        case "arr": {
          const known = this.exprType(init);
          if (!known || !this.container(known)) throw compileError(`auto cannot be used for an array. Write the type of "${d.name}".`, d.line);
          type = known;
          break;
        }
        case "ptr": {
          const target = v.a === null ? null : this.mem.typeAt(v.a);
          if (!target) throw compileError(`auto cannot tell what "${d.name}" should point at. Write its type, for example Node* ${d.name} = ...;`, d.line);
          type = { base: target.type.base, ptr: target.type.ptr + 1, ref: false };
          break;
        }
        default: throw compileError(`auto cannot be used for ${KIND_WORDS[kindOf(v)]}. Write the type of "${d.name}".`, d.line);
      }
    }
    this.mem.declare(d.name, type, false, isK(v, "obj") || isK(v, "arr") ? this.owned(init, v, d.line) : copyValue(v));
  }

  /** `auto [a, b] = p;`: one name for each part of a pair or a struct. */
  protected declareBindings(d: Declarator) {
    const names = d.bindings!;
    const source = d.init!;
    let addr: string | null = null;
    try { addr = this.ref(source); } catch { addr = null; }
    const v = addr ? this.mem.read(addr) : this.use(this.value(source), source);
    this.bindParts(names, v, addr, d.type.ref, d.line);
  }

  protected bindParts(names: string[], v: Value, addr: string | null, byRef: boolean, line: number) {
    if (!isK(v, "obj")) throw compileError(`[${names.join(", ")}] needs a pair or a struct to take apart.`, line);
    const cls = this.classes.get(v.type)!;
    if (cls.fields.length !== names.length) throw compileError(`${v.type} has ${cls.fields.length} parts, but [${names.join(", ")}] names ${names.length}.`, line);
    if (!byRef || !addr) {
      // by value: a hidden copy of the whole, and each name stands for one part of it
      cls.fields.forEach((f, i) => this.mem.declare(names[i], f.type, f.arraySize !== null, copyValue(v.f[f.name])));
      return;
    }
    cls.fields.forEach((f, i) => this.mem.declare(names[i], f.type, f.arraySize !== null, UNINIT, `${addr}.${f.name}`));
  }
}
