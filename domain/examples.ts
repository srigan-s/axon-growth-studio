import { CAPABILITIES } from "./capabilities";
import { sentenceAround } from "./extraction";
import { inSentence, MODALITIES, WORKFLOWS } from "./taxonomy";
import { workName } from "./teams";

/**
 * Axon sessions that Mirror Physics shares publicly, and the rules that pick the ones that fit what
 * an organization publishes. Each link was opened and read on this date. A session shows the request,
 * every step and the tools it ran. `shows` is our wording of what the session does, without its results.
 * Two sessions listed on the site are left out: one no longer opens, one covers another topic than its title.
 */
export const DEMOS_READ = "2026-12-30";

const SITE = "https://www.mirrorphysics.com";
const HOME = `${SITE}/`;
const EXAMPLES = `${SITE}/use-case-examples`;
const SHARE = "https://axon.mirrorphysics.com/share";

const modality = (key: string) => MODALITIES.find((m) => m.key === key)?.re ?? /(?!)/;

/**
 * `enough` is how many sources must name it when none also names the demo's work, because one could
 * be a passing mention. One is enough for GPCRs, which few papers name in passing.
 */
export const SUBJECTS = {
  gpcr: {
    name: "GPCRs",
    one: "a GPCR",
    enough: 1,
    re: /\bGPCRs?\b|\bG[- ]?protein[-– ]?coupled[- ]receptors?\b/i,
  },
  antibody: {
    name: "antibodies",
    one: "an antibody",
    enough: 2,
    re: modality("biologic"),
  },
  peptide: { name: "peptides", one: "a peptide", enough: 2, re: modality("peptide") },
  nucleic_acid: {
    name: "nucleic acid drugs",
    one: "a nucleic acid drug",
    enough: 2,
    re: modality("nucleic_acid"),
  },
  small_molecule: {
    name: "small molecules",
    one: "a small molecule",
    enough: 2,
    re: modality("small_molecule"),
  },
};
export type SubjectKey = keyof typeof SUBJECTS;

export interface Demo {
  key: string;
  subject: SubjectKey;
  title: string;
  shows: string;
  /** Capability keys from the catalog. */
  shown: string[];
  tools: string[];
  url: string;
  image: string;
  /** Where Mirror Physics lists it. */
  page: string;
}

