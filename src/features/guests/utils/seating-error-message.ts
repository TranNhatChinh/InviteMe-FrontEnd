import { ApiError } from "@/core/api/api-error";

const RULE_MESSAGES = {
  RESERVE_TABLE_NOT_EMPTY: "tableNotEmpty",
  TABLE_HAS_CHECKED_IN_GUESTS: "tableNotEmpty",
  TABLE_FULL: "tableFull",
} as const;

/** Text key (under `seating.`) for a refusal the couple can act on; null keeps the general message. */
export function seatingRuleMessageKey(error: unknown) {
  const code = error instanceof ApiError ? error.backendCode : undefined;
  return code && code in RULE_MESSAGES ? RULE_MESSAGES[code as keyof typeof RULE_MESSAGES] : null;
}
