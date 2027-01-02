export type TemplateChannelFilter = "all" | "online" | "print";
export type WeddingTemplateTab = "online" | "print";
export type TemplatePickerMode = "online" | "print";
export type PrintDesignState = "none" | "draft" | "changed" | "outdated" | "ready";

export function parseTemplateChannelFilter(raw: string | null | undefined): TemplateChannelFilter {
  if (raw === "online" || raw === "print" || raw === "all") return raw;
  return "all";
}

export function parseWeddingTemplateTab(raw: string | null | undefined): WeddingTemplateTab {
  return raw === "print" ? "print" : "online";
}

export function parseTemplatePickerMode(raw: string | null | undefined): TemplatePickerMode {
  return raw === "print" ? "print" : "online";
}

export function resolvePrintDesignState(
  design?: {
    isActive: boolean;
    outdated: boolean;
    hasUnfinalizedChanges: boolean;
  } | null,
): PrintDesignState {
  if (!design) return "none";
  if (!design.isActive) return "draft";
  if (design.outdated) return "outdated";
  if (design.hasUnfinalizedChanges) return "changed";
  return "ready";
}

export function formatCardSizeCm(size: string): string {
  const parts = size.split("x").map((mm) => Number(mm) / 10);
  if (parts.length !== 2 || parts.some((n) => !Number.isFinite(n) || n <= 0)) {
    return size;
  }
  return `${parts[0]} × ${parts[1]} cm`;
}

export function buildPaperStudioHref({
  weddingId,
  receptionId,
  paperTemplate,
}: {
  weddingId: string;
  receptionId?: string | null;
  paperTemplate?: string | null;
}): string {
  const encodedWedding = encodeURIComponent(weddingId);
  const base = receptionId
    ? `/weddings/${encodedWedding}/receptions/${encodeURIComponent(receptionId)}/studio`
    : `/weddings/${encodedWedding}/studio`;
  const params = new URLSearchParams({ mode: "print" });
  if (paperTemplate?.trim()) {
    params.set("paperTemplate", paperTemplate.trim());
  }
  return `${base}?${params.toString()}`;
}

export function buildTemplatePickerHref(base: string, mode: TemplatePickerMode): string {
  return mode === "print"
    ? `${base}/invitation-templates?mode=print`
    : `${base}/invitation-templates`;
}
