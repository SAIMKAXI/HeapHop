# HeapHop

**See what your C++ does to memory.**

HeapHop runs supported C++ programs one statement at a time and visualizes the stack, heap objects and pointer relationships. It is designed for the linked-list, stack, queue, tree and graph topics in a first data-structures course.

![HeapHop: a linked list with head and cur pointers](src/app/opengraph-image.png)

**Try it: [heaphop.vercel.app](https://heaphop.vercel.app)**

## Learn and visualize

- **Guided lessons:** 51 lessons across nine modules — Sorting & Big-O, Linked lists, Doubly & circular lists, Stacks, Queues, Binary search trees, AVL trees, Heaps & priority queues, and Graphs.
- **Example programs:** 25 ready-made programs to explore.
- **Visual execution:** step forward and backward, inspect nodes and pointers, and follow program output.
- **Mistake detection:** supported invalid memory operations such as null dereferences, use-after-delete and double-delete stop at the relevant line with an explanation.
- **Editor:** write or paste a program and provide input for cin.
- **Responsive interface:** use HeapHop on phones, tablets and desktop screens.

## Accounts

HeapHop accounts are free. Students sign up themselves. Teacher accounts are created by the HeapHop team with a one-time initial password, which the teacher must change at first login before opening the teacher workspace.

- **Two-factor sign-in:** staff accounts must use an authenticator app. It is set up on the Account page at first sign-in, can't be turned off, and its code is needed at every sign-in. The database also refuses staff data without a two-factor session.
- **Lost authenticator:** the HeapHop team can reset a teacher's two-factor sign-in (after confirming their own code); the teacher is signed out everywhere and sets up a new authenticator. The team's own account uses ten one-time **recovery codes**.
- **Leaked passwords are refused:** every new password is checked against the Have I Been Pwned list of breached passwords. Only the first five characters of the password's hash leave the server.
- **Audit log:** account and classroom actions are recorded and kept for one year.
- **Deleting a teacher:** their classrooms (with enrolled students), lessons and files move to another active teacher first. If there is no other teacher, everything can be deleted with the account after a clear warning.

Learn and the Editor require a signed-in account. Public information pages such as About, FAQ, Privacy, Terms and Supported C++ are available without signing in.

## Teacher workspace

Active teacher accounts have a private workspace at /teacher.

- One row of icon tabs (Workspace, Classrooms, New lesson, Upload file) reaches every part of the workspace; the Workspace page sums up lessons, storage used, classrooms and join requests waiting.
- Teachers can create, edit, preview and delete private lesson drafts with guided checkpoints. A teacher's lesson starts at the first line of the program, and each checkpoint appears when the run reaches it.
- Teachers can upload PDF, DOCX and C++ source/header teaching materials. Plain text (.txt) files are not accepted.
- Each file can be up to **10 MiB**, and each teacher can store up to **200 MiB** in total. Files go from the browser straight to a private Supabase Storage bucket through a one-time upload link, then the server checks their contents and deletes anything that fails.
- Deleting a file asks for confirmation first, and if a delete doesn't happen the page says why (for example, the limit of 10 deletions an hour).
- Uploads remain private by default. Teachers explicitly share each lesson or file with the classrooms they choose.
- Files open read-only with a **Full screen** button: PDFs in the browser's own viewer (through a short-lived signed link), Word documents as text, and C++ files straight in the editor as one of the reader's programs.
- A teacher can optionally assign an uploaded lecture to one of HeapHop's nine Learn modules. Once shared, it appears in that module's **Teacher-contributed lectures** section for eligible enrolled students, with a clear **Teacher-uploaded** indicator. It does not become an official HeapHop lesson.

## Classrooms

- A teacher can have up to **5 classrooms** in total, archived ones included, for example one per section. Deleting a classroom frees its place. Each has its own name, join code, roster and shared items.
- A classroom holds up to **70 students**, and a student can be in up to **3 classrooms** at a time (archived classrooms don't count for students).
- Each join code can expire after 1, 7, 14 or 30 days, or never. Changing the code stops the old one immediately.
- Entering a valid code creates a **join request**. The teacher sees the student's name and university and approves or rejects it, so a leaked code alone admits nobody. Students can cancel a pending request. A student can send at most **10 requests** to one classroom and must wait **10 hours** after a rejection before asking again.
- At the end of term a teacher can **archive** a classroom: pending requests are dropped, no one can join, and sharing is frozen. Students keep read-only access to what was already shared.
- A teacher can **delete** a classroom by retyping its name. Its students lose access to what was shared there; the lessons and files stay in the teacher's workspace.
- Sharing and classroom membership control access; unshared files and lessons are not visible to students or other teachers.
- Classroom and workspace pages update themselves (every 20 seconds and when you return to the tab), so approvals and new requests appear without reloading.

## Supported C++

The website runs a deliberate subset of C++ used in introductory data-structures courses. It does not compile arbitrary C++ and stops with a line-specific message when it encounters unsupported syntax or behavior.

See [What C++ HeapHop supports](content/supported-cpp.md) or the live [Supported C++ page](https://heaphop.vercel.app/supported). The VS Code extension supports additional language features and standard-library containers; its exact supported subset is documented separately in [vscode-extension/README.md](vscode-extension/README.md).

## VS Code extension

The extension visualizes C++ in a panel beside the current .cpp file. Use **HeapHop: Visualize Current File** (Ctrl+Alt+H) or the HeapHop editor action. See [the extension README](vscode-extension/README.md) for installation and supported features.

## Privacy and security

- Programs typed or pasted into the website Editor are executed in the browser and are not uploaded as part of a run.
- Account details and teacher-uploaded teaching materials are stored by the services required to operate HeapHop. Teacher materials use private storage and classroom-based access controls.
- Passwords are handled by Supabase Auth; HeapHop does not store plaintext passwords.
- HeapHop does not use advertising or third-party analytics tracking.
- Addresses don't describe or change what a page shows: lesson links use short codes (`/learn?v=k3x9q2a`), and messages after an action travel as encrypted one-time tokens that expire after two minutes.

Read the [Privacy Policy](https://heaphop.vercel.app/privacy), [Terms of Service](https://heaphop.vercel.app/terms), and [Security Policy](SECURITY.md).

## Team

HeapHop is the Data Structures semester project of five BS Cyber Security students at Air University, Islamabad: M. Saim, Yemna Khan, Muhammad Musa, Eeman Athar Malik and Syeda Nazalia Zehra.

## Support

- **Account help:** email [heaphop.support@gmail.com](mailto:heaphop.support@gmail.com) from the email address associated with your account. Never send your password.
- **Bugs and feature requests:** open a [GitHub issue](https://github.com/SAIMKAXI/HeapHop/issues). Issues are public; do not include personal information.

## License

Copyright © 2026 the HeapHop team. All rights reserved.

HeapHop is **not open source**. The code is public for inspection, but no license is granted to use or redistribute it. See [LICENSE](LICENSE). To use HeapHop, visit [heaphop.vercel.app](https://heaphop.vercel.app).
