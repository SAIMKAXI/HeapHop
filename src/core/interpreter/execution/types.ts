// Working out types: of expressions and values, sizes, casts and function templates.
import { type ClassDef, type Expr, type FuncDef, type TypeRef, typeText } from "../ast";
import { unsupported } from "../errors";
import { scalarLayout } from "../numbers";
import { splitTemplate, substitute, typeFromText } from "../typetable";
import { NULL_PTR, ptr, type Value } from "../values";
import { compileError, isK, isPtr, type Seq } from "./support";
import { Pointers } from "./pointers";

export abstract class Types extends Pointers {
  /** The type of a thrown value: `throw "empty"` is a const char*, `throw 5` an int. */
  protected thrownType(e: Expr, v: Value): TypeRef {
    const t = (base: string, p = 0): TypeRef => ({ base, ptr: p, ref: false });
    if (e.k === "string") return t("char", 1);
    if (isK(v, "obj")) return t(v.type);
    const known = this.staticType(e);
    if (known) return { ...known, ref: false };
    if (typeof v === "number") return t("int");
    if (typeof v === "boolean") return t("bool");
    switch (v.k) {
      case "dbl": return t("double");
      case "chr": return t("char");
      case "str": return t("string");
      case "wide": return t(v.bits === 64 ? (v.u ? "unsigned long long" : "long long") : v.u ? "unsigned int" : "int");
      default: return t("int");
    }
  }

  /**
   * The type an expression was declared with (not the type of the object it holds): what
   * C++ uses to choose a non-virtual method. Null when it cannot be told.
   */
  protected staticType(e: Expr): TypeRef | null {
    switch (e.k) {
      case "var": {
        const frame = this.mem.top();
        const slot = this.mem.findSlot(frame, e.name);
        if (slot) return slot.type;
        const addr = this.tryVarAddr(e.name);
        return addr ? this.mem.typeAt(addr)?.type ?? null : null;
      }
      case "this": {
        const cn = this.mem.top().className;
        return cn ? { base: cn, ptr: 1, ref: false } : null;
      }
      case "member": {
        const ot = this.staticType(e.obj);
        if (!ot) return null;
        const cls = this.classes.get(ot.base);
        return cls?.fields.find((f) => f.name === e.field)?.type ?? null;
      }
      case "deref": {
        const t = this.staticType(e.e);
        return t && t.ptr > 0 ? { ...t, ptr: t.ptr - 1, ref: false } : null;
      }
      case "index": {
        const t = this.staticType(e.arr);
        if (!t) return null;
        if (t.ptr > 0) return { ...t, ptr: t.ptr - 1, ref: false };
        return t;
      }
      default: return null;
    }
  }

  /** Can this expression be referred to (does it name a place in memory)? */
  protected isLvalue(e: Expr): boolean {
    switch (e.k) {
      case "var": return this.tryVarAddr(e.name) !== null;
      case "member": case "index": case "deref": return true;
      case "value": return !!e.at;
      case "mcall": return ["front", "back", "top", "at"].includes(e.method);
      default: return false;
    }
  }

  /** A type for a value with no declared type (an auto parameter). */
  protected typeOfValue(v: Value): TypeRef {
    const t = (base: string, p = 0): TypeRef => ({ base, ptr: p, ref: false });
    if (typeof v === "number") return t("int");
    if (typeof v === "boolean") return t("bool");
    switch (v.k) {
      case "dbl": return t("double");
      case "chr": return t("char");
      case "str": return t("string");
      case "obj": return t(v.type);
      case "wide": return t(v.bits === 64 ? (v.u ? "unsigned long" : "long long") : v.u ? "unsigned int" : "int");
      case "ptr": {
        const target = v.a ? this.mem.typeAt(v.a) : null;
        return target ? { ...target.type, ptr: target.type.ptr + 1, ref: false } : t("void", 1);
      }
      default: return t("int");
    }
  }

  /** For a function template, the version for these arguments. */
  protected pickTemplate(fn: FuncDef, args: Expr[], explicit: TypeRef[] | undefined, line: number): FuncDef {
    if (!fn.typeParams) return fn;
    const map = new Map<string, TypeRef>();
    explicit?.forEach((t, i) => { if (fn.typeParams![i]) map.set(fn.typeParams![i], t); });
    fn.params.forEach((p, i) => {
      const a = args[i];
      if (!a) return;
      const t = this.exprType(a);
      if (t) this.unify(p.type, t, map, fn.typeParams!);
    });
    const missing = fn.typeParams.find((t) => !map.has(t));
    if (missing) throw compileError(`HeapHop cannot tell what ${missing} is in this call to ${fn.name}(). Write it out, for example ${fn.name}<int>(...).`, line);
    const key = `${fn.name}<${fn.typeParams.map((t) => typeText(map.get(t)!)).join(", ")}>#${fn.line}`;
    let made = this.instances.get(key);
    if (!made) {
      made = { ...substitute(fn, map, new Map()), typeParams: undefined, name: key.slice(0, key.indexOf("#")) };
      this.instances.set(key, made);
    }
    return made;
  }

  protected unify(param: TypeRef, arg: TypeRef, map: Map<string, TypeRef>, params: string[]) {
    if (params.includes(param.base)) {
      if (!map.has(param.base) && arg.ptr >= param.ptr) map.set(param.base, { base: arg.base, ptr: arg.ptr - param.ptr, ref: false });
      return;
    }
    const [p, a] = [splitTemplate(param.base), splitTemplate(arg.base)];
    if (p && a && p.name === a.name && p.args.length === a.args.length) {
      p.args.forEach((x, i) => this.unify(typeFromText(x), typeFromText(a.args[i]), map, params));
    }
  }

