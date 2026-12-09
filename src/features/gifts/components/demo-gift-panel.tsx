"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import { ApiError } from "@/core/api/api-error";
import { useRuntime } from "@/core/config/runtime";
import {
  demoActiveReceptionsKey,
  demoGiftGroups,
  demoGiftsInputSchema,
  demoGiftsKey,
  getDemoGifts,
  listDemoActiveReceptions,
  resetDemoGifts,
  startDemoGifts,
  type DemoGiftGroup,
} from "@/shared/api/demo-workflows.api";
import { DemoWorkflowCard, type DemoReceptionOption } from "@/shared/components/demo-workflow-card";
import { usePermission } from "@/shared/components/permission-guard";
import { useReceptionScope } from "@/shared/layout/reception-scope-context";
import { Button } from "@/shared/ui/button";

const field = "h-10 w-full rounded-lg border bg-background px-3 text-sm";

const DEFAULT_GROUP_AMOUNTS: Record<DemoGiftGroup, string> = {
  FAMILY: "2000000",
  RELATIVES: "1000000",
  FRIENDS: "500000",
  COLLEAGUES: "500000",
  PARTNERS: "1000000",
  NEIGHBORS: "500000",
  VIP: "2000000",
  OTHER: "500000",
};

const DEMO_GIFT_ERRORS: Record<string, string> = {
  DEMO_GUESTS_INVALID: "guests",
  DEMO_ALREADY_RUNNING: "running",
  DEMO_RECEPTION_INVALID: "receptionInvalid",
  DEMO_TARGET_CHANGED: "changed",
  DEMO_INPUT_INVALID: "input",
};

function parseNumericField(raw: string): number {
  const trimmed = raw.trim();
  return trimmed === "" ? Number.NaN : Number(trimmed);
}

export function DemoGiftPanel({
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

  return <DemoGiftPanelOwner weddingId={weddingId} receptionId={receptionId} compact={compact} />;
}

function DemoGiftPanelOwner({
  weddingId,
  receptionId: receptionIdProp,
  compact,
}: {
  weddingId: string;
  receptionId?: string;
  compact: boolean;
}) {
  const { t } = useTranslation("gifts");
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
      const baseLabel = t(`demoGifts.receptionTypes.${reception.type}`);
      const venue = reception.venueName?.trim();
      return {
        id: reception.id,
        label: venue ? `${baseLabel} · ${venue}` : baseLabel,
      };
    });
  }, [activeReceptions, explicitReceptionId, t]);

  if (hasMismatchedScope || !selectedReceptionId) return null;

  return (
    <DemoGiftControls
      weddingId={weddingId}
      receptionId={selectedReceptionId}
      compact={compact}
      receptions={receptionOptions}
      onSelectReception={setManualReceptionId}
    />
  );
}

