// Making, copying and destroying objects, arrays and the lists they own.
import type { ClassDef, Expr, FuncDef, TypeRef } from "../ast";
import { fault, unsupported } from "../errors";
import type { Frame } from "../memory";
import { toWide, WIDE_TYPES } from "../numbers";
import { SEQUENCES } from "../typetable";
import { chr, copyValue, dbl, NULL_PTR, ptr, str, UNINIT, type Value } from "../values";
import { compileError, exprText, isK, isPtr } from "./support";
import { Types } from "./types";

export abstract class Objects extends Types {
  // Supplied by the layers above.
  protected abstract invoke(fn: FuncDef, args: Expr[], thisAddr: string | null, callLine: number, outer?: Frame): Value;
  protected abstract defaultValue(t: TypeRef, line: number): Value;
  protected abstract pick(named: FuncDef[], argc: number): FuncDef | null;
  protected abstract listCtor(type: string, args: Expr[], line: number): Value;
  protected abstract stlConstruct(cls: ClassDef, args: Expr[], line: number): Value;

  /** Run the destructor of an object (or of each object in an array), if its class has one. */
  protected destroyValue(v: Value, addr: string) {
    if (isK(v, "obj")) {
      if (this.lists.info(v.type)) {
        this.lists.destroy(addr, this.line);
        return;
      }
      const cls = this.classes.get(v.type);
      if (this.extended && cls) { this.destroyObject(cls, addr); return; }
      const dtor = cls?.dtor;
      if (dtor) this.invoke(dtor, [], addr, this.line);
      // Member lists go when their object goes, after its destructor body has run.
      if (this.hasLists(v)) this.destroyLists(this.mem.read(addr), addr);
    } else if (isK(v, "arr")) {
      for (let i = v.e.length - 1; i >= 0; i--) this.destroyValue(v.e[i], `${addr}.${i}`);
    }
  }

  /** Delete the nodes of every std::list inside a value (its members, its array elements). */
  protected destroyLists(v: Value, addr: string) {
    if (isK(v, "obj")) {
      if (this.lists.info(v.type)) { this.lists.destroy(addr, this.line); return; }
      for (const key of Object.keys(v.f)) this.destroyLists(v.f[key], `${addr}.${key}`);
    } else if (isK(v, "arr")) {
      v.e.forEach((el, i) => this.destroyLists(el, `${addr}.${i}`));
    }
  }

  /** Does this value contain a std::list anywhere? */
  protected hasLists(v: Value): boolean {
    if (isK(v, "obj")) return this.lists.info(v.type) !== null || Object.keys(v.f).some((k) => this.hasLists(v.f[k]));
    if (isK(v, "arr")) return v.e.some((el) => this.hasLists(el));
    return false;
  }

  /** A copy that owns its lists: every std::list inside is copied node by node, as C++ copies do. */
  protected copyOwned(v: Value, line: number): Value {
    if (!this.hasLists(v)) return copyValue(v);
    if (isK(v, "obj")) {
      if (this.lists.info(v.type)) return this.lists.copyOf(v, line);
      const f: Record<string, Value> = Object.create(null);
      for (const key of Object.keys(v.f)) f[key] = this.copyOwned(v.f[key], line);
      return { k: "obj", type: v.type, f };
    }
    if (isK(v, "arr")) return { k: "arr", e: v.e.map((el) => this.copyOwned(el, line)) };
    return v;
  }

  /**
   * The value an expression gives, ready to be stored somewhere new. A function's result is a
   * temporary the new place can simply take over; anything else is copied.
   */
  protected owned(e: Expr, v: Value, line: number): Value {
    return (e.k === "call" || e.k === "mcall") && this.hasLists(v) ? v : this.copyOwned(v, line);
  }

