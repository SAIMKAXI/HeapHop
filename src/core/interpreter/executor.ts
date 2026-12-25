// Executor: walks the AST, changes Memory, and asks the Recorder for one step per
// statement. It knows nothing about how steps are stored or drawn.
//
// This file runs the program and its statements. Everything a statement needs is in execution/,
// one layer per subject, each building on the one before:
//   machine -> conversions -> pointers -> types -> objects -> containers -> lists -> callables
//   -> library -> calls -> expressions -> declarations -> this file
// C++ is recursive (an argument can hold a call, a constructor can run any statement), so a layer
// lists the few operations it needs from the layers above it as abstract methods at its top.
import type { TraceStatus } from "../types";
import { type Expr, type Stmt, type TypeRef, typeText } from "./ast";
import { fault, RuntimeFault, StopSignal, unsupported } from "./errors";
import type { Frame, Slot } from "./memory";
import { copyValue, kindOf, UNINIT, type Value } from "./values";
import { BreakSignal, ContinueSignal, ExitSignal, isControl, ReturnSignal, ThrowSignal } from "./execution/signals";
import { compileError, exprText, isK, KIND_WORDS, type Seq } from "./execution/support";
import { Declarations } from "./execution/declarations";

export class Executor extends Declarations {
  run(): { status: TraceStatus; notice?: string } {
    try {
      const main = this.program.functions.find((f) => f.name === "main");
      if (main) {
        if (this.program.globals.length > 0 || this.needsStatics()) {
          this.hasGlobals = true;
          this.mem.pushFrame("globals", null, null, 0);
          this.createClassStatics();
          this.step("begin", 0, "Program starts. Global variables are created first.");
          for (const g of this.program.globals) this.exec(g);
          this.mem.pushFrame("main", null, null, 0);
          this.step("call", main.line, "main() starts");
        } else {
          this.mem.pushFrame("main", null, null, 0);
          this.step("begin", 0, "Program starts");
        }
        this.runBody(main.body);
      } else {
        this.mem.pushFrame("main", null, null, 0);
        this.step("begin", 0, "Program starts");
        this.runBody(this.program.topLevel);
      }
      // main ends, then the globals: each frame's objects are destroyed before it goes.
      while (this.mem.frames.length > 0) {
        const frame = this.mem.top();
        this.destroyScope(frame, frame.scopes[0]);
        this.mem.popFrame();
      }
      const left = this.mem.heap.size;
      const label = left === 0
        ? "Program finished. Every object created with new was deleted."
        : `Program finished. ${left} object${left === 1 ? "" : "s"} created with new ${left === 1 ? "was" : "were"} never deleted (a memory leak).`;
      this.rec.capture({ kind: "end", line: 0, label }, true);
      return { status: "completed" };
    } catch (e) {
      if (e instanceof RuntimeFault) {
        this.rec.capture({ kind: "error", line: this.line, label: e.info.message, error: e.info }, true);
        return { status: "error", notice: `The program stopped on line ${this.line}: ${e.info.message}` };
      }
      if (e instanceof StopSignal) return { status: e.status, notice: e.notice };
      if (e instanceof ThrowSignal) {
        const what = this.describeException(e);
        const message = `${what} was thrown on line ${e.line} and no catch block took it, so the program stops (std::terminate is called).`;
        this.rec.capture({ kind: "error", line: e.line, label: message, error: { code: "other", message } }, true);
        return { status: "error", notice: `The program stopped on line ${e.line}: ${message}` };
      }
      if (e instanceof ExitSignal) {
        const left = this.mem.heap.size;
        const leak = left === 0 ? "" : ` ${left} object${left === 1 ? "" : "s"} created with new ${left === 1 ? "was" : "were"} never deleted.`;
        this.rec.capture({ kind: "end", line: this.line, label: `exit(${e.code}) ends the program here.${leak}` }, true);
        return { status: "completed" };
      }
      throw e;
    }
  }

