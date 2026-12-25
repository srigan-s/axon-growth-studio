import type { Capability } from "./matching";

export const CATALOG_VERSION = "axon-public-2026-12-25";

/**
 * documented: named in Mirror Physics' own public text as something Axon helps with.
 * inferred: only a tool on the public integrations page points to it, so the workflow itself is our reading.
 * not_documented: we looked and found no public statement. Never matched or pitched; shown as a gap.
 */
export type VerificationStatus = "documented" | "inferred" | "not_documented";

export type CatalogEntry = Capability & {
  verificationStatus: VerificationStatus;
  scientificDomain: string;
  inputs: string[];
  outputs: string[];
  compute: string;
  limitations: string[];
  /** Used by the solution architect. These are questions and proposals, never claims about results. */
  pilot: {
    task: string;
    hypothesis: string;
    questions: string[];
    success: string[];
  };
};

const SITE = "https://www.mirrorphysics.com";
const FAQ = `${SITE}/`; // the FAQ is a section of the homepage
const INTEGRATIONS = `${SITE}/integrations`;
const EXAMPLES = `${SITE}/use-case-examples`;

export const CAPABILITIES: CatalogEntry[] = [
  {
    key: "docking",
    name: "Molecular docking preparation and pose analysis",
    description:
      "Prepare receptors and ligands, run molecular docking against a protein binding pocket and review docked poses and interactions.",
    scientificDomain: "Structure-based design",
    workflowKeys: ["docking"],
    integrations: ["AutoDock Vina", "AutoDock-GPU", "GNINA", "PDBFixer", "PLIP", "fpocket"],
    inputs: ["Protein structure", "Ligand set (SMILES or SDF)", "Binding-site definition"],
    outputs: ["Ranked poses", "Interaction summary", "Traceable run record"],
    compute: "CPU for Vina; GPU for AutoDock-GPU and GNINA",
    limitations: [
      "Docking scores are not binding affinities",
      "Accuracy on a new target must be checked against known binders",
    ],
    verificationStatus: "documented",
    documentationUrl: FAQ,
    pilot: {
      task: "Re-dock a public co-crystal series for one target and compare poses with the experimental structures",
      hypothesis:
        "Receptor preparation, docking and pose review may be separate manual steps that an auditable agent run could combine",
      questions: [
        "Which docking programs are in production today, and who prepares receptors?",
        "How are poses reviewed and recorded for later decisions?",
      ],
      success: [
        "Pose agreement with the co-crystal structures, measured with the customer's own RMSD threshold",
        "A chemist can reproduce the run from its trace without help",
      ],
    },
  },
  {
    key: "virtual_screening",
    name: "Virtual screening and hit triage",
    description:
      "Virtual screening of compound libraries with docking, pharmacophore and similarity search, followed by triage of hits.",
    scientificDomain: "Hit identification",
    workflowKeys: ["virtual_screening", "pharmacophore"],
    integrations: ["PharmacoNet", "VSFlow", "AutoDock-GPU", "GNINA", "RDKit"],
    inputs: ["Target structure or reference ligands", "Compound library", "Triage criteria"],
    outputs: ["Ranked shortlist", "Reasons each compound was kept or dropped"],
    compute: "Scales with library size; GPU recommended",
    limitations: [
      "No published throughput figure for ultra-large libraries",
      "Hit rates need experimental confirmation",
    ],
    verificationStatus: "documented",
    documentationUrl: FAQ,
    pilot: {
      task: "Run a retrospective screen on a public active/decoy set for one target class",
      hypothesis:
        "Hit triage may depend on hand-assembled filters whose reasoning is hard to audit afterwards",
      questions: [
        "What library sizes are screened, and how often?",
        "Which filters are applied before compounds reach a chemist?",
      ],
      success: [
        "Enrichment against the customer's current protocol on the same retrospective set",
        "Every dropped compound has a recorded reason",
      ],
    },
  },
  {
    key: "conformers",
    name: "Conformer generation",
    description:
      "Generate and minimise small-molecule conformer ensembles with a recorded protocol.",
    scientificDomain: "Ligand preparation",
    workflowKeys: ["conformers"],
    integrations: ["RDKit", "Open Babel", "OpenFF"],
    inputs: ["SMILES or SDF", "Protocol settings"],
    outputs: ["Conformer ensemble", "Energies and diversity summary"],
    compute: "CPU",
    limitations: ["Flexible macrocycles usually need specialised sampling and separate validation"],
    verificationStatus: "documented",
    documentationUrl: EXAMPLES,
    pilot: {
      task: "Generate ensembles for a public ligand set and compare them with bioactive conformations",
      hypothesis: "Conformer settings may differ between scientists and projects",
      questions: ["Which conformer protocol is standard, and is it applied consistently?"],
      success: ["Recovery of bioactive conformations at a threshold the customer sets in advance"],
    },
  },
  {
    key: "molecular_dynamics",
    name: "Molecular dynamics setup and analysis",
    description:
      "Set up molecular dynamics simulations: system preparation, solvation, parameters, run configuration and trajectory analysis.",
    scientificDomain: "Simulation",
    workflowKeys: ["molecular_dynamics"],
    integrations: ["GROMACS", "OpenMM", "OpenFF", "LAMMPS", "Packmol", "PDBFixer"],
    inputs: ["Prepared structure", "Force-field choice", "Simulation protocol"],
    outputs: ["Simulation-ready system", "Run configuration", "Trajectory analysis"],
    compute: "GPU; long simulations need customer or dedicated compute",
    limitations: [
      "Public text describes simulation setup; production-scale throughput is not published",
    ],
    verificationStatus: "documented",
    documentationUrl: FAQ,
    pilot: {
      task: "Set up and analyse one public protein-ligand system with the customer's preferred engine",
      hypothesis:
        "System preparation and configuration may take specialist time for every new target",
      questions: [
        "Which engines and force fields are required?",
        "Where do simulations run today, and who sets them up?",
      ],
      success: [
        "The prepared system passes the customer's own equilibration checks",
        "Setup decisions are visible in the trace",
      ],
    },
  },
  {
    key: "admet",
    name: "ADMET analysis and property modelling",
    description:
      "ADMET prediction and benchmarking of molecular properties to help prioritise compounds.",
    scientificDomain: "DMPK",
    workflowKeys: ["admet", "qsar"],
    integrations: ["ADMET-AI", "Chemprop", "RDKit"],
    inputs: ["Compound list", "Assay data for benchmarking (optional)"],
    outputs: ["Property predictions", "Benchmark report"],
    compute: "CPU, or GPU for model training",
    limitations: [
      "Predictions outside a model's training chemistry are unreliable",
      "Does not replace in vitro assays",
    ],
    verificationStatus: "documented",
    documentationUrl: FAQ,
    pilot: {
      task: "Benchmark property predictions on a public ADMET dataset split chosen by the customer",
      hypothesis: "Property models may be run separately from the design discussions they inform",
      questions: [
        "Which endpoints decide whether a compound moves forward?",
        "Are internal models already in use, and where do they fall short?",
      ],
      success: [
        "Error on the agreed split compared with the customer's current model",
        "Applicability-domain warnings are shown for unfamiliar chemistry",
      ],
    },
  },
  {
    key: "structure_prediction",
    name: "Protein structure and complex prediction",
    description:
      "Predict protein structures, complexes and ligand co-folding with recent open models.",
    scientificDomain: "Structural biology",
    workflowKeys: ["structure_prediction"],
    integrations: ["Boltz-2", "BoltzGen", "BioEmu"],
    inputs: ["Sequence", "Ligand (optional)"],
    outputs: ["Predicted complex", "Confidence metrics"],
    compute: "GPU",
    limitations: ["Predicted complexes need checking against experimental structures"],
    verificationStatus: "documented",
    documentationUrl: INTEGRATIONS,
    pilot: {
      task: "Predict a set of recently released public complexes and compare them with experiment",
      hypothesis: "Predicted structures may not connect directly to docking or simulation steps",
      questions: ["Which prediction models are approved for internal use?"],
      success: ["Agreement with held-out experimental complexes at an agreed threshold"],
    },
  },
  {
    key: "structure_review",
    name: "Structure review and preparation",
    description:
      "Review and repair protein structures, assign protonation states, find binding pockets and profile interactions.",
    scientificDomain: "Structural biology",
    workflowKeys: ["structural_biology"],
    integrations: ["PDBFixer", "pdb-tools", "PROPKA", "fpocket", "PLIP"],
    inputs: ["Experimental or predicted structure"],
    outputs: ["Prepared structure", "List of changes made", "Pocket and interaction summary"],
    compute: "CPU",
    limitations: ["Does not process cryo-EM maps or diffraction data"],
    verificationStatus: "documented",
    documentationUrl: FAQ,
    pilot: {
      task: "Prepare a public structure set and record every repair for a structural biologist to review",
      hypothesis:
        "Structure clean-up decisions may not be recorded alongside the modelling that uses them",
      questions: ["Who signs off a structure before it is used for modelling?"],
      success: [
        "A structural biologist accepts the prepared structures using their usual checklist",
      ],
    },
  },
  {
    key: "generative_design",
    name: "Generative and analogue design",
    description:
      "Generate new molecule and scaffold ideas and matched-pair analogues, then filter them by design criteria.",
    scientificDomain: "Medicinal chemistry",
    workflowKeys: ["generative_design"],
    integrations: ["REINVENT", "mmpdb", "RDKit"],
    inputs: ["Starting scaffold", "Design criteria"],
    outputs: ["Filtered candidate ideas", "Generation settings"],
    compute: "GPU for generative models",
    limitations: ["Synthesis feasibility and novelty need separate checks"],
    verificationStatus: "documented",
    documentationUrl: EXAMPLES,
    pilot: {
      task: "Generate analogues for a public scaffold and have the customer's chemists review them blind",
      hypothesis: "Design ideas may be hard to trace back to the criteria that produced them",
      questions: ["How are generated ideas judged before synthesis?"],
      success: ["Blind chemist acceptance rate compared with the current idea source"],
    },
  },
  {
    key: "quantum_chemistry",
    name: "Quantum chemistry calculations",
    description: "Run electronic structure calculations with quantum chemistry packages.",
    scientificDomain: "Computational chemistry",
    workflowKeys: ["quantum_chemistry"],
    integrations: ["NWChem", "CP2K", "Rowan"],
    inputs: ["Molecular geometry", "Level of theory"],
    outputs: ["Energies and properties", "Run record"],
    compute: "CPU cluster or hosted service",
    limitations: [
      "Inferred from listed integrations; confirm supported methods with Mirror Physics",
    ],
    verificationStatus: "inferred",
    documentationUrl: INTEGRATIONS,
    pilot: {
      task: "Reproduce one published calculation with the customer's chosen level of theory",
      hypothesis: "Calculation setup and job tracking may be handled by individual scripts",
      questions: ["Which packages and levels of theory are required?"],
      success: ["Numerical agreement with the published values within an agreed tolerance"],
    },
  },
  {
    key: "retrosynthesis",
    name: "Retrosynthesis planning",
    description: "Search synthesis routes for candidate molecules with retrosynthesis models.",
    scientificDomain: "Synthetic chemistry",
    workflowKeys: ["retrosynthesis"],
    integrations: ["Syntheseus"],
    inputs: ["Target molecule", "Building-block list"],
    outputs: ["Candidate routes"],
    compute: "GPU helpful",
    limitations: ["Inferred from one listed integration", "Routes need review by a chemist"],
    verificationStatus: "inferred",
    documentationUrl: INTEGRATIONS,
    pilot: {
      task: "Propose routes for public molecules with known syntheses",
      hypothesis: "Route feasibility may be checked late in the design cycle",
      questions: ["At what point is synthesis feasibility considered?"],
      success: ["Chemists rate the proposed routes against the known ones"],
    },
  },
  {
    key: "literature",
    name: "Literature-grounded research",
    description:
      "Search and summarise scientific literature and patents with citations, including PDF parsing and structure extraction.",
    scientificDomain: "Scientific literature",
    workflowKeys: ["literature_mining"],
    integrations: ["PDF parsing", "DECIMER", "SciFinder"],
    inputs: ["Research question", "Documents"],
    outputs: ["Cited summary", "Extracted structures"],
    compute: "CPU",
    limitations: [
      "Paid databases need the customer's own licence",
      "Summaries need checking against the cited papers",
    ],
    verificationStatus: "documented",
    documentationUrl: FAQ,
    pilot: {
      task: "Answer five customer-written questions from a fixed public paper set",
      hypothesis: "Findings from the literature may not reach the computational record",
      questions: ["How are literature findings captured today?"],
      success: ["Share of citations a domain scientist confirms as supporting the statement"],
    },
  },
  {
    key: "orchestration",
    name: "Workflow orchestration and reporting",
    description:
      "An agent harness that runs scientific tools in sequence, keeps an auditable trace of tool calls and generates reports.",
    scientificDomain: "Research operations",
    workflowKeys: ["workflow_automation"],
    integrations: ["CDD", "RDKit", "Julia sandbox"],
    inputs: ["Workflow description", "Connected tools and data"],
    outputs: ["Report", "Tool-call trace"],
    compute: "Depends on the tools used",
    limitations: ["Capabilities depend on the tools and data available in the deployment"],
    verificationStatus: "documented",
    documentationUrl: FAQ,
    pilot: {
      task: "Run one existing multi-step workflow end to end and produce its usual report",
      hypothesis: "Several tools may be joined by scripts that only a few people can maintain",
      questions: ["Which multi-step workflow is repeated most often?", "Who maintains it?"],
      success: ["The report matches the customer's template and each number links to a tool call"],
    },
  },
  {
    key: "free_energy",
    name: "Binding free-energy calculation",
    description: "Relative or absolute binding free-energy calculation.",
    scientificDomain: "Simulation",
    workflowKeys: ["free_energy"],
    integrations: [],
    inputs: [],
    outputs: [],
    compute: "Not documented",
    limitations: ["No public statement that Axon supports this was found. Ask Mirror Physics."],
    verificationStatus: "not_documented",
    documentationUrl: INTEGRATIONS,
    pilot: { task: "", hypothesis: "", questions: [], success: [] },
  },
];
