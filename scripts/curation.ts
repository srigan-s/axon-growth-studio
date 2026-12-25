/**
 * Which registry records go in the starting directory, and how the builder classified them.
 * Type and relationship are a person's judgement, not registry data, and the app labels them "curated".
 */
const ids = (s: string) =>
  s
    .trim()
    .split(/\s+/)
    .map((n) => `I${n}`);

export const PROSPECTS: Record<string, string[]> = {
  ai_drug_discovery: ids(`
    4210159509 4401200273 4405259594 4405271797 4210122598 4405270056 4405262918 4405271246
    4405293953 4210148704 4405293568 4210095731 4210111310 4405267507 4405263340 4210123304
    4210120491 1294667018`),
  biotech: ids(`
    4210116569 4210093855 4405289061 4391767868 4210137457 4210100604 4210142342 4210097160
    4210100156 4210092565 4210153832 4210158736 4210120416 4210164523 4210088252 4405264651
    4405265449 4210102373 4405269550 4210124561 4210133216 4387154503 4210105831 4210142354
    4405264046 4387154858 4387152356 4405263226 4405262928 4405294041 4387154984 4387155551
    4210156152 4210146862 4405263369 4210090296 4210096010 4210157808 4387155218 4210127345
    4405257665 85459889 4387155454 4210147697 4210162142 4405267740 4210092285 4210164964
    4405285453 4405264031 4210104651 4405267109 4210092996 4210126951 4210124987 4210103011
    4387155163 4405266986`),
  pharma: ids(`
    61970326 924451375 1285764155 180857899 168537998 183934855 4210091812 118019719 67348948
    105036370 4210143795 4210150756 188950975 4210114143 1283582996 1330995197 1330063522
    137982388 4405282460 2948539688 44892455 4210140176 164928964 4210104626 4210135308
    4405254473 85722119 133593841 3018075036 4210138838 4210111804 142395110 1297540436
    1320553840 189090001 4210112155 4387155982 4405268147 4210140932 2808169635 4210122008
    9732596`),
  cro: ids(`
    4210148032 4405267997 4210149054 4210130816 4210148098 2799321762 4405279148 5626980
    4210149349 4210094381 4210106894 4405263679 4405264295 4210159344 4210152788 4210103473
    4210129383 4210144383`),
  academic: ids(`
    36258959 40120149 114027177 180670191 136199984 97018004 129774422 123387679 35440088
    45129253 185261750 121797337 135140700 204250578 170201317 74973139 177639307 56590836
    157485424 165932596 28166907 98677209 68947357 159176309`),
  research_institute: ids(`
    2799548008 4210120403 1334819555 107606265 123431417 2803004491 4400573198 4210112820
    4210148682 4210164802 2800139495 3018134672 19630809`),
};

export const EXISTING_REASON =
  "Its logo is on mirrorphysics.com, so someone may already have a relationship. Check before any contact.";
export const EXISTING: Record<string, string[]> = {
  academic: ids("241749 63966007 27837315 47508984 39804081"),
};

export const COMPETITOR_REASON =
  "Sells or develops discovery software or modelling methods that may overlap with Axon. Could be a partner, but is not a standard prospect.";
export const COMPETITORS: Record<string, string[]> = {
  software: ids(`
    203455613 867333293 4210119960 4210090988 4210122246 4210153560 4210165610 4210111989
    4387156175 4210098980 4210147836 4210137046 4210116217 4387152165 4210112500 4210139688`),
  ai_drug_discovery: ids("4387153498 4405259067"),
};

export const OUT_OF_SCOPE_REASON =
  "Publishes in this research area, but preclinical drug discovery is not its main business.";
export const OUT_OF_SCOPE: Record<string, string[]> = {
  other_company: ids("2250653659 1290206253 4210127875 1291425158 1341412227"),
};

export const DISPLAY_NAMES: Record<string, string> = {
  I1285764155: "Merck & Co. (MSD)",
  I203455613: "Schrödinger",
};

/** Companies with no OpenAlex institution record, found through Europe PMC affiliations instead. */
export const NO_REGISTRY: {
  name: string;
  domain: string;
  type: string;
  outOfScope?: string;
}[] = [
  { name: "Nimbus Therapeutics", domain: "nimbustx.com", type: "biotech" },
  { name: "Iambic Therapeutics", domain: "iambic.ai", type: "ai_drug_discovery" },
  { name: "Isomorphic Labs", domain: "isomorphiclabs.com", type: "ai_drug_discovery" },
  { name: "Kymera Therapeutics", domain: "kymeratx.com", type: "biotech" },
  { name: "Iktos", domain: "iktos.ai", type: "ai_drug_discovery" },
  { name: "Aqemia", domain: "aqemia.com", type: "ai_drug_discovery" },
  { name: "Genesis Therapeutics", domain: "genesistherapeutics.ai", type: "ai_drug_discovery" },
  { name: "Terray Therapeutics", domain: "terraytx.com", type: "ai_drug_discovery" },
  { name: "Valo Health", domain: "valohealth.com", type: "ai_drug_discovery" },
  {
    name: "Exscientia",
    domain: "exscientia.com",
    type: "ai_drug_discovery",
    outOfScope:
      "Acquired: a wholly owned subsidiary of Recursion since November 2024 (ir.recursion.com, 20 November 2024). Approach Recursion instead.",
  },
  { name: "Monte Rosa Therapeutics", domain: "monterosatx.com", type: "biotech" },
  { name: "Psivant Therapeutics", domain: "psivant.com", type: "ai_drug_discovery" },
  { name: "Structure Therapeutics", domain: "structuretx.com", type: "biotech" },
];