  protected execDelete(e: Expr, line: number) {
    const v = this.value(e);
    if (isK(v, "uninit")) {
      throw fault("uninitialised_pointer", `${exprText(e)} was never given a value, so delete would free an unpredictable address.`);
    }
    if (!isPtr(v)) throw compileError("delete needs a pointer.", line);
    if (v.a === null) { // deleting nullptr is allowed and does nothing
      this.step("statement", line);
      return;
    }
    let cell = this.mem.heap.get(v.a);
    if (!cell && this.extended && /^h\d+\.0$/.test(v.a) && this.mem.heap.get(v.a.slice(0, -2))?.isArray) {
      cell = this.mem.heap.get(v.a.slice(0, -2));
      v.a = v.a.slice(0, -2);
    }
    if (!cell) {
      const dead = this.mem.freed.get(v.a);
      if (dead) {
        throw fault("double_free", `${exprText(e)} points at a ${dead.type} that was already deleted on line ${dead.line}. Deleting the same memory twice is an error.`);
      }
      throw fault("invalid_free", `${exprText(e)} does not point at the start of memory created with new, so it cannot be deleted.`);
    }
    const declared = this.extended ? this.staticType(e) : null;
    const staticCls = declared && declared.ptr === 1 ? this.classes.get(declared.base) : undefined;
    const value = cell.value;
    if (staticCls && isK(value, "obj") && value.type !== staticCls.name && this.isA(value.type, staticCls.name) && !this.virtualDtor(staticCls)) {
      // delete through a base-class pointer without a virtual destructor: only the base part's destructor runs
      this.destroyObject(staticCls, v.a);
    } else {
      this.destroyValue(value, v.a);
    }
    this.line = line;
    this.mem.free(v.a, line);
    this.step("statement", line);
  }

  protected virtualDtor(cls: ClassDef): boolean {
    for (let c: ClassDef | undefined = cls; c; c = c.bases ? this.classes.get(c.bases[0]) : undefined) if (c.dtor?.isVirtual) return true;
    return false;
  }

  /** Value of a variable that was declared without an initialiser. */
  protected fresh(t: TypeRef): Value {
    return t.ptr === 0 && t.base === "string" ? str("") : UNINIT;
  }

  protected zero(t: TypeRef): Value {
    if (t.ptr > 0) return NULL_PTR;
    if (this.extended && Object.hasOwn(WIDE_TYPES, t.base)) return toWide(0, t.base);
    switch (t.base) {
      case "double": case "float": return dbl(0);
      case "bool": return false;
      case "char": return chr("\0");
      case "string": return str("");
      default: return 0;
    }
  }

  protected makeObject(cls: ClassDef, zeroed: boolean, line: number): Value {
    if (this.lists.info(cls.name)) return this.lists.empty(cls.name); // a std::list starts empty
    if (this.extended && cls.builtin) {
      if (SEQUENCES.has(cls.builtin.kind)) return { k: "arr", e: [], cap: 0 };
      if (cls.builtin.kind === "functor") return { k: "obj", type: cls.name, f: Object.create(null) };
      if (cls.builtin.kind === "pair") {
        const f: Record<string, Value> = Object.create(null);
        for (const field of cls.fields) f[field.name] = this.defaultValue(field.type, line);
        return { k: "obj", type: cls.name, f };
      }
    }
    // No prototype: a C++ member may be called __proto__ or constructor.
    const f: Record<string, Value> = Object.create(null);
    for (const field of cls.fields) {
      const nested = field.type.ptr === 0 ? this.classes.get(field.type.base) : undefined;
      if (nested && nested.ctors.length > 0 && !this.extended) {
        throw unsupported(`A member object with its own constructor (${cls.name}::${field.name})`, field.line, "Use a pointer member instead.");
      }
      const one = (): Value =>
        nested ? this.makeObject(nested, zeroed, line)
        : field.init ? this.coerce(field.type, this.value(field.init), field.line)
        : zeroed ? this.zero(field.type)
        : this.fresh(field.type);
      const row = (): Value => (field.arraySize2 !== null ? { k: "arr", e: Array.from({ length: field.arraySize2 }, one) } : one());
      f[field.name] = field.arraySize !== null ? { k: "arr", e: Array.from({ length: field.arraySize }, row) } : one();
    }
    if (this.extended && "message" in f && this.isA(cls.name, "exception")) {
      // what() of a plain std::exception is "std::exception"; the others get their message from a constructor
      let std: ClassDef | undefined = cls;
      while (std && !std.builtin) std = std.bases ? this.classes.get(std.bases[0]) : undefined;
      f.message = str(std?.name === "exception" ? "std::exception" : "");
    }
    return { k: "obj", type: cls.name, f };
  }

