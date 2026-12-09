"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import { ApiError } from "@/core/api/api-error";
import { useRuntime } from "@/core/config/runtime";
import {
  demoActiveReceptionsKey,
  demoCheckInKey,
  listDemoActiveReceptions,
} from "@/shared/api/demo-workflows.api";
import { DemoWorkflowCard, type DemoReceptionOption } from "@/shared/components/demo-workflow-card";
import { usePermission } from "@/shared/components/permission-guard";
import { useReceptionScope } from "@/shared/layout/reception-scope-context";
import { Button } from "@/shared/ui/button";
import {
  demoRsvpInputSchema,
  demoRsvpKey,
  getDemoRsvp,
  resetDemoRsvp,
  startDemoRsvp,
} from "../api/demo-rsvp.api";
import { hostRsvpKeys } from "../api/host-rsvp.api";

const field = "h-10 w-full rounded-lg border bg-background px-3 text-sm";

const DEMO_RSVP_ERRORS: Record<string, string> = {
  DEMO_GUESTS_INVALID: "guests",
  DEMO_RSVP_NOT_OPEN: "closed",
  DEMO_REAL_RESPONSE_EXISTS: "realResponse",
  DEMO_ALREADY_RUNNING: "running",
  DEMO_MANIFEST_CHANGED: "changed",
  DEMO_RESPONSE_CHANGED: "changed",
  DEMO_TARGET_CHANGED: "changed",
  DEMO_RESPONSE_QUEUED: "closed",
  DEMO_INPUT_INVALID: "input",
  DEMO_RECEPTION_INVALID: "closed",
  MULTI_RECEPTION_HUB_REQUIRED: "changed",
};

export function DemoRsvpPanel({
  weddingId,
  receptionId: receptionIdProp,
  compact = false,
}: {
  weddingId: string;
  receptionId?: string;
  compact?: boolean;
}) {
  const { t } = useTranslation("guests");
  const { api } = useRuntime();
  const { isOwner } = usePermission();
  const scope = useReceptionScope();
  const [manualReceptionId, setManualReceptionId] = useState("");

  const hasMismatchedScope = Boolean(scope && scope.weddingId !== weddingId && !receptionIdProp);
  const scopedReceptionId =
    receptionIdProp ?? (scope?.weddingId === weddingId ? scope.receptionId : undefined);

  const receptionsQuery = useQuery({
    queryKey: demoActiveReceptionsKey(weddingId),
    queryFn: ({ signal }) => listDemoActiveReceptions(api, weddingId, signal),
    enabled: Boolean(isOwner && !hasMismatchedScope && !scopedReceptionId),
    retry: false,
  });

  const activeReceptions = useMemo(() => receptionsQuery.data ?? [], [receptionsQuery.data]);
  const selectedReceptionId = useMemo(() => {
    if (scopedReceptionId) return scopedReceptionId;
    if (activeReceptions.length === 0) return "";
    return (
      activeReceptions.find((item) => item.id === manualReceptionId)?.id ??
      activeReceptions[0]?.id ??
      ""
    );
  }, [activeReceptions, manualReceptionId, scopedReceptionId]);

  const receptionOptions = useMemo<DemoReceptionOption[] | undefined>(() => {
    if (scopedReceptionId || activeReceptions.length <= 1) return undefined;
    return activeReceptions.map((reception) => {
      const baseLabel = t(`reception.receptionTypes.${reception.type}`);
      const venue = reception.venueName?.trim();
      return {
        id: reception.id,
        label: venue ? `${baseLabel} · ${venue}` : baseLabel,
      };
    });
  }, [activeReceptions, scopedReceptionId, t]);

  if (!isOwner || hasMismatchedScope || !selectedReceptionId) return null;

  return (
    <DemoRsvpControls
      weddingId={weddingId}
      receptionId={selectedReceptionId}
      compact={compact}
      receptions={receptionOptions}
      onSelectReception={setManualReceptionId}
    />
  );
}

