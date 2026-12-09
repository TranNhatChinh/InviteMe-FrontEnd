"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import { ApiError } from "@/core/api/api-error";
import { useRuntime } from "@/core/config/runtime";
import {
  demoActiveReceptionsKey,
  demoCheckInInputSchema,
  demoCheckInKey,
  getDemoCheckIn,
  listDemoActiveReceptions,
  resetDemoCheckIn,
  startDemoCheckIn,
} from "@/shared/api/demo-workflows.api";
import { DemoWorkflowCard, type DemoReceptionOption } from "@/shared/components/demo-workflow-card";
import { usePermission } from "@/shared/components/permission-guard";
import { useReceptionScope } from "@/shared/layout/reception-scope-context";
import { Button } from "@/shared/ui/button";

const field = "h-10 w-full rounded-lg border bg-background px-3 text-sm";

const DEMO_CHECKIN_ERRORS: Record<string, string> = {
  DEMO_GUESTS_INVALID: "guests",
  DEMO_CHECKIN_REQUIRES_RSVP: "requiresRsvp",
  DEMO_CHECKIN_NO_ELIGIBLE_GUESTS: "noEligibleGuests",
  CAPACITY_EXCEEDED: "capacityExceeded",
  PLAN_LIMIT_REACHED: "planLocked",
  PLAN_FEATURE_LOCKED: "planLocked",
  DEMO_ALREADY_RUNNING: "running",
  DEMO_RECEPTION_INVALID: "receptionInvalid",
  DEMO_TARGET_CHANGED: "changed",
  DEMO_INPUT_INVALID: "input",
};

function parseNumericField(raw: string): number {
  const trimmed = raw.trim();
  return trimmed === "" ? Number.NaN : Number(trimmed);
}

export function DemoCheckInPanel({
  weddingId,
  receptionId,
  compact = false,
}: {
  weddingId: string;
  receptionId?: string;
  compact?: boolean;
}) {
  const { isOwner } = usePermission();
  if (!isOwner) return null;

  return (
    <DemoCheckInPanelOwner weddingId={weddingId} receptionId={receptionId} compact={compact} />
  );
}

function DemoCheckInPanelOwner({
  weddingId,
  receptionId: receptionIdProp,
  compact,
}: {
  weddingId: string;
  receptionId?: string;
  compact: boolean;
}) {
  const { t } = useTranslation("guests");
  const { api } = useRuntime();
  const scope = useReceptionScope();
  const [manualReceptionId, setManualReceptionId] = useState("");

  const hasMismatchedScope = Boolean(scope && scope.weddingId !== weddingId && !receptionIdProp);
  const explicitReceptionId =
    receptionIdProp ?? (scope?.weddingId === weddingId ? scope.receptionId : undefined);

  const receptionsQuery = useQuery({
    queryKey: demoActiveReceptionsKey(weddingId),
    queryFn: ({ signal }) => listDemoActiveReceptions(api, weddingId, signal),
    enabled: Boolean(!hasMismatchedScope && !explicitReceptionId),
    retry: false,
  });

  const activeReceptions = useMemo(() => receptionsQuery.data ?? [], [receptionsQuery.data]);
  const selectedReceptionId = useMemo(() => {
    if (explicitReceptionId) return explicitReceptionId;
    if (activeReceptions.length === 0) return "";
    return (
      activeReceptions.find((item) => item.id === manualReceptionId)?.id ??
      activeReceptions[0]?.id ??
      ""
    );
  }, [activeReceptions, explicitReceptionId, manualReceptionId]);

  const receptionOptions = useMemo<DemoReceptionOption[] | undefined>(() => {
    if (explicitReceptionId || activeReceptions.length <= 1) return undefined;
    return activeReceptions.map((reception) => {
      const baseLabel = t(`reception.receptionTypes.${reception.type}`);
      const venue = reception.venueName?.trim();
      return {
        id: reception.id,
        label: venue ? `${baseLabel} · ${venue}` : baseLabel,
      };
    });
  }, [activeReceptions, explicitReceptionId, t]);

  if (hasMismatchedScope || !selectedReceptionId) return null;

  return (
    <DemoCheckInControls
      weddingId={weddingId}
      receptionId={selectedReceptionId}
      compact={compact}
      receptions={receptionOptions}
      onSelectReception={setManualReceptionId}
    />
  );
}

