"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { CheckCircle2, MapPin, Search, X } from "lucide-react";
import { Button } from "@/shared/ui/button";
import { Input } from "@/shared/ui/input";
import { Modal } from "@/shared/ui/modal";
import type { SeatingPlan } from "../api/planning-seating.api";
import { searchSeatedGuests, type SeatedSearchHit } from "../utils/seating-search-and-undo";

export function SeatingQuickFind({
  plan,
  onLocateSeat,
  compact = false,
}: {
  plan: SeatingPlan;
  onLocateSeat: (tableId: string, seatNumber: number, placeId: string | null) => void;
  compact?: boolean;
}) {
  const { t } = useTranslation("guestPlanning", { keyPrefix: "seating.quickFind" });
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    function onKeyDown(event: KeyboardEvent) {
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "k") {
        event.preventDefault();
        setOpen(true);
      }
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

  useEffect(() => {
    if (!open) return;
    const frame = requestAnimationFrame(() => inputRef.current?.focus());
    return () => cancelAnimationFrame(frame);
  }, [open]);

  const hits = useMemo(
    () => (open ? searchSeatedGuests(plan, query, 12) : []),
    [open, plan, query],
  );

  function selectHit(hit: SeatedSearchHit) {
    setOpen(false);
    setQuery("");
    onLocateSeat(hit.tableId, hit.seatNumber, hit.placeId);
  }

  return (
    <>
      {compact ? (
        <Button
          type="button"
          size="icon"
          variant="outline"
          className="size-8 rounded-full"
          onClick={() => setOpen(true)}
          aria-label={t("triggerAria")}
          title={`${t("trigger")} (Ctrl K)`}
        >
          <Search className="size-3.5" aria-hidden="true" />
        </Button>
      ) : (
        <Button
          type="button"
          size="sm"
          variant="outline"
          className="gap-1.5"
          onClick={() => setOpen(true)}
          aria-label={t("triggerAria")}
        >
          <Search className="size-4" aria-hidden="true" />
          <span className="hidden sm:inline">{t("trigger")}</span>
          <kbd className="hidden rounded border bg-muted px-1 py-0.5 font-sans text-[10px] text-muted-foreground lg:inline">
            Ctrl K
          </kbd>
        </Button>
      )}

      <Modal open={open} onClose={() => setOpen(false)} title={t("title")} size="small">
        <div className="space-y-3">
          <div className="relative">
            <Search
              className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground"
              aria-hidden="true"
            />
            <Input
              ref={inputRef}
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === "Enter" && hits[0]) {
                  event.preventDefault();
                  selectHit(hits[0]);
                }
              }}
              placeholder={t("placeholder")}
              aria-label={t("placeholder")}
              className="pl-9 pr-9"
            />
            {query && (
              <button
                type="button"
                aria-label={t("clear")}
                onClick={() => {
                  setQuery("");
                  inputRef.current?.focus();
                }}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded p-1 text-muted-foreground hover:bg-muted"
              >
                <X className="size-3.5" aria-hidden="true" />
              </button>
            )}
          </div>

          {!query.trim() ? (
            <p className="py-4 text-center text-xs text-muted-foreground">{t("hint")}</p>
          ) : hits.length === 0 ? (
            <p className="py-4 text-center text-xs text-muted-foreground">{t("noResults")}</p>
          ) : (
            <ul className="max-h-72 space-y-1.5 overflow-y-auto">
              {hits.map((hit) => (
                <li key={hit.key}>
                  <button
                    type="button"
                    onClick={() => selectHit(hit)}
                    className="flex w-full items-center justify-between gap-2 rounded-xl border bg-card px-3 py-2 text-left text-xs transition-colors hover:border-primary/40 hover:bg-primary/5 focus-visible:outline-2 focus-visible:outline-primary"
                  >
                    <span className="min-w-0 flex-1">
                      <span className="flex items-center gap-1.5 truncate font-semibold text-foreground">
                        <span className="truncate">{hit.guestName}</span>
                        {hit.isWalkIn && (
                          <span className="shrink-0 rounded-full bg-violet-100 px-1.5 py-0.5 text-[10px] font-medium text-violet-800">
                            {t("walkInTag")}
                          </span>
                        )}
                        {hit.isCheckedIn && (
                          <CheckCircle2
                            className="size-3.5 shrink-0 text-emerald-600"
                            aria-hidden="true"
                          />
                        )}
                      </span>
                      {hit.invitationName && hit.invitationName !== hit.guestName && (
                        <span className="block truncate text-[11px] text-muted-foreground">
                          {hit.invitationName}
                        </span>
                      )}
                    </span>
                    <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-primary/10 px-2 py-0.5 font-semibold text-primary tabular-nums">
                      <MapPin className="size-3" aria-hidden="true" />
                      {hit.tableName} · #{hit.seatNumber}
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
      </Modal>
    </>
  );
}
