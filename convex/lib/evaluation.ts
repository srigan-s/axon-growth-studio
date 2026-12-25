import { evaluationDateOf } from "../../domain/qualification/evidence";

/**
 * The evaluation date for CURRENT qualification (M4.5): today, UTC, read once per function execution.
 * Every consumer calls this, so time-bound evidence ages against the day of the read and all consumers
 * evaluated on the same UTC day agree. The clock lives here, in the backend, never in domain code.
 * Convex queries re-run when their data changes or a client re-subscribes; nothing re-evaluates at
 * midnight on its own, so a page that stays open keeps its score until its next refresh.
 */
export const currentEvaluationDate = (): string => evaluationDateOf(Date.now());
