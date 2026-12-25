// std::list as the program uses it: declaring, its methods and its iterators.
import type { Expr, TypeRef } from "../ast";
import { fault, unsupported } from "../errors";
import { copyValue, iter, type Ptr, UNINIT, type Value } from "../values";
import { compileError, exprText, isIter } from "./support";
import { Containers } from "./containers";

export abstract class Lists extends Containers {
  /** One element for a list: converted to the element type and copied. */
  protected listElement(elem: TypeRef, e: Expr, line: number): Value {
    return this.copyOwned(this.coerce(elem, this.use(this.valueFor(elem, e), e), line), line);
  }

  /** `list<int> nums = {1, 2, 3};` */
  protected listFrom(type: string, items: Expr[], line: number): Value {
    const { elem } = this.lists.info(type)!;
    return this.lists.build(type, items.map((x) => this.listElement(elem, x, line)), line);
  }

  /** `list<int> a;`, `list<int> b(a);`, `list<int> c(3);`, `list<int> d(3, 7);` */
  protected listCtor(type: string, args: Expr[], line: number): Value {
    const { elem } = this.lists.info(type)!;
    if (args.length === 0) return this.lists.empty(type);
    if (args.length > 2) throw compileError(`${type} has no constructor that takes ${args.length} arguments.`, line);
    const first = this.use(this.value(args[0]), args[0]);
    if (args.length === 1 && this.lists.typeOf(first) === type) return this.owned(args[0], first, line);
    if (isIter(first)) {
      // list<int> b(a.begin(), a.end()): a copy of the elements from first up to (not including) last.
      const last = args.length === 2 ? this.use(this.value(args[1]), args[1]) : UNINIT;
      if (!isIter(last) || last.iter !== first.iter) throw compileError(`${type}(first, last) needs two iterators of the same list.`, line);
      if (first.iter !== type) throw unsupported(`Making a ${type} from a ${first.iter}`, line);
      const values: Value[] = [];
      for (let it = first; it.a !== last.a; it = this.lists.step(it, 1, exprText(args[0]))) {
        if (it.a === null) throw fault("other", `${exprText(args[1])} cannot be reached by moving forward from ${exprText(args[0])}.`);
        values.push(this.copyOwned(this.mem.read(this.lists.elem(it, exprText(args[0]))), line));
      }
      return this.lists.build(type, values, line);
    }
    const n = this.int(first, args[0]);
    if (n < 0 || n > 1000) throw fault("other", `A list of ${n} elements was asked for, which HeapHop does not allow (0 to 1000).`);
    if (elem.ptr === 0 && this.classes.has(elem.base)) {
      throw unsupported(`Making a list of ${n} ${elem.base} objects at once`, line, "Add them one at a time with push_back.");
    }
    const value = args.length === 2 ? this.listElement(elem, args[1], line) : this.zero(elem);
    return this.lists.build(type, Array.from({ length: n }, () => copyValue(value)), line);
  }

