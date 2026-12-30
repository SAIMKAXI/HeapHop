# HeapHop

**See what your C++ does to memory.**

HeapHop runs supported C++ programs one statement at a time and visualizes the stack, heap objects and pointer relationships. It is designed for the linked-list, stack, queue, tree and graph topics in a first data-structures course.

![HeapHop: a linked list with head and cur pointers](src/app/opengraph-image.png)

**Try it: [heaphop.dev](https://heaphop.dev)**

## Learn and visualize

- **Guided lessons:** 51 lessons across nine modules — Sorting & Big-O, Linked lists, Doubly & circular lists, Stacks, Queues, Binary search trees, AVL trees, Heaps & priority queues, and Graphs.
- **Example programs:** 25 ready-made programs to explore.
- **Visual execution:** step forward and backward, inspect nodes and pointers, and follow program output.
- **Mistake detection:** supported invalid memory operations such as null dereferences, use-after-delete and double-delete stop at the relevant line with an explanation.
- **Editor:** write or paste a program and provide input for cin.
- **Responsive interface:** use HeapHop on phones, tablets and desktop screens.

## Accounts

HeapHop accounts are free. Students sign up themselves. Teacher accounts are created by the HeapHop team with an initial password, which the teacher must change before opening the Teacher workspace. Your account can save your Editor programs and lesson progress; see the [Privacy Policy](https://heaphop.dev/privacy) for details.

- **Password changes:** while signed in, open **Account → Security** and confirm your current password before choosing a new one. When you have forgotten your password, use **Forgot your password?** on the sign-in page to request a reset link by email. Other devices may need to sign in again after their current sessions expire.
- **Two-step sign-in:** teachers and administrators use an authenticator app. Students can enable it from **Account → Security** too. Contact HeapHop support if a teacher loses access to their authenticator.
- **Compromised-password checks:** when the screening service is available, new passwords are checked against a list of known compromised passwords and matching passwords are refused.

Learn and the Editor require a signed-in account. Public information pages such as About, FAQ, Privacy, Terms and Supported C++ are available without signing in.

## Teacher workspace

Active teacher accounts have a private workspace. Teachers land there after logging in, and **Workspace** is in the main menu.

- The Workspace page sums up lessons, storage used, classrooms and join requests waiting.
- Teachers can create, edit, preview and delete private lesson drafts with guided checkpoints. A teacher's lesson starts at the first line of the program, and each checkpoint appears when the run reaches it.
- Teachers can upload PDF, DOCX and C++ source/header teaching materials.
- Each file can be up to **10 MiB**, and each teacher can store up to **200 MiB** in total.
- Deleting a file asks for confirmation first, and if a delete doesn't happen the page says why (for example, the limit of 10 deletions an hour).
- A file's title, description and Learn module can be edited after uploading it.
- Uploads remain private by default. Teachers explicitly share each lesson or file with the classrooms they choose, from the workspace or from the classroom, and the workspace names the classrooms each one is shared with. A lesson is run before it is shared, and the teacher is warned if students would have trouble with it.
- Files open read-only with a **Full screen** button: PDFs in the browser's own viewer, Word documents as text, and C++ files as code with an **Open in the editor** button that adds them to the reader's programs.
- A teacher can optionally assign an uploaded lecture to one of HeapHop's nine Learn modules. Once shared, it appears in that module's **Teacher-contributed lectures** section for eligible enrolled students, with a clear **Teacher-uploaded** indicator. It does not become an official HeapHop lesson.

See [Teacher workspace updates](docs/teacher-cms/CHANGELOG.md) for a summary of classroom and sharing features.

## Classrooms

- A teacher can have up to **5 classrooms** in total, archived ones included, for example one per section. Deleting a classroom frees its place. Each has its own name, join code, roster and shared items.
- A classroom holds up to **70 students**, and a student can be in up to **3 classrooms** at a time (archived classrooms don't count for students).
- Each join code can expire after 1, 7, 14 or 30 days, or never. Changing the code stops the old one immediately. The code can be copied, or sent as a link that opens the student's Classroom page with the code filled in.
- Entering a valid code creates a **join request**. The teacher sees the student's name and university and approves or rejects it, one by one or several at once, so a leaked code alone admits nobody. Students can cancel a pending request. A student can send at most **10 requests** to one classroom and must wait **10 hours** after a rejection before asking again. The Classroom page shows a rejected request for two weeks and when the student can ask again.
- A student can **leave** a classroom. They lose access to what was shared there, and need the code and the teacher's approval to come back.
- At the end of term a teacher can **archive** a classroom: pending requests are dropped, no one can join, and sharing is frozen. Students keep read-only access to what was already shared.
- A teacher can **delete** a classroom by retyping its name. Its students lose access to what was shared there; the lessons and files stay in the teacher's workspace.
- Sharing and classroom membership control access; unshared files and lessons are not visible to students or other teachers.

## Supported C++

The website runs a deliberate subset of C++ used in introductory data-structures courses. It does not compile arbitrary C++ and stops with a line-specific message when it encounters unsupported syntax or behavior.

See [What C++ HeapHop supports](content/supported-cpp.md) or the live [Supported C++ page](https://heaphop.dev/supported). The VS Code extension supports additional language features and standard-library containers; its exact supported subset is documented separately in [vscode-extension/README.md](vscode-extension/README.md).

## VS Code extension

The extension visualizes C++ in a panel beside the current .cpp file. Use **HeapHop: Visualize Current File** (Ctrl+Alt+H) or the HeapHop editor action. See [the extension README](vscode-extension/README.md) for installation and supported features.

## Privacy and security

- Programs typed or pasted into the website Editor are executed in the browser and are not uploaded as part of a run.
- Account details and teacher-uploaded teaching materials are stored by the services required to operate HeapHop. Teacher materials use private storage and classroom-based access controls.
- Passwords are handled by Supabase Auth; HeapHop does not store plaintext passwords.
- HeapHop does not use advertising or third-party analytics tracking.

Read the [Privacy Policy](https://heaphop.dev/privacy), [Terms of Service](https://heaphop.dev/terms), and [Security Policy](SECURITY.md).

## Team

HeapHop is the Data Structures semester project of five BS Cyber Security students at Air University, Islamabad: M. Saim, Yemna Khan, Muhammad Musa, Eeman Athar Malik and Syeda Nazalia Zehra.

## Support

- **Account help:** email [heaphop.support@gmail.com](mailto:heaphop.support@gmail.com) from the email address associated with your account. Never send your password.
- **Bugs and feature requests:** open a [GitHub issue](https://github.com/SAIMKAXI/HeapHop/issues). Issues are public; do not include personal information.

## License

Copyright © 2026 the HeapHop team. All rights reserved.

HeapHop is **not open source**. The code is public for inspection, but no license is granted to use or redistribute it. See [LICENSE](LICENSE). To use HeapHop, visit [heaphop.dev](https://heaphop.dev).
