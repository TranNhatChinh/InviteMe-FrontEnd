export type ApiErrorCode =
  | "validation"
  | "unauthenticated"
  | "forbidden"
  | "not-found"
  | "conflict"
  | "business-rule"
  | "server"
  | "network"
  | "configuration"
  | "invalid-response";

const errors: Record<number, [ApiErrorCode, string]> = {
  400: ["validation", "Please check the information you entered."],
  401: ["unauthenticated", "Please sign in to continue."],
  403: ["forbidden", "You do not have permission to perform this action."],
  404: ["not-found", "The requested item could not be found."],
  405: ["server", "The API does not support this operation yet. Please contact the project team."],
  409: ["conflict", "This data has changed. Reload the latest version and try again."],
  422: ["business-rule", "This action cannot be completed with the current information."],
};

/** One spreadsheet-row problem from a guest import: the code is translated, the message is the BE fallback. */
export type ApiRowIssue = { rowNumber: number; field: string; code: string; message: string };
export type ApiEntitlement = {
  feature: string;
  limit: number | null;
  used: number;
  requested: number;
  requiredPlan?: string;
  receptionId?: string;
};
export type ApiLocalDuplicateCandidate = {
  partyId: string;
  guestId: string | null;
  recipientName: string;
  phone: string | null;
  email: string | null;
  group: string;
  matchedFields: string[];
  conflictingFields: string[];
};
export type ApiLocalDuplicateConflict = {
  receptionId?: string;
  receptionName: string;
  candidates: ApiLocalDuplicateCandidate[];
};

export class ApiError extends Error {
  constructor(
    public readonly status: number,
    public readonly code: ApiErrorCode,
    message: string,
    public readonly fieldErrors: Record<string, string[]> = {},
    public readonly backendCode?: string,
    public readonly rowIssues: ApiRowIssue[] = [],
    public readonly entitlement?: ApiEntitlement,
    public readonly capacity?: {
      maxCapacity: number;
      arrived: number;
      committed: number;
      requested: number;
      canOverride: boolean;
    },
    public readonly duplicateConflict?: ApiLocalDuplicateConflict,
  ) {
    super(message);
    this.name = "ApiError";
  }
}

