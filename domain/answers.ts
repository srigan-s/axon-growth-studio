import { type Guess, guess } from "./asking";
import { CAPABILITIES } from "./capabilities";
import { SIGN_UP } from "./customerPage";
import { PROOF_LINES, SCRIPTS } from "./film-script";
import { MAX_QUESTIONS, MIN_QUESTIONS, READY } from "./pilot";
import { PRICING, PUBLISHED } from "./published";
import { inSentence, TOOLS } from "./taxonomy";
import { listed, yours } from "./text";

/**
 * The helper on a company's page. It can only say what is written here: each answer comes from Mirror
 * Physics' public pages or from what this app shows, with a link to the page it came from. `guess` matches
 * a question to an answer. When it isn't sure, the question goes to the person who sent the page. A question
 * can still be misread, so no answer opens with a bare yes or no: each has to be true on its own.
 */
export const ANSWERS_READ = "2026-12-30";

const SITE = "https://www.mirrorphysics.com";
const page = (path: string, label: string) => ({ label, url: `${SITE}/${path}` });
const FAQ = page("", "Mirror's FAQ");
const PLANS = { label: "Mirror's pricing page", url: PRICING.url };
const SECURITY = page("security", "Mirror's security page");
const LIST = page("integrations", "Mirror's tool list");
const COMPANY = page("company", "Mirror's company page");

export interface Fact {
  /** The question, as it reads on a button. */
  ask: string;
  say: string;
  from: { label: string; url: string } | null;
  /** Good questions to ask next. */
  next: string[];
  /** The public pages leave part of this open, so a person has to answer too. */
  pass?: boolean;
}

/** What the page already knows about the company, so an answer can be about them. */
export interface About {
  company: string;
  capabilityKey: string;
  demo: { title: string; shows: string; reason: string | null; url: string } | null;
  /** True when the numbers in the video were entered for this team. */
  ownNumbers: boolean;
  plan: { step: "explore" | "evaluate" | "enterprise"; daysLeft: number | null } | null;
}

const PASSED =
  "I've passed your question to the person who sent you this page. Their answer will show up here.";
export const NOT_SURE = `I don't know that one, so ${PASSED}`;
const OTHER_PART = `I don't know the other part, so ${PASSED}`;