  protected listMethod(e: Extract<Expr, { k: "mcall" }>, la: string, type: string): Value {
    const { elem } = this.lists.info(type)!;
    const what = exprText(e.obj);
    const m = e.method;
    const argc = (n: number) => {
      if (e.args.length !== n) throw compileError(`${what}.${m}() takes ${n === 0 ? "no arguments" : n === 1 ? "one argument" : `${n} arguments`}, but ${e.args.length} ${e.args.length === 1 ? "is" : "are"} given.`, e.line);
    };
    const position = (x: Expr): Ptr => {
      const v = this.use(this.value(x), x);
      if (!isIter(v) || v.iter !== type) throw compileError(`${exprText(x)} is not an iterator of a ${type}, so it cannot be a position in ${what}.`, e.line);
      this.lists.owns(la, v, exprText(x), m);
      return v;
    };
    switch (m) {
      case "push_back": case "emplace_back": case "push_front": case "emplace_front": {
        if (m.startsWith("emplace") && e.args.length > 1) throw unsupported(`${m}() with several constructor arguments`, e.line, "Make the object first, then push_back it.");
        argc(1);
        const v = this.listElement(elem, e.args[0], e.line);
        if (m.endsWith("back")) this.lists.insertBefore(la, type, null, v, e.line);
        else this.lists.pushFront(la, type, v, e.line);
        return UNINIT;
      }
      case "pop_back": case "pop_front":
        argc(0);
        this.lists.pop(la, m === "pop_back" ? "tail" : "head", m, what, e.line);
        return UNINIT;
      case "front": case "back":
        argc(0);
        return this.copyOwned(this.mem.read(this.lists.endRef(la, m === "front" ? "head" : "tail", m, what)), e.line);
      case "size":
        argc(0);
        return this.lists.size(la);
      case "empty":
        argc(0);
        return this.lists.size(la) === 0;
      case "clear":
        argc(0);
        this.lists.clear(la, e.line);
        return UNINIT;
      case "begin": case "cbegin":
        argc(0);
        return this.lists.begin(la, type);
      case "end": case "cend":
        argc(0);
        return this.lists.end(la, type);
      case "insert": {
        if (e.args.length === 3) throw unsupported("insert() with a count or a range", e.line, "Insert one value at a time: nums.insert(it, value);");
        argc(2);
        const pos = position(e.args[0]);
        const before = this.lists.node(pos, exprText(e.args[0]));
        const id = this.lists.insertBefore(la, type, before, this.listElement(elem, e.args[1], e.line), e.line);
        return iter(type, la, id);
      }
      case "erase": {
        if (e.args.length === 2) throw unsupported("erase() with a range of elements", e.line, "Erase one element at a time: it = nums.erase(it);");
        argc(1);
        const pos = position(e.args[0]);
        const id = this.lists.node(pos, exprText(e.args[0]));
        if (id === null) throw fault("out_of_bounds", `The iterator ${exprText(e.args[0])} is end(), which is not an element, so there is nothing to erase.`);
        return iter(type, la, this.lists.unlink(la, id, e.line));
      }
      case "remove":
        argc(1);
        this.lists.remove(la, this.coerce(elem, this.use(this.valueFor(elem, e.args[0]), e.args[0]), e.line), e.line);
        return UNINIT;
      case "reverse":
        argc(0);
        this.lists.reverse(la);
        return UNINIT;
      case "sort": case "unique":
        if (e.args.length > 0) throw unsupported(`${m}() with a comparison function`, e.line, `${m}() with no arguments uses == and <.`);
        if (m === "sort") this.lists.sort(la, e.line);
        else this.lists.unique(la, e.line);
        return UNINIT;
      case "rbegin": case "rend": case "crbegin": case "crend":
        throw unsupported(`${m}() (reverse iterators)`, e.line, "Walk the list backwards with --it, starting from end().");
      case "splice": case "merge": case "resize": case "assign": case "swap": case "emplace": case "remove_if": case "max_size":
        throw unsupported(`The list method ${m}()`, e.line);
      default:
        throw compileError(`${type} has no member function named ${m}().`, e.line);
    }
  }

  /** std::next, std::prev, std::advance, std::distance and std::find on list iterators. */
  protected iteratorLibrary(e: Extract<Expr, { k: "call" }>): Value | undefined {
    const first = e.args[0] ? this.value(e.args[0]) : UNINIT;
    if (!isIter(first)) return undefined;
    const what = exprText(e.args[0]);
    const count = (x: Expr | undefined) => (x ? this.int(this.value(x), x) : 1);
    const move = (it: Ptr, n: number): Ptr => {
      if (Math.abs(n) > 1000) throw fault("other", `Moving an iterator ${n} places is more than HeapHop allows.`);
      for (let i = 0; i < Math.abs(n); i++) it = this.lists.step(it, n > 0 ? 1 : -1, what);
      return it;
    };
    const arity = (min: number, max: number) => {
      if (e.args.length < min || e.args.length > max) throw compileError(`${e.name}() is called with ${e.args.length} argument${e.args.length === 1 ? "" : "s"}.`, e.line);
    };
    switch (e.name) {
      case "next": arity(1, 2); return move(first, count(e.args[1]));
      case "prev": arity(1, 2); return move(first, -count(e.args[1]));
      case "advance": {
        arity(2, 2);
        const addr = this.ref(e.args[0]);
        this.mem.write(addr, move(first, count(e.args[1])));
        return UNINIT;
      }
      case "distance": case "find": {
        arity(e.name === "find" ? 3 : 2, e.name === "find" ? 3 : 2);
        const last = this.use(this.value(e.args[1]), e.args[1]);
        if (!isIter(last) || last.iter !== first.iter) throw compileError(`${exprText(e.args[1])} is not an iterator of the same list type as ${what}.`, e.line);
        const wanted = e.name === "find" ? this.use(this.value(e.args[2]), e.args[2]) : UNINIT;
        let it = first;
        for (let n = 0; ; n++) {
          if (it.a === last.a) return e.name === "find" ? last : n;
          if (it.a === null) throw fault("other", `${exprText(e.args[1])} cannot be reached by moving forward from ${what}.`);
          if (e.name === "find" && this.equal(this.mem.read(this.lists.elem(it, what)), wanted)) return it;
          it = this.lists.step(it, 1, what);
        }
      }
    }
    return undefined;
  }
}