  /** The type an expression has, worked out without running it (null when unknown). */
  protected exprType(e: Expr): TypeRef | null {
    const t = (base: string, p = 0): TypeRef => ({ base, ptr: p, ref: false });
    switch (e.k) {
      case "int": return t(e.text && /[lL]/.test(e.text) ? "long long" : "int");
      case "float": return t("double");
      case "char": return t("char");
      case "bool": return t("bool");
      case "string": return t("char", 1);
      case "var": {
        const slot = this.mem.findSlot(this.mem.top(), e.name);
        if (slot) return { ...slot.type, ptr: slot.type.ptr + (slot.isArray ? 1 : 0), ref: false };
        const addr = this.tryVarAddr(e.name);
        const placed = addr ? this.mem.typeAt(addr) : null;
        return placed ? { ...placed.type, ptr: placed.type.ptr + (placed.isArray ? 1 : 0), ref: false } : null;
      }
      case "member": case "deref": case "index": case "this": {
        const s = this.staticType(e);
        if (s && e.k === "index") {
          const c = this.container(this.staticType(e.arr));
          if (c) return { ...(c.kind === "map" ? (c as Extract<Seq, { kind: "map" }>).value : c.elem), ref: false };
        }
        return s ? { ...s, ref: false } : null;
      }
      case "cast": return { ...e.type, ref: false };
      case "temp": return t(e.type);
      case "unary": return e.op === "!" ? t("bool") : this.exprType(e.e);
      case "ternary": return this.exprType(e.a);
      case "binary": {
        if (["==", "!=", "<", ">", "<=", ">=", "&&", "||"].includes(e.op)) return t("bool");
        const [l, r] = [this.exprType(e.l), this.exprType(e.r)];
        if (l?.base === "double" || r?.base === "double") return t("double");
        return l ?? r;
      }
      case "call": {
        const f = this.program.functions.find((x) => x.name === e.name && !x.typeParams);
        return f ? { ...f.ret, ref: false } : null;
      }
      case "addr": {
        const s = this.exprType(e.e);
        return s ? { ...s, ptr: s.ptr + 1 } : null;
      }
      default: return null;
    }
  }

  protected cast(e: Extract<Expr, { k: "cast" }>): Value {
    const v = this.use(this.value(e.e), e.e);
    if (e.type.ptr > 0) {
      if (isK(v, "arr")) return ptr(this.ref(e.e));
      if (!isPtr(v)) {
        if (this.num(v, e.e) === 0) return NULL_PTR;
        throw unsupported("Turning a number into a pointer", e.line);
      }
      if (e.how === "dynamic" && v.a !== null) {
        // dynamic_cast<Dog*>(animal): the pointer if the object really is a Dog, else nullptr
        const target = this.mem.read(v.a);
        return isK(target, "obj") && this.isA(target.type, e.type.base) ? v : NULL_PTR;
      }
      return v;
    }
    return this.coerce(e.type, v, e.line);
  }

  /** sizeof a type, with g++'s sizes and alignment on 64-bit Linux. */
  protected sizeOfType(t: TypeRef): number {
    return this.layout(t)[0];
  }

  /** [size, alignment] of a type. */
  protected layout(t: TypeRef): [number, number] {
    const scalar = scalarLayout(t.base, t.ptr);
    if (scalar) return scalar;
    if (this.program.enums?.has(t.base)) return [4, 4];
    const cls = this.classes.get(t.base);
    if (!cls) throw unsupported(`sizeof(${typeText(t)})`, this.line);
    if (cls.builtin) return [24, 8]; // std::list (and the other containers): three pointers' worth
    let offset = 0;
    let align = 1;
    if (this.hasVirtual(cls)) { offset = 8; align = 8; } // the hidden pointer to the class's virtual table
    for (const f of cls.fields) {
      const [size, a] = this.layout(f.type);
      const count = (f.arraySize ?? 1) * (f.arraySize2 ?? 1);
      offset = Math.ceil(offset / a) * a + size * count;
      align = Math.max(align, a);
    }
    return [Math.max(1, Math.ceil(offset / align) * align), align];
  }

  protected hasVirtual(cls: ClassDef): boolean {
    for (let c: ClassDef | undefined = cls; c; c = c.bases ? this.classes.get(c.bases[0]) : undefined) {
      if (c.methods.some((m) => m.isVirtual) || c.dtor?.isVirtual) return true;
    }
    return false;
  }

  /** sizeof an expression: of a whole array when the expression names one. */
  protected sizeOfExpr(e: Expr): number {
    if (e.k === "string") return e.v.length + 1; // a string literal is a char array, with its '\0'
    if (e.k === "var" || e.k === "member" || e.k === "index" || e.k === "deref") {
      const addr = this.ref(e);
      const placed = this.mem.typeAt(addr);
      if (placed) {
        const one = this.sizeOfType(placed.type);
        if (!placed.isArray) return one;
        const v = this.mem.read(addr);
        if (!isK(v, "arr")) return one;
        const inner = v.e[0];
        return one * v.e.length * (isK(inner, "arr") ? inner.e.length : 1);
      }
    }
    const v = this.value(e);
    if (typeof v === "number") return 4;
    if (typeof v === "boolean") return 1;
    switch (v.k) {
      case "dbl": return 8;
      case "chr": return 1;
      case "str": return 32;
      case "ptr": return 8;
      case "wide": return v.bits / 8;
      case "obj": return this.sizeOfType({ base: v.type, ptr: 0, ref: false });
      default: throw unsupported("sizeof of this expression", e.line);
    }
  }
}