function DemoCheckInControls({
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
  const [arrivalRatePercentText, setArrivalRatePercentText] = useState("85");
  const [resetNoticeForReception, setResetNoticeForReception] = useState<string | null>(null);

  const parsedInput = useMemo(() => {
    const delaySeconds = parseNumericField(delayText);
    const arrivalRatePercent = parseNumericField(arrivalRatePercentText);
    const validRate =
      Number.isFinite(arrivalRatePercent) && arrivalRatePercent >= 10 && arrivalRatePercent <= 100;
    const arrivalRate = validRate ? Number((arrivalRatePercent / 100).toFixed(4)) : Number.NaN;

    return demoCheckInInputSchema.safeParse({
      delaySeconds,
      arrivalRate,
    });
  }, [arrivalRatePercentText, delayText]);

  const queryKey = demoCheckInKey(weddingId, receptionId);
  const status = useQuery({
    queryKey,
    queryFn: ({ signal }) => getDemoCheckIn(api, weddingId, receptionId, signal),
    retry: false,
    refetchInterval: (query) =>
      ["QUEUED", "RUNNING"].includes(query.state.data?.status ?? "") ? 1000 : false,
  });

  const invalidateRelated = useCallback(() => {
    void cache.invalidateQueries({ queryKey: ["check-in-summary", weddingId] });
    void cache.invalidateQueries({ queryKey: ["planning-seating", weddingId] });
    void cache.invalidateQueries({ queryKey: ["guest-planning", weddingId] });
    void cache.invalidateQueries({ queryKey: ["host-rsvp", weddingId] });
  }, [cache, weddingId]);

  const run = useMutation({
    mutationFn: () => {
      if (!parsedInput.success) {
        throw parsedInput.error;
      }
      return startDemoCheckIn(api, weddingId, receptionId, parsedInput.data);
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
    mutationFn: () => resetDemoCheckIn(api, weddingId, receptionId),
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
  const checkedInPlaces = data?.checkedInPlaces;
  const failed = data?.failed;
  const phase = data?.status;

  useEffect(() => {
    if (phase && phase !== "NOT_STARTED") {
      invalidateRelated();
    }
  }, [invalidateRelated, processed, checkedInPlaces, failed, phase]);

  if (
    status.error instanceof ApiError &&
    (status.error.status === 404 ||
      (status.error.status === 403 &&
        status.error.backendCode !== "PLAN_LIMIT_REACHED" &&
        status.error.backendCode !== "PLAN_FEATURE_LOCKED"))
  ) {
    return null;
  }

  const anyReceptionLoaded = Boolean(
    receptions?.some(
      (item) => cache.getQueryData(demoCheckInKey(weddingId, item.id)) !== undefined,
    ),
  );

  if (!data) {
    if (!status.isError && !anyReceptionLoaded) return null;
    if (status.isError && !anyReceptionLoaded) {
      return (
        <p role="alert" className="text-sm text-destructive">
          {t("demoCheckIn.loadError")}{" "}
          <Button type="button" variant="ghost" onClick={() => void status.refetch()}>
            {t("demoCheckIn.retry")}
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
    ? t(
        `demoCheckIn.errors.${
          errorCode ? (DEMO_CHECKIN_ERRORS[errorCode] ?? "generic") : "generic"
        }`,
      )
    : status.isError
      ? t("demoCheckIn.loadError")
      : null;

  const rsvpHref = `/weddings/${encodeURIComponent(weddingId)}/receptions/${encodeURIComponent(receptionId)}/rsvp`;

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
      title={t("demoCheckIn.title")}
      description={t("demoCheckIn.description")}
      compact={compact}
      compactRunningLabel={
        busy ? `${t("demoCheckIn.running")} ${currentProcessed}/${currentTotal}` : null
      }
      receptions={receptions}
      selectedReceptionId={receptionId}
      onSelectReception={handleSelectReception}
      receptionSelectorLabel={receptions ? t("reception.changeReception") : undefined}
      settingsLabel={t("demoCheckIn.settings")}
      settingsDisabled={busy || reset.isPending || !data}
      settingsContent={
        <div className="grid gap-4 sm:grid-cols-2">
          <label className="block text-sm">
            {t("demoCheckIn.delay")}
            <input
              name="delaySeconds"
              className={field}
              type="number"
              min={0}
              max={60}
              step={0.01}
              value={delayText}
              onChange={(e) => setDelayText(e.target.value)}
            />
          </label>
          <label className="block text-sm">
            {t("demoCheckIn.arrivalRate")}
            <input
              name="arrivalRatePercent"
              className={field}
              type="number"
              min={10}
              max={100}
              step={1}
              value={arrivalRatePercentText}
              onChange={(e) => setArrivalRatePercentText(e.target.value)}
            />
          </label>
        </div>
      }
      invalidMessage={!valid ? t("demoCheckIn.errors.input") : null}
      showProgress={Boolean(data && data.status !== "NOT_STARTED")}
      statusLine={
        data && data.status !== "NOT_STARTED"
          ? `${t(`demoCheckIn.status.${data.status}`)} — ${t("demoCheckIn.progress", {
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
            <p className="text-muted-foreground">
              {t("demoCheckIn.checkedInPlaces", { count: data.checkedInPlaces })}
            </p>
            {(data.skipped ?? 0) > 0 && (
              <p className="text-muted-foreground">
                {t("demoCheckIn.skipped", { count: data.skipped })}
              </p>
            )}
          </>
        ) : null
      }
      durationText={
        data?.elapsedMilliseconds != null
          ? t("demoCheckIn.duration", { seconds: (data.elapsedMilliseconds / 1000).toFixed(1) })
          : null
      }
      resetNotice={showResetNotice ? t("demoCheckIn.resetDone") : null}
      errorMessage={errorMessage}
      errorAction={
        hasJobOrMutationError && errorCode === "DEMO_CHECKIN_REQUIRES_RSVP" ? (
          <Link
            href={rsvpHref}
            className="font-medium underline underline-offset-4 hover:text-destructive/80"
          >
            {t("demoCheckIn.openRsvpPage")}
          </Link>
        ) : undefined
      }
      startLabel={
        busy
          ? t("demoCheckIn.running")
          : currentStatus === "NOT_STARTED"
            ? t("demoCheckIn.start")
            : t("demoCheckIn.rerun")
      }
      startDisabled={busy || reset.isPending || !valid || status.isError || !data}
      onStart={() => run.mutate()}
      resetLabel={reset.isPending ? t("demoCheckIn.resetting") : t("demoCheckIn.reset")}
      resetDisabled={busy || reset.isPending || status.isError || !data}
      onReset={() => reset.mutate()}
      backgroundHint={t("demoCheckIn.background")}
    />
  );
}