  /** Does the program have static variables (they need the globals frame)? */
  protected needsStatics(): boolean {
    if (!this.extended) return false;
    if ([...this.classes.values()].some((c) => (c.statics?.length ?? 0) > 0)) return true;
    const hasStatic = (body: Stmt[]): boolean => body.some((s) => {
      switch (s.k) {
        case "decl": return s.items.some((d) => d.isStatic);
        case "if": return hasStatic(s.then) || (s.else !== null && hasStatic(s.else));
        case "while": case "doWhile": case "rangeFor": case "block": return hasStatic(s.body);
        case "for": return hasStatic(s.body);
        case "switch": return s.cases.some((c) => hasStatic(c.body));
        case "try": return hasStatic(s.body) || s.catches.some((c) => hasStatic(c.body));
        default: return false;
      }
    });
    const all = [...this.program.functions, ...[...this.classes.values()].flatMap((c) => [...c.methods, ...c.ctors, ...(c.dtor ? [c.dtor] : [])])];
    return all.some((f) => hasStatic(f.body));
  }

  /** `static int count;` members: created once, zero-filled, before main starts. */
  protected createClassStatics() {
    const globals = this.mem.frames[0];
    for (const cls of new Set(this.classes.values())) {
      for (const f of cls.statics ?? []) {
        const key = `${cls.name}::${f.name}`;
        if (this.staticSlots.has(key)) continue;
        const v = f.init ? this.coerce(f.type, this.value(f.init), f.line) : f.arraySize !== null
          ? { k: "arr" as const, e: Array.from({ length: f.arraySize }, () => this.zero(f.type)) }
          : this.zero(f.type);
        const slot = this.mem.declareIn(globals, key, f.type, f.arraySize !== null, v);
        this.staticSlots.set(key, this.mem.slotAddr(globals, slot));
      }
    }
  }

  protected runBody(body: Stmt[]) {
    try {
      this.execBlock(body, false);
    } catch (e) {
      if (!(e instanceof ReturnSignal)) {
        if (e instanceof BreakSignal || e instanceof ContinueSignal) throw compileError("break or continue is used outside a loop.", this.line);
        throw e;
      }
    }
  }

  protected execBlock(stmts: Stmt[], newScope = true) {
    const frame = this.mem.top();
    if (newScope) frame.scopes.push([]);
    try {
      for (const s of stmts) this.exec(s);
    } catch (e) {
      if (newScope && isControl(e)) this.closeScope(frame);
      throw e;
    }
    if (newScope) this.closeScope(frame);
  }

  /** Leave a block: run destructors of its objects, then forget its variables. */
  protected closeScope(frame: Frame) {
    const scope = frame.scopes[frame.scopes.length - 1];
    this.destroyScope(frame, scope);
    frame.scopes.pop();
    if (scope.length > 0) {
      frame.version++;
      this.mem.deaths.push(`s${frame.serial}`);
    }
  }

  protected destroyScope(frame: Frame, scope: Slot[]) {
    for (let i = scope.length - 1; i >= 0; i--) {
      const slot = scope[i];
      if (slot.ref) continue;
      this.destroyValue(slot.value, `s${frame.serial}.${slot.key}`);
    }
  }

  protected condition(c: Expr, line: number): boolean {
    const result = this.truthy(this.value(c), c);
    this.step("condition", line, `${this.srcLine(line)}  →  ${result ? "true" : "false"}`, { condition: result });
    return result;
  }

  /** Runs a loop body. Returns true when the loop must stop (break). */
  protected loopBody(body: Stmt[]): boolean {
    try {
      this.execBlock(body);
    } catch (e) {
      if (e instanceof BreakSignal) return true;
      if (!(e instanceof ContinueSignal)) throw e;
    }
    return false;
  }