const GENERAL: Record<string, Fact> = {
  what: {
    ask: "What is Axon?",
    say: "Axon is Mirror Physics' AI agent for early drug discovery. It runs scientific tools, reads the results, writes reports and joins up long pieces of work, all in one place.",
    from: FAQ,
    next: ["tasks", "chatgpt", "for_us"],
  },
  who: {
    ask: "Who is it for?",
    say: "Medicinal and computational chemists, structural biologists, people working on DMPK or cheminformatics, and the leads of drug discovery programs.",
    from: FAQ,
    next: ["expertise", "tasks"],
  },
  tasks: {
    ask: "What can Axon do?",
    say: "Docking, virtual screening, 3D shapes of molecules, setting up simulations, predicting drug properties, reviewing structures, reading papers and writing reports. What it can do for you depends on the tools and data you connect.",
    from: FAQ,
    next: ["for_us", "toolbox", "demo"],
  },
  chatgpt: {
    ask: "How is it different from ChatGPT?",
    say: "Chatbots like ChatGPT and Claude are good for talking things through and drafting. Axon does the scientific work: it runs the real tools and code, checks what comes out, and leaves a record your scientists can review.",
    from: FAQ,
    next: ["check", "mistakes", "tasks"],
  },
  expertise: {
    ask: "Do we need to be experts?",
    say: "You don't need to be a computational expert. It's made so that scientists who know the biology and chemistry can use these methods too. Experts can still go deeper and check every step.",
    from: FAQ,
    next: ["check", "support", "who"],
  },
  replace: {
    ask: "Does it replace our scientists?",
    say: "It doesn't replace your scientists. Mirror calls it a force multiplier: it speeds up the setup, the runs and the reports, and your experts still make the decisions.",
    from: FAQ,
    next: ["check", "savings"],
  },
  tools: {
    ask: "Does it work with our own tools?",
    say: "On the company plans, Axon can be set up to use your own tools, data sources, computers and report formats. The free weeks use public data only.",
    from: FAQ,
    next: ["toolbox", "own_data", "where"],
  },
  toolbox: {
    ask: "Which tools come with it?",
    say: "Mirror says there are more than 50, such as AutoDock Vina, GROMACS, Boltz-2 and RDKit. It also adds new ones on request.",
    from: LIST,
    next: ["tools", "tasks"],
  },
  where: {
    ask: "Where does it run?",
    say: "The free weeks run on Mirror's cloud, so you don't need your own servers for them. After that it can run in a private cloud, or on computers your company controls.",
    from: FAQ,
    next: ["security", "own_data"],
  },
  own_data: {
    ask: "Can we use our own data?",
    say: "The free weeks are for public data and public targets only. From the next step, Evaluate, Axon connects to your own data in a private cloud.",
    from: PLANS,
    next: ["training", "security", "steps"],
  },
  training: {
    ask: "Will you train AI on our data?",
    say: "Mirror says it doesn't train on your work, your data stays yours, and its AI providers have agreed to keep none of it.",
    from: SECURITY,
    next: ["security", "where", "own_data"],
  },
  security: {
    ask: "Is our data safe?",
    say: "Mirror says it meets SOC 2 Type II and is certified for ISO 27001 and ISO 42001. Data is encrypted when it's stored and when it's sent, and everything that happens is logged. On the company plans it runs inside your own private cloud.",
    from: SECURITY,
    next: ["training", "sso", "where"],
  },
  sso: {
    ask: "Can we use our company login?",
    say: "For company logins, Mirror lists Azure AD, Okta and Google Workspace. You can also control who sees what.",
    from: SECURITY,
    next: ["security", "where"],
  },
  ai_models: {
    ask: "Which AI models does it use?",
    say: `Mirror doesn't name the models. It says the AI can run through Amazon Bedrock, Google Vertex AI or Microsoft Foundry, which keeps that traffic inside your own cloud. For the exact models, ${PASSED}`,
    from: SECURITY,
    next: ["training", "security"],
    pass: true,
  },
  check: {
    ask: "Can we check its work?",
    say: "Axon records every tool it ran, its code and its results. Your scientists can look at any step, stop it, change direction or run it again.",
    from: FAQ,
    next: ["mistakes", "demo", "accuracy"],
  },
  mistakes: {
    ask: "Does it make things up?",
    say: "It can still make mistakes, like any AI. Its results come from tools it really ran, though, and you can look at each step to see where a result came from.",
    from: FAQ,
    next: ["check", "accuracy", "pilot"],
  },
  price: {
    ask: "How much does it cost?",
    say: `The first one to two weeks are free. After that it's priced per team: by the month while you test it, and by the year for the full product. Mirror doesn't publish the amounts, so ${PASSED}`,
    from: PLANS,
    next: ["free", "lock_in", "steps"],
    pass: true,
  },
  free: {
    ask: "Is it free to try?",
    say: "The first one to two weeks are free. You get the full product with more than 50 tools, on Mirror's cloud. It's for public data only, and there's no commitment.",
    from: PLANS,
    next: ["after", "start", "own_data"],
  },
  after: {
    ask: "What happens after the free weeks?",
    say: "You don't have to go on. If you want to, the next step is Evaluate: one to three months in a private cloud, connected to your own data and tools, paid by the month.",
    from: PLANS,
    next: ["price", "steps", "lock_in"],
  },
  steps: {
    ask: "What are the steps?",
    say: "There are three. Explore is free for one to two weeks, on public data. Evaluate is a paid test on your own data, for one to three months. Enterprise is the full product, for as long as you want it.",
    from: PLANS,
    next: ["price", "needs", "start"],
  },
  lock_in: {
    ask: "Is there a contract?",
    say: "The free weeks have no commitment, and Mirror says the paid test has no lock-in. It doesn't publish the terms of the yearly plan.",
    from: PLANS,
    next: ["price", "after"],
  },
  support: {
    ask: "Would we get help?",
    say: "The paid test comes with onboarding and support for your team. The yearly plan adds hands-on support with a service agreement.",
    from: PLANS,
    next: ["expertise", "steps", "human"],
  },
  start: {
    ask: "How do we start?",
    say: "Press “Yes, let's try it” on this page. You can also sign up on Axon's own site and start right away. Most teams begin with one real task, on public data.",
    from: { label: "Axon's sign-up page", url: SIGN_UP },
    next: ["needs", "free", "pilot"],
  },
  time: {
    ask: "How long does it take?",
    say: "You can start right away, and the free part lasts one to two weeks. The paid test after that takes one to three months.",
    from: PLANS,
    next: ["steps", "needs", "after"],
  },
  customers: {
    ask: "Who uses it already?",
    say: "Mirror's homepage shows the logos of MIT, the University of Cambridge, Imperial College London, Berkeley Lab and a few others. It doesn't say how they use Axon.",
    from: page("", "Mirror's homepage"),
    next: ["proof", "company"],
  },
  company: {
    ask: "Who makes Axon?",
    say: "Mirror Physics, a company in New York. Its company page says who's behind it.",
    from: COMPANY,
    next: ["customers", "proof"],
  },
  accuracy: {
    ask: "How accurate is it?",
    say: `No published number would hold for your work, so a pilot tests it. Your scientist writes ${MIN_QUESTIONS} to ${MAX_QUESTIONS} questions with answers they already know, and you see how many Axon gets right.`,
    from: null,
    next: ["pilot", "mistakes", "proof"],
  },
  needs: {
    ask: "What would you need from us?",
    say: `Four things before a pilot: ${listed(["the data to use", "who gets a login", "your security team's OK", "a scientist who decides if an answer is right"])}.`,
    from: null,
    next: ["pilot", "start", "time"],
  },
  our_info: {
    ask: "What do you know about us?",
    say: "Only what's public: your papers, grants, clinical trials and website. Nothing private, and nothing from inside your company.",
    from: null,
    next: ["why_us", "privacy"],
  },
  bot: {
    ask: "Are you a person?",
    say: "I'm an automated helper, not a person. I answer from Mirror Physics' public pages, and I pass anything else to the person who sent you this page.",
    from: null,
    next: ["human", "official"],
  },
  official: {
    ask: "Is this page from Mirror Physics?",
    say: "This page was made with an independent demonstration, not by Mirror Physics. What I tell you about Axon comes from Mirror's public pages, and I link to them.",
    from: null,
    next: ["company", "our_info"],
  },
  privacy: {
    ask: "Who can see what I ask?",
    say: "The person who sent you this page can read your questions, so please don't type anything confidential. Other people who open the page can't see them.",
    from: null,
    next: ["our_info", "human"],
  },
  human: {
    ask: "Can I talk to a person?",
    say: "I've told the person who sent you this page. If you want them to call or meet you, type how to reach you, or reply to their message.",
    from: null,
    next: ["start"],
    pass: true,
  },
  share: {
    ask: "Can I share this page?",
    say: "To share this page, press “Ask a colleague” and send them the link. They don't need an account to open it.",
    from: null,
    next: ["privacy", "start"],
  },
  learn: {
    ask: "Does it learn how we work?",
    say: "On the yearly plan, your company gets its own Axon that learns from the way your team uses it, and nobody else gets that one.",
    from: PLANS,
    next: ["training", "steps"],
  },
  reports: {
    ask: "Can it write our reports?",
    say: "Axon writes up the work it ran. On the yearly plan, reports and slides can follow your own templates and branding.",
    from: PLANS,
    next: ["check", "steps"],
  },
  decline: {
    ask: "We're not interested",
    say: "That's fine. Press “Not now” on this page. There you can also ask not to be contacted again.",
    from: null,
    next: [],
  },
  yes: {
    ask: "We want to try it",
    say: "Great! Press “Yes, let's try it” on this page, and the person who sent it will know right away.",
    from: null,
    next: ["needs", "start"],
  },
  hello: {
    ask: "Hello",
    say: "Hi! Ask me about Axon, what it costs, or how a try-out would work.",
    from: null,
    next: ["for_us", "free", "security"],
  },
  thanks: {
    ask: "Thanks",
    say: "You're welcome.",
    from: null,
    next: [],
  },
};

