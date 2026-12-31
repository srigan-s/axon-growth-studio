import { type Demo, SUBJECTS } from "./examples";
import type { PublishedKey } from "./published";
import { estimateValue, exampleInputs } from "./value";

/**
 * The words of the two-minute demo video, for speech and captions alike. Steps are typical ones for each
 * workflow, never a claim about a company. Changing a sentence means recording it again: `bun run voice`.
 */
export interface WorkflowScript {
  spoken: string;
  /** What someone does by hand today, in two sentences and one closing line. */
  today: readonly [string, string];
  ending?: string;
  steps: readonly [string, string, string, string, string, string];
  /** How many of those steps the first `today` sentence covers. */
  first: 3 | 4;
  /** What Axon does. Tools come from the capability catalog. */
  axon: string;
  ask: string;
  rows: readonly (readonly [string, string?])[];
  proof: PublishedKey;
}

export const SCRIPTS: Record<string, WorkflowScript> = {
  docking: {
    spoken: "molecular docking",
    today: [
      "Before anything docks, someone has to clean the protein, find the pocket and prepare the molecules.",
      "Then they run the docking, check the poses by eye, and write up the picks.",
    ],
    steps: [
      "Clean the protein",
      "Find the pocket",
      "Prepare molecules",
      "Run the docking",
      "Check the poses",
      "Write up the picks",
    ],
    first: 3,
    axon: "Axon prepares the protein and the molecules, docks them with tools like AutoDock Vina, and records every step.",
    ask: "Dock these molecules into this public structure. Compare the poses with the known one, and flag any that look wrong.",
    rows: [
      ["Repair the protein", "PDBFixer"],
      ["Find the pocket", "fpocket"],
      ["Prepare the molecules"],
      ["Dock the molecules", "AutoDock Vina"],
      ["Map the contacts", "PLIP"],
    ],
    proof: "screening",
  },
  virtual_screening: {
    spoken: "virtual screening",
    today: [
      "Before a screen runs, someone has to gather and clean the library, choose the settings and set up the computing.",
      "Then they sort the hits, and explain why each one was kept.",
    ],
    steps: [
      "Clean the library",
      "Choose settings",
      "Set up computing",
      "Run the screen",
      "Sort the hits",
      "Explain each pick",
    ],
    first: 3,
    axon: "Axon prepares the library, runs the screen with tools like AutoDock and RDKit, and records why each molecule was kept.",
    ask: "Screen this public library against this target. Keep the best 50, drop look-alikes, and say why you kept each one.",
    rows: [
      ["Clean the library", "RDKit"],
      ["Prepare the target"],
      ["Dock the library", "AutoDock-GPU"],
      ["Drop look-alikes", "RDKit"],
      ["Rank and explain"],
    ],
    proof: "screening",
  },
  conformers: {
    spoken: "conformer generation",
    today: [
      "For every set of molecules, someone has to read the structures, choose the settings, generate the shapes and minimize the energies.",
      "Then they check the set, and repeat it for the next one.",
    ],
    ending: "That's expert time, spent on routine steps.",
    steps: [
      "Read the structures",
      "Choose settings",
      "Generate shapes",
      "Lower the energies",
      "Check the set",
      "Repeat for the next",
    ],
    first: 4,
    axon: "Axon generates and checks the shapes with tools like RDKit and Open Babel, and records the settings it used.",
    ask: "Make low-energy shapes for these molecules. Remove duplicates, and tell me the settings you used.",
    rows: [
      ["Read the molecules", "Open Babel"],
      ["Generate shapes", "RDKit"],
      ["Lower the energies", "OpenFF"],
      ["Remove duplicates", "RDKit"],
      ["List the settings"],
    ],
    proof: "conformer_search",
  },
  molecular_dynamics: {
    spoken: "molecular dynamics",
    today: [
      "Before a simulation runs, someone has to clean the structure, choose parameters, add water and ions, and write the input files.",
      "Then they check each stage, and start again for the next target.",
    ],
    steps: [
      "Clean the structure",
      "Choose parameters",
      "Add water and ions",
      "Write input files",
      "Check each stage",
      "Analyze the run",
    ],
    first: 4,
    axon: "Axon prepares the system, runs it with tools like GROMACS and OpenMM, and records every step.",
    ask: "Set up and run a simulation of this public protein-ligand system. Check that it settles before the main run, then show how the ligand moves.",
    rows: [
      ["Repair the structure", "PDBFixer"],
      ["Assign parameters", "OpenFF"],
      ["Add water and ions", "Packmol"],
      ["Run the simulation", "GROMACS"],
      ["Plot and summarize"],
    ],
    proof: "parallel_md",
  },
  admet: {
    spoken: "property prediction",
    today: [
      "Before a prediction helps anyone, someone has to clean the compound list, choose the properties and run the models.",
      "Then they compare the models, flag the risks, and write it up.",
    ],
    steps: [
      "Clean the list",
      "Choose properties",
      "Run the models",
      "Compare models",
      "Flag the risks",
      "Write it up",
    ],
    first: 3,
    axon: "Axon cleans the list, predicts the properties with tools like Chemprop, and compares the models for you.",
    ask: "Predict solubility and permeability for this public compound set. Use two models, and flag where they disagree.",
    rows: [
      ["Clean the compound list", "RDKit"],
      ["Predict with one model", "ADMET-AI"],
      ["Predict with another", "Chemprop"],
      ["Flag disagreements"],
      ["Write the summary"],
    ],
    proof: "property_models",
  },
  structure_prediction: {
    spoken: "structure prediction",
    today: [
      "Before a predicted structure is useful, someone has to prepare the sequence and the ligand, choose a model and set up the run.",
      "Then they check the confidence, and compare it with known structures.",
    ],
    steps: [
      "Prepare the sequence",
      "Prepare the ligand",
      "Choose a model",
      "Set up the run",
      "Check confidence",
      "Compare structures",
    ],
    first: 4,
    axon: "Axon prepares the inputs, predicts the structure with tools like Boltz, and checks how confident it is.",
    ask: "Predict how this molecule sits in this public target. Show the confidence, and compare it with the known structure.",
    rows: [
      ["Prepare the sequence"],
      ["Prepare the ligand"],
      ["Predict the complex", "Boltz-2"],
      ["Sample other shapes", "BioEmu"],
      ["Compare with the known one"],
    ],
    proof: "design_run",
  },
  structure_review: {
    spoken: "protein structure work",
    today: [
      "Before a structure is ready for modeling, someone has to find the gaps, repair them, set the charges and map the pocket.",
      "Then they write down every change they made.",
    ],
    ending: "That's expert time, spent on preparation.",
    steps: [
      "Find the gaps",
      "Repair them",
      "Set the charges",
      "Map the pocket",
      "Check the result",
      "Note every change",
    ],
    first: 4,
    axon: "Axon finds the gaps, repairs the structure with tools like PDBFixer, maps the pocket, and records every change.",
    ask: "Get this public structure ready for modeling. Fix missing parts, set the charges for pH 7.4, and list every change.",
    rows: [
      ["Read the structure", "pdb-tools"],
      ["Repair the gaps", "PDBFixer"],
      ["Set the charges", "PROPKA"],
      ["Map the pocket", "fpocket"],
      ["List every change"],
    ],
    proof: "agent_benchmark",
  },
  generative_design: {
    spoken: "generative molecule design",
    today: [
      "For every design round, someone has to pick a starting point, set the criteria and configure the model.",
      "Then they filter the ideas, and explain the ones they kept.",
    ],
    ending: "That's expert time, spent on setup and sorting.",
    steps: [
      "Pick a start point",
      "Set the criteria",
      "Configure the model",
      "Generate ideas",
      "Filter the ideas",
      "Explain the picks",
    ],
    first: 3,
    axon: "Axon generates ideas with tools like REINVENT, filters them against your criteria, and records why each one was kept.",
    ask: "Suggest molecules close to this public starting point. Filter them with my rules, and say why you kept each one.",
    rows: [
      ["Read the starting point", "RDKit"],
      ["Generate ideas", "REINVENT"],
      ["Suggest small changes", "mmpdb"],
      ["Apply your rules", "RDKit"],
      ["Explain each pick"],
    ],
    proof: "design_run",
  },
  quantum_chemistry: {
    spoken: "quantum chemistry",
    today: [
      "Before a calculation runs, someone has to prepare the geometry, choose a method and write the input files.",
      "Then they watch the job, check it finished properly, and collect the energies.",
    ],
    steps: [
      "Prepare geometry",
      "Choose a method",
      "Write input files",
      "Watch the job",
      "Check it finished",
      "Collect energies",
    ],
    first: 3,
    axon: "Axon would write the inputs, run the job with tools like Rowan, and collect the energies.",
    ask: "Calculate the energy of this public molecule. Check that the job finished properly, then give me a table.",
    rows: [
      ["Prepare the geometry"],
      ["Write the inputs"],
      ["Run the calculation", "NWChem"],
      ["Check it finished"],
      ["Collect the energies"],
    ],
    proof: "conformer_search",
  },
  retrosynthesis: {
    spoken: "synthesis planning",
    today: [
      "For every batch of molecules, someone has to draw the targets, list the building blocks and set up the search.",
      "Then they compare the routes, and check each one with a chemist.",
    ],
    steps: [
      "Draw the targets",
      "List building blocks",
      "Set up the search",
      "Run the search",
      "Compare routes",
      "Check with a chemist",
    ],
    first: 3,
    axon: "Axon would set up the search, find possible routes, and line them up for a chemist.",
    ask: "Find routes to this public molecule from things we can buy. Rank them, and say what looks risky.",
    rows: [
      ["Read the target"],
      ["Load the building blocks"],
      ["Search for routes", "Syntheseus"],
      ["Rank the routes"],
      ["Note what looks risky"],
    ],
    proof: "agent_benchmark",
  },
  literature: {
    spoken: "literature mining",
    today: [
      "For every research question, someone has to search for papers, read them and copy out the structures and results.",
      "Then they write a summary, and check every citation.",
    ],
    ending: "That's expert time, spent on searching.",
    steps: [
      "Search for papers",
      "Read them",
      "Copy structures",
      "Copy the results",
      "Write a summary",
      "Check citations",
    ],
    first: 4,
    axon: "Axon searches the papers, pulls out structures and results, and writes a summary with citations.",
    ask: "Find open papers on this public target. Pull out the molecules and results, and cite every one.",
    rows: [
      ["Search open papers"],
      ["Read the PDFs", "PDF parsing"],
      ["Pull out structures", "DECIMER"],
      ["Collect the results"],
      ["Write it up with citations"],
    ],
    proof: "agent_benchmark",
  },
  orchestration: {
    spoken: "workflow automation",
    today: [
      "When a workflow uses several tools, someone has to run one, move the files, and start the next.",
      "Then they fix the errors, collect the results, and write the report.",
    ],
    ending: "That's expert time, spent on hand-offs.",
    steps: [
      "Run the first tool",
      "Move the files",
      "Start the next",
      "Fix the errors",
      "Collect results",
      "Write the report",
    ],
    first: 3,
    axon: "Axon runs each tool in turn, passes the files along, and writes the report, with every step recorded.",
    ask: "Run these three steps in order on this public data. Stop if one fails, and write up what happened.",
    rows: [
      ["Read the data", "RDKit"],
      ["Run the first tool"],
      ["Pass the files on"],
      ["Run the next tool", "Julia sandbox"],
      ["Write the report"],
    ],
    proof: "tool_calls",
  },
};

