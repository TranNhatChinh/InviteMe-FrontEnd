import type { z } from "zod";
import type { groupKind } from "@/shared/lib/planning-groups";
import type { PrintedCardDeliveryFilter, PrintedCardTarget } from "../api/printed-cards.api";

export type PrintedCardGroupId = z.infer<typeof groupKind>;
export type PrimaryCardStatus = "HAND_DELIVERED" | "EXPORTED" | "NOT_EXPORTED";

export type PrintedCardProgress = {
  total: number;
  notExported: number;
  exported: number;
  exportedNotDelivered: number;
  handDelivered: number;
  notDelivered: number;
  notSentAny: number;
  preferPrinted: number;
  deliveredPct: number;
  exportedPendingPct: number;
  isAllDelivered: boolean;
};

export type PrintedCardGroupBucket = {
  group: PrintedCardGroupId;
  targets: PrintedCardTarget[];
  handedCount: number;
  exportedCount: number;
  totalCount: number;
};

export function resolvePrimaryCardStatus(
  target: Pick<PrintedCardTarget, "handDelivered" | "printedExportedAt">,
): PrimaryCardStatus {
  if (target.handDelivered) return "HAND_DELIVERED";
  if (target.printedExportedAt) return "EXPORTED";
  return "NOT_EXPORTED";
}

export function computePrintedProgress(
  targets: ReadonlyArray<PrintedCardTarget>,
): PrintedCardProgress {
  let notExported = 0;
  let exported = 0;
  let exportedNotDelivered = 0;
  let handDelivered = 0;
  let notDelivered = 0;
  let notSentAny = 0;
  let preferPrinted = 0;

  for (const target of targets) {
    const isOnlineSent = target.invitationSent || Boolean(target.linkSharedAt);
    const isExported = Boolean(target.printedExportedAt);
    const pref = target.deliveryPreference ?? "UNASSIGNED";
    if (isExported) {
      exported += 1;
      if (!target.handDelivered) exportedNotDelivered += 1;
    } else {
      notExported += 1;
    }
    if (target.handDelivered) {
      handDelivered += 1;
    } else {
      notDelivered += 1;
    }
    if (!isOnlineSent && !target.handDelivered) notSentAny += 1;
    if (pref === "PRINTED" || pref === "BOTH") preferPrinted += 1;
  }

  const total = targets.length;
  const denom = Math.max(1, total);
  const deliveredPct = total > 0 ? Math.min(100, Math.round((handDelivered / denom) * 100)) : 0;
  const exportedPendingPct =
    total > 0
      ? Math.min(100 - deliveredPct, Math.round((exportedNotDelivered / denom) * 100))
      : 0;

  return {
    total,
    notExported,
    exported,
    exportedNotDelivered,
    handDelivered,
    notDelivered,
    notSentAny,
    preferPrinted,
    deliveredPct,
    exportedPendingPct,
    isAllDelivered: total > 0 && handDelivered === total,
  };
}

export function groupPrintedCardTargets(
  targets: ReadonlyArray<PrintedCardTarget>,
  orderedGroups: ReadonlyArray<PrintedCardGroupId>,
): PrintedCardGroupBucket[] {
  const byGroup = new Map<PrintedCardGroupId, PrintedCardTarget[]>();
  for (const target of targets) {
    const existing = byGroup.get(target.group);
    if (existing) {
      existing.push(target);
    } else {
      byGroup.set(target.group, [target]);
    }
  }

  const buckets: PrintedCardGroupBucket[] = [];
  for (const group of orderedGroups) {
    const items = byGroup.get(group);
    if (!items || items.length === 0) continue;
    let handedCount = 0;
    let exportedCount = 0;
    for (const item of items) {
      if (item.handDelivered) handedCount += 1;
      if (item.printedExportedAt) exportedCount += 1;
    }
    buckets.push({
      group,
      targets: items,
      handedCount,
      exportedCount,
      totalCount: items.length,
    });
  }
  return buckets;
}

export function resolveAdjacentPreviewId(
  targets: ReadonlyArray<Pick<PrintedCardTarget, "receptionInvitationId">>,
  currentId: string | null,
  direction: "prev" | "next",
): string | null {
  if (targets.length === 0) return null;
  const currentIndex = currentId
    ? targets.findIndex((item) => item.receptionInvitationId === currentId)
    : -1;
  if (currentIndex < 0) {
    return targets[0]?.receptionInvitationId ?? null;
  }
  const nextIndex =
    direction === "next"
      ? (currentIndex + 1) % targets.length
      : (currentIndex - 1 + targets.length) % targets.length;
  return targets[nextIndex]?.receptionInvitationId ?? null;
}

export function resolveHandoverDefaultFilter(
  progress: Pick<PrintedCardProgress, "exportedNotDelivered" | "notDelivered">,
): PrintedCardDeliveryFilter {
  if (progress.exportedNotDelivered > 0) return "EXPORTED_NOT_DELIVERED";
  if (progress.notDelivered > 0) return "NOT_DELIVERED";
  return "ALL";
}

function escapeCsvCell(raw: string): string {
  const trimmed = raw.replace(/\r?\n/g, " ");
  const safe = /^[=+\-@\t\r]/.test(trimmed) ? `'${trimmed}` : trimmed;
  if (/[",]/.test(safe)) {
    return `"${safe.replace(/"/g, '""')}"`;
  }
  return safe;
}

export function buildHandoverChecklistCsv(
  targets: ReadonlyArray<PrintedCardTarget>,
  options: {
    headers: [string, string, string, string, string, string, string, string];
    groupLabel: (group: PrintedCardGroupId) => string;
    statusLabel: (status: PrimaryCardStatus) => string;
    yesLabel: string;
    noLabel: string;
  },
): string {
  const rows: string[] = [options.headers.map(escapeCsvCell).join(",")];
  targets.forEach((target, index) => {
    const displayName = target.honorific?.trim()
      ? `${target.honorific.trim()} ${target.recipientName}`
      : target.recipientName;
    const status = resolvePrimaryCardStatus(target);
    const hasOnline = target.invitationSent || Boolean(target.linkSharedAt);
    rows.push(
      [
        String(index + 1),
        displayName,
        options.groupLabel(target.group),
        String(target.expectedPeople),
        target.phone?.trim() ?? "",
        options.statusLabel(status),
        hasOnline ? options.yesLabel : options.noLabel,
        target.handDelivered ? options.yesLabel : "",
      ]
        .map(escapeCsvCell)
        .join(","),
    );
  });
  return `\uFEFF${rows.join("\r\n")}`;
}