  /**
   * Before a constructor's own member initialisers (extended mode): the base class part is
   * built first, then member objects that have constructors. Returns the initialisers used.
   */
  protected constructParts(cls: ClassDef, addr: string, inits: { field: string; args: Expr[] }[], line: number): Set<string> {
    const used = new Set<string>();
    const base = cls.bases ? this.classes.get(cls.bases[0]) : undefined;
    if (base) {
      const init = inits.find((i) => i.field === base.name || i.field === (base.shortName ?? base.name) || i.field === base.name.replace(/^std::/, ""));
      if (init) used.add(init.field);
      if (base.builtin?.kind === "exception") {
        if (init?.args.length) this.mem.write(`${addr}.message`, this.coerce({ base: "string", ptr: 0, ref: false }, this.text(init.args[0]), line));
      } else {
        this.construct(base, addr, init?.args ?? [], line);
      }
    }
    const own = cls.fields.slice(base ? base.fields.length : 0);
    for (const field of own) {
      if (field.type.ptr > 0 || field.arraySize !== null) continue;
      const fc = this.classes.get(field.type.base);
      if (!fc || this.lists.info(fc.name) || fc.builtin) continue;
      const init = inits.find((i) => i.field === field.name);
      if (!init && !this.needsConstruct(fc)) continue;
      if (init) used.add(field.name);
      this.construct(fc, `${addr}.${field.name}`, init?.args ?? [], line);
    }
    return used;
  }

  /** A string from a string or a C string (both are text here). */
  protected text(e: Expr): Value {
    const v = this.use(this.value(e), e);
    return isK(v, "chr") ? str(v.c) : v;
  }

  /** Must objects of this class be constructed (a constructor of its own, of its base or of a member)? */
  protected needsConstruct(cls: ClassDef): boolean {
    if (!this.extended) return cls.ctors.length > 0;
    const known = this.constructCache.get(cls.name);
    if (known !== undefined) return known;
    this.constructCache.set(cls.name, false); // a class that contains itself by value cannot loop
    const base = cls.bases ? this.classes.get(cls.bases[0]) : undefined;
    const result = cls.ctors.length > 0 || (!!base && !base.builtin && this.needsConstruct(base)) || cls.fields.some((f) => {
      const fc = f.type.ptr === 0 && f.arraySize === null ? this.classes.get(f.type.base) : undefined;
      return !!fc && fc !== cls && !fc.builtin && this.needsConstruct(fc);
    });
    this.constructCache.set(cls.name, result);
    return result;
  }

  /** An abstract class (a pure virtual method nobody overrides): the method's name, else null. */
  protected pureMethod(cls: ClassDef): string | null {
    const seen = new Set<string>();
    for (let c: ClassDef | undefined = cls; c; c = c.bases ? this.classes.get(c.bases[0]) : undefined) {
      for (const m of c.methods) {
        if (seen.has(m.name)) continue;
        seen.add(m.name);
        if (m.isPure) return m.name;
      }
    }
    return null;
  }

  protected checkConcrete(cls: ClassDef, line: number) {
    if (!this.extended) return;
    const pure = this.pureMethod(cls);
    if (pure) throw compileError(`${cls.shortName ?? cls.name} is an abstract class: ${pure}() is pure virtual (= 0) and ${cls.shortName ?? cls.name} does not override it, so objects of it cannot be created.`, line);
  }

