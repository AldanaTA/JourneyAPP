import { useEffect } from "react";
import type { LucideIcon } from "lucide-react";
import { Accessibility, BookOpenText, Dices, Library, Map, ScrollText, Sparkles, Users } from "lucide-react";
import { Link } from "react-router-dom";

const FEATURES: { icon: LucideIcon; title: string; text: string }[] = [
  {
    icon: Library,
    title: "The rules, always at hand",
    text: "Read the Core rules and the Calthora setting in the Library, search them, and open any trait, power, or creature right from the page.",
  },
  {
    icon: BookOpenText,
    title: "A compendium to explore",
    text: "Look up traits, powers, items, races, jobs, and creatures, and filter them by level, cost, category, or type.",
  },
  {
    icon: Users,
    title: "Characters without the paperwork",
    text: "Build a character step by step with the guided mode, or freely. Journey keeps track of EXP, job points, and every rule for you.",
  },
  {
    icon: Map,
    title: "Campaigns for the whole table",
    text: "Storytellers prepare notes, house rules, and their own content. Players join with a link and bring their characters along.",
  },
  {
    icon: Dices,
    title: "Play together, live",
    text: "Tap a skill to roll it in the campaign chat, with degrees of success worked out. Track HP, WP, EP, and MP as you go.",
  },
  {
    icon: Accessibility,
    title: "Made for everyone",
    text: "Dark, mint, and high-contrast themes, bigger text, reduced motion, screen reader support, and read aloud for long rules.",
  },
];

const STEPS = [
  { title: "Create your account", text: "It takes a minute: a username, your email, and a password." },
  { title: "Make a character", text: "Pick a race and a job, spend your EXP on attributes, skills, traits, and powers." },
  { title: "Join a campaign", text: "Open the link your storyteller sends you, or start your own campaign and invite your friends." },
];

/**
 * The page signed-out visitors land on: what Journey is (the game and the app), what you can do with it, and how to
 * start.
 */
