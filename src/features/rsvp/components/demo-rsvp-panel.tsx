"use client";

import { useEffect, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import { ApiError } from "@/core/api/api-error";
import { useRuntime } from "@/core/config/runtime";
import { usePermission } from "@/shared/components/permission-guard";
import { useReceptionScope } from "@/shared/layout/reception-scope-context";
import { Button } from "@/shared/ui/button";
import { Modal } from "@/shared/ui/modal";
import {
  demoGiftGroups,
  demoRsvpInputSchema,
  demoRsvpKey,
  getDemoRsvp,
  startDemoRsvp,
  type DemoRsvpInput,
} from "../api/demo-rsvp.api";
import { hostRsvpKeys } from "../api/host-rsvp.api";

const initial: DemoRsvpInput = {
  delaySeconds: 0.02,
  recordGifts: true,
  defaultGiftAmount: 500_000,
  giftAmounts: {
    FAMILY: 2_000_000,
    RELATIVES: 1_000_000,
    FRIENDS: 500_000,
    COLLEAGUES: 500_000,
    PARTNERS: 1_000_000,
    NEIGHBORS: 500_000,
    VIP: 2_000_000,
    OTHER: 500_000,
  },
};
const field = "h-10 w-full rounded-lg border bg-background px-3 text-sm";

export function DemoRsvpPanel({
  weddingId,
  compact = false,
}: {
  weddingId: string;
  compact?: boolean;
}) {
  const { isOwner } = usePermission();
  const scope = useReceptionScope();
  if (!isOwner || !scope || scope.weddingId !== weddingId) return null;
  return (
    <DemoRsvpControls
      key={scope.receptionId}
      weddingId={weddingId}
      receptionId={scope.receptionId}
      compact={compact}
    />
  );
}

function DemoRsvpControls({
  weddingId,
  receptionId,
  compact,
}: {
  weddingId: string;
  receptionId: string;
  compact: boolean;
}) {
  const { t } = useTranslation("guests");
  const { api } = useRuntime();
  const cache = useQueryClient();
  const [input, setInput] = useState<DemoRsvpInput>(initial);
  const [open, setOpen] = useState(false);
  const queryKey = demoRsvpKey(weddingId, receptionId);
  const status = useQuery({
    queryKey,
    queryFn: ({ signal }) => getDemoRsvp(api, weddingId, receptionId, signal),
    retry: false,
    refetchInterval: (query) =>
      ["QUEUED", "RUNNING"].includes(query.state.data?.status ?? "") ? 3000 : false,
  });
  const run = useMutation({
    mutationFn: () => startDemoRsvp(api, weddingId, receptionId, input),
    onSuccess: (data) => {
      cache.setQueryData(queryKey, data);
      if (compact) setOpen(false);
    },
    onError: () => {
      void status.refetch();
    },
  });
  const data = status.data;
  const processed = data?.processed;
  const failed = data?.failed;
  const phase = data?.status;
  useEffect(() => {
    if (phase && phase !== "NOT_STARTED") {
      void cache.invalidateQueries({ queryKey: hostRsvpKeys.all(weddingId) });
    }
  }, [cache, weddingId, processed, failed, phase]);

  // Availability is decided by the deployed backend and the selected wedding, not by a local build flag.
  if (status.error instanceof ApiError && [403, 404].includes(status.error.status)) return null;
  if (!data) {
    if (!status.isError) return null;
    return (
      <p role="alert" className="text-sm text-destructive">
        {t("demoRsvp.loadError")}{" "}
        <Button variant="ghost" onClick={() => void status.refetch()}>
          {t("demoRsvp.retry")}
        </Button>
      </p>
    );
  }
  const busy = run.isPending || ["QUEUED", "RUNNING"].includes(data.status);
  const valid = demoRsvpInputSchema.safeParse(input).success;
  const progress = data.total ? Math.round(((data.processed + data.failed) / data.total) * 100) : 0;
  const errorCode = run.error instanceof ApiError ? run.error.backendCode : data.errorCode;
  const errors: Record<string, string> = {
    DEMO_GUESTS_INVALID: "guests",
    DEMO_RSVP_NOT_OPEN: "closed",
    DEMO_REAL_RESPONSE_EXISTS: "realResponse",
    DEMO_REAL_GIFT_EXISTS: "realGift",
    DEMO_ALREADY_RUNNING: "running",
    DEMO_MANIFEST_CHANGED: "changed",
    DEMO_RESPONSE_CHANGED: "changed",
    DEMO_TARGET_CHANGED: "changed",
    DEMO_RESPONSE_QUEUED: "closed",
    DEMO_INPUT_INVALID: "input",
    IDEMPOTENCY_KEY_REUSED: "amountChanged",
    DEMO_RECEPTION_INVALID: "closed",
  };
  const panel = (
    <section aria-label={t("demoRsvp.title")} className="space-y-4 rounded-xl border bg-card p-5">
      <div>
        <h2 className="font-display text-xl">{t("demoRsvp.title")}</h2>
        <p className="mt-1 text-sm text-muted-foreground">{t("demoRsvp.description")}</p>
      </div>
      <details>
        <summary className="cursor-pointer text-sm font-medium">{t("demoRsvp.settings")}</summary>
        <fieldset disabled={busy} className="mt-4 space-y-4">
          <label className="block text-sm">
            {t("demoRsvp.delay")}
            <input
              className={field}
              type="number"
              min={0}
              max={60}
              step={0.01}
              value={input.delaySeconds}
              onChange={(e) => setInput({ ...input, delaySeconds: Number(e.target.value) })}
            />
          </label>
          <label className="flex items-center gap-2 text-sm">
            <input
              type="checkbox"
              checked={input.recordGifts}
              onChange={(e) => setInput({ ...input, recordGifts: e.target.checked })}
            />
            {t("demoRsvp.recordGifts")}
          </label>
          {input.recordGifts && (
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
              {demoGiftGroups.map((group) => (
                <label key={group} className="text-sm">
                  {t(`demoRsvp.groups.${group}`)} (VND)
                  <input
                    className={field}
                    type="number"
                    min={10000}
                    max={100000000}
                    step={10000}
                    value={input.giftAmounts[group] ?? input.defaultGiftAmount}
                    onChange={(e) =>
                      setInput({
                        ...input,
                        giftAmounts: { ...input.giftAmounts, [group]: Number(e.target.value) },
                      })
                    }
                  />
                </label>
              ))}
            </div>
          )}
        </fieldset>
      </details>
      {!valid && (
        <p role="alert" className="text-sm text-destructive">
          {t("demoRsvp.errors.input")}
        </p>
      )}
      {data.status !== "NOT_STARTED" && (
        <div role="status" aria-live="polite" className="space-y-2 text-sm">
          <p>
            {t(`demoRsvp.status.${data.status}`)} —{" "}
            {t("demoRsvp.progress", {
              processed: data.processed,
              total: data.total,
              failed: data.failed,
            })}
          </p>
          <progress
            className="h-2 w-full accent-primary"
            aria-label={t("demoRsvp.title")}
            value={progress}
            max={100}
          />
          <p className="text-muted-foreground">
            {t("demoRsvp.declined", { count: data.declinedTarget })}
          </p>
          {data.elapsedMilliseconds != null && (
            <p>
              {t("demoRsvp.duration", { seconds: (data.elapsedMilliseconds / 1000).toFixed(1) })}
            </p>
          )}
        </div>
      )}
      {(run.isError || data.failed > 0 || data.status === "FAILED") && (
        <p role="alert" className="text-sm text-destructive">
          {t(`demoRsvp.errors.${errorCode ? (errors[errorCode] ?? "generic") : "generic"}`)}
        </p>
      )}
      {status.isError && (
        <p role="alert" className="text-sm text-destructive">
          {t("demoRsvp.loadError")}
        </p>
      )}
      <div className="flex flex-wrap items-center gap-3">
        <Button disabled={busy || !valid || status.isError} onClick={() => run.mutate()}>
          {busy
            ? t("demoRsvp.running")
            : data.status === "NOT_STARTED"
              ? t("demoRsvp.start")
              : t("demoRsvp.rerun")}
        </Button>
        <p className="text-sm text-muted-foreground">{t("demoRsvp.background")}</p>
      </div>
    </section>
  );
  if (!compact) return panel;
  return (
    <>
      <Button size="sm" variant="outline" onClick={() => setOpen(true)}>
        {busy ? `${t("demoRsvp.running")} ${data.processed}/${data.total}` : t("demoRsvp.title")}
      </Button>
      <Modal open={open} onClose={() => setOpen(false)} title={t("demoRsvp.title")}>
        {panel}
      </Modal>
    </>
  );
}
