// How control leaves a statement early: break, continue, return, exit() and exceptions.
import type { TypeRef } from "../ast";
import type { Value } from "../values";

export class BreakSignal {}

export class ContinueSignal {}

export class ReturnSignal {
  constructor(public value: Value) {}
}

/** exit(n): the program ends at once. */
export class ExitSignal {
  constructor(public code: number) {}
}

/** `throw x;`: an exception on its way up to the nearest catch that takes its type. */
export class ThrowSignal {
  constructor(public value: Value, public type: TypeRef, public line: number) {}
}

export const isControl = (e: unknown) => e instanceof BreakSignal || e instanceof ContinueSignal || e instanceof ReturnSignal || e instanceof ThrowSignal;