function DemoRsvpControls({
  weddingId,
  receptionId,
  compact,
  receptions,
  onSelectReception,
}: {
  weddingId: string;
  receptionId: string;
  compact: boolean;
  receptions?: ReadonlyArray<DemoReceptionOption>;
  onSelectReception?: (id: string) => void;
}) {
  const { t } = useTranslation("guests");
  const { api } = useRuntime();
  const cache = useQueryClient();
  const [delayText, setDelayText] = useState("0.02");
  const [resetNoticeForReception, setResetNoticeForReception] = useState<string | null>(null);

  const parsedInput = useMemo(() => {
    const trimmed = delayText.trim();
    const delaySeconds = trimmed === "" ? Number.NaN : Number(trimmed);
    return demoRsvpInputSchema.safeParse({ delaySeconds });
  }, [delayText]);

  const queryKey = demoRsvpKey(weddingId, receptionId);
  const status = useQuery({
    queryKey,
    queryFn: ({ signal }) => getDemoRsvp(api, weddingId, receptionId, signal),
    retry: false,
    refetchInterval: (query) =>
      ["QUEUED", "RUNNING"].includes(query.state.data?.status ?? "") ? 1000 : false,
  });

  const invalidateRelated = useCallback(() => {
    void cache.invalidateQueries({ queryKey: hostRsvpKeys.all(weddingId) });
    void cache.invalidateQueries({ queryKey: ["guest-planning", weddingId] });
    void cache.invalidateQueries({ queryKey: ["planning-seating", weddingId] });
    void cache.invalidateQueries({ queryKey: ["check-in-summary", weddingId] });
    void cache.invalidateQueries({ queryKey: demoCheckInKey(weddingId, receptionId) });
    void cache.invalidateQueries({ queryKey: ["guests", weddingId] });
    void cache.invalidateQueries({ queryKey: ["wedding-plan", weddingId] });
  }, [cache, weddingId, receptionId]);

  const run = useMutation({
    mutationFn: () => {
      const payload = demoRsvpInputSchema.parse({
        delaySeconds: delayText.trim() === "" ? Number.NaN : Number(delayText.trim()),
      });
      return startDemoRsvp(api, weddingId, receptionId, payload);
    },
    onMutate: () => setResetNoticeForReception(null),
    onSuccess: (data) => {
      cache.setQueryData(queryKey, data);
    },
    onError: () => {
      void status.refetch();
    },
  });

  const reset = useMutation({
    mutationFn: () => resetDemoRsvp(api, weddingId, receptionId),
    onSuccess: (next) => {
      setResetNoticeForReception(receptionId);
      run.reset();
      cache.setQueryData(queryKey, next);
      invalidateRelated();
    },
    onError: () => {
      setResetNoticeForReception(null);
      void status.refetch();
    },
  });

  const data = status.data;
  const processed = data?.processed;
  const failed = data?.failed;
  const phase = data?.status;

  useEffect(() => {
    if (phase && phase !== "NOT_STARTED") {
      invalidateRelated();
    }
  }, [invalidateRelated, processed, failed, phase]);

  // Availability is decided by the deployed backend and the selected wedding, not by a local build flag.
  if (status.error instanceof ApiError && [403, 404].includes(status.error.status)) return null;

  const anyReceptionLoaded = Boolean(
    receptions?.some((item) => cache.getQueryData(demoRsvpKey(weddingId, item.id)) !== undefined),
  );

  if (!data) {
    if (!status.isError && !anyReceptionLoaded) return null;
    if (status.isError && !anyReceptionLoaded) {
      return (
        <p role="alert" className="text-sm text-destructive">
          {t("demoRsvp.loadError")}{" "}
          <Button type="button" variant="ghost" onClick={() => void status.refetch()}>
            {t("demoRsvp.retry")}
          </Button>
        </p>
      );
    }
  }

  const currentStatus = data?.status ?? "NOT_STARTED";
  const currentTotal = data?.total ?? 0;
  const currentProcessed = data?.processed ?? 0;
  const currentFailed = data?.failed ?? 0;
  const busy = run.isPending || ["QUEUED", "RUNNING"].includes(currentStatus);
  const valid = parsedInput.success;
  const progress = currentTotal
    ? Math.round(((currentProcessed + currentFailed) / currentTotal) * 100)
    : currentStatus === "COMPLETED"
      ? 100
      : 0;
  const mutationError = run.error ?? reset.error;
  const errorCode =
    mutationError instanceof ApiError ? mutationError.backendCode : (data?.errorCode ?? null);
  const hasJobOrMutationError =
    run.isError || reset.isError || currentFailed > 0 || currentStatus === "FAILED";

  const errorMessage = hasJobOrMutationError
    ? t(`demoRsvp.errors.${errorCode ? (DEMO_RSVP_ERRORS[errorCode] ?? "generic") : "generic"}`)
    : status.isError
      ? t("demoRsvp.loadError")
      : null;

  const showResetNotice =
    resetNoticeForReception === receptionId &&
    currentStatus === "NOT_STARTED" &&
    !hasJobOrMutationError &&
    !status.isError;

  const handleSelectReception = (nextReceptionId: string) => {
    setResetNoticeForReception(null);
    run.reset();
    reset.reset();
    onSelectReception?.(nextReceptionId);
  };

  return (
    <DemoWorkflowCard
      title={t("demoRsvp.title")}
      description={t("demoRsvp.description")}
      compact={compact}
      compactRunningLabel={
        busy ? `${t("demoRsvp.running")} ${currentProcessed}/${currentTotal}` : null
      }
      receptions={receptions}
      selectedReceptionId={receptionId}
      onSelectReception={handleSelectReception}
      receptionSelectorLabel={receptions ? t("reception.changeReception") : undefined}
      settingsLabel={t("demoRsvp.settings")}
      settingsDisabled={busy || reset.isPending || !data}
      settingsContent={
        <label className="block text-sm">
          {t("demoRsvp.delay")}
          <input
            className={field}
            type="number"
            min={0}
            max={60}
            step={0.01}
            value={delayText}
            onChange={(e) => setDelayText(e.target.value)}
          />
        </label>
      }
      invalidMessage={!valid ? t("demoRsvp.errors.input") : null}
      showProgress={Boolean(data && data.status !== "NOT_STARTED")}
      statusLine={
        data && data.status !== "NOT_STARTED"
          ? `${t(`demoRsvp.status.${data.status}`)} — ${t("demoRsvp.progress", {
              processed: data.processed,
              total: data.total,
              failed: data.failed,
            })}`
          : null
      }
      progress={progress}
      statsContent={
        data && data.status !== "NOT_STARTED" ? (
          <>
            {data.total > 0 && (
              <p className="text-muted-foreground">
                {t("demoRsvp.declined", {
                  count: data.declinedTarget,
                  maybe: data.maybeTarget ?? 0,
                })}
              </p>
            )}
            {(data.skipped ?? 0) > 0 && (
              <p className="text-muted-foreground">
                {t("demoRsvp.skipped", { count: data.skipped })}
              </p>
            )}
          </>
        ) : null
      }
      durationText={
        data?.elapsedMilliseconds != null
          ? t("demoRsvp.duration", { seconds: (data.elapsedMilliseconds / 1000).toFixed(1) })
          : null
      }
      resetNotice={showResetNotice ? t("demoRsvp.resetDone") : null}
      errorMessage={errorMessage}
      startLabel={
        busy
          ? t("demoRsvp.running")
          : currentStatus === "NOT_STARTED"
            ? t("demoRsvp.start")
            : t("demoRsvp.rerun")
      }
      startDisabled={busy || reset.isPending || !valid || status.isError || !data}
      onStart={() => run.mutate()}
      resetLabel={reset.isPending ? t("demoRsvp.resetting") : t("demoRsvp.reset")}
      resetDisabled={busy || reset.isPending || status.isError || !data}
      onReset={() => reset.mutate()}
      backgroundHint={t("demoRsvp.background")}
    />
  );
}
