import { TOOLS, type ToolTerm, WORKFLOWS } from "./taxonomy";

/**
 * Open jobs show what a team is working on now, and sometimes which software it uses.
 * Only the job title decides whether a post counts, so anyone can check a match by reading it.
 */
export type JobKind = "core" | "related";
export type Reader = "greenhouse" | "ashby" | "lever" | "workable" | "workday" | "sitemap" | "page";
/** Why an organization's jobs can't be read. It never means "not hiring". */
export type Unread = "no_list" | "no_page" | "refused";

export interface JobBoard {
  /** Organization domains, or an OpenAlex id for one without a domain. */
  orgs: string[];
  careers: string | null;
  reader?: Reader;
  /** The organization's name at the job board service. */
  board?: string;
  /** Where the jobs are, when that isn't the careers page: a Workday site, or another service a page links to. */
  host?: string;
  /** Workday only. */
  sites?: string[];
  /** List files a site publishes for search engines, and the path its job pages share. */
  maps?: string[];
  path?: string;
  /** Search pages to read as well, for a site whose list stops early. */
  search?: string[];
  why?: Unread;
}

export interface JobPost {
  title: string;
  url: string;
  location: string | null;
  department: string | null;
  /** ISO date. Null when the post doesn't give one. */
  postedOn: string | null;
  text: string;
}
export interface MatchedJob extends Omit<JobPost, "text"> {
  kind: JobKind;
  role: string;
  /** An internship, student or postdoc post: it shows the work, but says less about a growing team. */
  shortTerm: boolean;
  workflows: string[];
  tools: string[];
  /** One sentence of the post, word for word. */
  quote: string | null;
}

export const UNREAD: Record<Unread, string> = {
  no_list: "It has a careers page, but its jobs can't be read automatically.",
  no_page: "No careers page was found.",
  refused: "Its site doesn't allow automatic readers.",
};

interface Role {
  key: string;
  label: string;
  kind: JobKind;
  re: RegExp;
}

/** Core roles do the modelling work Axon is built for. Related roles work beside them. First match wins. */
export const ROLES: Role[] = [
  {
    key: "computational_chemistry",
    label: "Computational chemistry",
    kind: "core",
    re: /\bcomputational[ ,/&-]+(?:(?:and|or|biology|organic|physical|quantum|theoretical|structural)[ ,/&-]+){0,3}(?:chem|drug|medicinal|molec)|\bcomp[ -]?chem\b|\bcomputer[ -](?:aided|assisted|directed)[ -](?:drug|molec|ligand)|\bCADD\b|\bSBDD\b|\b(?:structure|ligand)[ -]based (?:drug|ligand|design)|(?<!\bmedicinal )\bdrug design\b|(?<!\bsynthetic )\bmolecul(?:e|ar) design|\btheoretical chem/i,
  },
  {
    key: "molecular_simulation",
    label: "Molecular simulation",
    kind: "core",
    re: /\b(?:bio)?molecular (?:dynamics|simulation|modell?ing)|\b(?:protein|structure) simulation|(?<!\bsales )\bforce[ -]?fields?\b|\bcoarse[ -]grained\b|\bcomputational biophys|\bfree[ -]energy (?:perturb|calc|method|simul)|\bmolecular docking\b|\bvirtual screening\b/i,
  },
  {
    key: "cheminformatics",
    label: "Cheminformatics",
    kind: "core",
    re: /\bchemo?[ -]?informati|\bchemical informati/i,
  },
  {
    key: "protein_design",
    label: "Protein design and structure prediction",
    kind: "core",
    re: /\b(?:protein|peptide|binder|enzyme) design\b|\bstructure prediction\b|\bde novo (?:\w+ )?design\b|\bcomputational (?:structural|protein|antibod|biologics|peptide|enzyme)|\bbiologics computational\b|\bdevelopability model|^(?=.*\b(?:computational|AI|ML|machine[ -]learning|in[ -]silico|modell?ing)\b)(?!.*\bprocess\b).*\b(?:protein|antibody|biologics|peptide|enzyme)\b.*\b(?:design|engineering)\b/i,
  },
  {
    key: "quantum_chemistry",
    label: "Quantum chemistry",
    kind: "core",
    re: /\bquantum chem/i,
  },
  {
    key: "generative_chemistry",
    label: "Generative chemistry",
    kind: "core",
    re: /\bgenerative (?:chem|molec|drug|protein)/i,
  },
  {
    key: "in_silico",
    label: "In silico discovery",
    kind: "core",
    re: /\bin[ -]silico\b(?! (?:clinical|trial))/i,
  },
  {
    key: "computational_biology",
    label: "Computational biology",
    kind: "related",
    re: /\bcomputational (?:\w+ (?:and|&) )?biolog|\bcomputational target discovery\b|\bcomputational (?:and|&) experimental\b.*\bdiscovery\b/i,
  },
  {
    key: "medicinal_chemistry",
    label: "Medicinal chemistry",
    kind: "related",
    re: /\bmedicinal (?:\w+ )?chem|\bmed[ -]chem\b|\bmedicinal drug design\b|\bdiscovery chemist/i,
  },
  {
    key: "structural_biology",
    label: "Structural biology",
    kind: "related",
    re: /\bstructural bio|\bcryo[ -]?EM\b|\bcrystallograph|\bprotein crystal/i,
  },
  {
    key: "protein_engineering",
    label: "Protein and antibody engineering",
    kind: "related",
    re: /^(?!.*\bprocess\b).*\b(?:protein|antibody|biologics|enzyme)\b.*\b(?:design|engineering)\b/i,
  },
  {
    key: "dmpk",
    label: "Drug metabolism and ADMET",
    kind: "related",
    re: /\bDMPK\b|\bADMET?\b|\bdrug metabolism\b/i,
  },
];

