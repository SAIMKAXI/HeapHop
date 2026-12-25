// The value of any expression, and assignment.
import { type AssignOp, type Expr, typeText } from "../ast";
import { unsupported } from "../errors";
import { numericLimit } from "../numbers";
import { chr, copyValue, dbl, NULL_PTR, ptr, str, type Value, wide } from "../values";
import { compileError, exprText, isIter, isK, isPtr } from "./support";
import { Calls } from "./calls";

export abstract class Expressions extends Calls {
  protected assign(e: Extract<Expr, { k: "assign" }>): Value {
    if (!this.extended && e.target.k === "index" && isK(this.value(e.target.arr), "str")) {
      throw unsupported("Changing one character of a string (s[i] = ...)", e.line, "Build a new string instead, for example with +.");
    }
    let v = this.value(e.value);
    const addr = this.ref(e.target);
    const placed = this.mem.typeAt(addr);
    if (e.op === "=" && placed && !placed.isArray) v = this.decay(placed.type, v, e.value);
    if (e.op !== "=") {
      const op = (e.op as AssignOp)[0];
      v = this.arith(op, this.use(this.mem.read(addr), e.target), this.use(v, e.value), e.target, e.value, e.line);
    }
    const t = placed;
    if (t && !t.isArray) v = this.coerce(t.type, v, e.line);
    else if (t?.isArray) throw compileError("a whole array cannot be assigned. Copy its elements one at a time.", e.line);
    if (this.hasLists(v)) {
      // b = a; copies a's nodes, and b's old nodes are deleted.
      const fresh = this.owned(e.value, v, e.line);
      const old = this.mem.read(addr);
      if (this.lists.typeOf(old)) this.lists.replace(addr, fresh, e.line);
      else { this.destroyLists(old, addr); this.mem.write(addr, fresh); }
      return fresh;
    }
    this.mem.write(addr, copyValue(v));
    return v;
  }

  protected value(e: Expr): Value {
    switch (e.k) {
      case "int": return this.extended ? this.intLiteral(e) : e.v;
      case "float": return dbl(e.v);
      case "char": return chr(e.v);
      case "string": return str(e.v);
      case "bool": return e.v;
      case "null": return NULL_PTR;
      case "this": {
        const a = this.mem.top().thisAddr;
        if (!a) throw compileError("`this` can only be used inside a member function.", e.line);
        return ptr(a);
      }
      case "var": {
        const addr = this.tryVarAddr(e.name);
        if (addr !== null) return this.mem.read(addr);
        const c = this.constant(e.name);
        if (c !== undefined) return c;
        throw compileError(`"${e.name}" is not declared here.`, e.line);
      }
      case "member": case "index": case "deref":
        return this.mem.read(this.ref(e));
      case "addr": return ptr(this.ref(e.e));
      case "unary": {
        const v = this.value(e.e);
        if (e.op === "!") return !this.truthy(v, e.e);
        const n = this.num(v, e.e);
        if (e.op === "+") return v;
        if (isK(v, "wide")) return wide(-v.v, v.bits, v.u);
        return isK(v, "dbl") ? dbl(-n) : -n | 0;
      }
      case "binary": {
        if (e.op === "&&") return this.truthy(this.value(e.l), e.l) && this.truthy(this.value(e.r), e.r);
        if (e.op === "||") return this.truthy(this.value(e.l), e.l) || this.truthy(this.value(e.r), e.r);
        let l = this.use(this.value(e.l), e.l);
        let r = this.use(this.value(e.r), e.r);
        if (this.extended) {
          // arr + 1, p == arr: an array next to a pointer or a number stands for its first element
          if (isK(l, "arr") && (isPtr(r) || typeof r === "number" || isK(r, "wide")) && this.isCArray(e.l)) l = ptr(this.ref(e.l));
          if (isK(r, "arr") && (isPtr(l) || typeof l === "number" || isK(l, "wide")) && this.isCArray(e.r)) r = ptr(this.ref(e.r));
          if (isK(l, "obj") && !this.classes.get(l.type)?.builtin) {
            let at: string | undefined;
            try { at = this.ref(e.l); } catch { at = undefined; }
            const custom = this.userOperator(e.op, l, r, e.line, at);
            if (custom !== undefined) return custom;
          }
          if ((isK(l, "obj") && isK(r, "obj")) || (isK(l, "arr") && isK(r, "arr"))) {
            switch (e.op) {
              case "==": return this.equal(l, r);
              case "!=": return !this.equal(l, r);
              case "<": return this.less(l, r, e.line);
              case ">": return this.less(r, l, e.line);
              case "<=": return !this.less(r, l, e.line);
              case ">=": return !this.less(l, r, e.line);
            }
          }
        }
        if (e.op === "==") return this.equal(l, r);
        if (e.op === "!=") return !this.equal(l, r);
        return this.arith(e.op, l, r, e.l, e.r, e.line);
      }
      case "assign": return this.assign(e);
      case "incdec": {
        if (e.target.k === "mcall" || e.target.k === "call") {
          // --nums.end(): an iterator that a call gave back can be moved where it stands.
          const temp = this.value(e.target);
          if (isIter(temp)) {
            const moved = this.lists.step(temp, e.delta, exprText(e.target));
            return e.prefix ? moved : temp;
          }
        }
        const addr = this.ref(e.target);
        const cur = this.use(this.mem.read(addr), e.target);
        if (isIter(cur)) {
          const moved = this.lists.step(cur, e.delta, exprText(e.target));
          this.mem.write(addr, moved);
          return e.prefix ? moved : cur;
        }
        if (isPtr(cur) && this.extended) {
          const one: Expr = { k: "int", v: 1, line: e.line };
          const moved = this.pointerArith(e.delta > 0 ? "+" : "-", cur, 1, e.target, one, e.line);
          this.mem.write(addr, moved);
          return e.prefix ? moved : cur;
        }
        if (isPtr(cur)) throw unsupported("++ or -- on a pointer (pointer arithmetic)", e.line, "Walk a list with p = p->next.");
        const n = this.num(cur, e.target) + e.delta;
        const next: Value = isK(cur, "wide") ? wide(cur.v + BigInt(e.delta), cur.bits, cur.u)
          : isK(cur, "dbl") ? dbl(n) : isK(cur, "chr") ? chr(String.fromCharCode(n & 0xff)) : n | 0;
        this.mem.write(addr, next);
        return e.prefix ? next : cur;
      }
      case "ternary":
        return this.truthy(this.value(e.c), e.c) ? this.value(e.a) : this.value(e.b);
      case "call": return this.call(e);
      case "mcall": return this.methodCall(e);
      case "new": return this.newObject(e);
      case "newArray": return this.newArray(e);
      case "cast": return this.cast(e);
      case "sizeof": return wide(BigInt(e.type ? this.sizeOfType(e.type) : this.sizeOfExpr(e.e!)), 64, true);
      case "limit": {
        const v = numericLimit(typeText({ ...e.type, ref: false }), e.which);
        if (v === null) throw unsupported(`numeric_limits<${typeText(e.type)}>::${e.which}()`, e.line);
        return v;
      }
      case "cinRead": return this.cinRead(e);
      case "value": return e.at ? this.mem.read(e.at) : e.v;
      case "temp": return this.temporary(e);
      case "brace": throw compileError("a {...} list can only be given where its type is known, such as to a variable or a parameter.", e.line);
      case "lambda": {
        const id = this.closures.size + 1;
        this.closures.set(id, { fn: e.fn, frame: this.mem.top() });
        const f: Record<string, Value> = Object.create(null);
        f.id = id;
        return { k: "obj", type: "lambda", f };
      }
    }
  }
}