const LEVELS = {
  explore: "You're on the first step, Explore, which is free.",
  evaluate: "You're on the second step, Evaluate, the paid test on your own data.",
  enterprise: "You're on the third step, Enterprise, the full product.",
} as const;
const days = (n: number) => (n === 1 ? "1 day" : `${n} days`);
const stop = (s: string) => (/[.!?]$/.test(s) ? s : `${s}.`);

/** Whether Axon can do one kind of work. Never a yes when the public pages only hint at it. */
function ability(key: string): Fact {
  const c = CAPABILITIES.find((x) => x.key === key);
  if (!c) throw new Error(`No capability ${key}`);
  const work = SCRIPTS[key]?.spoken ?? inSentence(c.name);
  const base = {
    ask: `Can it do ${work}?`,
    from: {
      label: c.documentationUrl === LIST.url ? LIST.label : "Mirror's site",
      url: c.documentationUrl,
    },
    next: ["demo", "check", "tasks"],
  };
  if (c.verificationStatus === "not_documented")
    return { ...base, say: `Mirror's public pages don't say. ${PASSED}`, pass: true };
  if (c.verificationStatus === "inferred")
    return {
      ...base,
      say: `Mirror lists ${c.integrations.length === 1 ? "a tool" : "tools"} for it (${listed(c.integrations)}), but doesn't say more than that. ${PASSED}`,
      pass: true,
    };
  // This limit is our own reading of what the page leaves out, so it isn't repeated to a customer.
  const limit = key === "structure_review" ? null : yours(c.limitations[0] ?? "");
  return {
    ...base,
    say: `${SCRIPTS[key]?.axon ?? stop(yours(c.description))}${limit ? ` Worth knowing: ${stop(limit)}` : ""}`,
  };
}

