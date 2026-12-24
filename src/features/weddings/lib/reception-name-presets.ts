export const MAX_RECEPTION_NAME_LENGTH = 120;

export const PRIMARY_RECEPTION_NAME_PRESETS = [
  "Tiệc nhà trai",
  "Tiệc nhà gái",
  "Tiệc chung",
  "Lễ Vu Quy",
  "Lễ Thành Hôn",
  "Tiệc báo hỷ",
] as const;

export const EXTENDED_RECEPTION_NAME_PRESETS = [
  "Lễ Tân Hôn",
  "Lễ Đính Hôn",
  "Tiệc thân mật",
  "Tiệc bạn bè",
  "After Party",
  "Tiệc cưới tại nhà hàng",
] as const;

export const DUPLICATE_NAME_SUFFIX_SUGGESTIONS = [
  "Buổi trưa",
  "Buổi tối",
  "TP.HCM",
  "Hà Nội",
] as const;

export type ReceptionNameSuggestion = {
  label: string;
  alreadyUsed: boolean;
};

export function normalizeReceptionName(value: string): string {
  return value.normalize("NFC").trim().replace(/\s+/g, " ").toLocaleLowerCase("vi");
}

function buildUsedNameSet(
  existingNames: readonly string[],
  currentName?: string | null,
): Set<string> {
  const used = new Set<string>();
  const normalizedCurrent = currentName ? normalizeReceptionName(currentName) : "";
  let skippedCurrentOnce = false;

  for (const name of existingNames) {
    const normalized = normalizeReceptionName(name);
    if (!normalized) continue;
    if (normalizedCurrent && !skippedCurrentOnce && normalized === normalizedCurrent) {
      skippedCurrentOnce = true;
      continue;
    }
    used.add(normalized);
  }
  return used;
}

export function isDuplicateReceptionName(
  candidate: string,
  existingNames: readonly string[],
  currentName?: string | null,
): boolean {
  const normalized = normalizeReceptionName(candidate);
  if (!normalized) return false;
  return buildUsedNameSet(existingNames, currentName).has(normalized);
}

export function buildReceptionNameSuggestions(
  existingNames: readonly string[],
  currentName?: string | null,
): {
  primary: ReceptionNameSuggestion[];
  extended: ReceptionNameSuggestion[];
} {
  const used = buildUsedNameSet(existingNames, currentName);

  const mapPresets = (items: readonly string[]): ReceptionNameSuggestion[] => {
    const mapped = items.map((label) => ({
      label,
      alreadyUsed: used.has(normalizeReceptionName(label)),
    }));
    return [
      ...mapped.filter((item) => !item.alreadyUsed),
      ...mapped.filter((item) => item.alreadyUsed),
    ];
  };

  return {
    primary: mapPresets(PRIMARY_RECEPTION_NAME_PRESETS),
    extended: mapPresets(EXTENDED_RECEPTION_NAME_PRESETS),
  };
}

export function appendReceptionNameSuffix(
  baseName: string,
  suffix: string,
  maxLength = MAX_RECEPTION_NAME_LENGTH,
): string {
  const cleanBase = baseName.trim().replace(/\s+/g, " ");
  const cleanSuffix = suffix.trim().replace(/\s+/g, " ");
  if (!cleanBase) return cleanSuffix.slice(0, maxLength);
  if (!cleanSuffix) return cleanBase.slice(0, maxLength);

  const addition = ` (${cleanSuffix})`;
  const allowedBaseLength = Math.max(1, maxLength - addition.length);
  const trimmedBase = cleanBase.slice(0, allowedBaseLength).trimEnd();
  return `${trimmedBase}${addition}`.slice(0, maxLength);
}

export type ReceptionTimePreset = {
  id: "noon" | "afternoon" | "evening";
  label: string;
  welcomeTime: string;
  startTime: string;
};

export const RECEPTION_TIME_PRESETS: readonly ReceptionTimePreset[] = [
  { id: "noon", label: "Tiệc trưa", welcomeTime: "11:00", startTime: "11:30" },
  { id: "afternoon", label: "Tiệc chiều", welcomeTime: "17:00", startTime: "17:30" },
  { id: "evening", label: "Tiệc tối", welcomeTime: "17:30", startTime: "18:00" },
] as const;

export const RECEPTION_CAPACITY_PRESETS = [50, 100, 150, 200, 300, 500] as const;

export function getAvailableCapacityPresets(
  planGuestLimit: number | null | undefined,
): Array<{ value: number; exceedsLimit: boolean }> {
  return RECEPTION_CAPACITY_PRESETS.map((value) => ({
    value,
    exceedsLimit: planGuestLimit != null && value > planGuestLimit,
  }));
}

export function isValidHttpMapUrl(raw: string): boolean {
  const trimmed = raw.trim();
  if (!trimmed) return false;
  try {
    const parsed = new URL(trimmed);
    return (
      (parsed.protocol === "https:" || parsed.protocol === "http:") &&
      !parsed.username &&
      !parsed.password
    );
  } catch {
    return false;
  }
}

export type ReceptionFormReadiness = {
  hasName: boolean;
  readyForGuests: boolean;
  readyForPublish: boolean;
  completedCount: number;
  totalCount: number;
};

export function evaluateReceptionFormReadiness(input: {
  name: string;
  eventDate: string;
  startTime: string;
  venueName: string;
  maxCapacity: string;
}): ReceptionFormReadiness {
  const hasName = input.name.trim().length > 0;
  const parsedCapacity = Number(input.maxCapacity.trim());
  const readyForGuests =
    hasName &&
    input.maxCapacity.trim().length > 0 &&
    Number.isInteger(parsedCapacity) &&
    parsedCapacity >= 1;
  const readyForPublish =
    hasName &&
    input.eventDate.trim().length > 0 &&
    input.startTime.trim().length > 0 &&
    input.venueName.trim().length > 0;

  const completedCount = Number(hasName) + Number(readyForGuests) + Number(readyForPublish);
  return {
    hasName,
    readyForGuests,
    readyForPublish,
    completedCount,
    totalCount: 3,
  };
}
