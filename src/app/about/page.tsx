import { Avatar } from "@/ui/site/avatar";
import { PageFrame } from "@/ui/site/page-frame";
import { PageScene } from "@/ui/three/page-scene";
import { pageMetadata } from "@/app/page-metadata";
import { panel, textLink } from "@/ui/styles";

export const metadata = pageMetadata({
  title: "About",
  description: "Meet the team behind HeapHop, a C++ learning and visualisation tool that makes pointers, memory and data structures easier to understand.",
  path: "/about",
});

const TEAM = [
  { name: "M. Saim", kind: "boy", background: "#bfe3ee", shirt: "#1f5f8b" },
  { name: "Yemna Khan", kind: "girl", background: "#f6d6de", shirt: "#b2456b" },
  { name: "Muhammad Musa", kind: "boy", background: "#c9ead8", shirt: "#2e7d5b" },
  { name: "Eeman Athar Malik", kind: "girl", background: "#e3d9f5", shirt: "#6a4fb3" },
  { name: "Syeda Nazalia Zehra", kind: "girl", background: "#f8e2c4", shirt: "#c0702a" },
] as const;

const card = `${panel} p-6`;
const p = "mt-3 leading-relaxed text-muted-foreground";

export default function AboutPage() {
  return (
    <PageFrame
      current="about"
      title="About HeapHop"
      intro="HeapHop shows what a C++ program does to memory, one statement at a time, so that pointers stop being invisible."
      scene={<PageScene name="about" />}
    >
      <div className="grid gap-6 lg:grid-cols-[1fr_1.1fr] lg:items-start">
        <div data-reveal-children className="grid gap-6">
          <section className={card}>
            <h2 className="text-xl font-bold">Why we made it</h2>
            <p className={p}>
              Linked lists and trees are where many students first get stuck in a data-structures course. The code is
              short, but what it does happens in memory, where you cannot see it: a pointer moves, an arrow is redirected,
              a node is lost. We wanted a tool that draws exactly that, for the programs students actually write in their
              labs, and that explains each step in plain words.
            </p>
          </section>
          <section className={card}>
            <h2 className="text-xl font-bold">The project</h2>
            <p className={p}>
              HeapHop is our Data Structures semester project. Programs you run in the website Editor execute in your
              browser and are not uploaded as part of a run. Saved programs and lesson progress are associated with your
              free account, which stores your name, email, country and university. The{" "}
              <a href="/privacy" className={textLink}>privacy policy</a> has the details.
            </p>
          </section>
        </div>
        <section className={card} data-team>
          <h2 className="text-xl font-bold">The team</h2>
          <p className={p}>Cyber Security undergraduate students at Air University, Islamabad.</p>
          <ul data-reveal-children className="mt-5 grid gap-3 sm:grid-cols-2">
            {TEAM.map(({ name, kind, background, shirt }) => (
              <li key={name} data-team-member className="flex items-center gap-4 rounded-xl border-2 border-card-border bg-background/40 p-3">
                <Avatar kind={kind} background={background} shirt={shirt} />
                <span>
                  <span className="block font-semibold">{name}</span>
                  <span className="block text-sm text-muted-foreground">BS Cyber Security</span>
                </span>
              </li>
            ))}
          </ul>
        </section>
      </div>
    </PageFrame>
  );
}
