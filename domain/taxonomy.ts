export interface Term {
  key: string;
  label: string;
  re: RegExp;
}

/** Scientific workflows we can recognise in public text. Terms are deliberately specific: ambiguous acronyms need context. */
export const WORKFLOWS: Term[] = [
  {
    key: "docking",
    label: "Molecular docking",
    re: /\b(?:molecular|protein[-– ]ligand|ligand|covalent|ensemble|blind|flexible|re-?|cross-?)[ -]?docking\b|\bdocking (?:stud(?:y|ies)|simulations?|calculations?|poses?|scores?|programs?|protocols?|methods?|benchmarks?)\b|\bdocked (?:into|to|poses?)\b/i,
  },
  {
    key: "virtual_screening",
    label: "Virtual screening",
    re: /\bvirtual(?:ly)? (?:high[- ]throughput )?screen(?:ing|s|ed)?\b|\bin silico screen(?:ing|s|ed)?\b|\bultra-?large (?:chemical )?(?:librar|screen|chemical space)\w*/i,
  },
  {
    key: "molecular_dynamics",
    label: "Molecular dynamics",
    re: /\bmolecular[- ]dynamics\b|\bMD simulations?\b|\bmetadynamics\b|\benhanced[- ]sampling\b/i,
  },
  {
    key: "free_energy",
    label: "Binding free-energy calculation",
    re: /\bfree[- ]energy (?:perturbation|calculations?|simulations?|methods?|predictions?)\b|\b(?:relative|absolute) binding free[- ]energ(?:y|ies)\b|\bFEP\+?(?= |,|\)|\.)|\bMM[-/ ]?(?:GB|PB)SA\b|\balchemical\b/i,
  },
  {
    key: "conformers",
    label: "Conformer generation",
    re: /\bconformer(?:s| generation| ensembles?| sampling)?\b|\bconformational (?:search|sampling|ensembles?)\b/i,
  },
  {
    key: "admet",
    label: "ADMET and property prediction",
    re: /\bADMET?\b|\bADME[-/]?Tox\b|\bpharmacokinetics? (?:predict\w+|model\w*)\b|\bhERG\b|\bmetabolic stability\b|\b(?:solubility|permeability|clearance|toxicity|bioavailability) predict\w+\b|\bpredict\w* (?:of )?(?:the )?(?:solubility|permeability|clearance|toxicity|bioavailability|lipophilicity)\b/i,
  },
  {
    key: "qsar",
    label: "QSAR and molecular property modelling",
    re: /\bQSAR\b|\bQSPR\b|\bquantitative structure[- –](?:activity|property) relationships?\b|\bmolecular property prediction\b|\bbioactivity prediction\b/i,
  },
  {
    key: "generative_design",
    label: "Generative molecular design",
    re: /\bde novo (?:molecular |drug |molecule |ligand )?(?:design|generation)\b|\bgenerative (?:model|chemistry|AI|design|molecular|deep learning)\w*\b|\bmolecul(?:e|ar) (?:generation|optimization)\b/i,
  },
  {
    key: "structure_prediction",
    label: "Structure and complex prediction",
    re: /\bAlphaFold\w*\b|\bBoltz-?\d?\b|\bco-?folding\b|\bprotein structure prediction\b|\bhomology model\w*\b|\bRoseTTAFold\b/i,
  },
  {
    key: "structural_biology",
    label: "Structure determination and analysis",
    re: /\bcryo-?EM\b|\b(?:X-ray |co-?)crystal structures?\b|\bcrystallograph\w+\b|\bbinding pockets?\b|\bcryptic pockets?\b/i,
  },
  {
    key: "pharmacophore",
    label: "Pharmacophore and similarity search",
    re: /\bpharmacophores?\b|\bscaffold[- ]hopping\b|\b(?:shape|fingerprint|chemical|molecular) similarity\b/i,
  },
  {
    key: "quantum_chemistry",
    label: "Quantum chemistry",
    re: /\bdensity functional theory\b|\bDFT\b|\bQM\/MM\b|\bquantum[- ](?:chemical|chemistry|mechanical) (?:calculations?|methods?|simulations?)?\b/i,
  },
  {
    key: "retrosynthesis",
    label: "Retrosynthesis planning",
    re: /\bretrosynthe\w+\b|\bsynthesis planning\b|\bsynthetic accessibility\b/i,
  },
  {
    key: "literature_mining",
    label: "Literature and patent mining",
    re: /\b(?:literature|text|patent)[- ]mining\b|\bsystematic literature (?:review|search)\b|\bknowledge graphs?\b/i,
  },
  {
    key: "workflow_automation",
    label: "Workflow automation",
    re: /\bautomated (?:workflow|pipeline)s?\b|\bworkflow (?:automation|management|orchestration)\b|\bend-to-end (?:pipeline|workflow|platform)\b|\bagentic\b|\bAI agents?\b|\bLLM agents?\b/i,
  },
];

