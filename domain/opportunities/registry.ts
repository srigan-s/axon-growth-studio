/**
 * Versioned vendor capability registry. The matcher in ./match.ts is vendor-neutral: another vendor is a
 * second registry object with the same shape. Contents are grounded ONLY in the vendor's own public pages
 * (listed in `sources`, with retrieval dates). Nothing here is a claim about performance or outcomes.
 */
export type CapabilitySource = { url: string; title: string; retrievedAt: string; named: boolean };

export type Capability = {
  id: string;
  name: string;
  /** Paraphrase of what the vendor says the agent does. */
  summary: string;
  /** Pages that name this capability. Empty = not named on the cited pages (not offered as a claim). */
  namedOn: string[];
  /** Case-insensitive patterns that mark research findings as relevant to this workflow. */
  keywords: RegExp;
  /** Qualitative value statement. Never a number or ROI. */
  businessValue: string;
  implementation: string[];
  discoveryQuestions: string[];
};

export type CapabilityRegistry = {
  vendor: string;
  version: string;
  sources: CapabilitySource[];
  /** What the sources say about who the product is for, so fit for other buyers is labelled as inference. */
  statedCustomer: string;
  /** Product areas that are NOT claimed. */
  notClaimed: string[];
  capabilities: Capability[];
};

const FAQ = "https://www.beaconhealth.ai/faq";
const TEAM = "https://www.beaconhealth.ai/team/forward-deployed-engineer-intern";

const COMMON_IMPLEMENTATION = [
  "Per the vendor's FAQ, agents work inside the practice's EHR and payer portals, and the practice sets up the EHR access the agent needs.",
  "Per the vendor's FAQ, the customer team reviews exceptions and approves high-stakes decisions.",
];

