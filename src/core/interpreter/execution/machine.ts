// The state of one run (memory, recorder, input, open closures) and the few steps every part takes.
import type { RunLimits, RuntimeErrorInfo, StepKind } from "../../types";
import type { ClassDef, Expr, FuncDef, Program } from "../ast";
import { StopSignal } from "../errors";
import { InputReader } from "../input";
import { type Frame, Memory } from "../memory";
import { GlibcRandom } from "../numbers";
import { Recorder } from "../recorder";
import { ListRuntime } from "../stl";
import type { Value } from "../values";
import type { ThrowSignal } from "./signals";

export abstract class Machine {
  // Supplied by the layers above.
  protected abstract destroyValue(v: Value, addr: string): void;
  protected abstract equal(l: Value, r: Value): boolean;
  protected abstract truthy(v: Value, e: Expr): boolean;
  protected abstract arith(op: string, l: Value, r: Value, le: Expr, re: Expr, line: number): Value;
  protected abstract use(v: Value, e: Expr): Value;
  protected abstract copyOwned(v: Value, line: number): Value;

  readonly mem: Memory;
  readonly rec: Recorder;
  protected classes: Map<string, ClassDef>;
  /** Line of the statement being executed, for error steps. */
  protected line = 0;
  protected hasGlobals = false;
  protected stdin: InputReader;
  /** std::list operations. Only reachable when the program names a list type. */
  protected lists: ListRuntime;
  /** The VS Code extension's larger C++ is switched on. */
  protected extended: boolean;
  /** A `cin >> x` used as a condition failed; reads fail until cin.clear(). */
  protected cinFailed = false;
  protected random = new GlibcRandom();
  /**
   * Static variables, by name: `countCalls::count` (a static local) or `Counter::total`
   * (a static member). They all live in the globals frame.
   */
  protected staticSlots = new Map<string, string>();
  /** Exceptions being handled (inside their catch blocks), innermost last: what `throw;` rethrows. */
  protected caught: ThrowSignal[] = [];
  protected constructCache = new Map<string, boolean>();
  /** cout's settings from <iomanip> (extended mode). */
  protected io = { fixed: false, precision: 6, width: 0, fill: " ", left: false, boolalpha: false };
  /** Lambdas made so far, by the id their value carries, with the frame they were written in. */
  protected closures = new Map<number, { fn: FuncDef; frame: Frame }>();
  /** Function templates given types: `maxOf<int>`. */
  protected instances = new Map<string, FuncDef>();

  constructor(
    protected program: Program,
    protected src: string[],
    protected limits: RunLimits,
    input = ""
  ) {
    this.stdin = new InputReader(input);
    this.classes = program.classes;
    this.extended = program.constants !== undefined;
    this.mem = new Memory(this.classes, limits);
    this.rec = new Recorder(this.mem, this.classes, limits, program.enums);
    const element: Expr = { k: "var", name: "an element", line: 0 };
    this.lists = new ListRuntime({
      mem: this.mem,
      classes: this.classes,
      destroyValue: (v, addr) => this.destroyValue(v, addr),
      equal: (a, b) => this.equal(a, b),
      less: (a, b, line) => this.truthy(this.arith("<", this.use(a, element), this.use(b, element), element, element, line), element),
      copy: (v, line) => this.copyOwned(v, line),
    });
  }

  protected step(kind: StepKind, line: number, label?: string, extra: { condition?: boolean; output?: string; input?: string; error?: RuntimeErrorInfo } = {}) {
    this.rec.capture({ kind, line, label: label ?? this.srcLine(line), ...extra });
  }

  protected srcLine(line: number): string {
    return (this.src[line - 1] ?? "").trim();
  }

  protected loopGuard(count: number, line: number) {
    if (count > this.limits.maxLoopIterations) {
      throw new StopSignal("truncated",
        `The loop on line ${line} ran more than ${this.limits.maxLoopIterations} times, so the trace stops here. If that is unexpected, its condition may never become false.`);
    }
  }
}