  protected exec(s: Stmt) {
    this.line = s.line;
    switch (s.k) {
      case "decl":
        for (const d of s.items) this.declare(d);
        this.step("statement", s.line);
        return;
      case "expr":
        this.value(s.e);
        this.line = s.line;
        this.step("statement", s.line);
        return;
      case "if":
        if (this.condition(s.c, s.line)) this.execBlock(s.then);
        else if (s.else) this.execBlock(s.else);
        return;
      case "while":
        for (let n = 1; ; n++) {
          this.line = s.line;
          if (!this.condition(s.c, s.line)) break;
          this.loopGuard(n, s.line);
          if (this.loopBody(s.body)) break;
        }
        return;
      case "doWhile":
        for (let n = 1; ; n++) {
          this.loopGuard(n, s.line);
          if (this.loopBody(s.body)) break;
          this.line = s.condLine;
          if (!this.condition(s.c, s.condLine)) break;
        }
        return;
      case "for": {
        const frame = this.mem.top();
        frame.scopes.push([]); // the loop variable lives only as long as the loop
        try {
          if (s.init) this.exec(s.init);
          for (let n = 1; ; n++) {
            this.line = s.line;
            if (s.c && !this.condition(s.c, s.line)) break;
            this.loopGuard(n, s.line);
            if (this.loopBody(s.body)) break;
            this.line = s.line;
            if (s.update) this.value(s.update); // shown by the next condition step
          }
        } catch (e) {
          if (isControl(e)) this.closeScope(frame);
          throw e;
        }
        this.closeScope(frame);
        return;
      }
      case "switch": {
        const v = this.use(this.value(s.e), s.e);
        this.step("statement", s.line, `${this.srcLine(s.line)}  →  ${this.printed(v)}`);
        let start = s.cases.findIndex((c) => c.value !== null && this.equal(v, this.value(c.value)));
        if (start < 0) start = s.cases.findIndex((c) => c.value === null);
        if (start < 0) return;
        try {
          this.execBlock(s.cases.slice(start).flatMap((c) => c.body)); // falls through until a break
        } catch (e) {
          if (!(e instanceof BreakSignal)) throw e;
        }
        return;
      }
      case "break":
        this.step("statement", s.line);
        throw new BreakSignal();
      case "continue":
        this.step("statement", s.line);
        throw new ContinueSignal();
      case "return": {
        const v = s.e ? this.owned(s.e, this.value(s.e), s.line) : UNINIT;
        this.line = s.line;
        this.step("return", s.line);
        throw new ReturnSignal(v);
      }
      case "delete":
        this.execDelete(s.e, s.line);
        return;
      case "block":
        this.execBlock(s.body);
        return;
      case "cin": {
        const consumed: string[] = [];
        for (const target of s.targets) consumed.push(this.readInput(target, s.wholeLine, s.line));
        this.line = s.line;
        const shown = consumed.join(s.wholeLine ? "" : " ");
        this.step("input", s.line, `${this.srcLine(s.line)}  ←  ${shown === "" ? "(empty line)" : shown}`, { input: shown });
        return;
      }
      case "cinIgnore":
        this.stdin.skipChar();
        this.step("statement", s.line);
        return;
      case "rangeFor":
        this.rangeFor(s);
        return;
      case "throw":
        this.throwStatement(s);
        return;
      case "try":
        this.tryStatement(s);
        return;
      case "cout": {
        // Each part is printed as soon as it is evaluated: in `cout << "a" << f()`, "a"
        // appears before anything f() prints.
        for (const p of s.parts) {
          if (this.extended && this.manipulator(p)) continue;
          const text = this.extended ? this.formatted(this.use(this.value(p), p)) : this.printed(this.use(this.value(p), p));
          this.rec.print(text);
        }
        this.line = s.line;
        this.step("output", s.line);
        return;
      }
    }
  }

