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
  receptionId?: string;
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
    ((status === 403 && backendCode === "PLAN_LIMIT_REACHED") ||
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
  return new ApiError(status, code, message, fieldErrors, backendCode, [], entitlement, capacity);
}

export function isAbortError(error: unknown): boolean {
  return error instanceof Error && error.name === "AbortError";
}
