"use client";

import { useState } from "react";
import Link from "next/link";
import { useTranslation } from "react-i18next";
import { AlertTriangle, Crown, GitMerge, MapPin } from "lucide-react";
import { Modal } from "@/shared/ui/modal";
import { Button } from "@/shared/ui/button";
import { formatNumber } from "@/i18n/format";
import { useLanguage } from "@/i18n/language-context";
import type { OperationalSeatingAlerts } from "../utils/seating-live-alerts";

export function SeatingLiveAlertsModal({
  open,
  onClose,
  alerts,
  checkInHref,
  onLocateTable,
  onMergeTables,
  merging = false,
}: {
  open: boolean;
  onClose: () => void;
  alerts: OperationalSeatingAlerts;
  checkInHref?: string;
  onLocateTable: (tableId: string) => void;
  onMergeTables?: (sourceTableId: string, targetTableId: string) => Promise<void> | void;
  merging?: boolean;
}) {
  const { t } = useTranslation("guestPlanning", { keyPrefix: "seating.live.alerts" });
  const { language } = useLanguage();
  const [confirmKey, setConfirmKey] = useState<string | null>(null);

  return (
    <Modal open={open} onClose={onClose} title={t("title")} size="side">
      <div className="space-y-5 text-sm">
        <p className="text-xs text-muted-foreground">
          {alerts.minutesSinceStart !== null
            ? t("startedMinutesAgo", { minutes: formatNumber(alerts.minutesSinceStart, language) })
            : t("subtitle")}
        </p>

        {alerts.mergeOpportunities.length > 0 && (
          <section className="space-y-2">
            <h3 className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wide text-emerald-800">
              <GitMerge className="size-3.5" aria-hidden="true" />
              {t("mergeTitle")}
            </h3>
            <ul className="space-y-2">
              {alerts.mergeOpportunities.map((pair) => (
                <li
                  key={`${pair.firstTableId}:${pair.secondTableId}`}
                  className="rounded-xl border border-emerald-200 bg-emerald-50/60 p-3 text-xs text-emerald-950"
                >
                  <p className="font-medium">
                    {t("mergeSuggestion", {
                      first: pair.firstTableName,
                      second: pair.secondTableName,
                      arrived: formatNumber(pair.combinedArrived, language),
                      people: formatNumber(pair.combinedPeople, language),
                      capacity: formatNumber(pair.targetCapacity, language),
                    })}
                  </p>
                  <div className="mt-2 flex flex-wrap gap-1.5">
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      className="h-7 bg-white px-2 text-xs"
                      onClick={() => {
                        onClose();
                        onLocateTable(pair.firstTableId);
                      }}
                    >
                      <MapPin className="size-3" aria-hidden="true" />
                      {pair.firstTableName}
                    </Button>
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      className="h-7 bg-white px-2 text-xs"
                      onClick={() => {
                        onClose();
                        onLocateTable(pair.secondTableId);
                      }}
                    >
                      <MapPin className="size-3" aria-hidden="true" />
                      {pair.secondTableName}
                    </Button>
                    {onMergeTables && (
                      confirmKey === `${pair.firstTableId}:${pair.secondTableId}` ? (
                        <div className="mt-1.5 flex w-full flex-wrap items-center justify-between gap-2 rounded-lg border border-emerald-300 bg-white p-2 text-[11px]">
                          <span className="text-emerald-950">
                            {t("mergeConfirmHint", {
                              source: pair.secondTableName,
                              target: pair.firstTableName,
                            })}
                          </span>
                          <div className="flex gap-1.5">
                            <Button
                              type="button"
                              size="sm"
                              variant="outline"
                              className="h-7 px-2 text-xs"
                              disabled={merging}
                              onClick={() => setConfirmKey(null)}
                            >
                              {t("cancel")}
                            </Button>
                            <Button
                              type="button"
                              size="sm"
                              className="h-7 px-2.5 text-xs"
                              disabled={merging}
                              onClick={() => {
                                setConfirmKey(null);
                                void Promise.resolve(
                                  onMergeTables(pair.secondTableId, pair.firstTableId),
                                ).then(() => onClose());
                              }}
                            >
                              <GitMerge className="size-3" aria-hidden="true" />
                              {t("mergeConfirmAction")}
                            </Button>
                          </div>
                        </div>
                      ) : (
                        <Button
                          type="button"
                          size="sm"
                          className="ml-auto h-7 px-2.5 text-xs"
                          disabled={merging}
                          onClick={() =>
                            setConfirmKey(`${pair.firstTableId}:${pair.secondTableId}`)
                          }
                        >
                          <GitMerge className="size-3" aria-hidden="true" />
                          {t("mergeNow", {
                            source: pair.secondTableName,
                            target: pair.firstTableName,
                          })}
                        </Button>
                      )
                    )}
                  </div>
                </li>
              ))}
            </ul>
          </section>
        )}

        <section className="space-y-2">
          <h3 className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wide text-amber-800">
            <AlertTriangle className="size-3.5" aria-hidden="true" />
            {t("underfilledTitle", {
              count: formatNumber(alerts.underfilledTables.length, language),
            })}
          </h3>
          {alerts.underfilledTables.length === 0 ? (
            <p className="rounded-lg border border-dashed p-3 text-xs text-muted-foreground">
              {t("noUnderfilled")}
            </p>
          ) : (
            <ul className="space-y-2">
              {alerts.underfilledTables.map((table) => (
                <li key={table.tableId}>
                  <button
                    type="button"
                    onClick={() => {
                      onClose();
                      onLocateTable(table.tableId);
                    }}
                    className="flex w-full items-center justify-between gap-3 rounded-xl border bg-card p-3 text-left transition-colors hover:bg-muted/60"
                  >
                    <div className="min-w-0">
                      <p className="truncate font-semibold text-foreground">{table.tableName}</p>
                      <p className="text-xs text-muted-foreground">
                        {t("underfilledDetail", {
                          arrived: formatNumber(table.arrived, language),
                          assigned: formatNumber(table.assigned, language),
                          absent: formatNumber(table.absentCount, language),
                        })}
                      </p>
                    </div>
                    <span className="shrink-0 rounded-full bg-amber-100 px-2 py-0.5 text-xs font-semibold text-amber-900 tabular-nums">
                      {formatNumber(table.rate, language)}%
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </section>

        <section className="space-y-2">
          <div className="flex items-center justify-between gap-2">
            <h3 className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wide text-rose-800">
              <Crown className="size-3.5" aria-hidden="true" />
              {t("missingVipTitle", {
                count: formatNumber(alerts.missingVipGuests.length, language),
              })}
            </h3>
            {checkInHref && alerts.missingVipGuests.length > 0 && (
              <Link
                href={checkInHref}
                onClick={onClose}
                className="text-xs font-medium text-primary hover:underline"
              >
                {t("openCheckIn")}
              </Link>
            )}
          </div>
          {alerts.missingVipGuests.length === 0 ? (
            <p className="rounded-lg border border-dashed p-3 text-xs text-muted-foreground">
              {t("noMissingVip")}
            </p>
          ) : (
            <ul className="space-y-2">
              {alerts.missingVipGuests.map((guest) => (
                <li
                  key={guest.receptionInvitationId}
                  className="flex items-center justify-between gap-3 rounded-xl border bg-card p-3"
                >
                  <div className="min-w-0">
                    <p className="truncate font-semibold text-foreground">{guest.displayName}</p>
                    <p className="text-xs text-muted-foreground">
                      {guest.tableNames.length > 0
                        ? guest.tableNames.join(", ")
                        : t("unseatedGuest")}
                    </p>
                  </div>
                  <span className="shrink-0 rounded-full bg-rose-100 px-2 py-0.5 text-[11px] font-semibold text-rose-800 tabular-nums">
                    {t("missingCount", {
                      missing: formatNumber(guest.missingCount, language),
                      total: formatNumber(guest.totalCount, language),
                    })}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>
    </Modal>
  );
}