/** One spoken sentence per published result. A test checks each figure against the quote in `published.ts`. */
export const PROOF_LINES: Partial<Record<PublishedKey, string>> = {
  parallel_md:
    "In a test Mirror Physics published, Axon ran 120 simulation setups in parallel, from a few simple prompts.",
  screening:
    "In a test Mirror Physics published, Axon ran about 155,000 docking calculations, start to finish, in hours, with people guiding it.",
  property_models:
    "In a test Mirror Physics published, Axon built usable property models in less than an hour, with little input from people.",
  design_run:
    "In a test Mirror Physics published, Axon launched a design run that made 5,000 molecules in under an hour.",
  conformer_search:
    "In an example Mirror Physics published, Axon set up, ran and analyzed a conformer search for a real drug.",
  tool_calls:
    "In a campaign Mirror Physics published, Axon averaged about twelve tool calls for each instruction from a person.",
  agent_benchmark:
    "In a test Mirror Physics published, Axon finished 26 of 27 short tasks, while a general AI agent finished 18.",
};

const ONES =
  "zero one two three four five six seven eight nine ten eleven twelve thirteen fourteen fifteen sixteen seventeen eighteen nineteen".split(
    " ",
  );
const TENS = "twenty thirty forty fifty sixty seventy eighty ninety".split(" ");
/** Whole numbers up to 100, so the voice never has to read a digit or a dollar sign. */
export function inWords(n: number): string {
  if (n === 100) return "a hundred";
  if (n < 20) return ONES[n] ?? String(n);
  const ten = TENS[Math.floor(n / 10) - 2];
  return ten ? (n % 10 ? `${ten}-${ONES[n % 10]}` : ten) : String(n);
}
const range = (a: number, b: number) => (a === b ? inWords(a) : `${inWords(a)} to ${inWords(b)}`);
const capital = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

