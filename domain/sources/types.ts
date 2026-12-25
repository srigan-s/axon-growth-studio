export type SourceType = "publication" | "grant" | "trial" | "website";
export type Provider = "openalex" | "europepmc" | "nih_reporter" | "clinicaltrials" | "website";
export type Attribution = "lead" | "contributing" | "owner" | "sponsor";

/** One public record, normalized. `content` is the text claims must quote verbatim. */
export type RawSource = {
  externalId: string;
  provider: Provider;
  sourceType: SourceType;
  title: string;
  content: string;
  url: string;
  publishedAt: string | null;
  attribution: Attribution;
  awardUsd?: number | null;
  startsOn?: string | null;
  active?: boolean;
  phase?: string | null;
};

/** A named professional taken from a public record. Never carries an email address or phone number. */
export type RawContact = {
  name: string;
  role: string;
  basis: "authorship" | "grant_pi" | "official_page";
  sourceUrl: string;
  sourceTitle: string;
  seenOn: string | null;
};

export type SourceTarget = {
  name: string;
  openalexId: string | null;
  domain: string | null;
};

export type AdapterResult = { sources: RawSource[]; contacts: RawContact[]; found: number };