/** Everything the helper can say on this company's page. */
export function factsFor(about: About): Record<string, Fact> {
  const script = SCRIPTS[about.capabilityKey];
  const capability = CAPABILITIES.find((c) => c.key === about.capabilityKey);
  if (!script || !capability) throw new Error(`Nothing to say about ${about.capabilityKey}`);
  const test = PUBLISHED[script.proof];
  const { demo, plan } = about;
  return {
    ...GENERAL,
    for_us: {
      ask: "What could it do for us?",
      say: `Your public work mentions ${script.spoken}. ${script.axon}${demo ? " The example on this page shows it." : ""}`,
      from: null,
      next: ["demo", "savings", "pilot"],
    },
    why_us: {
      ask: "Why did you contact us?",
      say: `${demo?.reason ?? `Your public work mentions ${script.spoken}.`} Axon does work like that, so it might help your team.`,
      from: null,
      next: ["our_info", "for_us"],
    },
    demo: demo
      ? {
          ask: "Can we see an example?",
          say: `There's an example on this page, called “${demo.title}”. ${demo.shows} Open it to see each step Axon took.`,
          from: { label: "Open the example", url: demo.url },
          next: ["check", "start"],
        }
      : {
          ask: "Can we see an example?",
          say: "Mirror shares real examples of Axon at work on its site, and you can open each one to see every step.",
          from: page("use-case-examples", "Mirror's examples"),
          next: ["check", "start"],
        },
    pilot: {
      ask: "What would a pilot look like?",
      say: `One task, tested with your scientist. We'd suggest this one: ${inSentence(yours(capability.pilot.task))}. Your scientist writes ${MIN_QUESTIONS} to ${MAX_QUESTIONS} questions with answers they know, you agree how many must be right, and then Axon tries.`,
      from: null,
      next: ["needs", "time", "accuracy"],
    },
    savings: {
      ask: "How much time would it save?",
      say: about.ownNumbers
        ? "Nobody has measured it yet. The numbers in the video are worked out from what was entered for your team. A pilot would show the real ones."
        : "Nobody has measured it for your team yet. The numbers in the video are an example, and a pilot would show yours.",
      from: null,
      next: ["pilot", "price"],
    },
    proof: {
      ask: "Has it been tested?",
      say: `Mirror tested it itself. ${PROOF_LINES[script.proof] ?? `It wrote: “${test.quote}”.`} Worth knowing: ${stop(test.caveat)}`,
      from: { label: `${test.title}, ${test.date.slice(0, 4)}`, url: test.url },
      next: ["accuracy", "demo", "customers"],
    },
    status: {
      ask: "Where are we now?",
      say: plan
        ? `${LEVELS[plan.step]}${plan.daysLeft === null ? "" : plan.daysLeft > 0 ? ` You have ${days(plan.daysLeft)} left.` : " The free days are over."}`
        : "You haven't started yet. The first step, Explore, is free for one to two weeks.",
      from: PLANS,
      next: ["steps", "after", "start"],
    },
    ...Object.fromEntries(CAPABILITIES.map((c) => [`can_${c.key}`, ability(c.key)])),
  };
}

/** The first buttons on the page. */
export const openers = (about: About): string[] =>
  about.plan ? ["status", "after", "needs", "security"] : ["for_us", "free", "security", "needs"];

