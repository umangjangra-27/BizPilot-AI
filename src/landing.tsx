import React, { useState } from "react";
import {
  ArrowRight,
  ArrowUpRight,
  ChevronDown,
  Menu,
  X,
  Sparkles,
  ChartNoAxesCombined,
  Check,
  Globe2,
  Play,
  Layers3,
} from "lucide-react";
import { motion } from "framer-motion";
import { Logo } from "./dashboard";
import { pages } from "./data";
import { AnimatedCounter, Theme, GlassCard } from "./ui/common";
import { Button } from "./ui/button";
import { AIOrb, ParticleBackground } from "./orb";
const features = [
  [
    "AI Assistant",
    "Ask a question about your business and keep the conversation alongside your records.",
  ],
  [
    "Smart Research",
    "Explore a market, compare competitors and follow citations back to their sources.",
  ],
  [
    "Business Planner",
    "Map your business model, test assumptions and turn milestones into tasks.",
  ],
  [
    "Analytics",
    "Compare cash flow across periods and spot changes in revenue and expenses.",
  ],
  [
    "Finance",
    "Track transactions, set a spending budget and model growth scenarios.",
  ],
  [
    "Decision Advisor",
    "Compare options, weigh risks and identify the assumptions behind a decision.",
  ],
  [
    "Marketing Studio",
    "Draft a campaign for your audience and schedule content for review.",
  ],
  [
    "Automation",
    "Turn notes into a task list or prepare a business update on demand.",
  ],
];
const stories = [
  [
    "Founders",
    "From idea to launch",
    "Explore a market, outline your business model and plan your first product release.",
    "Business Model Canvas",
  ],
  [
    "Teams",
    "From plan to progress",
    "Create shared projects, assign responsibilities and keep track of deadlines.",
    "Projects",
  ],
  [
    "Business owners",
    "From records to decisions",
    "Track operating costs and compare growth scenarios against actual revenue.",
    "Forecasting",
  ],
];
const reveal = {
  initial: { opacity: 0, y: 18 },
  whileInView: { opacity: 1, y: 0 },
  viewport: { once: true, amount: 0.1 },
  transition: { duration: 0.5 },
};
export default function Landing({
  open,
  children,
}: {
  open: (p: string) => void;
  children: React.ReactNode;
}) {
  const [menu, toggle] = useState(false),
    [story, pick] = useState(0);
  const accounts = import.meta.env.ACCOUNTS_AVAILABLE;
  const entry = accounts
    ? "signup"
    : import.meta.env.CONNECTED_AVAILABLE
      ? "signup"
      : "demo";
  const nav = (
    <>
      <a href="#features">Features</a>
      <button onClick={() => open("demo")}>Try demo</button>
      <a href="#solutions">Solutions</a>
      {accounts && <a href="#pricing">Pricing</a>}
      <a href="#faq">FAQ</a>
    </>
  );
  return (
    <div className="site">
      <div className="atmosphere" />
      <header className="limit">
        <a href="#top" aria-label="BizPilot home">
          <Logo />
        </a>
        <nav>{nav}</nav>
        <div className="actions">
          <Theme />
          {entry !== "demo" && (
            <button onClick={() => open("login")}>Log in</button>
          )}
          <Button onClick={() => open(entry)}>
            {entry === "demo" ? "Open demo" : "Get started"} <ArrowRight />
          </Button>
          <button
            aria-label="Menu"
            aria-expanded={menu}
            className="mobile"
            onClick={() => toggle(!menu)}
          >
            {menu ? <X /> : <Menu />}
          </button>
        </div>
        {menu && (
          <div className="drop" onClick={() => toggle(false)}>
            {nav}
          </div>
        )}
      </header>
      <section className="intro limit" id="top">
        <motion.div
          className="copy"
          initial={{ opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.5 }}
        >
          <div className="eyebrow">
            <Sparkles /> AI-powered business workspace
          </div>
          <h1>
            Your business,
            <br />
            <span>powered by AI.</span>
          </h1>
          <p>
            Research markets, build plans, track finances, and manage projects
            in one intelligent workspace.
          </p>
          <div className="ctas">
            <Button onClick={() => open(entry)}>
              {entry === "demo" ? "Try the live demo" : "Get started free"}{" "}
              <ArrowRight />
            </Button>
            <Button variant="outline" asChild>
              <a href="#features">
                Explore features <ChevronDown />
              </a>
            </Button>
          </div>
        </motion.div>
        <div className="cosmos" aria-label="Illustrative business metrics">
          <ParticleBackground />
          <div className="orbit o1" />
          <div className="orbit o2" />
          <AIOrb hero />
          <GlassCard className="float revenue">
            <div>
              <ChartNoAxesCombined />
              Revenue growth
            </div>
            <strong>
              +<AnimatedCounter value={24.8} />%
            </strong>
            <svg viewBox="0 0 94 44">
              <defs>
                <linearGradient id="rev" x2="0" y2="1">
                  <stop stopColor="#43efc8" stopOpacity=".33" />
                  <stop offset="1" stopColor="#43efc8" stopOpacity="0" />
                </linearGradient>
              </defs>
              <path
                d="M2 35 14 26 24 29 36 16 47 22 61 11 72 14 90 2 V44 H2"
                fill="url(#rev)"
              />
              <path
                d="M2 35 14 26 24 29 36 16 47 22 61 11 72 14 90 2"
                fill="none"
                stroke="#44e5ba"
                strokeWidth="2.4"
                strokeLinejoin="round"
              />
            </svg>
          </GlassCard>
          <GlassCard className="float research">
            <i>
              <Globe2 />
            </i>
            <div>
              Market research
              <small>
                <Check />
                Report ready
              </small>
            </div>
          </GlassCard>
          <GlassCard className="float progress">
            <div>
              <Layers3 />
              Project progress
            </div>
            <div>
              <span>
                <i />
              </span>
              78%
            </div>
          </GlassCard>
        </div>
      </section>
      <motion.section {...reveal} className="showcase limit" id="product">
        <div className="frame">{children}</div>
        <button className="demo-cta" onClick={() => open("demo")}>
          <Play />
          Explore demo
        </button>
      </motion.section>
      <div className="limit lower">
        <motion.section {...reveal} id="features">
          <small>Features</small>
          <h2>One workspace for every stage</h2>
          <div className="feature-grid">
            {features.map(([key, text]) => {
              const Icon = pages[key];
              return (
                <GlassCard key={key}>
                  <button onClick={() => open("demo:" + key)}>
                    <Icon />
                    <h3>
                      {key === "Finance"
                        ? "Finance & Operations"
                        : key === "Smart Research"
                          ? "Smart Research Engine"
                          : key === "Automation"
                            ? "Workflow Automation"
                            : key}
                    </h3>
                    <p>{text}</p>
                    <ArrowUpRight />
                  </button>
                </GlassCard>
              );
            })}
          </div>
        </motion.section>
        <motion.section {...reveal} id="solutions">
          <small>Solutions</small>
          <h2>Built around your work</h2>
          <div className="flex">
            {stories.map(([key], i) => (
              <button
                key={key}
                aria-pressed={story === i}
                className={story === i ? "soft" : ""}
                onClick={() => pick(i)}
              >
                {key}
              </button>
            ))}
          </div>
          <GlassCard>
            <h3>{stories[story][1]}</h3>
            <p>{stories[story][2]}</p>
            <button
              className="link"
              onClick={() => open("demo:" + stories[story][3])}
            >
              Explore {stories[story][3]} <ArrowRight />
            </button>
          </GlassCard>
        </motion.section>
        {accounts && (
          <motion.section {...reveal} id="pricing">
            <small>Pricing</small>
            <h2>Start with a free workspace</h2>
            <div className="plans">
              <GlassCard>
                <h3>Free</h3>
                <p>
                  Plan projects, manage tasks, record expenses and export your
                  work.
                </p>
                <Button onClick={() => open("signup")}>
                  Create account <ArrowRight />
                </Button>
              </GlassCard>
              <GlassCard>
                <h3>Pro</h3>
                <p>
                  Paid subscriptions are available only on workspaces with
                  billing enabled. Check pricing in the hosted checkout.
                </p>
                <button className="link" onClick={() => open("login")}>
                  Log in to check availability <ArrowRight />
                </button>
              </GlassCard>
            </div>
          </motion.section>
        )}
        <section id="faq">
          <small>FAQ</small>
          <h2>Frequently asked questions</h2>
          {[
            [
              "Is the demo connected to my account?",
              "No. The demo uses sample records. Your changes disappear when you exit.",
            ],
            [
              "Can I work with my team?",
              "Add registered users in Settings to share editing access across your workspace.",
            ],
            [
              "What does the assistant see?",
              "When you generate, Gemini receives your prompt, business name, up to 100 recent finance, project and task records, selected files and relevant chat history.",
            ],
            [
              "How do I activate AI features?",
              "The server administrator must configure Gemini and enable Google Search access for research. You can use manual tools without AI.",
            ],
          ]
            .slice(0, accounts ? undefined : 1)
            .map(([q, a]) => (
              <details key={q}>
                <summary>{q}</summary>
                <p>{a}</p>
              </details>
            ))}
        </section>
        <footer className="between">
          <Logo />
          {nav}
          <button onClick={() => open(entry)}>
            {entry === "demo" ? "Open demo" : "Get started"} <ArrowRight />
          </button>
        </footer>
      </div>
    </div>
  );
}