  /** An object copied as one of its base classes keeps only that class's members. */
  protected slice(v: Value, type: string): Value {
    if (!isK(v, "obj") || v.type === type) return copyValue(v);
    const cls = this.classes.get(type)!;
    const f: Record<string, Value> = Object.create(null);
    for (const field of cls.fields) f[field.name] = copyValue(v.f[field.name]);
    return { k: "obj", type, f };
  }

  /** Is `name` virtual in `cls`: declared virtual there or in a class it inherits from? */
  protected isVirtual(cls: ClassDef, name: string): boolean {
    for (let c: ClassDef | undefined = cls; c; c = c.bases ? this.classes.get(c.bases[0]) : undefined) {
      if (c.methods.some((m) => m.name === name && m.isVirtual)) return true;
    }
    return false;
  }

  /**
   * The method a call runs: chosen by the declared class, then, for a virtual method,
   * by the class of the object itself.
   */
  protected dispatch(staticCls: ClassDef | undefined, dynamic: string, name: string, argc: number): FuncDef | null {
    const dyn = this.classes.get(dynamic);
    if (!this.extended || !staticCls || staticCls === dyn) return this.findMethod(dyn ?? staticCls, name, argc);
    const chosen = this.findMethod(staticCls, name, argc);
    if (!chosen) return this.findMethod(dyn, name, argc);
    if (this.isVirtual(staticCls, name)) return this.findMethod(dyn, name, argc) ?? chosen;
    return chosen;
  }

  /** Destroy an object: its destructor, its own members (last first), then its base part. */
  protected destroyObject(cls: ClassDef, addr: string) {
    if (cls.dtor) this.invoke(cls.dtor, [], addr, this.line);
    const base = cls.bases ? this.classes.get(cls.bases[0]) : undefined;
    const own = cls.fields.slice(base ? base.fields.length : 0);
    for (let i = own.length - 1; i >= 0; i--) {
      const v = this.mem.read(`${addr}.${own[i].name}`);
      if (isK(v, "obj") || isK(v, "arr")) this.destroyValue(v, `${addr}.${own[i].name}`);
    }
    if (base && !base.builtin) this.destroyObject(base, addr);
  }

  /** Run the matching constructor on the object at `addr`. */
  protected construct(cls: ClassDef, addr: string, args: Expr[], line: number) {
    if (this.extended && cls.ctors.length === 0 && args.length === 0) {
      this.constructParts(cls, addr, [], line);
      return;
    }
    if (cls.builtin?.kind === "exception") {
      if (args.length > 1) throw compileError(`${cls.name} takes one message.`, line);
      if (args.length === 1) this.mem.write(`${addr}.message`, this.coerce({ base: "string", ptr: 0, ref: false }, this.text(args[0]), line));
      return;
    }
    if (cls.ctors.length === 0) {
      if (args.length > cls.fields.length) throw compileError(`${cls.name} has only ${cls.fields.length} members, but ${args.length} values are given.`, line);
      args.forEach((a, i) => {
        const field = cls.fields[i];
        this.mem.write(`${addr}.${field.name}`, this.copyOwned(this.coerce(field.type, this.valueFor(field.type, a), line), line));
      });
      return;
    }
    const ctor = this.pick(cls.ctors, args.length);
    if (!ctor) {
      throw compileError(`${cls.name} has no constructor that takes ${args.length} argument${args.length === 1 ? "" : "s"}.`, line);
    }
    this.invoke(ctor, args, addr, line);
  }

  protected newObject(e: Extract<Expr, { k: "new" }>): Value {
    const cls = this.classes.get(e.type);
    const type: TypeRef = { base: e.type, ptr: 0, ref: false };
    if (cls && this.lists.info(cls.name)) return ptr(this.mem.alloc(type, false, this.listCtor(cls.name, e.args, e.line), e.line));
    if (cls) {
      this.checkConcrete(cls, e.line);
      const zeroed = e.parens && cls.ctors.length === 0 && e.args.length === 0; // `new Node()` zero-fills a plain struct
      const addr = this.mem.alloc(type, false, this.makeObject(cls, zeroed, e.line), e.line);
      this.construct(cls, addr, e.args, e.line);
      return ptr(addr);
    }
    if (e.args.length > 1) throw compileError(`new ${e.type}(...) takes one value.`, e.line);
    const v = e.args.length === 1 ? this.coerce(type, this.value(e.args[0]), e.line) : e.parens ? this.zero(type) : this.fresh(type);
    return ptr(this.mem.alloc(type, false, v, e.line));
  }

