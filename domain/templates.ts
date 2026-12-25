import { StrategyConfig } from "./strategy";

const base = {
  excludeDispositions: ["out_of_scope", "potential_competitor", "existing_association"],
};

/** Starting points only. Every field can be edited after a strategy is created. */
export const STRATEGY_TEMPLATES = [
  {
    key: "comp_chem_biotech",
    name: "Computational chemistry biotech",
    description:
      "Biotech and AI-native discovery companies that publish docking, simulation or virtual screening work.",
    config: StrategyConfig.parse({
      ...base,
      orgTypes: ["biotech", "ai_drug_discovery"],
      workflows: [
        "docking",
        "virtual_screening",
        "molecular_dynamics",
        "free_energy",
        "generative_design",
      ],
      requireCapabilityMatch: true,
      minCoverage: 40,
    }),
  },
  {
    key: "emerging_biotech",
    name: "Emerging biotech",
    description:
      "Companies with a small publication record and a small-molecule or degrader program, where one workflow could be piloted quickly.",
    config: StrategyConfig.parse({
      ...base,
      orgTypes: ["biotech", "ai_drug_discovery"],
      sizeBands: ["small", "medium"],
      modalities: ["small_molecule", "degrader", "covalent", "fragment"],
      weights: {
        scientific_alignment: 25,
        workflow_compatibility: 25,
        research_bottlenecks: 10,
        funding_capacity: 15,
        integration_readiness: 10,
        commercial_timing: 15,
      },
    }),
  },
  {
    key: "academic",
    name: "Academic drug discovery groups",
    description:
      "Universities and institutes with active computational discovery groups that name tools Axon documents.",
    config: StrategyConfig.parse({
      ...base,
      orgTypes: ["academic", "research_institute"],
      minTools: 1,
      minTopicWorks: 20,
      weights: {
        scientific_alignment: 30,
        workflow_compatibility: 30,
        research_bottlenecks: 10,
        funding_capacity: 5,
        integration_readiness: 20,
        commercial_timing: 5,
      },
    }),
  },
  {
    key: "enterprise_rd",
    name: "Enterprise pharma R&D",
    description:
      "Large pharmaceutical companies with a sustained computational record, where private deployment matters.",
    config: StrategyConfig.parse({
      ...base,
      orgTypes: ["pharma"],
      minTopicWorks: 10,
      requireCapabilityMatch: true,
      weights: {
        scientific_alignment: 20,
        workflow_compatibility: 25,
        research_bottlenecks: 10,
        funding_capacity: 10,
        integration_readiness: 20,
        commercial_timing: 15,
      },
    }),
  },
];