export const DEMOS: Demo[] = [
  {
    key: "gpcr_rational_design",
    subject: "gpcr",
    title: "Build a selectivity landscape",
    shows: "Docks a known drug into a GPCR, then suggests changes based on how it binds.",
    shown: ["docking", "structure_review"],
    tools: ["GNINA", "PLIP", "mmpdb", "PDBFixer"],
    url: `${SHARE}/dbdb0b794d594aaea0b64bfd1389947676503e9107704bd98e94cff6a69efe85`,
    image: `${SITE}/demo-previews/gpcr-rational-design.jpg`,
    page: EXAMPLES,
  },
  {
    key: "tshr",
    subject: "gpcr",
    title: "Identify TSHR allosteric sites",
    shows: "Looks for hidden binding sites on a GPCR and tests them with several tools.",
    shown: ["structure_review"],
    tools: ["fpocket", "PharmacoNet", "GNINA", "Boltz-2"],
    url: `${SHARE}/cf2dba79f5184eb8b5f7617729ef07d3d4e902a1b5ed4708987919af9ce47912`,
    image: `${SITE}/demo-previews/tshr.jpg`,
    page: HOME,
  },
  {
    key: "glp1r",
    subject: "gpcr",
    title: "Atomistic structure of GLP-1R",
    shows: "Places a GPCR in a cell membrane with water around it, ready to simulate.",
    shown: ["molecular_dynamics"],
    tools: ["PDBFixer", "Packmol-Memgen", "OpenMM"],
    url: `${SHARE}/4d16bc591562429dbf748b90d9e8bd83ee85d032cfd84606a7ab9469443a37ae`,
    image: `${SITE}/demo-previews/glp1r.jpg`,
    page: HOME,
  },
  {
    key: "gpcr_patent_literature",
    subject: "gpcr",
    title: "Survey a competitive patent landscape",
    shows:
      "Finds the key patent for a GPCR drug and pulls out its compounds and their reported results.",
    shown: ["literature"],
    tools: ["Patent download", "DECIMER"],
    url: `${SHARE}/b1c5c71370e649bda34c17c1f99e191f563e2f3b7bbc4deaacdb140f292bd790`,
    image: `${SITE}/demo-previews/gpcr-patent-literature.jpg`,
    page: EXAMPLES,
  },
  {
    key: "antibody_nanobody_structure_prediction",
    subject: "antibody",
    title: "Predict a protein complex",
    shows:
      "Predicts how an antibody and its target fit together and lists the contacts between them.",
    shown: ["structure_prediction"],
    tools: ["Boltz-2", "PLIP"],
    url: `${SHARE}/d66bd91de24c4c8cb8be2cc0ad54a5869782751defcc49b39fca374da4cdf32f`,
    image: `${SITE}/demo-previews/antibody-nanobody-structure-prediction.jpg`,
    page: EXAMPLES,
  },
  {
    key: "antibody_nanobody_rational_design",
    subject: "antibody",
    title: "Engineer affinity-boosting mutations",
    shows:
      "Starts from a predicted antibody and target, and looks for changes that could make them bind more tightly.",
    shown: ["structure_prediction", "structure_review"],
    tools: ["Boltz-2", "PLIP"],
    url: `${SHARE}/892acb85be8f41398a108c4762de7627ae5f083eba0a4964a49238622279aa2a`,
    image: `${SITE}/demo-previews/antibody-nanobody-rational-design.jpg`,
    page: EXAMPLES,
  },
  {
    key: "antibody_nanobody_ht_molecular_design",
    subject: "antibody",
    title: "Run an in silico mutagenesis scan",
    shows: "Tries many single changes to an antibody on the computer and ranks them.",
    shown: ["structure_prediction"],
    tools: ["Boltz-2"],
    url: `${SHARE}/1ac02f018ddb45439fcb4162753fb3b56311ebe1ebf7484296c100820f53afb1`,
    image: `${SITE}/demo-previews/antibody-nanobody-ht-molecular-design.jpg`,
    page: EXAMPLES,
  },
  {
    key: "antibody_nanobody_patent_literature",
    subject: "antibody",
    title: "Mine compound data from a patent",
    shows: "Pulls structures and test results out of an antibody-drug conjugate patent.",
    shown: ["literature"],
    tools: ["Patent download", "DECIMER"],
    url: `${SHARE}/cc9861cef67b46f0a3acd862133600f6c14df34e563f4de8b0af6339d9e033b4`,
    image: `${SITE}/demo-previews/antibody-nanobody-patent-literature.jpg`,
    page: EXAMPLES,
  },
  {
    key: "macrocyclic_peptide_rational_design",
    subject: "peptide",
    title: "Refine a binder with structural insight",
    shows: "Predicts how a ring-shaped peptide binds its target and proposes new versions.",
    shown: ["structure_prediction"],
    tools: ["Boltz-2", "BoltzGen", "PLIP"],
    url: `${SHARE}/7a92d9b2a9f84c54af0137a7cf0f7aa22a458882859a4d58917f38bb217963bd`,
    image: `${SITE}/demo-previews/macrocyclic-peptide-rational-design.jpg`,
    page: EXAMPLES,
  },
  {
    key: "macrocyclic_peptide_patent_literature",
    subject: "peptide",
    title: "Summarize patent SAR",
    shows:
      "Finds the key patent for a peptide drug and pulls out its sequences and reported binding.",
    shown: ["literature"],
    tools: ["Patent download"],
    url: `${SHARE}/a73852a16e834c8fb7ad2ea0173d9b6177548818b76a412783820b2911c3f37c`,
    image: `${SITE}/demo-previews/macrocyclic-peptide-patent-literature.jpg`,
    page: EXAMPLES,
  },
  {
    key: "nucleic_acid_tx_ht_molecular_design",
    subject: "nucleic_acid",
    title: "Optimize binder variants",
    shows:
      "Predicts how an aptamer, a folded piece of RNA, binds its target and compares changed versions.",
    shown: ["structure_prediction"],
    tools: ["Boltz-2", "PLIP"],
    url: `${SHARE}/9ba6237c1754417da80a02668870fd36d4a62b7b0f88442eb48be7c276b49126`,
    image: `${SITE}/demo-previews/nucleic-acid-tx-ht-molecular-design.jpg`,
    page: EXAMPLES,
  },
  {
    key: "nucleic_acid_tx_biology_target_validation",
    subject: "nucleic_acid",
    title: "Identify therapeutic target sites",
    shows:
      "Predicts how known gene variants change splicing, to show where an antisense drug could act.",
    shown: [],
    tools: ["SpliceAI"],
    url: `${SHARE}/0ead0b40a5df4160b77368b8738eaba95c4251b0e583431690748529214548e4`,
    image: `${SITE}/demo-previews/nucleic-acid-tx-biology-target-validation.jpg`,
    page: EXAMPLES,
  },
  {
    key: "nucleic_acid_tx_analysis_visualization",
    subject: "nucleic_acid",
    title: "Visualize a mutation scan",
    shows: "Turns a file of aptamer scores into charts that show which changes help.",
    shown: [],
    tools: [],
    url: `${SHARE}/d55d4f2717394fdb8b94ee532194c0c3190abcee85934c8c9e842db4ff50b567`,
    image: `${SITE}/demo-previews/nucleic-acid-tx-analysis-visualization.jpg`,
    page: EXAMPLES,
  },
  {
    key: "small_molecule_rational_design",
    subject: "small_molecule",
    title: "Dock and analyze binding poses",
    shows: "Docks a known drug into its target and shows the contacts that hold it in place.",
    shown: ["docking", "structure_review"],
    tools: ["GNINA", "PLIP", "PDBFixer"],
    url: `${SHARE}/74a039a383bb4c55aa6e065c9081f645ed26982eb4ac48b0a125eb6aff7320c0`,
    image: `${SITE}/demo-previews/small-molecule-rational-design.jpg`,
    page: EXAMPLES,
  },
  {
    key: "small_molecule_structure_prediction",
    subject: "small_molecule",
    title: "Generate 3D conformers",
    shows: "Works out the 3D shapes a molecule can take and shows the best one.",
    shown: ["conformers"],
    tools: ["RDKit"],
    url: `${SHARE}/323452874b434dfa82f550a45f783f7d7861a31c3b41487ebc7d5e71c839e9f0`,
    image: `${SITE}/demo-previews/small-molecule-structure-prediction.jpg`,
    page: EXAMPLES,
  },
  {
    key: "small_molecule_ht_molecular_design",
    subject: "small_molecule",
    title: "Generate novel scaffolds",
    shows: "Designs new molecules for a cancer target and scores them by docking.",
    shown: ["generative_design", "orchestration"],
    tools: ["REINVENT", "GNINA"],
    url: `${SHARE}/ee135b1d4e964bd8a234136f1e120c48caaa254d372e4fd5b3de8651e5618a91`,
    image: `${SITE}/demo-previews/small-molecule-ht-molecular-design.jpg`,
    page: EXAMPLES,
  },
  {
    key: "small_molecule_admet_prediction",
    subject: "small_molecule",
    title: "Benchmark ADMET profiles",
    shows:
      "Predicts absorption, toxicity and similar properties for ten approved drugs and compares them.",
    shown: ["admet"],
    tools: ["ADMET-AI"],
    url: `${SHARE}/f5ecdead4d2446f295b6004f62e40ecdaa8eeeb27177477d863b337a4811d01c`,
    image: `${SITE}/demo-previews/small-molecule-admet-prediction.jpg`,
    page: EXAMPLES,
  },
  {
    key: "small_molecule_patent_literature",
    subject: "small_molecule",
    title: "Extract structures and activities from a patent",
    shows: "Downloads a patent and turns its drawn molecules and test results into data.",
    shown: ["literature"],
    tools: ["Patent download", "DECIMER", "RDKit"],
    url: `${SHARE}/73fc8ae2684446ce9711b5c46d168e3ce24c0b5ab39f4827b2893f7958114822`,
    image: `${SITE}/demo-previews/small-molecule-patent-literature.jpg`,
    page: EXAMPLES,
  },
  {
    key: "small_molecule_analysis_visualization",
    subject: "small_molecule",
    title: "Triage virtual screen results",
    shows: "Turns a file of virtual screening results into charts and flags the best molecules.",
    shown: ["virtual_screening"],
    tools: [],
    url: `${SHARE}/8419a279e1a34cca820963d4e7c8b5ba376bce4be6dc402796d7f016a679e092`,
    image: `${SITE}/demo-previews/small-molecule-analysis-visualization.jpg`,
    page: EXAMPLES,
  },
  {
    key: "redox",
    subject: "small_molecule",
    title: "Compare reduction potentials",
    shows: "Uses quantum chemistry to compare how easily related molecules take up an electron.",
    shown: ["quantum_chemistry"],
    tools: ["Rowan"],
    url: `${SHARE}/3c8e4c442bc74b5592323f98cd0ebc5a8a7fbc157859463982e19cd57ebb9c74`,
    image: `${SITE}/redoxPotential.png`,
    page: HOME,
  },
];