export function normalizeHttpError(status: number, body: unknown): ApiError {
  const [code, message] = errors[status] ?? [
    "server",
    "Something went wrong. Please try again later.",
  ];
  const backendCode =
    body && typeof body === "object" && "code" in body && typeof body.code === "string"
      ? body.code
      : undefined;
  const fieldErrors: Record<string, string[]> = {};
  // Never render backend detail/title/exception text. Only recognize field names.
  if (
    (status === 400 || status === 422) &&
    body &&
    typeof body === "object" &&
    "errors" in body &&
    body.errors &&
    typeof body.errors === "object"
  ) {
    if (Array.isArray(body.errors)) {
      const allowed = [
        "recipientName",
        "honorific",
        "expectedPeople",
        "side",
        "group",
        "groupId",
        "phone",
        "email",
        "note",
        "rowNumber",
        "rows",
        "row",
        "targetGuestId",
        "selectedFields",
      ];
      const rowIssues: ApiRowIssue[] = [];
      for (const issue of body.errors) {
        if (
          issue &&
          typeof issue === "object" &&
          Number.isSafeInteger(issue.rowNumber) &&
          issue.rowNumber >= 0 &&
          allowed.includes(issue.field)
        ) {
          fieldErrors[`rows.${issue.rowNumber}.${issue.field}`] = ["Please check this value."];
          // Import issues are written for the couple (codes + row-level text), unlike exception detail.
          if (typeof issue.code === "string" && typeof issue.message === "string")
            rowIssues.push({
              rowNumber: issue.rowNumber,
              field: issue.field,
              code: issue.code,
              message: issue.message.slice(0, 500),
            });
        }
      }
      return new ApiError(status, code, message, fieldErrors, backendCode, rowIssues);
    }
    for (const key of Object.keys(body.errors)) fieldErrors[key] = ["Please check this value."];
  }
  let entitlement: ApiEntitlement | undefined;
  if (
    (((status === 403 || status === 422) && backendCode === "PLAN_LIMIT_REACHED") ||
      (status === 422 && backendCode === "RECEPTION_CAPACITY_EXCEEDED")) &&
    body &&
    typeof body === "object" &&
    "feature" in body &&
    typeof body.feature === "string" &&
    body.feature.length <= 64 &&
    "limit" in body &&
    (body.limit === null ||
      (typeof body.limit === "number" && Number.isSafeInteger(body.limit) && body.limit >= 0)) &&
    "used" in body &&
    typeof body.used === "number" &&
    Number.isSafeInteger(body.used) &&
    body.used >= 0 &&
    "requested" in body &&
    typeof body.requested === "number" &&
    Number.isSafeInteger(body.requested) &&
    body.requested >= 0
  ) {
    entitlement = {
      feature: body.feature,
      limit: body.limit,
      used: body.used,
      requested: body.requested,
      ...("requiredPlan" in body &&
      typeof body.requiredPlan === "string" &&
      /^[A-Z][A-Z0-9_]{0,39}$/.test(body.requiredPlan)
        ? { requiredPlan: body.requiredPlan }
        : {}),
      ...("receptionId" in body && typeof body.receptionId === "string"
        ? { receptionId: body.receptionId }
        : {}),
    };
  }
  let capacity: ApiError["capacity"];
  if (
    body &&
    typeof body === "object" &&
    (backendCode === "CAPACITY_COMMITTED_EXCEEDED" || backendCode === "CAPACITY_EXCEEDED")
  ) {
    const values = body as Record<string, unknown>;
    if (
      ["maxCapacity", "arrived", "committed", "requested"].every(
        (key) =>
          typeof values[key] === "number" &&
          Number.isSafeInteger(values[key]) &&
          (values[key] as number) >= 0,
      ) &&
      typeof values.canOverride === "boolean"
    ) {
      capacity = {
        maxCapacity: values.maxCapacity as number,
        arrived: values.arrived as number,
        committed: values.committed as number,
        requested: values.requested as number,
        canOverride: values.canOverride,
      };
    }
  }
  let duplicateConflict: ApiLocalDuplicateConflict | undefined;
  if (
    status === 409 &&
    backendCode === "LOCAL_DUPLICATE_CONFIRMATION_REQUIRED" &&
    body &&
    typeof body === "object"
  ) {
    const values = body as Record<string, unknown>;
    const receptionName =
      typeof values.receptionName === "string" && values.receptionName.trim()
        ? values.receptionName.slice(0, 150)
        : "tiệc đang chọn";
    const rawCandidates = Array.isArray(values.candidates) ? values.candidates : [];
    const candidates: ApiLocalDuplicateCandidate[] = [];
    for (const item of rawCandidates) {
      if (!item || typeof item !== "object") continue;
      const rec = item as Record<string, unknown>;
      if (typeof rec.partyId !== "string" || typeof rec.recipientName !== "string") continue;
      candidates.push({
        partyId: rec.partyId,
        guestId: typeof rec.guestId === "string" ? rec.guestId : null,
        recipientName: rec.recipientName.slice(0, 150),
        phone: typeof rec.phone === "string" ? rec.phone.slice(0, 40) : null,
        email: typeof rec.email === "string" ? rec.email.slice(0, 254) : null,
        group: typeof rec.group === "string" ? rec.group : "OTHER",
        matchedFields: Array.isArray(rec.matchedFields)
          ? rec.matchedFields.filter((f): f is string => typeof f === "string")
          : [],
        conflictingFields: Array.isArray(rec.conflictingFields)
          ? rec.conflictingFields.filter((f): f is string => typeof f === "string")
          : [],
      });
    }
    duplicateConflict = {
      ...(typeof values.receptionId === "string" ? { receptionId: values.receptionId } : {}),
      receptionName,
      candidates,
    };
  }
  return new ApiError(
    status,
    code,
    message,
    fieldErrors,
    backendCode,
    [],
    entitlement,
    capacity,
    duplicateConflict,
  );
}

export function isAbortError(error: unknown): boolean {
  return error instanceof Error && error.name === "AbortError";
}
