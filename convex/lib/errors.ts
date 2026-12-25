import { ConvexError } from "convex/values";

export type ErrorCode =
  | "UNAUTHENTICATED"
  | "FORBIDDEN"
  | "NOT_FOUND"
  | "INVALID_INPUT"
  | "CONFLICT";

/** Structured, secret-free errors (API_CONTRACTS). NOT_FOUND is also used for cross-workspace access. */
export function fail(code: ErrorCode, message: string): never {
  throw new ConvexError({ code, message });
}
