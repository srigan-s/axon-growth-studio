export const STAGES = [
  "discovered",
  "shortlisted",
  "research_pending",
  "research_completed",
  "qualified",
  "pilot_proposed",
  "outreach_drafted",
  "outreach_approved",
  "contacted",
  "discovery_meeting",
  "pilot_discussion",
  "won",
  "lost",
  "archived",
] as const;
export type Stage = (typeof STAGES)[number];
/** These describe events in the real world, so only a person sets them: one of us, or the customer on their own page. */
export const HUMAN_ONLY_STAGES: readonly string[] = [
  "qualified",
  "contacted",
  "discovery_meeting",
  "pilot_discussion",
  "won",
  "lost",
  "archived",
];
export const OUTREACH_KINDS = [
  "introduction",
  "technical_partnership",
  "research_collaboration",
  "pilot_invitation",
  "follow_up",
  "discovery_meeting",
] as const;
export const human = (s: string) => {
  const t = s.replaceAll("_", " ");
  return t.charAt(0).toUpperCase() + t.slice(1);
};
