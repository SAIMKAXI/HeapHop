// Small helpers shared by the parts of the executor.
import type { BuiltinClass, Expr } from "../ast";
import { SourceError } from "../errors";
import type { Ptr, Value } from "../values";

/** A standard container's description (vector, stack, map...). */
export type Seq = Extract<BuiltinClass, { kind: "vector" | "deque" | "stack" | "queue" | "set" | "pq" | "map" }>;

export const isObject = (v: Value): v is Exclude<Value, number | boolean> => typeof v === "object";

export const isPtr = (v: Value): v is Ptr => isObject(v) && v.k === "ptr";

/** A std::list iterator (a pointer that knows its list). */
export const isIter = (v: Value): v is Ptr => isPtr(v) && v.iter !== undefined;

export const isK = <K extends string>(v: Value, k: K): v is Extract<Value, { k: K }> => isObject(v) && v.k === k;

export const KIND_WORDS: Record<string, string> = {
  int: "a number", bool: "a bool", dbl: "a decimal number", chr: "a character", str: "a string",
  ptr: "a pointer", obj: "an object", arr: "an array", uninit: "an uninitialised value", wide: "a whole number",
};

export function compileError(message: string, line: number): SourceError {
  return new SourceError("parse", `Line ${line}: ${message}`, line);
}

/** Source-like text of an expression, for error messages. */
export function exprText(e: Expr): string {
  switch (e.k) {
    case "var": return e.name;
    case "this": return "this";
    case "member": return `${exprText(e.obj)}${e.arrow ? "->" : "."}${e.field}`;
    case "deref": return `*${exprText(e.e)}`;
    case "index": return `${exprText(e.arr)}[...]`;
    case "call": return `${e.name}(...)`;
    case "mcall": return `${exprText(e.obj)}${e.arrow ? "->" : "."}${e.method}(...)`;
    default: return "this expression";
  }
}
