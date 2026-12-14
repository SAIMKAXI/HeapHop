# Changelog

## 1.1.6

- Rebuilt with the current HeapHop visualizer.
- README: describes the website's lessons and classrooms, and removes an empty section.

## 1.1.5

- Accepts the default `unordered_map<Key, Value>` and `unordered_set<Key>` type spellings in the
  VS Code extension by mapping them to HeapHop's existing sorted `map` / `set` model.
- This is compatibility support, not hash-table visualization: there are no hash buckets and
  iteration order is sorted rather than the implementation's unordered order.
- Custom hash, equality and allocator template arguments are not supported.

## 1.1.4

- The support email has an "Open it in Gmail" link, because the email-app link opens nothing on
  computers without an email app set up.

## 1.1.3

- A "Help and feedback" section with the support email, heaphop.support@gmail.com.

## 1.1.2

- The Supported C++ section links to the full list on the website instead of repeating it.
- The LICENSE link on the Marketplace page works again.
- The shipped code is obfuscated on top of minifying, so it can't be read or copied; no source is included.

## 1.1.1

- The pictures on the Marketplace page show again.

## 1.1.0

Much more of the C++ that data-structure courses use:

- `vector` (also 2-D, and `vector<int> adj[V]` drawn as a graph), `stack`, `queue`,
  `priority_queue` (drawn with its heap tree), `deque`, `pair`, `map` and `set`.
- `<algorithm>`: `sort` (comparing in exactly the order g++'s library does), `reverse`,
  `find`, `max_element`, `binary_search`, `lower_bound`, `next_permutation`, `accumulate`...
  with functions, lambdas and `greater<T>()`.
- Templates (function and class templates), inheritance with `virtual` functions and
  abstract classes, operator overloading, `try` / `catch` / `throw`.
- Classes declared inside a class, such as `class AVLTREE { struct Node { ... }; ... }`;
  their nodes are called `Node #1`, `Node #2`...
- Pointer arithmetic on arrays, `sizeof`, casts, `INT_MAX` / `INT_MIN`, `long long`,
  `unsigned`, `size_t`, `enum`, `static` variables, default arguments, `while (cin >> x)`,
  changing a character of a string, `<cmath>`, `<cctype>`, `rand()` (the same numbers as g++ on
  Linux), `exit()`, `fixed` / `setprecision` / `setw`.
- A program may print up to 50,000 characters (the website keeps 20,000).

## 1.0.0

First release.

- The HeapHop panel beside any C++ file: stack, heap, nodes and pointer arrows, step by step,
  with explanations, the inspector, zoom, pan and fullscreen.
- The editor follows the panel: the current line and its caller's line are highlighted, and
  the cursor's line marks its steps on the timeline.
- Runs again on every save and keeps your place.
- Program input for `cin`.
- Unsupported code and crash lines are underlined and listed in the Problems panel.
- `std::list`, its iterators, `auto` and range-based `for`. Arrays of lists are drawn as
  adjacency lists and graphs.
- Follows the VS Code theme (light, dark and high contrast).
