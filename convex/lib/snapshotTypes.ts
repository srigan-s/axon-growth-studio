import type { RawSource } from "../../domain/sources/types";

export type SnapshotFile = {
  builtOn: string;
  worksFrom: string;
  note: string;
  organizations: {
    name: string;
    aliases: string[];
    orgType: string;
    disposition: string;
    dispositionReason: string | null;
    website: string | null;
    domain: string | null;
    openalexId: string | null;
    rorId: string | null;
    city: string | null;
    country: string | null;
    worksCount: number | null;
    topicWorks: number | null;
    sources: RawSource[];
  }[];
};