export const DEMO_LINKS: ReadonlySet<string> = new Set(DEMOS.map((d) => d.url));
export const demoOf = (key: string) => DEMOS.find((d) => d.key === key);

export interface PublicSource {
  title: string;
  url: string;
  date: string | null;
  /** False for a grant, a web page or a data set. */
  paper: boolean;
  content: string;
}
/** Zenodo, figshare, Mendeley Data, Dataverse, Dryad, Recherche Data Gouv and the PDB. */
const DEPOSIT = /doi\.org\/10\.(?:5281|6084|17632|7910|5061|57745|2210)\//i;
/** OpenAlex lists data sets and software as publications too, but calling one a paper would be wrong. */
export const isPaper = (s: { sourceType: string; url: string }) =>
  s.sourceType === "publication" && !DEPOSIT.test(s.url);

/** A source and the sentences where it names a subject or a kind of work. */
export type Reading = Omit<PublicSource, "content"> & { marks: { key: string; quote: string }[] };

const TERMS: { key: string; re: RegExp }[] = [
  ...Object.entries(SUBJECTS).map(([key, { re }]) => ({ key, re })),
  ...WORKFLOWS,
];
/** Finds the words that count, to point them out in a quote. */
export const termOf = (key: string) => TERMS.find((t) => t.key === key)?.re;

