"use client";

import { planErrorMessage } from "@/shared/lib/plan-error";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useTranslation } from "react-i18next";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  AlertTriangle,
  Banknote,
  Clock,
  Download,
  FlaskConical,
  Gift,
  Heart,
  Landmark,
  LayoutGrid,
  ListChecks,
  MessageSquareHeart,
  Plus,
  QrCode,
  Wallet,
} from "lucide-react";
import { useRuntime } from "@/core/config/runtime";
import { usePermission } from "@/shared/components/permission-guard";
import { Button } from "@/shared/ui/button";
import { Modal } from "@/shared/ui/modal";
import { ApiError } from "@/core/api/api-error";
import { BankHubLinkDialog } from "./bank-hub-link-dialog";
import { GiftOverviewTab } from "./gift-overview-tab";
import { GiftLedgerTab } from "./gift-ledger-tab";
import { GiftWishesTab } from "./gift-wishes-tab";
import { GiftAccountsTab } from "./gift-accounts-tab";
import { GiftRecordModal } from "./gift-record-modal";
import { GiftDevToolsModal } from "./gift-dev-tools-modal";
import { DemoGiftPanel } from "./demo-gift-panel";
import {
  addGiftAccount,
  confirmGift,
  deleteHostStoryWish,
  exportGiftsExcel,
  getGiftAccounts,
  getGiftBanks,
  getGiftLedger,
  getGiftSummary,
  linkGiftBankHub,
  listGiftReceptions,
  listHostStoryWishes,
  recordGift,
  removeGiftAccount,
  setGiftAccountDisplay,
  syncGiftBankHub,
  unlinkGiftBankHub,
  type GiftBankAccount,
  type RecordGiftInput,
} from "../api/gifts.api";
import {
  computeChannelBreakdown,
  mergeWeddingWishes,
  type GiftAccountRole,
  type GiftLedgerItem,
  type GiftStatusFilter,
} from "../lib/gift-hub-utils";
import { useLocale } from "@/i18n/language-context";
import { formatCurrency, formatNumber } from "@/i18n/format";
// eslint-disable-next-line architecture/boundaries -- Gift management renders the wedding plan's QR entitlement notice beside its existing ledger.
import { FeatureLimitNotice, planEntitlementState, useWeddingPlan } from "@/features/plans";

type GiftManagerTab = "overview" | "transactions" | "wishes" | "accounts";