/** What those buttons say. Pressing one asks exactly that, so the page never needs the matcher itself. */
export const asButtons = (keys: string[], about: About): string[] => {
  const facts = factsFor(about);
  return keys.flatMap((key) => facts[key]?.ask ?? []);
};

export interface Reply {
  /** The facts said, best first. Empty when nothing here answers it. */
  keys: string[];
  say: { text: string; from: Fact["from"] }[];
  /** True when a person has to answer it. */
  pass: boolean;
  /** Questions to offer next. */
  next: string[];
}

/** Names of rules and standards that Mirror's public pages don't mention. */
const RULES: [RegExp, string][] = [
  [/\bgdpr\b/i, "GDPR"],
  [/\bhipaa\b|\bhippa\b/i, "HIPAA"],
  [/\bg[xlmc]p\b/i, "GxP"],
  [/\b(?:21 ?cfr|part ?11)\b/i, "21 CFR Part 11"],
  [/\bfed ?ramp\b/i, "FedRAMP"],
  [/\bhitrust\b/i, "HITRUST"],
];
/** Programs people ask about that Mirror's tool list doesn't name. */
const UNLISTED: [RegExp, string][] = [
  ...TOOLS.filter((t) => !t.axon && !["gold", "glide", "desmond"].includes(t.key)).map(
    (t): [RegExp, string] => [new RegExp(t.re.source, "i"), t.label],
  ),
  [
    /\bschr(?:ö|oe|o)dinger\b|\bmaestro\b|\bglide\b|\bdesmond\b|\blive ?design\b/i,
    "Schrödinger's software",
  ],
  [/\bmoe\b/i, "MOE"],
  [/\bbenchling\b/i, "Benchling"],
  [/\bdotmatics\b/i, "Dotmatics"],
  [/\bopen ?eye\b/i, "OpenEye"],
  [/\bpymol\b/i, "PyMOL"],
  [/\bchimera ?x?\b/i, "ChimeraX"],
  [/\bspotfire\b/i, "Spotfire"],
];
const LISTED: [RegExp, string][] = [...new Set(CAPABILITIES.flatMap((c) => c.integrations))]
  .filter((name) => !/parsing|sandbox/i.test(name))
  .map((name): [RegExp, string] => {
    const plain = name
      .replace(/[-\s]+/g, "[- ]?")
      .replace(/^AutoDock\[- \]\?Vina$/, "(?:auto[- ]?dock )?vina");
    return [new RegExp(`\\b${plain.replace(/\[- \]\?2$/, "(?:[- ]?2)?")}\\b`, "i"), name];
  });
const named = (list: [RegExp, string][], text: string) =>
  list.filter(([re]) => re.test(text)).map(([, name]) => name);

function aboutTools(text: string): Reply | null {
  const missing = named(UNLISTED, text);
  if (missing.length)
    return {
      keys: ["named_tool"],
      say: [
        {
          text: `Mirror's tool list doesn't name ${listed(missing)}. It says new tools can be added on request, and company plans can connect to your own, so ${PASSED}`,
          from: LIST,
        },
      ],
      pass: true,
      next: ["toolbox", "tools"],
    };
  const has = named(LISTED, text);
  return has.length
    ? {
        keys: ["named_tool"],
        say: [
          {
            text: `Mirror lists ${listed(has)} among the tools that come with Axon.`,
            from: LIST,
          },
        ],
        pass: false,
        next: ["toolbox", "tools", "demo"],
      }
    : null;
}

function aboutRules(text: string): Reply | null {
  const rules = named(RULES, text);
  if (!rules.length) return null;
  return {
    keys: ["not_mentioned"],
    say: [
      {
        text: `Mirror's security page doesn't mention ${listed(rules)}. It does list SOC 2 Type II, ISO 27001 and ISO 42001. ${PASSED}`,
        from: SECURITY,
      },
    ],
    pass: true,
    next: ["security", "training"],
  };
}

const unsure = (close: string[]): Reply => ({
  keys: [],
  say: [{ text: NOT_SURE, from: null }],
  pass: true,
  next: close,
});