export const BEACON_REGISTRY: CapabilityRegistry = {
  vendor:
    "Beacon Health (public self-description; this prototype is independent and not affiliated)",
  version: "beacon-2026-12-10",
  sources: [
    { url: FAQ, title: "FAQ | Beacon Health", retrievedAt: "2026-12-10", named: true },
    {
      url: TEAM,
      title: "Forward Deployed Engineer Intern | Beacon Health (job listing)",
      retrievedAt: "2026-12-10",
      named: true,
    },
  ],
  statedCustomer:
    "Independent primary care practices doing value-based care administrative work. Fit for an ACO as a buyer is an inference from this prototype, not a statement the vendor makes.",
  notClaimed: [
    "Custom data warehouse or enterprise analytics",
    "Payer or insurer products",
    "Quantified outcomes, savings or ROI (the public pages give none)",
  ],
  capabilities: [
    {
      id: "annual_wellness_visits",
      name: "Annual wellness visits",
      summary: "Agent work around annual wellness visit preparation and follow-up inside the EHR.",
      namedOn: [TEAM],
      keywords: /annual wellness|\bAWV\b|wellness visit|preventive (?:visit|care|screening)/i,
      businessValue:
        "Annual wellness visits are a routine touchpoint for preventive care and for documenting patient conditions; automating the administrative work around them could free staff time.",
      implementation: [
        ...COMMON_IMPLEMENTATION,
        "Listed on the vendor's job listing, not on its FAQ.",
      ],
      discoveryQuestions: [
        "How are annual wellness visits identified, scheduled and prepared today, and where does staff time go?",
      ],
    },
    {
      id: "quality_gap_closure",
      name: "Quality measure gap closure",
      summary: "Agent work to find and close open quality measure gaps for a patient panel.",
      namedOn: [FAQ, TEAM],
      keywords:
        /quality (?:measure|gap|reporting|performance|metric)|gap closure|HEDIS|care gap|quality improvement/i,
      businessValue:
        "Quality performance gates eligibility for shared savings under MSSP; faster gap closure could support quality results. Whether it changes this ACO's results is unknown.",
      implementation: [
        ...COMMON_IMPLEMENTATION,
        "Needs the participants' EHR access across practices, which may differ by EHR vendor.",
      ],
      discoveryQuestions: [
        "Which quality measures are hardest to close, and how are gaps found and worked today?",
      ],
    },
    {
      id: "risk_adjustment_coding",
      name: "Risk adjustment coding",
      summary: "Agent work on risk adjustment coding documentation inside the EHR.",
      namedOn: [FAQ, TEAM],
      keywords:
        /risk adjust|\bHCC\b|coding (?:accuracy|capture|gap)|risk score|documentation (?:gap|improvement)/i,
      businessValue:
        "Risk adjustment affects how accurately a population's expected costs are reflected in benchmarks; coding workflow support could matter to risk-bearing organizations. Any financial effect is unquantified.",
      implementation: [
        ...COMMON_IMPLEMENTATION,
        "Coding and compliance review ownership must stay with the customer.",
      ],
      discoveryQuestions: [
        "Who owns risk adjustment coding review across participants, and how is it done today?",
      ],
    },
    {
      id: "transition_of_care",
      name: "Transition-of-care management",
      summary: "Agent work on follow-up and outreach after discharge or care transitions.",
      namedOn: [FAQ, TEAM],
      keywords:
        /transition(?:s)? of care|transitional care|discharge|readmission|\bTCM\b|post-acute/i,
      businessValue:
        "Timely transition follow-up is a recognized care-coordination step; automating the administrative portion could free care-team time. Effect on readmissions is not claimed.",
      implementation: [
        ...COMMON_IMPLEMENTATION,
        "Needs timely discharge or ADT information from partner hospitals.",
      ],
      discoveryQuestions: [
        "How do discharge notices reach practices, and who follows up within the first days?",
      ],
    },
    {
      id: "referral_management",
      name: "Referral management",
      summary: "Agent work on tracking and completing referrals.",
      namedOn: [FAQ, TEAM],
      keywords:
        /referral|care coordination across|network coordination|coordinat\w+ (?:across|among) (?:practices|participants)/i,
      businessValue:
        "Referral tracking is administrative work that grows with network size; automation could reduce manual follow-up. Referral leakage or completion rates are not known here.",
      implementation: [
        ...COMMON_IMPLEMENTATION,
        "Referral destinations outside the EHR may require portal or fax handling.",
      ],
      discoveryQuestions: [
        "How are referrals tracked to completion across participants, and where do they stall?",
      ],
    },
    {
      id: "prior_authorization",
      name: "Prior authorization",
      summary:
        "Agent work on preparing and following prior authorization requests, including in payer portals.",
      namedOn: [FAQ],
      keywords: /prior auth|preauthori[sz]ation|utili[sz]ation management/i,
      businessValue:
        "Prior authorization is manual administrative work for practices; automation could reduce staff time. No quantified effect is claimed.",
      implementation: [
        ...COMMON_IMPLEMENTATION,
        "Payer portal access and payer-specific rules must be provided by the customer.",
      ],
      discoveryQuestions: [
        "How much staff time goes to prior authorizations and which payers are the hardest?",
      ],
    },
    {
      id: "fax_filing",
      name: "Fax filing",
      summary: "Agent work on filing incoming faxed documents into the right patient charts.",
      namedOn: [FAQ],
      keywords: /\bfax|document intake|scanned (?:record|document)|records? (?:exchange|request)/i,
      businessValue:
        "Faxed documents are manual filing work; automated parsing and filing could reduce that burden. Fax volume at this organization is unknown.",
      implementation: [
        ...COMMON_IMPLEMENTATION,
        "Documents contain patient data; handling is the customer's compliance responsibility.",
      ],
      discoveryQuestions: [
        "How are inbound faxes and outside records filed today, and at what volume?",
      ],
    },
    {
      id: "pre_charting",
      name: "Pre-charting",
      summary: "Agent work preparing chart information ahead of patient visits.",
      namedOn: [FAQ],
      keywords: /pre-?chart|visit prep|chart prep|chart review before/i,
      businessValue:
        "Pre-charting is visit preparation work that consumes clinician or staff time; automation could shift it. No time savings are claimed.",
      implementation: [
        ...COMMON_IMPLEMENTATION,
        "Clinical workflow changes need clinician buy-in.",
      ],
      discoveryQuestions: ["Who prepares charts before visits today, and how long does it take?"],
    },
  ],
};