export function CoupleGiftManager({ weddingId }: { weddingId: string }) {
  const { t } = useTranslation("gifts");
  const { t: tPlans } = useTranslation("plans");
  const { language } = useLocale();
  const { api } = useRuntime();
  const queryClient = useQueryClient();
  const { can, isWeddingWide, isOwner } = usePermission();
  const editable = can("GIFT_EDIT") && isWeddingWide("GIFT_EDIT");
  const hasWeddingWideGiftView = can("GIFT_VIEW") && isWeddingWide("GIFT_VIEW");
  const weddingPlan = useWeddingPlan(weddingId, can("GIFT_VIEW"));
  const giftQrGate =
    weddingPlan.data && !weddingPlan.isError
      ? planEntitlementState(weddingPlan.data, "giftQr")
      : null;
  const giftExportGate =
    weddingPlan.data && !weddingPlan.isError
      ? planEntitlementState(weddingPlan.data, "giftExport")
      : null;
  const canExport = hasWeddingWideGiftView && giftExportGate?.locked === false;

  const [activeTab, setActiveTab] = useState<GiftManagerTab>("overview");
  const [receptionFilter, setReceptionFilter] = useState<string>("ALL");
  const [methodFilter, setMethodFilter] = useState<string>("ALL");
  const [statusFilter, setStatusFilter] = useState<GiftStatusFilter>("ALL");
  const [pageNumber, setPageNumber] = useState(1);
  const [search, setSearch] = useState("");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [exporting, setExporting] = useState(false);

  const [selectedGift, setSelectedGift] = useState<GiftLedgerItem | null>(null);
  const [confirmingEnvelope, setConfirmingEnvelope] = useState<{
    id: string;
    giverName: string;
  } | null>(null);
  const [confirmAmountInput, setConfirmAmountInput] = useState("");
  const [confirmAmountError, setConfirmAmountError] = useState("");
  const [recordOpen, setRecordOpen] = useState(false);
  const [devToolsOpen, setDevToolsOpen] = useState(false);

  const [hub, setHub] = useState<{
    url: string;
    mode: "link" | "unlink";
    accountId: string | null;
  } | null>(null);

  // Account modals
  const [unlinkedModalRole, setUnlinkedModalRole] = useState<GiftAccountRole | null>(null);
  const [editingUnlinkedAccount, setEditingUnlinkedAccount] = useState<GiftBankAccount | null>(
    null,
  );
  const [bankBin, setBankBin] = useState("");
  const [accountNumber, setAccountNumber] = useState("");
  const [accountName, setAccountName] = useState("");
  const [managingLinked, setManagingLinked] = useState<{
    role: GiftAccountRole;
    account: GiftBankAccount;
  } | null>(null);

  const accounts = useQuery({
    queryKey: ["gift-accounts", weddingId],
    queryFn: ({ signal }) => getGiftAccounts(api, weddingId, signal),
  });
  const banks = useQuery({
    queryKey: ["gift-banks", weddingId],
    queryFn: ({ signal }) => getGiftBanks(api, weddingId, signal),
  });
  const summary = useQuery({
    queryKey: ["gift-summary", weddingId],
    queryFn: ({ signal }) => getGiftSummary(api, weddingId, signal),
  });
  const receptions = useQuery({
    queryKey: ["gift-receptions", weddingId],
    queryFn: ({ signal }) => listGiftReceptions(api, weddingId, signal),
  });
  const overviewLedger = useQuery({
    queryKey: ["gift-ledger-overview", weddingId],
    queryFn: ({ signal }) => getGiftLedger(api, weddingId, 1, "", signal, 100),
  });
  const ledger = useQuery({
    queryKey: ["gift-ledger", weddingId, pageNumber, search, receptionFilter, methodFilter],
    queryFn: ({ signal }) =>
      getGiftLedger(api, weddingId, pageNumber, search, signal, 25, {
        method: methodFilter !== "ALL" ? methodFilter : undefined,
        receptionId:
          receptionFilter !== "ALL" && receptionFilter !== "UNASSIGNED"
            ? receptionFilter
            : undefined,
        unassignedOnly: receptionFilter === "UNASSIGNED" ? true : undefined,
      }),
  });
  const storyWishes = useQuery({
    queryKey: ["host-story-wishes", weddingId],
    queryFn: ({ signal }) => listHostStoryWishes(api, weddingId, signal),
    retry: false,
  });

  const refresh = async () => {
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: ["gift-accounts", weddingId] }),
      queryClient.invalidateQueries({ queryKey: ["gift-summary", weddingId] }),
      queryClient.invalidateQueries({ queryKey: ["gift-ledger-overview", weddingId] }),
      queryClient.invalidateQueries({ queryKey: ["gift-ledger", weddingId] }),
      queryClient.invalidateQueries({ queryKey: ["host-story-wishes", weddingId] }),
    ]);
  };

  async function handleExportExcel() {
    if (!canExport || exporting) return;
    setExporting(true);
    setError("");
    try {
      const blob = await exportGiftsExcel(api, weddingId, {
        search,
        method: methodFilter !== "ALL" ? methodFilter : undefined,
        receptionId:
          receptionFilter !== "ALL" && receptionFilter !== "UNASSIGNED"
            ? receptionFilter
            : undefined,
        unassignedOnly: receptionFilter === "UNASSIGNED" ? true : undefined,
      });
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = "SoQuaMung.xlsx";
      link.click();
      URL.revokeObjectURL(url);
    } catch (error) {
      const planError = planErrorMessage(error, language);
      if (planError) void weddingPlan.refetch();
      setError(planError ?? t("exportFailed"));
    } finally {
      setExporting(false);
    }
  }

  const saveUnlinked = useMutation({
    mutationFn: async () => {
      if (!unlinkedModalRole) return;
      const roleLabel = unlinkedModalRole === "BRIDE" ? t("bride") : t("groom");
      if (editingUnlinkedAccount) {
        await removeGiftAccount(api, weddingId, editingUnlinkedAccount.id);
      }
      await addGiftAccount(api, weddingId, {
        bankBin,
        accountNumber: accountNumber.trim(),
        accountName: accountName.trim(),
        label: roleLabel,
      });
    },
    onSuccess: async () => {
      setError("");
      setUnlinkedModalRole(null);
      setEditingUnlinkedAccount(null);
      setBankBin("");
      setAccountNumber("");
      setAccountName("");
      await refresh();
    },
    onError: () => setError(t("addAccountFailed")),
  });

  const remove = useMutation({
    mutationFn: (id: string) => removeGiftAccount(api, weddingId, id),
    onSuccess: async () => {
      setError("");
      setUnlinkedModalRole(null);
      setEditingUnlinkedAccount(null);
      setManagingLinked(null);
      await refresh();
    },
    onError: () => setError(t("deleteAccountFailed")),
  });

  const display = useMutation({
    mutationFn: ({
      id,
      ...body
    }: {
      id: string;
      showInInvitation: boolean;
      label?: string | null;
    }) => setGiftAccountDisplay(api, weddingId, id, body),
    onSuccess: async () => {
      setError("");
      await refresh();
    },
    onError: () => setError(t("displaySaveFailed")),
  });

  const bankHubError = (cause: unknown) =>
    setError(
      cause instanceof ApiError && cause.backendCode === "BANK_HUB_NOT_CONFIGURED"
        ? t("bankHub.notConfigured")
        : t("bankHub.failed"),
    );

  const openHub = useMutation({
    mutationFn: async (accountId: string | null) => {
      const link = accountId
        ? await unlinkGiftBankHub(api, weddingId, accountId)
        : await linkGiftBankHub(api, weddingId);
      return {
        url: link.hostedLinkUrl,
        mode: accountId ? ("unlink" as const) : ("link" as const),
        accountId,
      };
    },
    onSuccess: (opened) => {
      setError("");
      setNotice("");
      setManagingLinked(null);
      setHub(opened);
    },
    onError: bankHubError,
  });

  const retryTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const autoSyncedRef = useRef(false);

  useEffect(() => {
    return () => {
      if (retryTimerRef.current) clearTimeout(retryTimerRef.current);
    };
  }, []);

  const sync = useMutation({
    mutationFn: async (opts?: {
      silent?: boolean;
      previousLinkedCount?: number;
      attempt?: number;
    }) => {
      const result = await syncGiftBankHub(api, weddingId);
      return { result, opts };
    },
    onSuccess: async ({ result, opts }) => {
      const linkedCount = result.accounts.filter((a) => a.bankHubLinked).length;
      const attempt = opts?.attempt ?? 0;
      const unchanged =
        opts?.previousLinkedCount !== undefined && linkedCount === opts.previousLinkedCount;

      if (unchanged && attempt < 2) {
        if (retryTimerRef.current) clearTimeout(retryTimerRef.current);
        retryTimerRef.current = setTimeout(() => {
          sync.mutate({ ...opts, attempt: attempt + 1 });
        }, 1500);
        return;
      }

      if (!opts?.silent) {
        setNotice(
          result.notAdded.length > 0
            ? t("bankHub.notAdded", { accounts: result.notAdded.join(", ") })
            : t("bankHub.synced", { count: linkedCount }),
        );
      }
      await refresh();
    },
    onError: (cause, opts) => {
      if (!opts?.silent) bankHubError(cause);
    },
  });

  useEffect(() => {
    if (activeTab !== "accounts" || !editable || autoSyncedRef.current) return;
    autoSyncedRef.current = true;
    sync.mutate({ silent: true });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeTab, editable]);

  const syncMutate = sync.mutate;
  const linkedCountNow = (accounts.data ?? []).filter((a) => a.bankHubLinked).length;
  const closeHub = useCallback(() => {
    setHub(null);
    syncMutate({ previousLinkedCount: linkedCountNow, attempt: 0 });
  }, [syncMutate, linkedCountNow]);

  const confirm = useMutation({
    mutationFn: ({ id, amount }: { id: string; amount?: number }) =>
      confirmGift(api, weddingId, id, amount),
    onSuccess: async () => {
      setConfirmingEnvelope(null);
      setConfirmAmountInput("");
      setConfirmAmountError("");
      setNotice(t("hub.notices.confirmed"));
      await refresh();
    },
    onError: () => setError(t("confirmGiftFailed")),
  });

  const recordManual = useMutation({
    mutationFn: async ({
      input,
      receptionId,
    }: {
      input: RecordGiftInput;
      receptionId?: string;
    }) => {
      const key =
        typeof crypto !== "undefined" && typeof crypto.randomUUID === "function"
          ? crypto.randomUUID()
          : `${Date.now()}-${Math.random().toString(36).slice(2)}`;
      return recordGift(api, weddingId, input, key, false, receptionId);
    },
    onSuccess: async () => {
      setError("");
      setNotice(t("hub.notices.recorded"));
      setRecordOpen(false);
      await refresh();
    },
    onError: (err) => {
      setError(err instanceof Error ? err.message : t("desk.errors.failed"));
    },
  });

  const sendWebhookTransfer = useMutation({
    mutationFn: async ({
      accountId,
      content,
      amount,
    }: {
      accountId: string;
      content: string;
      amount: number;
    }) => {
      const targetAccount = (accounts.data ?? []).find((a) => a.id === accountId);
      if (!targetAccount) throw new Error(t("chooseAccount"));
      const apiOrigin = (process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:5043").replace(
        /\/api\/?$/,
        "",
      );
      const notifyApiKey =
        process.env.NEXT_PUBLIC_SEPAY_NOTIFY_API_KEY ?? "Inv1teMeBankHub2026xK9pQ7mZ3wR5tY";
      const response = await fetch(`${apiOrigin}/api/webhooks/sepay-bankhub`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Apikey ${notifyApiKey}`,
        },
        body: JSON.stringify({
          gateway: targetAccount.bankName,
          transaction_date: new Date().toISOString(),
          account_number: targetAccount.accountNumber,
          bank_account_xid: targetAccount.id,
          content,
          transfer_type: "credit",
          amount,
          reference_code: `SP${Date.now()}`,
          transaction_id:
            typeof crypto !== "undefined" && typeof crypto.randomUUID === "function"
              ? crypto.randomUUID()
              : `${Date.now()}-${Math.random().toString(36).slice(2)}`,
        }),
      });
      if (!response.ok) throw new Error(`Webhook HTTP ${response.status}`);
      return response.json();
    },
    onSuccess: async () => {
      setError("");
      setNotice(t("hub.devTools.webhookSuccess"));
      setDevToolsOpen(false);
      await refresh();
    },
    onError: (err) => {
      setError(err instanceof Error ? err.message : t("hub.devTools.webhookFailed"));
    },
  });

  const deleteWish = useMutation({
    mutationFn: (wishId: string) => deleteHostStoryWish(api, weddingId, wishId),
    onSuccess: async () => {
      setError("");
      setNotice(t("hub.wishes.deletedNotice"));
      await queryClient.invalidateQueries({ queryKey: ["host-story-wishes", weddingId] });
    },
    onError: () => setError(t("hub.wishes.deleteFailed")),
  });

  function triggerConfirmGift(gift: GiftLedgerItem) {
    setError("");
    if (gift.method !== "ITEM" && gift.amountExpected == null && gift.amountReceived == null) {
      setConfirmingEnvelope({ id: gift.id, giverName: gift.giverName });
      setConfirmAmountInput("");
      setConfirmAmountError("");
      return;
    }
    confirm.mutate({ id: gift.id });
  }

  function openUnlinkedModal(role: GiftAccountRole, existing?: GiftBankAccount) {
    setError("");
    setUnlinkedModalRole(role);
    setEditingUnlinkedAccount(existing ?? null);
    setBankBin(existing?.bankBin ?? "");
    setAccountNumber(existing?.accountNumber ?? "");
    setAccountName(existing?.accountName ?? "");
  }

  const data = summary.data;
  const breakdown = useMemo(() => computeChannelBreakdown(data), [data]);
  const allWishes = useMemo(
    () => mergeWeddingWishes(overviewLedger.data?.items ?? [], storyWishes.data ?? []),
    [overviewLedger.data?.items, storyWishes.data],
  );
  const pendingWebhookGifts = useMemo(
    () =>
      (overviewLedger.data?.items ?? []).filter(
        (g) => Boolean(g.code) && ["PENDING", "CLAIMED"].includes(g.status),
      ),
    [overviewLedger.data?.items],
  );

  const exportTooltip = !hasWeddingWideGiftView
    ? t("exportScopeRequired")
    : giftExportGate?.locked
      ? t("exportPlanRequired")
      : undefined;

  const waitingTotal = (data?.waiting ?? 0) + (data?.claimed ?? 0);
  const reviewTotal = (data?.needsReview ?? 0) + (data?.amountMismatches ?? 0);

  return (
    <div className="space-y-6 pb-10">
      {/* Header */}
      <header className="flex flex-col gap-4 rounded-3xl border border-primary/15 bg-gradient-to-br from-card via-card to-rose-50/40 p-5 shadow-2xs sm:flex-row sm:items-center sm:justify-between sm:p-6">
        <div className="space-y-1">
          <div className="inline-flex items-center gap-1.5 rounded-full bg-primary/10 px-2.5 py-0.5 text-[11px] font-semibold text-primary">
            <Heart className="size-3 fill-current" aria-hidden="true" />
            <span>{t("hub.eyebrow")}</span>
          </div>
          <h1 className="font-display text-2xl font-semibold tracking-tight text-foreground sm:text-3xl">
            {t("hub.title")}
          </h1>
          <p className="max-w-2xl text-sm text-muted-foreground">{t("ledgerDescription")}</p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {editable && (
            <Button
              type="button"
              className="rounded-full shadow-xs"
              onClick={() => {
                setError("");
                setRecordOpen(true);
              }}
            >
              <Plus className="mr-1.5 size-4" aria-hidden="true" />
              {t("hub.actions.recordGift")}
            </Button>
          )}
          <Button
            type="button"
            variant="outline"
            size="sm"
            className="h-9 rounded-full"
            disabled={exporting || !canExport}
            title={exportTooltip}
            onClick={() => void handleExportExcel()}
          >
            <Download className="mr-1.5 size-3.5" aria-hidden="true" />
            {exporting ? t("exporting") : t("exportExcel")}
          </Button>
          <Button asChild variant="outline" size="sm" className="h-9 rounded-full">
            <Link href={`/weddings/${encodeURIComponent(weddingId)}/gift-desk`}>
              <Gift className="mr-1.5 size-3.5 text-primary" aria-hidden="true" />
              {t("desk.title")}
            </Link>
          </Button>
          <DemoGiftPanel weddingId={weddingId} compact />
          {isOwner && (
            <Button
              type="button"
              variant="ghost"
              size="sm"
              className="h-9 rounded-full text-xs text-muted-foreground hover:text-foreground"
              onClick={() => setDevToolsOpen(true)}
            >
              <FlaskConical className="mr-1.5 size-3.5" aria-hidden="true" />
              {t("hub.actions.devTools")}
            </Button>
          )}
        </div>
      </header>

      {/* Plan Gates & Feedback Banners */}
      {weddingPlan.isError && (
        <FeatureLimitNotice
          status="unavailable"
          title={tPlans("gate.unknownTitle")}
          description={tPlans("gate.unknownDescription")}
          retryLabel={tPlans("gate.retry")}
          onRetry={() => void weddingPlan.refetch()}
        />
      )}
      {giftQrGate?.locked && weddingPlan.data && !weddingPlan.isError && (
        <FeatureLimitNotice
          title={tPlans("gate.notIncludedTitle", {
            feature: tPlans("gate.features.giftQr"),
          })}
          description={
            isOwner
              ? t("plan.giftQrOwnerDescription", { planName: weddingPlan.data.planName })
              : t("plan.giftQrContactOwner", { planName: weddingPlan.data.planName })
          }
          variant="compact"
          upgradeHref={isOwner ? `/weddings/${encodeURIComponent(weddingId)}/plan` : undefined}
          upgradeLabel={isOwner ? tPlans("gate.viewPlans") : undefined}
        />
      )}
      {error && (
        <p role="alert" className="rounded-xl bg-destructive/10 px-4 py-3 text-sm text-destructive">
          {error}
        </p>
      )}
      {notice && (
        <p
          role="status"
          className="rounded-xl bg-emerald-500/10 px-4 py-3 text-sm text-emerald-700 dark:text-emerald-300"
        >
          {notice}
        </p>
      )}

      {/* KPI Hero Row + Channel Breakdown */}
      <section
        aria-label={t("hub.kpiAria")}
        className="grid gap-3.5 sm:grid-cols-2 xl:grid-cols-12"
      >
        {/* Hero Total Received Card (5 cols) */}
        <article className="flex flex-col justify-between rounded-2xl border border-primary/20 bg-gradient-to-br from-[#fffaf6] via-card to-rose-50/60 p-5 shadow-2xs sm:col-span-2 xl:col-span-5">
          <div className="flex items-start justify-between gap-3">
            <div>
              <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
                {t("hub.kpi.totalReceived")}
              </p>
              <p className="mt-1.5 font-display text-3xl font-bold tabular-nums text-foreground">
                {data ? formatCurrency(data.totalReceived, language) : "—"}
              </p>
            </div>
            <span className="grid size-10 shrink-0 place-items-center rounded-2xl bg-primary/10 text-primary">
              <Wallet className="size-5" aria-hidden="true" />
            </span>
          </div>

          {/* Channel Breakdown Bar */}
          <div className="mt-4 space-y-2">
            <div className="flex h-2 overflow-hidden rounded-full bg-muted">
              {breakdown.map((item) =>
                item.percent > 0 ? (
                  <span
                    key={item.key}
                    style={{ width: `${item.percent}%` }}
                    className={
                      item.key === "QR"
                        ? "bg-rose-500"
                        : item.key === "CASH"
                          ? "bg-amber-500"
                          : "bg-sky-500"
                    }
                  />
                ) : null,
              )}
            </div>
            <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-[11px] text-muted-foreground">
              {breakdown.map((item) => (
                <span key={item.key} className="inline-flex items-center gap-1.5">
                  <span
                    className={`size-2 rounded-full ${
                      item.key === "QR"
                        ? "bg-rose-500"
                        : item.key === "CASH"
                          ? "bg-amber-500"
                          : "bg-sky-500"
                    }`}
                    aria-hidden="true"
                  />
                  <span>
                    {t(`hub.methods.${item.key}`)}:{" "}
                    <strong className="font-semibold text-foreground">
                      {formatCurrency(item.total, language)}
                    </strong>
                  </span>
                </span>
              ))}
            </div>
          </div>
        </article>

        {/* Received Count & Wishes */}
        <button
          type="button"
          onClick={() => setActiveTab("wishes")}
          className="flex flex-col justify-between rounded-2xl border border-border bg-card p-5 text-left shadow-2xs transition hover:border-primary/40 xl:col-span-3"
        >
          <div className="flex items-center justify-between">
            <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
              {t("hub.kpi.giftsAndWishes")}
            </p>
            <MessageSquareHeart className="size-4 text-rose-500" aria-hidden="true" />
          </div>
          <div className="mt-3">
            <p className="text-2xl font-bold tabular-nums text-foreground">
              {data ? formatNumber(data.receivedCount, language) : "—"}
            </p>
            <p className="mt-1 text-xs text-muted-foreground">
              {t("hub.kpi.wishesSubtitle", { count: allWishes.length })}
            </p>
          </div>
        </button>

        {/* Waiting / Pending Confirmation */}
        <button
          type="button"
          onClick={() => {
            setStatusFilter("PENDING_ACTION");
            setActiveTab("transactions");
          }}
          className="flex flex-col justify-between rounded-2xl border border-border bg-card p-5 text-left shadow-2xs transition hover:border-primary/40 xl:col-span-2"
        >
          <div className="flex items-center justify-between">
            <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
              {t("waiting")}
            </p>
            <Clock className="size-4 text-sky-600" aria-hidden="true" />
          </div>
          <div className="mt-3">
            <p className="text-2xl font-bold tabular-nums text-foreground">
              {data ? formatNumber(waitingTotal, language) : "—"}
            </p>
            <p className="mt-1 text-xs text-muted-foreground">{t("hub.kpi.waitingHint")}</p>
          </div>
        </button>

        {/* Needs Review */}
        <button
          type="button"
          onClick={() => {
            setStatusFilter("MISMATCH");
            setActiveTab("transactions");
          }}
          className={`flex flex-col justify-between rounded-2xl border p-5 text-left shadow-2xs transition xl:col-span-2 ${
            reviewTotal > 0
              ? "border-amber-300 bg-amber-50/70 hover:border-amber-400"
              : "border-border bg-card hover:border-primary/40"
          }`}
        >
          <div className="flex items-center justify-between">
            <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
              {t("needsReview")}
            </p>
            <AlertTriangle
              className={`size-4 ${reviewTotal > 0 ? "text-amber-700" : "text-muted-foreground"}`}
              aria-hidden="true"
            />
          </div>
          <div className="mt-3">
            <p
              className={`text-2xl font-bold tabular-nums ${
                reviewTotal > 0 ? "text-amber-950" : "text-foreground"
              }`}
            >
              {data ? formatNumber(reviewTotal, language) : "—"}
            </p>
            <p className="mt-1 text-xs text-muted-foreground">{t("hub.kpi.reviewHint")}</p>
          </div>
        </button>
      </section>

      {/* 4-Tab Navigation */}
      <nav
        aria-label={t("hub.title")}
        className="flex flex-wrap gap-1.5 border-b border-border pb-3 text-sm font-medium"
      >
        {(
          [
            { key: "overview" as const, icon: LayoutGrid, label: t("hub.tabs.overview") },
            {
              key: "transactions" as const,
              icon: ListChecks,
              label: t("hub.tabs.transactions"),
              badge: ledger.data?.totalCount,
            },
            {
              key: "wishes" as const,
              icon: MessageSquareHeart,
              label: t("hub.tabs.wishes"),
              badge: allWishes.length,
            },
            {
              key: "accounts" as const,
              icon: QrCode,
              label: t("hub.tabs.accounts"),
              badge: accounts.data?.length,
            },
          ] as const
        ).map((tab) => {
          const Icon = tab.icon;
          const active = activeTab === tab.key;
          return (
            <button
              key={tab.key}
              type="button"
              onClick={() => setActiveTab(tab.key)}
              className={`inline-flex items-center gap-2 rounded-full px-4 py-2 text-xs font-semibold transition sm:text-sm ${
                active
                  ? "bg-primary text-primary-foreground shadow-xs"
                  : "text-muted-foreground hover:bg-muted hover:text-foreground"
              }`}
            >
              <Icon className="size-4" aria-hidden="true" />
              <span>{tab.label}</span>
              {"badge" in tab && typeof tab.badge === "number" && tab.badge > 0 && (
                <span
                  className={`rounded-full px-1.5 py-0.2 text-[11px] tabular-nums ${
                    active ? "bg-white/20 text-white" : "bg-muted text-muted-foreground"
                  }`}
                >
                  {tab.badge}
                </span>
              )}
            </button>
          );
        })}
      </nav>

      {/* TAB 1: OVERVIEW */}
      {activeTab === "overview" && (
        <GiftOverviewTab
          ledgerItems={overviewLedger.data?.items ?? []}
          ledgerPending={overviewLedger.isPending}
          ledgerError={overviewLedger.isError}
          wishes={allWishes}
          accounts={accounts.data ?? []}
          editable={editable}
          confirmPending={confirm.isPending}
          onConfirmGift={triggerConfirmGift}
          onSelectGift={(gift) => {
            setSelectedGift(gift);
            setActiveTab("transactions");
          }}
          onOpenTransactions={(status = "ALL") => {
            setStatusFilter(status);
            setActiveTab("transactions");
          }}
          onOpenWishes={() => setActiveTab("wishes")}
          onOpenAccounts={() => setActiveTab("accounts")}
        />
      )}

      {/* TAB 2: TRANSACTIONS & RECONCILIATION */}
      {activeTab === "transactions" && (
        <GiftLedgerTab
          items={ledger.data?.items ?? []}
          totalCount={ledger.data?.totalCount ?? 0}
          pageNumber={pageNumber}
          pageSize={ledger.data?.pageSize ?? 25}
          isPending={ledger.isPending}
          isError={ledger.isError}
          receptions={receptions.data ?? []}
          receptionFilter={receptionFilter}
          methodFilter={methodFilter}
          statusFilter={statusFilter}
          search={search}
          editable={editable}
          canExport={canExport}
          exporting={exporting}
          exportTooltip={exportTooltip}
          confirmPending={confirm.isPending}
          selectedGift={selectedGift}
          onReceptionFilterChange={(value) => {
            setReceptionFilter(value);
            setPageNumber(1);
          }}
          onMethodFilterChange={(value) => {
            setMethodFilter(value);
            setPageNumber(1);
          }}
          onStatusFilterChange={setStatusFilter}
          onSearchChange={(value) => {
            setSearch(value);
            setPageNumber(1);
          }}
          onPageChange={setPageNumber}
          onExport={() => void handleExportExcel()}
          onOpenRecord={() => {
            setError("");
            setRecordOpen(true);
          }}
          onConfirmGift={triggerConfirmGift}
          onSelectGift={setSelectedGift}
        />
      )}

      {/* TAB 3: WISHES BOOK */}
      {activeTab === "wishes" && (
        <GiftWishesTab
          wishes={allWishes}
          isPending={overviewLedger.isPending && storyWishes.isPending}
          isOwner={isOwner}
          deletingWishId={deleteWish.isPending ? (deleteWish.variables ?? null) : null}
          onDeleteWebsiteWish={(wishId) => deleteWish.mutate(wishId)}
        />
      )}

      {/* TAB 4: ACCOUNTS & QR STUDIO */}
      {activeTab === "accounts" && (
        <GiftAccountsTab
          qrEnabled={giftQrGate?.locked === false}
          accounts={accounts.data ?? []}
          editable={editable}
          openingHub={openHub.isPending && openHub.variables === null}
          syncingHub={sync.isPending}
          savingDisplay={display.isPending}
          onLinkBankHub={() => openHub.mutate(null)}
          onManageLinked={(role, account) => setManagingLinked({ role, account })}
          onOpenUnlinkedModal={openUnlinkedModal}
          onToggleDisplay={(account, nextShow) =>
            display.mutate({
              id: account.id,
              showInInvitation: nextShow,
              label: account.label,
            })
          }
        />
      )}

      {/* Modal: Record Manual Gift */}
      <GiftRecordModal
        open={recordOpen}
        receptions={receptions.data ?? []}
        pending={recordManual.isPending}
        onClose={() => setRecordOpen(false)}
        onSubmit={(payload) => recordManual.mutate(payload)}
      />

      {/* Modal: Owner Dev & Demo Tools */}
      {isOwner && (
        <GiftDevToolsModal
          open={devToolsOpen}
          weddingId={weddingId}
          accounts={accounts.data ?? []}
          pendingGifts={pendingWebhookGifts}
          sendingWebhook={sendWebhookTransfer.isPending}
          onClose={() => setDevToolsOpen(false)}
          onSendWebhook={(payload) => sendWebhookTransfer.mutate(payload)}
        />
      )}

      {/* Modal: Setup / Edit Unlinked Account */}
      <Modal
        open={!!unlinkedModalRole}
        onClose={() => {
          setUnlinkedModalRole(null);
          setEditingUnlinkedAccount(null);
        }}
        title={
          unlinkedModalRole
            ? t(
                editingUnlinkedAccount
                  ? "hub.accounts.editModalTitle"
                  : "hub.accounts.setupModalTitle",
                {
                  role: unlinkedModalRole === "BRIDE" ? t("bride") : t("groom"),
                },
              )
            : ""
        }
      >
        <form
          className="space-y-4"
          onSubmit={(event) => {
            event.preventDefault();
            saveUnlinked.mutate();
          }}
        >
          <label className="grid gap-1.5 text-sm">
            <span className="font-medium">{t("chooseBank")}</span>
            <select
              className="h-10 rounded-xl border border-border bg-background px-3 text-sm"
              value={bankBin}
              onChange={(event) => setBankBin(event.target.value)}
              required
            >
              <option value="">{t("chooseBank")}</option>
              {banks.data?.map((bank) => (
                <option key={bank.bin} value={bank.bin}>
                  {bank.name}
                </option>
              ))}
            </select>
          </label>
          <label className="grid gap-1.5 text-sm">
            <span className="font-medium">{t("accountNumber")}</span>
            <input
              className="h-10 rounded-xl border border-border bg-background px-3 text-sm"
              placeholder={t("accountNumber")}
              value={accountNumber}
              onChange={(event) => setAccountNumber(event.target.value)}
              required
              maxLength={30}
            />
          </label>
          <label className="grid gap-1.5 text-sm">
            <span className="font-medium">{t("accountName")}</span>
            <input
              className="h-10 rounded-xl border border-border bg-background px-3 text-sm"
              placeholder={t("accountName")}
              value={accountName}
              onChange={(event) => setAccountName(event.target.value)}
              required
              maxLength={100}
            />
          </label>
          <div className="flex flex-wrap items-center justify-between gap-2 pt-2">
            {editingUnlinkedAccount ? (
              <Button
                type="button"
                variant="outline"
                size="sm"
                disabled={remove.isPending}
                onClick={() => remove.mutate(editingUnlinkedAccount.id)}
              >
                {t("delete")}
              </Button>
            ) : (
              <span />
            )}
            <div className="flex gap-2">
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => {
                  setUnlinkedModalRole(null);
                  setEditingUnlinkedAccount(null);
                }}
              >
                {t("confirmEnvelopeCancel")}
              </Button>
              <Button type="submit" size="sm" disabled={saveUnlinked.isPending}>
                {saveUnlinked.isPending ? t("saving") : t("hub.accounts.saveAccount")}
              </Button>
            </div>
          </div>
        </form>
      </Modal>

      {/* Modal: Manage Linked SePay Account */}
      <Modal
        open={!!managingLinked}
        onClose={() => setManagingLinked(null)}
        title={t("hub.accounts.manageModalTitle")}
      >
        {managingLinked && (
          <div className="space-y-4 text-sm">
            <div className="space-y-1 rounded-xl border border-border bg-muted/40 p-3.5">
              <p className="flex items-center gap-2 font-semibold text-foreground">
                <Landmark className="size-4 text-primary" aria-hidden="true" />
                {managingLinked.account.bankName}
              </p>
              <p className="text-muted-foreground">
                {managingLinked.account.accountName} · {managingLinked.account.accountNumber}
              </p>
            </div>

            <label className="grid gap-1.5">
              <span className="font-medium">{t("hub.accounts.roleLabel")}</span>
              <select
                className="h-10 rounded-xl border border-border bg-background px-3 text-sm"
                value={managingLinked.account.label ?? ""}
                disabled={display.isPending}
                onChange={(event) => {
                  const newLabel = event.target.value || null;
                  display.mutate({
                    id: managingLinked.account.id,
                    showInInvitation: managingLinked.account.showInInvitation,
                    label: newLabel,
                  });
                  setManagingLinked((prev) =>
                    prev ? { ...prev, account: { ...prev.account, label: newLabel } } : null,
                  );
                }}
              >
                <option value={t("bride")}>{t("bride")}</option>
                <option value={t("groom")}>{t("groom")}</option>
              </select>
            </label>

            <div className="flex flex-wrap justify-between gap-2 pt-2">
              <Button
                type="button"
                variant="outline"
                size="sm"
                disabled={openHub.isPending || sync.isPending}
                onClick={() => openHub.mutate(managingLinked.account.id)}
              >
                {t("bankHub.unlink")}
              </Button>
              <Button
                type="button"
                variant="outline"
                size="sm"
                disabled={remove.isPending}
                onClick={() => remove.mutate(managingLinked.account.id)}
              >
                {t("delete")}
              </Button>
            </div>
          </div>
        )}
      </Modal>

      <BankHubLinkDialog
        url={hub?.url ?? null}
        mode={hub?.mode ?? "link"}
        onClose={closeHub}
        onFinished={closeHub}
        onExpired={() => {
          if (hub && !openHub.isPending) {
            openHub.mutate(hub.accountId);
          }
        }}
      />

      {/* Modal: Confirm Sealed Envelope Amount */}
      <Modal
        open={confirmingEnvelope !== null}
        onClose={() => {
          if (!confirm.isPending) {
            setConfirmingEnvelope(null);
            setConfirmAmountError("");
          }
        }}
        title={t("confirmEnvelopeTitle")}
      >
        <form
          className="space-y-4"
          onSubmit={(event) => {
            event.preventDefault();
            if (!confirmingEnvelope) return;
            const digits = confirmAmountInput.replace(/\D/g, "");
            const parsed = digits ? Number(digits) : Number.NaN;
            if (!Number.isSafeInteger(parsed) || parsed < 1 || parsed > 100_000_000) {
              setConfirmAmountError(t("confirmEnvelopeAmountError"));
              return;
            }
            setConfirmAmountError("");
            confirm.mutate({ id: confirmingEnvelope.id, amount: parsed });
          }}
        >
          <p className="text-sm text-muted-foreground">
            {t("confirmEnvelopeDescription", { name: confirmingEnvelope?.giverName ?? "" })}
          </p>

          <label className="grid gap-1.5 text-sm">
            <span className="flex items-center gap-1.5 font-medium">
              <Banknote className="size-4 text-amber-700" aria-hidden="true" />
              {t("confirmEnvelopeAmountLabel")}
            </span>
            <input
              type="text"
              inputMode="numeric"
              className="h-10 rounded-xl border border-border bg-background px-3 text-sm tabular-nums"
              placeholder={t("confirmEnvelopeAmountPlaceholder")}
              value={confirmAmountInput}
              onChange={(event) => {
                setConfirmAmountInput(event.target.value);
                if (confirmAmountError) setConfirmAmountError("");
              }}
              autoFocus
            />
          </label>

          {confirmAmountError && (
            <p role="alert" className="text-sm text-destructive">
              {confirmAmountError}
            </p>
          )}

          <div className="flex justify-end gap-2 pt-2">
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={confirm.isPending}
              onClick={() => {
                setConfirmingEnvelope(null);
                setConfirmAmountError("");
              }}
            >
              {t("confirmEnvelopeCancel")}
            </Button>
            <Button type="submit" size="sm" disabled={confirm.isPending}>
              {confirm.isPending ? t("saving") : t("confirmReceived")}
            </Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