/** Turns chosen facts into what is said, whether the matcher or a model chose them. */
export function sayFacts(keys: string[], facts: Record<string, Fact>): Reply {
  const known = keys.flatMap((key) => (facts[key] ? [{ key, fact: facts[key] }] : []));
  if (!known.length) return unsure([]);
  return {
    keys: known.map((k) => k.key),
    say: known.map(({ fact }) => ({ text: fact.say, from: fact.from })),
    pass: known.some(({ fact }) => fact.pass),
    next: [...new Set(known.flatMap(({ fact }) => fact.next))]
      .filter((k) => !keys.includes(k))
      .slice(0, 3),
  };
}

/** "What can it do for Acme Bio?" is a question about "us". */
const asUs = (question: string, company: string) => {
  const names = [company, company.split(/[\s,]+/)[0] ?? ""].filter((n) => n.length > 2);
  return names.reduce(
    (q, n) => q.replace(new RegExp(`\\b${n.replace(/[^\w\s]/g, "\\$&")}\\b`, "gi"), "us"),
    question,
  );
};

/** How sure a guess must be before its answer is given. Below this, a person answers. */
const SURE = 0.6;
/** Things people say that aren't questions. They only count when they are the whole message. */
const CHAT = ["hello", "thanks", "yes", "decline"];
const ASKS =
  /\?$|^(?:(?:and|so|but|also|ok|okay|hi|hey|well|plus|then),? )*(?:what|who|when|where|why|how|which|if|whether|can|could|do|does|did|is|are|am|will|would|should|has|have|any|tell|explain|show|describe|name|give|i(?:'d| would) like|i (?:want|need))\b/i;

const several = (text: string) => /\S\s+\S|^\w{4,}\?$/.test(text.trim());
const HELLO =
  /^\W*(?:hi|hello|hey|good (?:morning|afternoon|evening))(?: there| all| team)?\b\W*(?=\w)/i;
/** "Before I pass this on I need to know if…" */
const RUN_UP =
  /^.*\b(?:know|wonder(?:ing)?|ask(?:ing)?|check(?:ing)?) (?=(?:if|whether|how|what|who|when|where|why)\b)/i;

/** The sentences that ask something, or every sentence when none does. */
function asked(message: string): string[] {
  const sentences = (message.match(/[^.?!;\n]+\??/g) ?? [])
    .map((s) => s.trim().replace(RUN_UP, ""))
    .filter(several);
  const questions = sentences.filter((s) => ASKS.test(s));
  return questions.length ? questions : sentences;
}

/** What a message is after: up to two answers, or nothing when it isn't clear. */
function listen(text: string): { found: Guess[]; close: string[] } {
  const message = text.replace(HELLO, "");
  const sentences = asked(message);
  const surest = (guesses: Guess[]) =>
    guesses.filter((g) => g.sure >= SURE).sort((a, b) => b.sure - a.sure);
  const whole = [message, ...sentences].map(guess);
  const parts = sentences
    .flatMap((s) => s.split(/[,+&]|\b(?:and|but|also|plus|then)\b/i))
    .map((s) => s.trim())
    .filter(several)
    .map((part) => ({ asks: ASKS.test(part), best: guess(part)[0] ?? { key: null, sure: 0 } }));
  const clear = parts
    .map((p) => p.best)
    .filter((g) => g.sure >= SURE && g.key && !CHAT.includes(g.key));
  const both = clear.filter((g, i) => clear.findIndex((h) => h.key === g.key) === i);
  const missed = parts.some((p) => p.asks && !clear.includes(p.best));
  const close = whole.flat().sort((a, b) => b.sure - a.sure);
  return {
    found:
      both.length > 1
        ? both.slice(0, 2)
        : both.length && missed && parts.filter((p) => p.asks).length > 1
          ? [...both, { key: null, sure: 1 }]
          : [...surest(whole.flatMap((g) => g.slice(0, 1))), ...surest(clear)].slice(0, 1),
    close: [
      ...new Set(close.flatMap((g) => (g.key && !CHAT.includes(g.key) ? [g.key] : []))),
    ].slice(0, 3),
  };
}

/** Answers a question from the facts, or hands it on. */
export function answer(question: string, about: About): Reply {
  const special = aboutRules(question) ?? aboutTools(question);
  if (special) return special;
  const { found, close } = listen(asUs(question, about.company));
  const keys = found.flatMap((g) => (g.key ? [g.key] : []));
  if (!keys.length) return unsure(close);
  const reply = sayFacts(keys, factsFor(about));
  return keys.length === found.length
    ? reply
    : { ...reply, say: [...reply.say, { text: OTHER_PART, from: null }], pass: true };
}