const DESIGN =
  /\bcomputational|\bin[- ]silico\b|\bdock(?:ed|ing)\b|\bstructure prediction|\bcrystal structure|\bmachine learning|\bdeep learning|\bdevelopability/i;
/**
 * Whether a paper is about designing drugs, and not about treating people. One that only names a kind
 * of drug, or reviews the literature on it, is usually clinical. GPCRs always count.
 */
export function onDesign({ title, content }: Pick<PublicSource, "title" | "content">) {
  const text = `${title}. ${content}`;
  return [
    SUBJECTS.gpcr.re,
    DESIGN,
    ...WORKFLOWS.filter((w) => w.key !== "literature_mining").map((w) => w.re),
  ].some((re) => re.test(text));
}

/** Anything with fewer words is a heading or a menu item, which says little about their work. */
const WORDS = 5;
const sentencesOn = (re: RegExp, text: string) =>
  [...text.matchAll(new RegExp(re, "gi"))].map((m) => sentenceAround(text, m.index, m[0].length));

export function readSource({ content, ...source }: PublicSource): Reading {
  return {
    ...source,
    marks: TERMS.flatMap(({ key, re }) => {
      const quote =
        sentencesOn(re, content).find((s) => s.split(/\s+/).length >= WORDS) ??
        sentencesOn(re, source.title)[0];
      return quote ? [{ key, quote }] : [];
    }),
  };
}

/** One source names both the subject and the work, two sources name one each, only the subject, only the work. */
const FITS = ["agent", "both", "apart", "subject", "work"] as const;
export type Fit = (typeof FITS)[number];

export interface Proof {
  title: string;
  url: string;
  date: string | null;
  quote: string;
  /** The subject or the work it names. */
  names: string;
  /** The exact words that show it. Without them, the first that match `names`. */
  words?: string;
}
export interface DemoMatch {
  key: string;
  fit: Fit;
  /** Sources that name the subject, or the work when none names the subject. */
  count: number;
  /** Sources that name the work: some of those above for "both", others for "apart". */
  working: number;
  /** Every source counted is a paper. */
  papers: boolean;
  /** The work they name, as a workflow key. */
  work: string | null;
  /** What those papers are about, when an agent read them. */
  about?: string;
  proof: Proof;
  /** The source that names the work, when it isn't the one above. */
  also: Proof | null;
}