export interface ToolTerm extends Term {
  axon: boolean;
}
/** `axon: true` only when the tool is named on mirrorphysics.com/integrations (or its RDKit use-case text). */
export const TOOLS: ToolTerm[] = [
  { key: "vina", label: "AutoDock Vina", axon: true, re: /\b(?:AutoDock[- ])?Vina\b/ },
  { key: "autodock", label: "AutoDock", axon: true, re: /\bAutoDock(?:-GPU|4)?\b(?![- ]Vina)/i },
  { key: "gnina", label: "GNINA", axon: true, re: /\bgnina\b/i },
  { key: "gromacs", label: "GROMACS", axon: true, re: /\bGROMACS\b/i },
  { key: "openmm", label: "OpenMM", axon: true, re: /\bOpenMM\b/i },
  { key: "openff", label: "OpenFF", axon: true, re: /\bOpenFF\b|\bOpen Force Field\b/i },
  { key: "lammps", label: "LAMMPS", axon: true, re: /\bLAMMPS\b/ },
  { key: "rdkit", label: "RDKit", axon: true, re: /\bRDKit\b/i },
  { key: "reinvent", label: "REINVENT", axon: true, re: /\bREINVENT ?\d?\b/ },
  { key: "chemprop", label: "Chemprop", axon: true, re: /\bchemprop\b/i },
  { key: "admet_ai", label: "ADMET-AI", axon: true, re: /\bADMET-AI\b/i },
  { key: "boltz", label: "Boltz-2", axon: true, re: /\bBoltz-?2\b/i },
  { key: "bioemu", label: "BioEmu", axon: true, re: /\bBioEmu\b/i },
  { key: "plip", label: "PLIP", axon: true, re: /\bPLIP\b/ },
  { key: "fpocket", label: "fpocket", axon: true, re: /\bfpocket\b/i },
  { key: "mmpdb", label: "mmpdb", axon: true, re: /\bmmpdb\b/i },
  { key: "nwchem", label: "NWChem", axon: true, re: /\bNWChem\b/i },
  { key: "cp2k", label: "CP2K", axon: true, re: /\bCP2K\b/i },
  { key: "syntheseus", label: "Syntheseus", axon: true, re: /\bsyntheseus\b/i },
  { key: "alphafold", label: "AlphaFold", axon: false, re: /\bAlphaFold ?-?\d?\b/i },
  {
    key: "glide",
    label: "Schrödinger Glide",
    axon: false,
    re: /\bGlide(?=[ -]?(?:SP|XP|HTVS|dock\w*|scor\w+|module|software|program)\b)|\b(?:Schr[öo]dinger(?:\x27s)?|docking (?:with|using|in|by)) Glide\b/,
  },
  { key: "fep_plus", label: "Schrödinger FEP+", axon: false, re: /\bFEP\+/ },
  {
    key: "desmond",
    label: "Desmond",
    axon: false,
    re: /\bDesmond\b(?= (?:MD|molecular|simulation|software|package))/,
  },
  { key: "amber", label: "AMBER", axon: false, re: /\bAMBER ?\d{0,2}\b/ },
  { key: "namd", label: "NAMD", axon: false, re: /\bNAMD\b/ },
  { key: "charmm", label: "CHARMM", axon: false, re: /\bCHARMM\w*\b/ },
  { key: "rosetta", label: "Rosetta", axon: false, re: /\bRosetta(?!Fold)\b/ },
  { key: "knime", label: "KNIME", axon: false, re: /\bKNIME\b/i },
  { key: "gold", label: "CCDC GOLD", axon: false, re: /\bGOLD\b(?= (?:docking|software|program))/ },
  { key: "diffdock", label: "DiffDock", axon: false, re: /\bDiffDock\b/i },
];

