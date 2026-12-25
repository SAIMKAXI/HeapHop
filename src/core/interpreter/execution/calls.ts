// Calling functions, methods and constructors.
import { type Expr, type FuncDef, qualifiedName, type Stmt } from "../ast";
import { fault, StopSignal, unsupported } from "../errors";
import type { Frame, Slot } from "../memory";
import { copyValue, str, UNINIT, type Value, wide } from "../values";
import { BreakSignal, ContinueSignal, ReturnSignal, ThrowSignal } from "./signals";
import { compileError, exprText, isK } from "./support";
import { Library } from "./library";

export abstract class Calls extends Library {
  // Supplied by the layers above.
  protected abstract execBlock(stmts: Stmt[], newScope?: boolean): void;
  protected abstract destroyScope(frame: Frame, scope: Slot[]): void;

  /** Does a call with `argc` arguments fit this function (counting default arguments)? */
  protected fits(f: FuncDef, argc: number): boolean {
    if (argc > f.params.length) return false;
    for (let i = argc; i < f.params.length; i++) if (!f.params[i].def) return false;
    return true;
  }

  /** Of several functions with one name, the one a call fits: an exact count first. */
  protected pick(named: FuncDef[], argc: number): FuncDef | null {
    return named.find((f) => f.params.length === argc) ?? named.find((f) => this.fits(f, argc)) ?? null;
  }

  protected call(e: Extract<Expr, { k: "call" }>): Value {
    const frame = this.mem.top();
    if (frame.className) {
      const own = this.classes.get(frame.className);
      let m = this.findMethod(own, e.name, e.args.length);
      if (m && this.extended && frame.thisAddr && !m.isStatic) {
        const obj = this.mem.read(frame.thisAddr);
        if (isK(obj, "obj")) m = this.dispatch(own, obj.type, e.name, e.args.length) ?? m;
      }
      if (m?.isPure) throw fault("other", `${m.className}::${m.name}() is pure virtual (= 0), so it has no body to run.`);
      if (m) return this.invoke(m, e.args, m.isStatic ? null : frame.thisAddr, e.line);
    }
    if (this.extended && e.name.includes("::")) {
      // Counter::count(), Base::print() from a derived class
      const cut = e.name.lastIndexOf("::");
      const cls = this.classes.get(e.name.slice(0, cut));
      const m = cls ? this.findMethod(cls, e.name.slice(cut + 2), e.args.length) : null;
      if (m) return this.invoke(m, e.args, m.isStatic ? null : frame.thisAddr, e.line);
    }
    if (this.extended) {
      const held = this.tryVarAddr(e.name);
      if (held) {
        // cmp(a, b): a variable that holds a lambda or a functor
        return this.callable({ k: "var", name: e.name, line: e.line }, e.line)(e.args);
      }
    }
    const named = this.program.functions.filter((f) => f.name === e.name);
    if (named.length === 0) {
      if (this.extended) {
        const algo = this.algorithm(e);
        if (algo !== undefined) return algo;
      }
      const result = this.library(e);
      if (result === undefined) throw compileError(`"${e.name}" is not a function in this program.`, e.line);
      return result;
    }
    const fn = this.pick(named, e.args.length);
    if (!fn) throw compileError(`${e.name}() is called with ${e.args.length} argument${e.args.length === 1 ? "" : "s"}, but it expects ${named[0].params.length}.`, e.line);
    return this.invoke(this.pickTemplate(fn, e.args, e.templateArgs, e.line), e.args, null, e.line);
  }

  protected methodCall(e: Extract<Expr, { k: "mcall" }>): Value {
    if (!e.arrow) {
      // string methods work on values, including temporaries
      const probe = e.obj.k === "string" ? this.value(e.obj) : null;
      const sv = probe ?? this.mem.read(this.ref(e.obj));
      if (isK(sv, "str")) {
        if (e.method === "length" || e.method === "size") return this.extended ? wide(BigInt(sv.s.length), 64, true) : sv.s.length;
        if (e.method === "empty") return sv.s.length === 0;
        if (this.extended) return this.stringMethod(e, sv.s, probe !== null);
        throw unsupported(`The string method ${e.method}()`, e.line);
      }
    }
    if (this.extended && !e.arrow && (e.obj.k === "call" || e.obj.k === "mcall" || e.obj.k === "temp")) {
      // getList().size(), Point(1, 2).show(): a method on a value with no variable of its own
      const v = this.use(this.value(e.obj), e.obj);
      const type = this.exprType(e.obj) ?? (isK(v, "obj") ? { base: v.type, ptr: 0, ref: false } : null);
      if (!type) throw compileError(`${exprText(e.obj)} gives a value whose type HeapHop cannot tell; store it in a variable first.`, e.line);
      return this.onTemporary(v, (at) => {
        const slot = this.mem.top().scopes.at(-1)!.at(-1)!;
        slot.type = type;
        return this.methodCall({ ...e, obj: { k: "value", v, at, line: e.line } });
      });
    }
    const addr = e.arrow ? this.pointee(e.obj) : this.ref(e.obj);
    if (this.extended) {
      const placed = this.mem.typeAt(addr);
      const box = placed && !placed.isArray ? this.container(placed.type) : null;
      if (box) return this.containerMethod(e, addr, box);
    }
    const target = this.mem.read(addr);
    if (!isK(target, "obj")) throw compileError(`${exprText(e.obj)} is not an object, so it has no method ${e.method}().`, e.line);
    if (this.lists.info(target.type)) return this.listMethod(e, addr, target.type);
    const declared = this.extended ? this.staticType(e.obj) : null;
    const staticCls = declared ? this.classes.get(declared.base) : undefined;
    const m = this.dispatch(staticCls, target.type, e.method, e.args.length);
    if (!m && this.extended && e.method === "what" && e.args.length === 0 && this.isA(target.type, "exception")) {
      const msg = target.f.message;
      return isK(msg, "str") ? msg : str("std::exception");
    }
    if (m?.isPure) throw fault("other", `${m.className}::${m.name}() is pure virtual (= 0), so it has no body to run.`);
    if (!m) throw compileError(`${target.type} has no method ${e.method}() that takes ${e.args.length} argument${e.args.length === 1 ? "" : "s"}.`, e.line);
    return this.invoke(m, e.args, m.isStatic ? null : addr, e.line);
  }