const workflowsOf = (capabilityKey: string) =>
  CAPABILITIES.find((c) => c.key === capabilityKey)?.workflowKeys ?? [];
const shownIn = (m: DemoMatch) => demoOf(m.key)?.shown ?? [];

/** The demo to show for a tool when nothing says which kind of drug they work on. */
const general = (capabilityKey: string) => {
  const showing = DEMOS.filter((d) => d.shown.includes(capabilityKey));
  return showing.find((d) => d.subject === "small_molecule") ?? showing[0];
};

const quoteOf = (r: Reading, key: string) => r.marks.find((m) => m.key === key)?.quote;
/** The sources that name it. A banner repeats on every page of a website, so the same words count once. */
const naming = (sources: Reading[], key: string) => {
  const seen = new Set<string>();
  return sources.filter((r) => {
    const quote = quoteOf(r, key);
    return quote && !seen.has(quote) && seen.add(quote);
  });
};
const allPapers = (of: Reading[]) => of.every((r) => r.paper);
/**
 * The newest source with the word in its title, because in the text it can be a passing mention. One
 * with a sentence to quote comes before one with only the title.
 */
const proof = (of: [Reading, ...Reading[]], key: string): Proof => {
  const about = of.filter((r) => termOf(key)?.test(r.title));
  const best =
    about.find((r) => !r.title.includes(quoteOf(r, key) ?? r.title)) ?? about[0] ?? of[0];
  const { title, url, date } = best;
  return { title, url, date, quote: quoteOf(best, key) ?? title, names: key };
};
const found = (of: Reading[]): of is [Reading, ...Reading[]] => of.length > 0;
/** The kind of work that most of these sources name. */
const most = (work: string[], sources: Reading[]) =>
  work
    .map((key) => ({ key, of: naming(sources, key) }))
    .reduce((a, b) => (b.of.length > a.of.length ? b : a), { key: "", of: [] as Reading[] });

/** Where the words that made the match are, to point them out. */
export function spot({ names, words }: Pick<Proof, "names" | "words">, text: string) {
  const at = words ? text.indexOf(words) : -1;
  if (words) return at < 0 ? null : { at, length: words.length };
  const hit = termOf(names)?.exec(text);
  return hit ? { at: hit.index, length: hit[0].length } : null;
}

const onGpcr = (m: DemoMatch) => m.fit !== "work" && demoOf(m.key)?.subject === "gpcr";
/** A shared kind of target says more than a shared kind of drug. General examples come last. */
const level = (m: DemoMatch) => (onGpcr(m) ? 0 : m.fit === "work" ? 2 : 1);

/** Every demo that fits, closest first: GPCRs, then what most of their sources name. */
export function matchDemos(readings: Reading[]): DemoMatch[] {
  const seen = new Set<string>();
  // A preprint, its journal version and its data can share a title. The newest one counts, data last.
  const sources = [...readings]
    .sort(
      (a, b) =>
        Number(DEPOSIT.test(a.url)) - Number(DEPOSIT.test(b.url)) ||
        (b.date ?? "").localeCompare(a.date ?? "") ||
        a.url.localeCompare(b.url),
    )
    .filter((r) => {
      const title = r.title.toLowerCase().replace(/[^a-z0-9]+/g, "") || r.url;
      return !seen.has(title) && seen.add(title);
    });

  return DEMOS.flatMap(({ key, subject, shown }): DemoMatch[] => {
    const about = naming(sources, subject);
    const work = shown.flatMap(workflowsOf);
    const both = most(work, about);
    if (found(both.of))
      return [
        {
          key,
          fit: "both",
          count: about.length,
          working: both.of.length,
          papers: allPapers(about),
          work: both.key,
          proof: proof(both.of, subject),
          also: null,
        },
      ];
    const done = most(work, sources);
    // Small molecules alone say nothing about which demo to show.
    if (
      found(about) &&
      about.length >= SUBJECTS[subject].enough &&
      (found(done.of) || subject !== "small_molecule")
    )
      return [
        {
          key,
          fit: found(done.of) ? "apart" : "subject",
          count: about.length,
          working: done.of.length,
          papers: allPapers([...about, ...done.of]),
          work: done.key || null,
          proof: proof(about, subject),
          also: found(done.of) ? proof(done.of, done.key) : null,
        },
      ];
    const only = most(shown.filter((c) => general(c)?.key === key).flatMap(workflowsOf), sources);
    return found(only.of)
      ? [
          {
            key,
            fit: "work",
            count: only.of.length,
            working: only.of.length,
            papers: allPapers(only.of),
            work: only.key,
            proof: proof(only.of, only.key),
            also: null,
          },
        ]
      : [];
  }).sort(
    (a, b) =>
      level(a) - level(b) ||
      b.count - a.count ||
      FITS.indexOf(a.fit) - FITS.indexOf(b.fit) ||
      b.working - a.working,
  );
}