export const MODALITIES: Term[] = [
  {
    key: "small_molecule",
    label: "Small molecule",
    re: /\bsmall[- ]molecules?\b|\bdrug-like (?:molecules?|compounds?)\b|\bligand discovery\b|\bkinase inhibitors?\b/i,
  },
  {
    key: "degrader",
    label: "Targeted protein degradation",
    re: /\bPROTACs?\b|\bmolecular glues?\b|\btargeted protein degradation\b|\bdegraders?\b/i,
  },
  {
    key: "covalent",
    label: "Covalent inhibitors",
    re: /\bcovalent (?:inhibitors?|ligands?|drugs?|warheads?|fragments?)\b/i,
  },
  {
    key: "peptide",
    label: "Peptides and macrocycles",
    re: /\bmacrocycl\w+\b|\bcyclic peptides?\b|\bpeptide (?:therapeutics?|drugs?|design|binders?)\b/i,
  },
  {
    key: "biologic",
    label: "Antibodies and biologics",
    re: /\b(?:monoclonal |therapeutic )?antibod(?:y|ies)\b|\bnanobod(?:y|ies)\b/i,
  },
  {
    key: "nucleic_acid",
    label: "Nucleic-acid therapeutics",
    re: /\bantisense\b|\bsiRNA\b|\baptamers?\b|\bmRNA (?:therapeutics?|vaccines?)\b|\bRNA-targeting\b/i,
  },
  {
    key: "fragment",
    label: "Fragment-based discovery",
    re: /\bfragment[- ]based\b|\bfragment (?:screening|library|libraries|hits)\b/i,
  },
];

export const THERAPEUTIC_AREAS: Term[] = [
  {
    key: "oncology",
    label: "Oncology",
    re: /\bcancers?\b|\btumou?rs?\b|\boncolog\w+\b|\bcarcinoma\b|\bleuk[ae]?emia\b/i,
  },
  {
    key: "infectious",
    label: "Infectious disease",
    re: /\bSARS-CoV-2\b|\bCOVID-19\b|\bantibacterial\b|\bantiviral\b|\bmalaria\b|\btubercul\w+\b|\bantimicrobial\b/i,
  },
  {
    key: "neuro",
    label: "Neuroscience",
    re: /\bAlzheimer\w*\b|\bParkinson\w*\b|\bneurodegenerat\w+\b|\bCNS\b|\bschizophrenia\b/i,
  },
  {
    key: "immunology",
    label: "Immunology and inflammation",
    re: /\bautoimmun\w+\b|\binflammat\w+\b|\bpsoriasis\b|\bimmunolog\w+\b/i,
  },
  {
    key: "metabolic",
    label: "Metabolic disease",
    re: /\bdiabet\w+\b|\bobesity\b|\bmetabolic (?:disease|disorder|syndrome)s?\b/i,
  },
  {
    key: "cardio",
    label: "Cardiovascular",
    re: /\bcardiovascular\b|\bheart failure\b|\bhypertension\b/i,
  },
  {
    key: "rare",
    label: "Rare disease",
    re: /\brare (?:genetic )?diseases?\b|\bcystic fibrosis\b|\borphan diseases?\b/i,
  },
];