  protected newArray(e: Extract<Expr, { k: "newArray" }>): Value {
    const n = this.int(this.value(e.size), e.size);
    if (n < 0 || n > 1000) throw fault("other", `new[] was asked for ${n} elements, which HeapHop does not allow (0 to 1000).`);
    const cls = e.elem.ptr === 0 ? this.classes.get(e.elem.base) : undefined;
    const elems: Value[] = Array.from({ length: n }, () => (cls ? this.makeObject(cls, false, e.line) : this.fresh(e.elem)));
    const addr = this.mem.alloc(e.elem, true, { k: "arr", e: elems }, e.line);
    if (cls) this.checkConcrete(cls, e.line);
    if (cls && this.needsConstruct(cls)) for (let i = 0; i < n; i++) this.construct(cls, `${addr}.${i}`, [], e.line);
    return ptr(addr);
  }

  /** A method by name: the class's own first, then what it inherits. */
  protected findMethod(cls: ClassDef | undefined, name: string, argc: number): FuncDef | null {
    for (let c = cls; c; c = c.bases ? this.classes.get(c.bases[0]) : undefined) {
      const m = this.pick(c.methods.filter((x) => x.name === name), argc);
      if (m) return m;
    }
    return null;
  }

  /** Run `use` with the value stored in a short-lived slot, for a method that needs `this`. */
  protected onTemporary<T>(v: Value, body: (addr: string) => T): T {
    const frame = this.mem.top();
    frame.scopes.push([]);
    try {
      const slot = this.mem.declare("(temporary)", { base: isK(v, "obj") ? v.type : "int", ptr: 0, ref: false }, false, copyValue(v));
      return body(this.mem.slotAddr(frame, slot));
    } finally {
      frame.scopes.pop();
      frame.version++;
      this.mem.deaths.push(`s${frame.serial}`);
    }
  }

  /** `Point(1, 2)`, `runtime_error("empty")`: an object made for one expression. */
  protected temporary(e: Extract<Expr, { k: "temp" }>): Value {
    const cls = this.classes.get(e.type);
    const type: TypeRef = { base: e.type, ptr: 0, ref: false };
    if (!cls) {
      // T() or int(x) inside a template: a plain value
      if (e.brace || e.args.length !== 1) return this.braceValue(type, e.args, e.line);
      return this.coerce(type, this.use(this.value(e.args[0]), e.args[0]), e.line);
    }
    if (e.brace) return this.braceValue(type, e.args, e.line);
    if (this.lists.info(cls.name)) return this.listCtor(cls.name, e.args, e.line);
    if (this.extended && cls.builtin && cls.builtin.kind !== "exception") return this.stlConstruct(cls, e.args, e.line);
    return this.temporaryOf(cls, e.args, e.line);
  }

  protected temporaryOf(cls: ClassDef, args: Expr[], line: number): Value {
    const e = { line, args };
    this.checkConcrete(cls, e.line);
    // It is built in a short-lived slot of the current frame, so its constructor can run on it.
    const frame = this.mem.top();
    frame.scopes.push([]);
    const end = () => {
      frame.scopes.pop();
      frame.version++;
      this.mem.deaths.push(`s${frame.serial}`);
    };
    try {
      const slot = this.mem.declare("(temporary)", { base: cls.name, ptr: 0, ref: false }, false, this.makeObject(cls, cls.ctors.length === 0, e.line));
      this.construct(cls, this.mem.slotAddr(frame, slot), e.args, e.line);
      const v = slot.value;
      end();
      return v;
    } catch (err) {
      end();
      throw err;
    }
  }
}