const LEARNING =
  /\b(?:machine[ -]learning|deep[ -]learning|artificial intelligence|AI|ML|foundation models?)\b/i;
/** AI is everywhere now, so the title must also name the material of drug discovery. */
const DISCOVERY =
  /\b(?:drugs?|molecul\w*|compounds?|proteins?|peptides?|antibod\w*|biologics|chemi(?:stry|sts?|cal(?! engineering))|(?<!materials? )discovery|structur(?:es?|al)|toxic\w*|preclinical|DMTA)\b/i;
const ELSEWHERE =
  /\b(?:commerci\w*|clinical|market\w*|manufactur\w*|sales|supply|financ\w*|legal|regulat\w*|safety|vigilance|quality|imaging|patholog\w*|radiolog\w*|health\w*|patient\w*|medical|customer\w*|procurement|talent|recruit\w*|people|HR|privacy|security|audit\w*|insights?|communicat\w*|omics|genom\w*|process|operations|strateg\w*|business|search (?:and|&) evaluation|education|training|dev ?ops|cloud)\b/i;
const MACHINE_LEARNING: Role = {
  key: "machine_learning",
  label: "AI and machine learning research",
  kind: "related",
  re: LEARNING,
};

/** Legal posts name the science without doing it. */
const LEGAL = /\b(?:patent|counsel|attorney|paralegal)\b/i;

/** A standing invitation is not an open job. */
const NOT_A_JOB =
  /\btalent (?:community|pool|network|pipeline)\b|\b(?:speculative|spontaneous|unsolicited|open|general) applications?\b|\binitiativbewerbung|\bcandidature spontan|\bfuture (?:opportunit|openings?|consideration)|\bexpressions? of interest\b/i;

