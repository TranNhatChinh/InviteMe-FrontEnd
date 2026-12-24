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
