import type { NetworkProviderId } from "./types";
import type { EdgeInput } from "./validate";

/**
 * Network sources (plan 2.8). Every source produces the same edge shape and everything downstream reads only
 * the `networkEdges` table, so a future Valley adapter changes nothing after `addEdge` validation.
 *  - `manual`: DB-backed, entered by users through `network.addEdge` (no adapter object).
 *  - `synthetic`: the labelled fixture, loaded through the same validation for synthetic ACOs only.
 *  - `valley`: not configured until authorized access is confirmed (D33).
 */
export interface NetworkProvider {
  id: NetworkProviderId;
  status(): "available" | "not_configured";
  listEdges(scope: { professionalIds: string[] }): Promise<EdgeInput[]>;
}

export const valleyProvider: NetworkProvider = {
  id: "valley",
  status: () => "not_configured",
  listEdges: async () => [],
};