export default function LandingPage() {
  useEffect(() => {
    document.title = "Journey: the tabletop roleplaying game";
    return () => {
      document.title = "Journey";
    };
  }, []);

  return (
    <div className="min-h-dvh bg-page text-slate-900">
      <a
        href="#landing-main"
        className="sr-only focus:not-sr-only focus:fixed focus:left-3 focus:top-3 focus:z-[100] focus:rounded-lg focus:bg-surface focus:px-4 focus:py-2 focus:font-semibold focus:shadow-lg"
      >
        Skip to content
      </a>

      <header className="bg-header text-white">
        <div className="mx-auto flex max-w-6xl items-center justify-between gap-3 px-4 py-3 sm:px-6">
          <span className="flex items-center gap-2 text-lg font-bold tracking-wide">
            <img src="/JourneyIcon.svg" alt="" className="h-8 w-8" />
            <span>
              Journey<span className="text-[var(--color-nav-active)]">.</span>
            </span>
          </span>
          <nav aria-label="Account" className="flex items-center gap-2">
            <Link to="/login" className="rounded-xl px-3 py-2 text-sm font-semibold text-white/90 hover:bg-white/10">
              Sign in
            </Link>
            <Link
              to="/login?mode=signup"
              className="rounded-xl bg-nav-active px-3 py-2 text-sm font-semibold text-nav-active-text shadow hover:brightness-105"
            >
              Create account
            </Link>
          </nav>
        </div>

        <div className="mx-auto max-w-6xl px-4 pb-16 pt-10 sm:px-6 md:pb-24 md:pt-16">
          <p className="text-xs font-bold uppercase tracking-[0.25em] text-[var(--color-nav-active)]">Tabletop roleplaying</p>
          <h1 className="mt-3 max-w-3xl text-4xl font-bold leading-tight tracking-tight sm:text-5xl md:text-6xl">
            Every story is a journey. Start yours at the table.
          </h1>
          <p className="mt-5 max-w-2xl text-lg text-white/80">
            Journey is a tabletop roleplaying game where players bring their characters to life and a storyteller guides
            the adventure. This app holds everything you need to play it: the rules, your characters, and your campaigns,
            on any phone, tablet, or computer.
          </p>
          <div className="mt-8 flex flex-wrap gap-3">
            <Link
              to="/login?mode=signup"
              className="rounded-xl bg-nav-active px-5 py-3 font-semibold text-nav-active-text shadow-lg hover:brightness-105"
            >
              Start your journey
            </Link>
            <Link to="/login" className="rounded-xl border border-white/25 px-5 py-3 font-semibold text-white hover:bg-white/10">
              I already have an account
            </Link>
          </div>
        </div>
      </header>

      <main id="landing-main" tabIndex={-1} className="focus:outline-none">
        <section aria-labelledby="what-heading" className="mx-auto max-w-6xl px-4 py-14 sm:px-6">
          <div className="grid gap-8 md:grid-cols-2 md:items-center">
            <div className="space-y-4">
              <p className="text-xs font-bold uppercase tracking-[0.2em] text-violet-700">What is Journey?</p>
              <h2 id="what-heading" className="text-3xl font-semibold tracking-tight">
                A game of choices, chances, and growth
              </h2>
              <p className="text-slate-700">
                In Journey you play a character of your own making: their race, their job, what they are good at, and
                what drives them. The storyteller describes the world; you decide what your character does.
              </p>
              <p className="text-slate-700">
                When the outcome is uncertain, you roll percentile dice against your skill. The better the roll, the
                better the result, from a narrow success to a triumph. Characters grow by earning EXP and spending it on
                attributes, skills, traits, and powers.
              </p>
              <p className="text-slate-700">
                Play in the Core rules, or travel to <strong>Calthora</strong>, the official setting, with its own lands,
                peoples, and lore.
              </p>
            </div>
            <ul className="grid grid-cols-2 gap-3" aria-label="At a glance">
              {[
                { icon: Dices, label: "Percentile dice", text: "Roll d100 against your skill" },
                { icon: Sparkles, label: "Traits & powers", text: "Shape how your character plays" },
                { icon: ScrollText, label: "Races & jobs", text: "Mix and match who you are" },
                { icon: Map, label: "Calthora", text: "The official setting" },
              ].map(({ icon: Icon, label, text }) => (
                <li key={label} className="rounded-2xl border border-slate-200 bg-surface p-4 shadow-sm">
                  <Icon size={22} className="text-violet-600" aria-hidden="true" />
                  <p className="mt-2 font-semibold">{label}</p>
                  <p className="text-sm text-slate-600">{text}</p>
                </li>
              ))}
            </ul>
          </div>
        </section>

        <section aria-labelledby="features-heading" className="border-y border-slate-200 bg-surface/60">
          <div className="mx-auto max-w-6xl px-4 py-14 sm:px-6">
            <p className="text-xs font-bold uppercase tracking-[0.2em] text-violet-700">The app</p>
            <h2 id="features-heading" className="mt-1 text-3xl font-semibold tracking-tight">
              Everything for your table, in one place
            </h2>
            <ul className="mt-8 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {FEATURES.map(({ icon: Icon, title, text }) => (
                <li key={title} className="rounded-2xl border border-slate-200 bg-surface p-5 shadow-sm">
                  <span className="flex h-11 w-11 items-center justify-center rounded-xl bg-violet-100 text-violet-700">
                    <Icon size={22} aria-hidden="true" />
                  </span>
                  <h3 className="mt-3 text-lg font-semibold">{title}</h3>
                  <p className="mt-1 text-sm text-slate-600">{text}</p>
                </li>
              ))}
            </ul>
          </div>
        </section>

        <section aria-labelledby="start-heading" className="mx-auto max-w-6xl px-4 py-14 sm:px-6">
          <h2 id="start-heading" className="text-3xl font-semibold tracking-tight">
            How to start
          </h2>
          <ol className="mt-6 grid gap-4 md:grid-cols-3">
            {STEPS.map((step, index) => (
              <li key={step.title} className="flex gap-4 rounded-2xl border border-slate-200 bg-surface p-5 shadow-sm">
                <span
                  className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-header font-bold text-white"
                  aria-hidden="true"
                >
                  {index + 1}
                </span>
                <span>
                  <span className="block font-semibold">{step.title}</span>
                  <span className="block text-sm text-slate-600">{step.text}</span>
                </span>
              </li>
            ))}
          </ol>
          <div className="mt-8 flex flex-wrap gap-3">
            <Link to="/login?mode=signup" className="rounded-xl bg-violet-600 px-5 py-3 font-semibold text-white shadow hover:brightness-90">
              Create your account
            </Link>
            <Link to="/login" className="rounded-xl border border-slate-300 px-5 py-3 font-semibold text-slate-800 hover:bg-slate-50">
              Sign in
            </Link>
          </div>
        </section>
      </main>

      <footer className="border-t border-slate-200 px-4 py-6 text-center text-sm text-slate-600">
        Journey · A tabletop roleplaying game · <Link to="/login" className="underline">Sign in</Link>
      </footer>
    </div>
  );
}