/**
 * The best few, with one for each subject before a second for any of them. A general example is left
 * out when a closer demo already shows that tool.
 */
export function suggest(matches: DemoMatch[], limit = 4): DemoMatch[] {
  const closer = new Set(matches.filter((m) => m.fit !== "work").flatMap(shownIn));
  const pool = matches.filter((m) => m.fit !== "work" || shownIn(m).some((c) => !closer.has(c)));
  const seen = new Set<SubjectKey | undefined>();
  const first = pool.filter((m) => {
    const subject = demoOf(m.key)?.subject;
    return !seen.has(subject) && seen.add(subject);
  });
  const chosen = new Set([...new Set([...first, ...pool])].slice(0, limit));
  return pool.filter((m) => chosen.has(m));
}

/** The demo to show for one tool. `match` is null when it is a general example. */
export function demoFor(capabilityKey: string, matches: DemoMatch[]) {
  const match = matches.find((m) => m.fit !== "work" && shownIn(m).includes(capabilityKey));
  const demo = match ? demoOf(match.key) : general(capabilityKey);
  return demo ? { demo, match: match ?? null } : null;
}

/** On a kind of target or drug that says more than which tool is shown. Words alone are only enough for a GPCR. */
const onTheirs = (m: DemoMatch) =>
  onGpcr(m) || (m.fit === "agent" && demoOf(m.key)?.subject !== "small_molecule");

/** The demo for a message about one tool. It shows that tool, unless only another one is on their kind of target or drug. */
export function demoToSend(capabilityKey: string, matches: DemoMatch[]) {
  const shown = demoFor(capabilityKey, matches);
  const match =
    shown?.match ??
    matches.find(onTheirs) ??
    (shown ? null : matches.find((m) => m.fit !== "work"));
  const demo = match && demoOf(match.key);
  return demo ? { demo, match } : shown;
}

export function demoLine(capabilityKey: string, matches: DemoMatch[]): string | null {
  const sent = demoToSend(capabilityKey, matches);
  if (!sent) return null;
  const { demo, match } = sent;
  const work = demo.shown.includes(capabilityKey) ? "doing work like this" : "at work";
  const on = match ? ` on ${SUBJECTS[demo.subject].one}` : "";
  return `There is also a public example of Axon ${work}${on}: ${demo.url}`;
}

/** That line in a message written earlier, which may be about another demo. */
export const demoLineIn = (body: string) =>
  body.match(/^There is also a public example of Axon .+$/m)?.[0] ?? null;

/** Why this demo was picked. `whose` is "your" when the organization itself is reading. */
export function why(m: DemoMatch, whose = "their"): string {
  const some = (n: number, of: string) => (n === 1 ? `One of ${of} ` : `${n} of ${of} `);
  const mention = (n: number) => (n === 1 ? "mentions" : "mention");
  const counted = some(m.count, `${whose} ${m.papers ? "papers" : "public sources"}`);
  if (m.about) return `${counted}${m.count === 1 ? "is" : "are"} about ${m.about}.`;
  const who = counted + mention(m.count);
  const subject = SUBJECTS[demoOf(m.key)?.subject ?? "small_molecule"].name;
  const work = m.work ? inSentence(workName(m.work)) : "";
  if (m.fit === "work") return `${who} ${work}. This is a general example of that work.`;
  if (m.fit === "subject") return `${who} ${subject}.`;
  if (m.fit === "apart")
    return `${who} ${subject}, and ${m.working === 1 ? "another" : `${m.working} others`} ${mention(m.working)} ${work}.`;
  if (m.working === m.count) return `${who} both ${subject} and ${work}.`;
  return `${who} ${subject}. ${some(m.working, "those")}also ${mention(m.working)} ${work}.`;
}