  protected throwStatement(s: Extract<Stmt, { k: "throw" }>) {
    if (!s.e) {
      // throw;  inside a catch: the same exception goes on up
      const current = this.caught[this.caught.length - 1];
      if (!current) {
        const message = "throw; is used with no exception being handled, so the program stops (std::terminate is called).";
        throw fault("other", message);
      }
      this.step("statement", s.line, `${this.srcLine(s.line)}  →  ${this.describeException(current)} goes on up`);
      throw new ThrowSignal(current.value, current.type, s.line);
    }
    const v = this.copyOwned(this.use(this.value(s.e), s.e), s.line);
    const signal = new ThrowSignal(v, this.thrownType(s.e, v), s.line);
    this.line = s.line;
    this.step("statement", s.line, `${this.srcLine(s.line)}  →  ${this.describeException(signal)} is thrown`);
    throw signal;
  }

  protected tryStatement(s: Extract<Stmt, { k: "try" }>) {
    try {
      this.execBlock(s.body);
    } catch (e) {
      if (!(e instanceof ThrowSignal)) throw e;
      const clause = s.catches.find((c) => this.catchTakes(c.type, e));
      if (!clause) throw e;
      const frame = this.mem.top();
      frame.scopes.push([]);
      this.caught.push(e);
      try {
        this.line = clause.line;
        if (clause.type && clause.name) {
          const t = { ...clause.type, ref: false };
          const cls = t.ptr === 0 ? this.classes.get(t.base) : undefined;
          // By value, an object is copied as the catch's class (sliced); by reference it stays whole.
          const v = cls && !clause.type.ref && isK(e.value, "obj") ? this.slice(e.value, cls.name) : copyValue(e.value);
          this.mem.declare(clause.name, t, false, v);
        }
        this.step("statement", clause.line, `${this.srcLine(clause.line)}  ←  catches ${this.describeException(e)}`);
        this.execBlock(clause.body);
      } catch (inner) {
        this.caught.pop();
        if (isControl(inner)) this.closeScope(frame);
        throw inner;
      }
      this.caught.pop();
      this.closeScope(frame);
    }
  }

  /** Does `catch (type)` take this exception? Only exact types, or a base class of a thrown object. */
  protected catchTakes(type: TypeRef | null, e: ThrowSignal): boolean {
    if (!type) return true; // catch (...)
    if (type.ptr !== e.type.ptr) return false;
    if (type.base === e.type.base) return true;
    return this.classes.has(type.base) && this.isA(e.type.base, type.base);
  }

  /** "a std::runtime_error ("Stack is empty")", "the int 5", "the const char* "oops"". */
  protected describeException(e: ThrowSignal): string {
    const v = e.value;
    if (isK(v, "obj")) {
      const std = this.isStdException(v.type);
      const message = this.exceptionMessage(v);
      return `a ${std ? `std::${v.type}` : v.type}${message !== null ? ` ("${message}")` : ""}`;
    }
    const name = e.type.ptr === 1 && e.type.base === "char" ? "const char*" : typeText(e.type);
    return `the ${name} ${isK(v, "str") ? JSON.stringify(v.s) : this.brief(v)}`;
  }

  protected isStdException(type: string): boolean {
    return this.classes.get(type)?.builtin?.kind === "exception";
  }

  /** what() of an exception object, when it comes from a standard exception. */
  protected exceptionMessage(v: Value): string | null {
    if (!isK(v, "obj")) return null;
    const m = v.f.message;
    if (!this.isA(v.type, "exception") || !m || !isK(m, "str")) return null;
    const own = this.findMethod(this.classes.get(v.type), "what", 0);
    return own ? null : m.s;
  }