export const SCENES = [
  "open",
  "evidence",
  "today",
  "axon",
  "demo",
  "proof",
  "time",
  "money",
  "pilot",
  "end",
] as const;
export type SceneKey = (typeof SCENES)[number];

/** What is said about a public Axon demo. `matched` means the team's own sources name its subject. */
export const demoLines = ({ subject, shows }: Demo, matched: boolean): string[] => [
  matched
    ? `Your public work mentions ${SUBJECTS[subject].name}, so here's a real Axon demo on them.`
    : "Here's a public demo of Axon doing this kind of work.",
  `It ${shows.charAt(0).toLowerCase()}${shows.slice(1)}`,
];

/**
 * What is said in each scene. `own` means the team has entered its own numbers, which are shown but not
 * read out. Without `demo`, the video has no demo scene.
 */
export function narrate(
  key: string,
  own: boolean,
  confirm: boolean,
  demo: string[] = [],
): Record<SceneKey, string[]> {
  const s = SCRIPTS[key];
  if (!s) throw new Error(`No video script for ${key}`);
  const v = exampleInputs(key);
  const e = estimateValue(v);
  const year = (d: number) => Math.round((d * 12) / 1000);
  const hours = (n: number, kind = "") => `${inWords(n)} ${kind}hour${n === 1 ? "" : "s"}`;
  return {
    open: ["Here's where Axon could fit into your team's work, in two minutes."],
    evidence: [
      `Public sources already link your team to ${s.spoken}.`,
      "Here's what they say, word for word.",
      "How your team runs it today isn't public, so here are the usual steps.",
    ],
    today: [...s.today, s.ending ?? "That's expert time, spent on setup."],
    axon: [
      "With Axon, a scientist describes the job in plain language.",
      s.axon,
      ...(confirm
        ? ["Mirror Physics lists the tools for this, so confirm the workflow first."]
        : []),
      "Your scientist still checks the result, and can stop, change or rerun anything.",
    ],
    demo,
    proof: [
      PROOF_LINES[s.proof] ?? "",
      s.proof === "agent_benchmark"
        ? "It was also about three times faster, and thirty percent cheaper, on the tasks it finished."
        : "In another, it was about three times faster than a general AI agent, and thirty percent cheaper, on the tasks it finished.",
    ],
    time: own
      ? [
          "So what could that save you? These are your team's own numbers.",
          "Each cell is hands-on time in one month, and the green cells are what Axon could give back.",
        ]
      : [
          "So what could that save you? Here's an example.",
          `${capital(inWords(v.runsPerMonth))} runs a month, at ${hours(v.hoursPerRun, "hands-on ")} each, is ${hours(e.hoursToday)}.`,
          `If Axon removes ${range(v.shareLow, v.shareHigh)} percent, you get back about ${range(Math.round(e.hoursLow), Math.round(e.hoursHigh))} hours, every month.`,
        ],
    money: [
      own
        ? "Here's what that time is worth in a year, before the cost of Axon."
        : `At ${inWords(v.hourlyRate)} dollars an hour, that's about ${range(year(e.dollarsLow), year(e.dollarsHigh))} thousand dollars a year, before the cost of Axon.`,
      "The more you run, the more that's worth.",
      "And Mirror Physics says you only pay for computing while it runs.",
    ],
    pilot: [
      "A short pilot would show your real number.",
      "Getting started is free for up to two weeks, on public data.",
      "Time the work with and without Axon, then compare.",
      "All you need is two numbers: runs a month, and hands-on hours per run.",
    ],
    end: [],
  };
}
