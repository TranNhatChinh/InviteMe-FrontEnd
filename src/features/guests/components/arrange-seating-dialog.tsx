"use client";

import { useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { Sparkles } from "lucide-react";
import { useRuntime } from "@/core/config/runtime";
import { ApiError } from "@/core/api/api-error";
import { Button } from "@/shared/ui/button";
import { Modal } from "@/shared/ui/modal";
import {
  previewSeatingArrangement,
  type ArrangeSeatingInput,
  type CanvasLayout,
  type SeatingArrangementPreview,
  type SeatingPlan,
} from "../api/planning-seating.api";
import {
  seatChangeKey,
  seatingArrangementChanges,
  type SeatChange,
} from "../utils/seating-arrangement-changes";
import { SeatChangeIcon, SeatingArrangementFloor } from "./seating-arrangement-floor";
import type { SeatingCanvasObject } from "./seating-object-palette";

export function ArrangeSeatingDialog({
  plan,
  disabled,
  onApply,
  saveError,
  receptionId,
  objects,
  getCanvasLayout,
  openRequest = 0,
}: {
  plan: SeatingPlan;
  disabled: boolean;
  onApply: (input: ArrangeSeatingInput) => Promise<boolean>;
  saveError?: string;
  receptionId?: string;
  objects: SeatingCanvasObject[];
  getCanvasLayout: () => CanvasLayout | undefined;
  openRequest?: number;
}) {
  const { t } = useTranslation("guestPlanning", { keyPrefix: "arrangement" });
  const { api } = useRuntime();
  const [open, setOpen] = useState(false);
  const [allowCrossGroupFill, setAllowCrossGroupFill] = useState(false);
  const [busy, setBusy] = useState(false);
  const [applying, setApplying] = useState(false);
  const [error, setError] = useState("");
  const [canvasLayout, setCanvasLayout] = useState<SeatingPlan["canvasLayout"]>(undefined);
  const [selected, setSelected] = useState<string | null>(null);
  const [result, setResult] = useState<{
    source: string;
    crossGroup: boolean;
    proposal: SeatingArrangementPreview;
  } | null>(null);
  const request = useRef<AbortController | null>(null);
  const seatButtons = useRef(new Map<string, HTMLButtonElement>());
  const detailButtons = useRef(new Map<string, HTMLButtonElement>());
  const lastOpenRequest = useRef(openRequest);
  useEffect(() => () => request.current?.abort(), []);

  const source = open ? JSON.stringify(plan) : "";
  const proposal =
    result?.source === source && result.crossGroup === allowCrossGroupFill
      ? result.proposal
      : null;
  const changes = proposal
    ? seatingArrangementChanges(plan, proposal)
    : new Map<string, SeatChange>();
  const hasChanges = changes.size > 0;
  const guestNames = new Map(plan.guests.map((guest) => [guest.id, guest.recipientName]));
  const places = new Map(plan.places.map((place) => [place.id, place]));
  const tableNames = new Map(plan.tables.map((table) => [table.id, table.name]));
  const orderedChanges = [...changes.values()].sort(
    (a, b) =>
      (tableNames.get(a.tableId) ?? "").localeCompare(tableNames.get(b.tableId) ?? "", undefined, {
        numeric: true,
      }) || a.seatNumber - b.seatNumber,
  );
  function placeName(guestId: string) {
    const place = places.get(guestId);
    return place?.person?.fullName ?? (place && guestNames.get(place.receptionInvitationId)) ?? t("unnamed");
  }
  async function load(crossGroup = allowCrossGroupFill) {
    request.current?.abort();
    const controller = new AbortController();
    request.current = controller;
    setBusy(true);
    setError("");
    setResult(null);
    setSelected(null);
    setCanvasLayout(getCanvasLayout() ?? plan.canvasLayout);
    try {
      const next = await previewSeatingArrangement(
        api,
        plan.weddingId,
        {
          expectedVersion: plan.version,
          ...(crossGroup ? { allowCrossGroupFill: true } : {}),
        },
        controller.signal,
        receptionId,
      );
      if (!controller.signal.aborted)
        setResult({ source: JSON.stringify(plan), crossGroup, proposal: next });
    } catch (e) {
      if (!controller.signal.aborted)
        setError(t(e instanceof ApiError && e.status === 409 ? "stale" : "failed"));
    } finally {
      if (!controller.signal.aborted) setBusy(false);
    }
  }
  useEffect(() => {
    if (openRequest > lastOpenRequest.current) {
      lastOpenRequest.current = openRequest;
      setOpen(true);
      setAllowCrossGroupFill(true);
      void load(true);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [openRequest]);
  function close() {
    if (applying) return;
    request.current?.abort();
    setBusy(false);
    setOpen(false);
    setResult(null);
    setSelected(null);
    setError("");
  }
  async function apply() {
    if (!proposal || !hasChanges) return;
    setApplying(true);
    setError("");
    try {
      if (
        await onApply({
          expectedVersion: proposal.sourceVersion,
          sourceFingerprint: proposal.sourceFingerprint,
          algorithmVersion: proposal.algorithmVersion,
          ...(allowCrossGroupFill ? { allowCrossGroupFill: true } : {}),
        })
      ) {
        setOpen(false);
        setResult(null);
      } else {
        setResult(null);
        setError(t("applyFailed"));
      }
    } finally {
      setApplying(false);
    }
  }

  const remaining =
    proposal?.unassigned.reduce((total, party) => total + party.guestIds.length, 0) ?? 0;
  const settled = !!proposal && !hasChanges && remaining === 0;
  const showDetails = hasChanges || remaining > 0 || !!proposal?.warnings.length;
  return (
    <>
      <Button
        type="button"
        disabled={disabled}
        onClick={() => {
          setOpen(true);
          void load();
        }}
      >
        <Sparkles className="size-4" />
        {t("title")}
      </Button>
      <Modal
        open={open}
        onClose={close}
        title={t("title")}
        size={settled ? "small" : "wide"}
        className={
          settled
            ? undefined
            : "h-[92dvh] [&>div]:flex [&>div]:flex-1 [&>div]:flex-col [&>div]:overflow-hidden [&>div]:p-0"
        }
      >
        {open && settled && <p role="status">{t("allSeated")}</p>}
        {open && !settled && (
          <>
            <div
              className="shrink-0 space-y-1 border-b bg-card px-4 py-3 text-sm sm:px-5"
              aria-busy={busy || applying}
            >
              {busy && <p role="status">{t("loading")}</p>}
              {!busy && (error || (!proposal && saveError)) && (
                <p role="alert" className="text-destructive">
                  {error || saveError}
                </p>
              )}
              {result && !proposal && (
                <p role="alert" className="text-destructive">
                  {t("stale")}
                </p>
              )}
              {proposal && (
                <div role="status" className="space-y-1.5">
                  <p className="font-medium">
                    {t("summary", {
                      added: proposal.newlyAssignedCount,
                      preserved: proposal.preservedCount,
                      released: proposal.releasedAssignments.length,
                      remaining,
                    })}
                  </p>
                  {hasChanges && <p className="text-xs text-muted-foreground">{t("notSaved")}</p>}
                  <label className="inline-flex cursor-pointer items-center gap-2 pt-0.5 text-xs text-foreground">
                    <input
                      type="checkbox"
                      className="size-4 accent-primary"
                      checked={allowCrossGroupFill}
                      disabled={busy || applying}
                      onChange={(event) => {
                        const next = event.target.checked;
                        setAllowCrossGroupFill(next);
                        void load(next);
                      }}
                    />
                    <span>{t("allowCrossGroupFill")}</span>
                  </label>
                </div>
              )}
            </div>
            <div className="flex min-h-0 flex-1 flex-col md:flex-row">
              <SeatingArrangementFloor
                plan={{
                  ...plan,
                  canvasLayout,
                  assignments: proposal?.assignments ?? plan.assignments,
                }}
                objects={objects}
                changes={changes}
                selected={selected}
                placeName={placeName}
                onSelect={(key) => {
                  setSelected(key);
                  detailButtons.current
                    .get(key)
                    ?.scrollIntoView({ block: "nearest", inline: "nearest" });
                }}
                registerSeat={(key, element) => {
                  if (element) seatButtons.current.set(key, element);
                  else seatButtons.current.delete(key);
                }}
              />
              {proposal && showDetails && (
                <aside className="max-h-[28dvh] shrink-0 space-y-3 overflow-y-auto border-t bg-card p-3 text-sm md:max-h-none md:w-72 md:border-t-0 md:border-l">
                  {hasChanges && (
                    <section>
                      <h3 className="mb-2 font-semibold">{t("changedSeats")}</h3>
                      <ul className="space-y-1.5">
                        {orderedChanges.map((change) => {
                          const { tableId, seatNumber, releasedGuestId, addedGuestId } = change;
                          const key = seatChangeKey(tableId, seatNumber);
                          return (
                            <li key={key}>
                              <button
                                type="button"
                                aria-pressed={selected === key}
                                className="flex w-full items-start gap-2 rounded-lg border p-2 text-left hover:bg-muted aria-pressed:border-primary aria-pressed:bg-primary/10"
                                onClick={() => {
                                  setSelected(key);
                                  seatButtons.current.get(key)?.focus();
                                }}
                                ref={(element) => {
                                  if (element) detailButtons.current.set(key, element);
                                  else detailButtons.current.delete(key);
                                }}
                              >
                                <SeatChangeIcon change={change} />
                                <span className="min-w-0 break-words">
                                  <span className="block font-semibold">
                                    {t("seatChangeLabel", {
                                      table: tableNames.get(tableId),
                                      seat: seatNumber,
                                    })}
                                  </span>
                                  {releasedGuestId && (
                                    <span className="block text-xs">
                                      {t("releaseGuest", { name: placeName(releasedGuestId) })}
                                    </span>
                                  )}
                                  {addedGuestId && (
                                    <span className="block text-xs">
                                      {t("assignGuest", { name: placeName(addedGuestId) })}
                                    </span>
                                  )}
                                </span>
                              </button>
                            </li>
                          );
                        })}
                      </ul>
                    </section>
                  )}
                  {remaining > 0 && (
                    <section className="rounded-lg border border-amber-300 p-2">
                      <h3 className="font-semibold">{t("unassigned")}</h3>
                      <ul className="mt-1 space-y-1.5 text-xs">
                        {proposal.unassigned.map((party) => (
                          <li key={party.receptionInvitationId}>
                            {guestNames.get(party.receptionInvitationId)} ({party.guestIds.length}) ·{" "}
                            {t(`issues.${party.code}`)}
                          </li>
                        ))}
                      </ul>
                    </section>
                  )}
                  {proposal.warnings.map((warning) => (
                    <p key={warning} className="text-xs text-muted-foreground">
                      {t(`warnings.${warning}`)}
                    </p>
                  ))}
                </aside>
              )}
            </div>
            <div className="flex shrink-0 justify-end gap-2 border-t bg-card px-4 py-3 sm:px-5">
              <Button
                type="button"
                variant="outline"
                disabled={disabled || busy || applying}
                onClick={() => void load()}
              >
                {t("recalculate")}
              </Button>
              {hasChanges && (
                <Button
                  type="button"
                  disabled={disabled || busy || applying}
                  onClick={() => void apply()}
                >
                  {applying ? t("applying") : t("apply")}
                </Button>
              )}
            </div>
          </>
        )}
      </Modal>
    </>
  );
}
