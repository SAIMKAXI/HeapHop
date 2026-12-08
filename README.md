# HeapHop

**See what your C++ does to memory.**

HeapHop runs a C++ program one statement at a time and draws what each statement does: the stack frames, every node on the heap, and every pointer between them. Step forward and back to watch a linked list or a tree being built, rewired and taken apart.

![HeapHop: a linked list with head and cur pointers](src/app/opengraph-image.png)

**Try it: [heaphop.vercel.app](https://heaphop.vercel.app)**

## Features

- **Guided lessons.** 51 lessons in nine topics: sorting and Big-O, linked lists, doubly and circular lists, stacks, queues, binary search trees, AVL trees, heaps and priority queues, and graphs. Each lesson pauses at key lines and asks what will happen next, then checks the answer against the program's own run. 25 ready-made example programs are also included.
- **Your own code.** Write or paste a program in the Editor and visualize it. Programs that read with `cin` use the input you provide.
- **Step-by-step explanations.** Every step is described in plain words, generated from what the program actually did.
- **Step forward and back.** The whole run is recorded first, so stepping backward is exact. Use the timeline, auto-play at different speeds, or step over a function call.
- **Inspector.** Click a node, a pointer or a line of code to see where it was created, what points at it now, and which lines changed it.
- **Mistake detection.** Null dereferences, use after `delete`, double `delete` and uninitialised pointers stop the run at the faulty line with an explanation. Unreachable nodes are marked as leaked.
- **Textbook drawings.** Lists appear in one row with `head`, `tail` and `cur` labels, trees as trees, and arrays as rows of cells. Nodes keep their place while a list is rewired.
- **Byte, the robot.** When stepping one line at a time, Byte acts out each change on the heap.
- **Any screen.** Works on phones, tablets, laptops and large monitors, in dark or light theme.

## Getting started

1. Go to [heaphop.vercel.app](https://heaphop.vercel.app) and **Sign up**. Accounts are free.
2. Open **Learn** for guided lessons, or the **Editor** to run your own program.
3. Press **Run & Visualize**, then step through the program with the arrow keys or the timeline.

Learn and the Editor require an account. The home page, About, FAQ, Privacy and "What C++ is supported" pages are open to everyone.

## Supported C++

HeapHop runs the part of C++ used in a first data-structures course: structs and classes, constructors and destructors, pointers and pointers to pointers, references, `new` and `delete`, arrays, `string`, recursion, loops, `switch`, `cout` and `cin`. Code outside this subset stops with a message naming the line, so HeapHop never draws a picture of code it did not understand.

See the full list in [content/supported-cpp.md](content/supported-cpp.md) or at [heaphop.vercel.app/supported](https://heaphop.vercel.app/supported).

## Admin-managed teacher accounts

Teacher accounts are created by a HeapHop admin from the Admin Dashboard. The teacher receives an email invitation and chooses their own password; no password is generated or displayed by the dashboard.

To enable invitations in a deployment, configure one server-only Supabase key in the hosting provider's environment variables:

- `SUPABASE_SECRET_KEY` (preferred), or
- `SUPABASE_SERVICE_ROLE_KEY` (legacy compatibility).

Also configure `SITE_URL` to the canonical application origin, for example `https://heaphop.vercel.app`, and ensure that origin's `/auth/callback` and `/auth/confirm` paths are allowed in Supabase Authentication's redirect URL settings. Never prefix the privileged key with `NEXT_PUBLIC_`, commit it, or expose it to browser code. It bypasses Row Level Security and must remain on the server.

## Teacher workspace

Teacher accounts have a private workspace at `/teacher`. Only an active teacher account can open it; students and admins receive a not-found response. Its **My Lessons** area is separate from HeapHop's official **Learn** library. Teachers can create, edit and delete private lesson drafts, add ordered guided checkpoints and optional pointer-prediction prompts, then run a private preview to verify the program and checkpoint placement. Drafts remain private by default. Module 8 adds one teacher-owned classroom with invite-code enrollment and explicit per-lesson sharing; enrolled students can open only lessons their teacher has shared. Module 9 adds a private file library for PDF, DOCX, C++ source/header and TXT handouts. Files are stored in a private Supabase Storage bucket (maximum 4 MiB each), checked on the server, and stay private until explicitly shared. Shared files appear automatically in the enrolled student's Classroom and Learn home; PDF files open inline and other formats download. Unsharing immediately revokes student access. Module 7 adds security and regression checks for guest, student, admin and cross-teacher access.

The teacher CMS is being developed on the isolated branch `feat/teacher-cms-modules-1-8`, with its own Vercel Preview deployment. A hosted test Supabase project is currently blocked by the Free-plan active-project limit. Until one is available, migrations are validated in a fresh, disposable local Supabase stack in CI; the Vercel Preview fails closed and refuses all Supabase access. See [the environment guide](docs/teacher-cms/ENVIRONMENTS.md) and [the change log](docs/teacher-cms/CHANGELOG.md).

## VS Code extension

The extension shows the same visualization in a panel beside any `.cpp` file.

- **Run:** use **HeapHop: Visualize Current File** (`Ctrl+Alt+H`) or the HeapHop button at the top right of the editor. Saving the file runs it again.
- **Editor integration:** the current line and its calling line are highlighted, and unsupported code is underlined and listed in the Problems panel.
- **Extended C++:** in addition to everything the website runs, the extension supports the standard containers (`vector`, `list`, `deque`, `stack`, `queue`, `priority_queue`, `pair`, `map`, `set`), `<algorithm>`, templates, inheritance and `virtual` functions, operator overloading, `try`/`catch`, and `<iomanip>`. A `std::list` is drawn as its doubly linked nodes, an adjacency list as a graph, and a `priority_queue` as its heap tree.

Source: [`vscode-extension/`](vscode-extension/)

## Privacy and security

- Programs run entirely in your browser. They are never uploaded.
- An account stores only your name, email address and university. Passwords are stored as one-way hashes.
- Sessions use secure cookies that page scripts cannot read. Two-step sign-in with an authenticator app is available in Account settings.
- No tracking and no advertising.

Details, including account deletion, are in the [privacy policy](https://heaphop.vercel.app/privacy). To report a security issue, see [SECURITY.md](SECURITY.md).

## Team

HeapHop is the Data Structures semester project of five BS Cyber Security students at Air University, Islamabad: M. Saim, Yemna Khan, Muhammad Musa, Eeman Athar Malik and Syeda Nazalia Zehra.
## Support

- **Account help** (deletion, a disabled account, login problems): email **heaphop.support@gmail.com** ([open in Gmail](https://mail.google.com/mail/?view=cm&fs=1&to=heaphop.support%40gmail.com&su=HeapHop+account+help)) from your account's email address.
- **Bugs, feature requests and other feedback:** email the same address or open an [issue](https://github.com/SAIMKAXI/HeapHop/issues). Issues are public, so do not include personal details.

## License

Copyright © 2026 the HeapHop team. All rights reserved.

HeapHop is **not open source**. The code is public so it can be read, but no license is granted to use it. See [LICENSE](LICENSE). To use HeapHop, visit [heaphop.vercel.app](https://heaphop.vercel.app).