  /** Call a function, method, constructor or destructor. One stack frame per call. */
  protected invoke(fn: FuncDef, args: Expr[], thisAddr: string | null, callLine: number, outer?: Frame): Value {
    if (this.mem.frames.length >= this.limits.maxCallDepth) {
      throw new StopSignal("truncated",
        `More than ${this.limits.maxCallDepth} function calls are waiting at once, so the trace stops here. A recursive function may be missing its base case.`);
    }
    // Arguments are evaluated in the caller, before the new frame exists. A missing one
    // takes its default value.
    const bound = fn.params.map((p, i) => {
      const arg = args[i] ?? p.def;
      if (!arg) throw compileError(`${fn.name}() needs a value for its parameter "${p.name}".`, callLine);
      if (p.type.ref && arg.k === "value" && !arg.at) return { ref: null, value: copyValue(arg.v) }; // a value HeapHop passes itself
      if (p.type.ref && this.extended && !this.isLvalue(arg)) {
        // const string& s = "text", f(a + b): a const reference to a temporary holds the value
        return { ref: null, value: this.owned(arg, this.coerce({ ...p.type, ref: false }, this.valueFor(p.type, arg), callLine), callLine) };
      }
      return p.type.ref
        ? { ref: this.ref(arg), value: UNINIT as Value }
        : { ref: null, value: this.owned(arg, this.coerce(p.type, this.valueFor(p.type, arg), callLine), callLine) };
    });
    const frame = this.mem.pushFrame(outer ? "lambda" : qualifiedName(fn), outer ? outer.className : fn.className, thisAddr, callLine);
    if (outer) frame.outer = outer;
    fn.params.forEach((p, i) => {
      let type = p.type;
      if (type.base === "auto") {
        // [](auto a, auto b): the parameter takes the type of what it is given
        const v = bound[i].ref ? this.mem.read(bound[i].ref!) : bound[i].value;
        const placed = bound[i].ref ? this.mem.typeAt(bound[i].ref!) : null;
        type = { ...(placed?.type ?? this.typeOfValue(v)), ref: p.type.ref };
      }
      this.mem.declare(p.name, type, false, bound[i].value, bound[i].ref);
    });

    if (fn.kind === "ctor" && thisAddr) {
      const cls = this.classes.get(fn.className!)!;
      const done = this.extended ? this.constructParts(cls, thisAddr, fn.inits, callLine) : new Set<string>();
      for (const init of fn.inits) {
        if (done.has(init.field)) continue;
        const field = cls.fields.find((f) => f.name === init.field);
        if (!field) throw compileError(`${cls.name} has no member named "${init.field}".`, init.line);
        const fcls = this.extended && field.type.ptr === 0 ? this.classes.get(field.type.base) : undefined;
        if (fcls?.builtin && fcls.builtin.kind !== "exception" && !this.lists.info(fcls.name)) {
          // data(n, 0), adj(V): a container member made from its arguments
          const made = init.args.length === 1 && init.args[0].k === "brace" ? this.braceValue(field.type, init.args[0].items, init.line) : this.stlConstruct(fcls, init.args, init.line);
          this.mem.write(`${thisAddr}.${init.field}`, made);
          continue;
        }
        if (init.args.length > 1) throw unsupported("A member initialiser with several values", init.line);
        const v = init.args.length === 1 ? this.coerce(field.type, this.valueFor(field.type, init.args[0]), init.line) : this.zero(field.type);
        this.mem.write(`${thisAddr}.${init.field}`, this.copyOwned(v, init.line));
      }
    }

    const shown = fn.params.map((p, i) => `${p.name}=${bound[i].ref ? "&" : this.brief(bound[i].value)}`).join(", ");
    this.line = fn.line;
    this.step("call", fn.line, `Enter ${frame.name}(${shown})`);

    let result: Value = UNINIT;
    try {
      this.execBlock(fn.body, false);
    } catch (e) {
      if (e instanceof ReturnSignal) result = e.value;
      else if (e instanceof BreakSignal || e instanceof ContinueSignal) throw compileError("break or continue is used outside a loop.", this.line);
      else if (e instanceof ThrowSignal) {
        // The exception leaves this call: its local objects are destroyed and its frame goes.
        this.destroyScope(frame, frame.scopes[0]);
        this.mem.popFrame();
        this.line = callLine;
        throw e;
      }
      else throw e;
    }
    this.destroyScope(frame, frame.scopes[0]);
    this.mem.popFrame();
    this.line = callLine;
    if (fn.ret.base === "void" && fn.ret.ptr === 0) return UNINIT;
    if (fn.ret.base === "auto") return result;
    if (this.extended && result !== UNINIT && !isK(result, "uninit")) return this.coerce({ ...fn.ret, ref: false }, result, fn.line);
    return this.coerce(fn.ret, result, fn.line);
  }
}