  /** `for (int x : nums)`, `for (auto& x : nums)`, and the same over an array. */
  protected rangeFor(s: Extract<Stmt, { k: "rangeFor" }>): void {
    const frame = this.mem.top();
    if (this.extended && s.e.k === "brace") {
      // for (int x : {5, 1, 9}): the values are kept in a hidden array while the loop runs
      const items = s.e.items;
      if (items.length === 0) throw compileError("a range-for loop over {} has nothing to walk.", s.line);
      const first = this.use(this.value(items[0]), items[0]);
      const type = { ...(this.exprType(items[0]) ?? this.typeOfValue(first)), ref: false };
      if (type.ptr === 1 && type.base === "char" && items[0].k === "string") { type.ptr = 0; type.base = "string"; }
      const values = items.map((x, i) => (i === 0 ? this.coerce(type, first, s.line) : this.element(type, x, s.line)));
      const slot = this.mem.declare("(initializer list)", type, true, { k: "arr", e: values });
      return this.rangeFor({ ...s, e: { k: "value", v: UNINIT, at: this.mem.slotAddr(frame, slot), line: s.line } });
    }
    const where = this.ref(s.e);
    const container = this.mem.read(where);
    const listType = this.lists.typeOf(container);
    let elemType: TypeRef;
    let next: () => string | null;
    let after = () => {};
    if (listType) {
      elemType = this.lists.info(listType)!.elem;
      let it = this.lists.begin(where, listType);
      let current: string | null = null;
      next = () => (current = it.a) === null ? null : `${current}.value`;
      after = () => {
        if (current && !this.mem.heap.has(current)) {
          const dead = this.mem.freed.get(current);
          throw fault("use_after_free", `The element this range-for loop was standing on was erased${dead ? ` on line ${dead.line}` : ""}, so the loop cannot move on. To erase while walking a list, use an iterator loop: it = ${exprText(s.e)}.erase(it);`);
        }
        it = this.lists.step(it, 1, "the loop's iterator");
      };
    } else if (isK(container, "arr")) {
      const placed = this.mem.typeAt(where);
      const first = container.e[0];
      if (!placed || (isK(first, "arr") && !this.extended)) throw unsupported("A range-for loop over a two-dimensional array", s.line, "Use two ordinary for loops.");
      const box = placed.isArray ? null : this.container(placed.type);
      if (box && (box.kind === "stack" || box.kind === "queue" || box.kind === "pq")) throw compileError(`a ${this.kindWord(box)} cannot be walked with a range-for loop; take elements off with top()/front() and pop().`, s.line);
      elemType = box ? (box.kind === "map" ? (box as Extract<Seq, { kind: "map" }>).elem : box.elem) : placed.type;
      let i = 0;
      next = () => (i < container.e.length ? `${where}.${i++}` : null);
    } else if (this.extended && isK(container, "str")) {
      // for (char c : s)
      elemType = { base: "char", ptr: 0, ref: false };
      let i = 0;
      next = () => (i < (this.mem.read(where) as Extract<Value, { k: "str" }>).s.length ? `${where}.${i++}` : null);
    } else {
      throw compileError(`a range-for loop needs ${this.extended ? "a list or an array" : "an array"}, but ${exprText(s.e)} is ${KIND_WORDS[kindOf(container)]}.`, s.line);
    }
    const declared: TypeRef = s.type.base === "auto" ? { ...elemType, ref: s.type.ref } : s.type;

    for (let n = 1; ; n++) {
      this.line = s.line;
      const a = next();
      if (a === null) {
        this.step("condition", s.line, `${this.srcLine(s.line)}  →  no more elements`, { condition: false });
        return;
      }
      this.loopGuard(n, s.line);
      frame.scopes.push([]);
      let stop: boolean;
      try {
        if (s.bindings) this.bindParts(s.bindings, this.mem.read(a), a, declared.ref, s.line);
        else if (declared.ref) this.mem.declare(s.name, declared, false, UNINIT, a);
        else this.mem.declare(s.name, declared, false, this.copyOwned(this.coerce(declared, this.mem.read(a), s.line), s.line));
        this.step("condition", s.line, `${this.srcLine(s.line)}  →  ${s.name} = ${this.brief(this.mem.read(a))}`, { condition: true });
        stop = this.loopBody(s.body);
      } catch (e) {
        if (isControl(e)) this.closeScope(frame);
        throw e;
      }
      this.closeScope(frame);
      if (stop) return;
      this.line = s.line;
      after();
    }
  }
}