function DemoGiftControls({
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
  const { t } = useTranslation("gifts");
  const { api } = useRuntime();
  const cache = useQueryClient();
  const [delayText, setDelayText] = useState("0.02");
  const [giftRatePercentText, setGiftRatePercentText] = useState("65");
  const [groupAmountTexts, setGroupAmountTexts] =
    useState<Record<DemoGiftGroup, string>>(DEFAULT_GROUP_AMOUNTS);
  const [resetNoticeForReception, setResetNoticeForReception] = useState<string | null>(null);

  const parsedInput = useMemo(() => {
    const delaySeconds = parseNumericField(delayText);
    const giftRatePercent = parseNumericField(giftRatePercentText);
    const validRate =
      Number.isFinite(giftRatePercent) && giftRatePercent >= 10 && giftRatePercent <= 100;
    const giftRate = validRate ? Number((giftRatePercent / 100).toFixed(4)) : Number.NaN;

    const giftAmounts: Partial<Record<DemoGiftGroup, number>> = {};
    for (const group of demoGiftGroups) {
      giftAmounts[group] = parseNumericField(groupAmountTexts[group]);
    }
    const defaultGiftAmount = giftAmounts.OTHER ?? Number.NaN;

    return demoGiftsInputSchema.safeParse({
      delaySeconds,
      giftRate,
      defaultGiftAmount,
      giftAmounts,
    });
  }, [delayText, giftRatePercentText, groupAmountTexts]);

  const queryKey = demoGiftsKey(weddingId, receptionId);
  const status = useQuery({
    queryKey,
    queryFn: ({ signal }) => getDemoGifts(api, weddingId, receptionId, signal),
    retry: false,
    refetchInterval: (query) =>
      ["QUEUED", "RUNNING"].includes(query.state.data?.status ?? "") ? 1000 : false,
  });

  const invalidateRelated = useCallback(() => {
    void cache.invalidateQueries({ queryKey: ["gift-summary", weddingId] });
    void cache.invalidateQueries({ queryKey: ["gift-ledger-overview", weddingId] });
    void cache.invalidateQueries({ queryKey: ["gift-ledger", weddingId] });
    void cache.invalidateQueries({ queryKey: ["reception-gifts", weddingId] });
    void cache.invalidateQueries({ queryKey: ["gift-desk", weddingId] });
  }, [cache, weddingId]);

  const run = useMutation({
    mutationFn: () => {
      if (!parsedInput.success) {
        throw parsedInput.error;
      }
      return startDemoGifts(api, weddingId, receptionId, parsedInput.data);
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
    mutationFn: () => resetDemoGifts(api, weddingId, receptionId),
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
  const giftSucceeded = data?.giftSucceeded;
  const failed = data?.failed;
  const phase = data?.status;

  useEffect(() => {
    if (phase && phase !== "NOT_STARTED") {
      invalidateRelated();
    }
  }, [invalidateRelated, processed, giftSucceeded, failed, phase]);

  if (status.error instanceof ApiError && [403, 404].includes(status.error.status)) return null;

  const anyReceptionLoaded = Boolean(
    receptions?.some((item) => cache.getQueryData(demoGiftsKey(weddingId, item.id)) !== undefined),
  );

  if (!data) {
    if (!status.isError && !anyReceptionLoaded) return null;
    if (status.isError && !anyReceptionLoaded) {
      return (
        <p role="alert" className="text-sm text-destructive">
          {t("demoGifts.loadError")}{" "}
          <Button type="button" variant="ghost" onClick={() => void status.refetch()}>
            {t("demoGifts.retry")}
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
    ? t(`demoGifts.errors.${errorCode ? (DEMO_GIFT_ERRORS[errorCode] ?? "generic") : "generic"}`)
    : status.isError
      ? t("demoGifts.loadError")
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
      title={t("demoGifts.title")}
      description={t("demoGifts.description")}
      compact={compact}
      compactRunningLabel={
        busy ? `${t("demoGifts.running")} ${currentProcessed}/${currentTotal}` : null
      }
      receptions={receptions}
      selectedReceptionId={receptionId}
      onSelectReception={handleSelectReception}
      receptionSelectorLabel={receptions ? t("demoGifts.changeReception") : undefined}
      settingsLabel={t("demoGifts.settings")}
      settingsDisabled={busy || reset.isPending || !data}
      settingsContent={
        <>
          <div className="grid gap-4 sm:grid-cols-2">
            <label className="block text-sm">
              {t("demoGifts.delay")}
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
              {t("demoGifts.giftRate")}
              <input
                name="giftRatePercent"
                className={field}
                type="number"
                min={10}
                max={100}
                step={1}
                value={giftRatePercentText}
                onChange={(e) => setGiftRatePercentText(e.target.value)}
              />
            </label>
          </div>
          <div className="space-y-2">
            <p className="text-sm font-medium">{t("demoGifts.groupAmountsTitle")}</p>
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
              {demoGiftGroups.map((group) => (
                <label key={group} className="block text-sm">
                  {t(`demoGifts.groups.${group}`)}
                  <input
                    name={`giftAmount-${group}`}
                    className={field}
                    type="number"
                    min={10000}
                    max={100000000}
                    step={10000}
                    value={groupAmountTexts[group]}
                    onChange={(e) =>
                      setGroupAmountTexts((prev) => ({
                        ...prev,
                        [group]: e.target.value,
                      }))
                    }
                  />
                </label>
              ))}
            </div>
          </div>
        </>
      }
      invalidMessage={!valid ? t("demoGifts.errors.input") : null}
      showProgress={Boolean(data && data.status !== "NOT_STARTED")}
      statusLine={
        data && data.status !== "NOT_STARTED"
          ? `${t(`demoGifts.status.${data.status}`)} — ${t("demoGifts.progress", {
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
              {t("demoGifts.giftsRecorded", {
                succeeded: data.giftSucceeded,
                target: data.giftTarget,
              })}
            </p>
            {(data.skipped ?? 0) > 0 && (
              <p className="text-muted-foreground">
                {t("demoGifts.skipped", { count: data.skipped })}
              </p>
            )}
          </>
        ) : null
      }
      durationText={
        data?.elapsedMilliseconds != null
          ? t("demoGifts.duration", { seconds: (data.elapsedMilliseconds / 1000).toFixed(1) })
          : null
      }
      resetNotice={showResetNotice ? t("demoGifts.resetDone") : null}
      errorMessage={errorMessage}
      startLabel={
        busy
          ? t("demoGifts.running")
          : currentStatus === "NOT_STARTED"
            ? t("demoGifts.start")
            : t("demoGifts.rerun")
      }
      startDisabled={busy || reset.isPending || !valid || status.isError || !data}
      onStart={() => run.mutate()}
      resetLabel={reset.isPending ? t("demoGifts.resetting") : t("demoGifts.reset")}
      resetDisabled={busy || reset.isPending || status.isError || !data}
      onReset={() => reset.mutate()}
      backgroundHint={t("demoGifts.background")}
    />
  );
}