/** Phrases describing a cost or limitation in the text itself. They support an inference, never a fact about internal operations. */
export const BOTTLENECKS: Term[] = [
  {
    key: "compute_cost",
    label: "computational cost",
    re: /\bcomputational(?:ly)? (?:expensive|demanding|intensive|prohibitive|costly?|expense|burden)\b|\b(?:high|significant|prohibitive|reduc\w+) computational costs?\b/i,
  },
  {
    key: "time",
    label: "time or labour",
    re: /\btime[- ]consuming\b|\blabou?r[- ]intensive\b|\blaborious\b|\bmanual (?:curation|inspection|intervention|effort|preparation)\b/i,
  },
  {
    key: "bottleneck",
    label: "an explicit bottleneck",
    re: /\bbottlenecks?\b|\brate[- ]limiting step\b/i,
  },
  {
    key: "accuracy",
    label: "prediction accuracy",
    re: /\b(?:limited|poor|insufficient) (?:accuracy|generali[sz]ation|generali[sz]ability|predictive (?:power|performance))\b|\bremains? (?:a )?(?:major |significant |key |grand |long-?standing )?(?:challeng\w+|difficult)\b/i,
  },
  {
    key: "reproducibility",
    label: "reproducibility or fragmented tooling",
    re: /\b(?:lack|poor|limited) (?:of )?reproducib\w+\b|\bfragmented (?:tools?|software|workflows?|data)\b|\bdata silos?\b/i,
  },
];

/** First-party commercial signals, only applied to an organisation's own website. */
export const SITE_SIGNALS: (Term & {
  type: string;
  dimension: string;
  polarity: "supports" | "contradicts";
})[] = [
  {
    key: "hiring_computational",
    type: "hiring",
    dimension: "commercial_timing",
    polarity: "supports",
    label: "a computational role",
    re: /\b(?:computational (?:chemist|chemistry|biologist|scientist)|cheminformatic\w*|machine learning (?:scientist|engineer)|scientific software engineer|CADD)\b[^.]{0,80}\b(?:apply|full[- ]time|remote|hybrid|location|job|opening|position|hiring)\b|\b(?:apply|opening|position|hiring)\b[^.]{0,60}\b(?:computational chemist|cheminformatic\w*|machine learning scientist)/i,
  },
  {
    key: "funding_announced",
    type: "funding",
    dimension: "funding_capacity",
    polarity: "supports",
    label: "a financing",
    re: /\b(?:raises?|raised|closes?|closed|announces?|secures?|secured)\b[^.]{0,60}(?:US)?\$ ?\d+(?:\.\d+)? ?(?:M|B|million|billion)\b(?![^.]{0,40}\b(?:milestone|upfront)\b)|\bSeries [A-F]\b(?: financing| round| funding)/i,
  },
  {
    key: "sells_software",
    type: "vendor",
    dimension: "workflow_compatibility",
    polarity: "contradicts",
    label: "commercial discovery software",
    re: /\b(?:our|the) (?:software|SaaS|computational|modeling|modelling|molecular design) (?:platform|suite|products?|solutions?)\b[^.]{0,80}\b(?:customers?|clients?|users?|licen[cs]\w+|subscription)\b|\bsoftware (?:licen[cs]es|customers|solutions for)\b/i,
  },
];

export const LABELS: Record<string, string> = Object.fromEntries(
  [...WORKFLOWS, ...TOOLS, ...MODALITIES, ...THERAPEUTIC_AREAS, ...BOTTLENECKS].map((t) => [
    t.key,
    t.label,
  ]),
);
export const ORG_TYPES: Record<string, string> = {
  biotech: "Biotechnology",
  ai_drug_discovery: "AI / computational discovery",
  pharma: "Pharmaceutical",
  cro: "CRO / discovery services",
  academic: "Academic institution",
  research_institute: "Research institute",
  software: "Scientific software",
  other_company: "Other company",
};

/** Lowercases the first letter for use mid-sentence, but leaves acronyms such as ADMET and QSAR alone. */
export const inSentence = (s: string): string =>
  /^[A-Z][a-z]/.test(s) ? s.charAt(0).toLowerCase() + s.slice(1) : s;