const SHORT_TERM =
  /\bintern(?:s|ships?)?\b|\bco-?op\b|\btrainees?\b|\bapprentice\w*|\bwerkstudent\w*|\bstagiaire\b|^stage\b|\bpost[ -]?doc\w*|\bdoctorand\w*|\bstudentships?\b|\bthesis\b|\b(?:working|summer|ph\.? ?d\.?|doctoral|graduate|master'?s?) (?:students?|candidates?|positions?|projects?|fellows?)\b/i;

/** Titles come from pages and from web addresses, so dashes and spaces are treated alike. */
const plain = (s: string) =>
  s
    .slice(0, 300)
    .replace(/[‐-―_]/g, "-")
    .replace(/\s+/g, " ")
    .trim();

export const isOpening = (title: string) => !NOT_A_JOB.test(plain(title));

export function roleOf(title: string): Role | null {
  const t = plain(title);
  if (NOT_A_JOB.test(t) || LEGAL.test(t)) return null;
  const named = ROLES.find((r) => r.re.test(t));
  if (named) return named;
  return LEARNING.test(t) && DISCOVERY.test(t) && !ELSEWHERE.test(t) ? MACHINE_LEARNING : null;
}

/** Software a job post can name. `axon` keeps its meaning from the taxonomy: named on Mirror Physics' own site. */
export const JOB_TOOLS: ToolTerm[] = [
  ...TOOLS.filter((t) => t.key !== "boltz"),
  // Mirror Physics lists Boltz-2 and BoltzGen. Posts mostly just say Boltz.
  { key: "boltz", label: "Boltz", axon: true, re: /\bBoltz(?:Gen|-?[12]x?)?\b/i },
  { key: "open_babel", label: "Open Babel", axon: true, re: /\bOpen ?Babel\b/i },
  { key: "cdd_vault", label: "CDD Vault", axon: true, re: /\bCDD Vault\b/i },
  {
    key: "schrodinger",
    label: "Schrödinger",
    axon: false,
    re: /\bSchr(?:ö|oe|o)dinger\b(?!(?:['’]s)? (?:equation|bridge))/i,
  },
  { key: "moe", label: "MOE", axon: false, re: /\bMOE\b(?! (?:Tier|AcRF|grant|fund))/ },
  { key: "openeye", label: "OpenEye", axon: false, re: /\bOpenEye\b/i },
  { key: "pymol", label: "PyMOL", axon: false, re: /\bPyMOL\b/i },
  { key: "pipeline_pilot", label: "Pipeline Pilot", axon: false, re: /\bPipeline Pilot\b/i },
  { key: "rfdiffusion", label: "RFdiffusion", axon: false, re: /\bRF ?diffusion\w*/i },
  { key: "proteinmpnn", label: "ProteinMPNN", axon: false, re: /\bProtein ?MPNN\b/i },
  { key: "openfold", label: "OpenFold", axon: false, re: /\bOpenFold\d?\b/i },
];

const MAX_TEXT = 20_000;
const MAX_QUOTE = 240;
/** A post may name a recruiter. Contact details are never kept. */
const CONTACT = /@|\bcontact\b|\+?\d[\d\s().-]{8,}\d/i;
/** Sentences about the employer rather than the work. */
const ABOUT_US =
  /\b(?:(?:founded|launched|established) (?:in|by|to)|since then|headquartered|mission|Nobel\S*|pioneer\w*|(?<!cell )culture|our (?:values|benefits)|benefits (?:package|include)|equal opportunity|people (?:that|who))\b/i;
const NEXT_SENTENCE = /(?<=[.!?;])(?<!\b(?:e\.g|i\.e|incl|vs|approx)\.)\s+(?=[A-Z0-9(])/;

/** The sentences about the work itself. A tool named only in the company's introduction isn't one the job uses. */
const workIn = (text: string): string[] =>
  text
    .split("\n")
    .flatMap((line) => line.split(NEXT_SENTENCE))
    .map((s) => s.replace(/^[\s•·*–-]+/, "").trim())
    .filter((s) => !ABOUT_US.test(s));

/** The sentence naming the most methods and tools, so a reader sees why the post matters. */
function quoteFrom(sentences: string[], terms: readonly { re: RegExp }[]): string | null {
  let best: { sentence: string; hits: number } | null = null;
  for (const sentence of sentences) {
    if (sentence.length < 25 || CONTACT.test(sentence)) continue;
    const hits = terms.filter((t) => t.re.test(sentence)).length;
    if (hits > (best?.hits ?? 0)) best = { sentence, hits };
  }
  if (!best) return null;
  const { sentence } = best;
  if (sentence.length <= MAX_QUOTE) return sentence;
  const first = Math.min(
    ...terms.map((t) => sentence.search(t.re)).filter((position) => position >= 0),
  );
  const from = first < MAX_QUOTE - 60 ? 0 : sentence.indexOf(" ", first - 80) + 1;
  const cut = sentence.slice(from, from + MAX_QUOTE);
  const end = from + MAX_QUOTE < sentence.length ? cut.lastIndexOf(" ") : cut.length;
  return `${from > 0 ? "…" : ""}${cut.slice(0, end)}${from + end < sentence.length ? "…" : ""}`;
}

/** Null when the title names no role we track. A vendor naming its own product isn't naming a tool it chose. */
export function classify(post: JobPost, orgs: readonly string[] = []): MatchedJob | null {
  const role = roleOf(post.title);
  if (!role) return null;
  const sentences = workIn(post.text.slice(0, MAX_TEXT));
  const text = sentences.join("\n");
  const workflows = WORKFLOWS.filter((t) => t.re.test(text));
  const tools = JOB_TOOLS.filter((t) => t.re.test(text) && !orgs.includes(`${t.key}.com`));
  return {
    title: post.title.replace(/\s+/g, " ").trim().slice(0, 200),
    url: post.url,
    location: post.location,
    department: post.department,
    postedOn: post.postedOn,
    kind: role.kind,
    role: role.label,
    shortTerm: SHORT_TERM.test(plain(post.title)),
    workflows: workflows.map((t) => t.key),
    tools: tools.map((t) => t.key),
    quote: quoteFrom(sentences, [...workflows, ...tools]),
  };
}

/** Core roles first, then the newest. A post without a date comes last. */
export const byRelevance = (
  a: Pick<MatchedJob, "kind" | "postedOn" | "title">,
  b: Pick<MatchedJob, "kind" | "postedOn" | "title">,
) =>
  Number(b.kind === "core") - Number(a.kind === "core") ||
  (b.postedOn ?? "").localeCompare(a.postedOn ?? "") ||
  a.title.localeCompare(b.title);

export const boardFor = (
  boards: readonly JobBoard[],
  org: { domain: string | null; openalexId: string | null },
): JobBoard | null =>
  boards.find(
    (b) =>
      (org.domain !== null && b.orgs.includes(org.domain)) ||
      (org.openalexId !== null && b.orgs.includes(org.openalexId)),
  ) ?? null;

/** What a job board says about hiring. A board that couldn't be read is "unknown", never "none". */
export type Hiring = "core" | "related" | "none" | "unknown";
export const HIRING: Record<Hiring, string> = {
  core: "Computational chemistry jobs open",
  related: "Related science jobs only",
  none: "None of these listed",
  unknown: "Can't tell",
};

interface BoardCount {
  status: "read" | "unread" | "failed";
  why: string | null;
  open: number | null;
  partial: boolean;
  core: number;
  related: number;
}

export const hiringOf = (b?: Pick<BoardCount, "status" | "core" | "related">): Hiring =>
  b?.status !== "read" ? "unknown" : b.core ? "core" : b.related ? "related" : "none";

/** One organization's result in a sentence. */
export function hiringNote(b?: BoardCount): string {
  if (!b) return "Its job board hasn't been read yet.";
  if (b.status !== "read")
    return `${UNREAD[b.why as Unread] ?? "Its job board couldn't be read."} So we can't tell if it's hiring.`;
  const found = [
    [b.core, "computational chemistry"],
    [b.related, "related science"],
  ]
    .filter(([n]) => n)
    .map(([n, what]) => `${n} ${what} ${n === 1 ? "job" : "jobs"}`)
    .join(" and ");
  const total = b.open?.toLocaleString("en-US");
  if (found) return `${found} open${total ? `, out of ${total} in all` : ""}.`;
  if (b.open === 0) return "Its job board lists no open jobs.";
  return b.partial || !total
    ? "None found on its careers page, which may not list every job."
    : `It lists ${total} open ${b.open === 1 ? "job" : "jobs"}. We found none in computational chemistry or related science.`;
}

const TWO_WEEKS = 14 * 24 * 60 * 60 * 1000;
/** Posted, or first seen, in the two weeks before the board was read. */
export const isNew = (
  job: Pick<JobPost, "postedOn"> & { foundAt: number | null },
  readAt: number,
) => readAt - Math.max(job.foundAt ?? 0, Date.parse(job.postedOn ?? "") || 0) <= TWO_WEEKS;

/** How many teams name each program, most named first. Organizations that share a job board count once. */
export const namedTools = (posts: { orgs: string[]; tools: string[] }[]) =>
  JOB_TOOLS.map(({ key, label, axon }) => ({
    key,
    label,
    axon,
    teams: new Set(posts.filter((p) => p.tools.includes(key)).map((p) => p.orgs[0])).size,
  }))
    .filter((t) => t.teams)
    .sort(
      (a, b) =>
        b.teams - a.teams || Number(b.axon) - Number(a.axon) || a.label.localeCompare(b.label),
    );
