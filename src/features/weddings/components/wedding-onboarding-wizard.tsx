"use client";

import { planErrorMessage } from "@/shared/lib/plan-error";
import { useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import Image from "next/image";
import { useTranslation } from "react-i18next";
import { useQueryClient } from "@tanstack/react-query";
import {
  ArrowLeft,
  ArrowRight,
  CalendarHeart,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Clock,
  Crown,
  Flower2,
  Heart,
  ImagePlus,
  LoaderCircle,
  MapPin,
  Sparkles,
  Users,
} from "lucide-react";
import { ApiError } from "@/core/api/api-error";
import { useRuntime } from "@/core/config/runtime";
import { usePermission } from "@/shared/components/permission-guard";
import { Button } from "@/shared/ui/button";
import { Input } from "@/shared/ui/input";
import { ErrorState } from "@/shared/feedback/error-state";
import { SessionLoading } from "@/shared/feedback/session-loading";
import { useLocale } from "@/i18n/language-context";
import { formatDate } from "@/i18n/format";
// eslint-disable-next-line architecture/boundaries -- Onboarding shows plan quotas for starter receptions and capacity presets.
import { useWeddingPlan } from "@/features/plans";
import {
  completeWeddingSetup,
  deleteWeddingCover,
  uploadWeddingCover,
  type WeddingSetup,
} from "../api/wedding.api";
import { weddingKeys } from "../api/wedding.keys";
import { receptionKeys } from "../api/reception.api";
import { useWeddingSetup } from "../hooks/use-wedding-setup";
import {
  createWeddingSlugSchema,
  isTemporaryWeddingSlug,
  localDateTimeToIso,
  normalizeWeddingSlug,
  WEDDING_TIME_ZONE,
} from "../schemas/wedding.schema";
import { WeddingSlugField } from "./wedding-slug-field";
import {
  resolveWeddingMediaUrl,
  validateWeddingCover,
  weddingCoverMessages,
  WeddingCoverUploader,
} from "./wedding-cover-uploader";
import {
  buildOnboardingReceptionsPayload,
  createStarterReceptionDrafts,
  suggestedWeddingName,
  suggestedWeddingSlug,
  WELCOME_MESSAGE_PRESETS,
  type OnboardingReceptionDraft,
  type StarterReceptionModel,
} from "../lib/wedding-onboarding";
import { chosenTemplateStudio, type ChosenTemplate } from "../lib/chosen-template";

type OnboardingDraftStorage = {
  step: 1 | 2 | 3;
  groomName: string;
  brideName: string;
  name: string;
  nameTouched: boolean;
  slug: string;
  slugTouched: boolean;
  eventDate: string;
  welcomeMessage: string;
  groomParents: string;
  brideParents: string;
  contactPhone: string;
  receptionModel: StarterReceptionModel;
  receptionDrafts: OnboardingReceptionDraft[];
};

const CAPACITY_PRESETS = [50, 100, 150, 200, 300] as const;

function draftStorageKey(weddingId: string) {
  return `inviteme:wedding-onboarding-draft:${weddingId}`;
}

function readDraftStorage(weddingId: string): Partial<OnboardingDraftStorage> | null {
  try {
    const raw = sessionStorage.getItem(draftStorageKey(weddingId));
    if (!raw) return null;
    return JSON.parse(raw) as Partial<OnboardingDraftStorage>;
  } catch {
    return null;
  }
}

function writeDraftStorage(weddingId: string, value: OnboardingDraftStorage) {
  try {
    sessionStorage.setItem(draftStorageKey(weddingId), JSON.stringify(value));
  } catch {
    /* Session storage may be unavailable in restricted contexts. */
  }
}

function clearDraftStorage(weddingId: string) {
  try {
    sessionStorage.removeItem(draftStorageKey(weddingId));
  } catch {
    /* Ignore storage cleanup failures. */
  }
}

function mapSubmitError(error: unknown, t: (key: string) => string, language: "vi" | "en"): string {
  if (!(error instanceof ApiError)) return t("errors.network");
  if (error.backendCode === "WEDDING_SLUG_ALREADY_EXISTS") return t("errors.slugTaken");
  if (error.backendCode === "WEDDING_CONCURRENCY_CONFLICT") return t("errors.conflict");
  if (error.backendCode === "PLAN_LIMIT_REACHED" && !error.entitlement)
    return t("onboarding.errors.planLimit");
  const planError = planErrorMessage(error, language);
  if (planError) return planError;
  if (error.backendCode === "WEDDING_ACCESS_DENIED" || error.status === 403)
    return t("errors.forbidden");
  if (error.status === 401) return t("errors.sessionExpired");
  if (error.status === 404) return t("errors.notFound");
  if (error.status === 429) return t("errors.rateLimited");
  return error.message || t("errors.saveFailed");
}

function buildInitialDraft(weddingId: string, server: WeddingSetup): OnboardingDraftStorage {
  const saved = readDraftStorage(weddingId);
  const nonTempSlug = isTemporaryWeddingSlug(server.slug) ? "" : server.slug;
  if (saved) {
    return {
      step: saved.step === 1 || saved.step === 2 || saved.step === 3 ? saved.step : 1,
      groomName: saved.groomName ?? server.profile?.groomName ?? "",
      brideName: saved.brideName ?? server.profile?.brideName ?? "",
      name: saved.name ?? (nonTempSlug ? server.name : ""),
      nameTouched: Boolean(saved.nameTouched),
      slug: saved.slug ?? nonTempSlug,
      slugTouched: Boolean(saved.slugTouched),
      eventDate: saved.eventDate ?? "",
      welcomeMessage: saved.welcomeMessage ?? server.profile?.welcomeMessage ?? "",
      groomParents: saved.groomParents ?? server.profile?.groomParents ?? "",
      brideParents: saved.brideParents ?? server.profile?.brideParents ?? "",
      contactPhone: saved.contactPhone ?? server.profile?.contactPhone ?? "",
      receptionModel: saved.receptionModel ?? "skip",
      receptionDrafts: Array.isArray(saved.receptionDrafts) ? saved.receptionDrafts : [],
    };
  }
  return {
    step: 1,
    groomName: server.profile?.groomName ?? "",
    brideName: server.profile?.brideName ?? "",
    name: nonTempSlug ? server.name : "",
    nameTouched: Boolean(nonTempSlug),
    slug: nonTempSlug,
    slugTouched: Boolean(nonTempSlug),
    eventDate: "",
    welcomeMessage: server.profile?.welcomeMessage ?? "",
    groomParents: server.profile?.groomParents ?? "",
    brideParents: server.profile?.brideParents ?? "",
    contactPhone: server.profile?.contactPhone ?? "",
    receptionModel: "skip",
    receptionDrafts: [],
  };
}

export function WeddingOnboardingWizard({
  weddingId,
  invitationTemplate,
  paperTemplate,
}: { weddingId: string } & ChosenTemplate) {
  const router = useRouter();
  const { isOwner } = usePermission();
  const setup = useWeddingSetup(weddingId, isOwner);
  const templateStudio = chosenTemplateStudio(`/weddings/${encodeURIComponent(weddingId)}`, {
    invitationTemplate,
    paperTemplate,
  });

  // Redirect non-owners or already-completed weddings straight into the main hub.
  useEffect(() => {
    if (!isOwner) {
      router.replace(`/weddings/${encodeURIComponent(weddingId)}/overview`);
      return;
    }
    if (setup.data?.setupCompleted) {
      clearDraftStorage(weddingId);
      router.replace(templateStudio ?? `/weddings/${encodeURIComponent(weddingId)}/overview`);
    }
  }, [isOwner, router, setup.data?.setupCompleted, templateStudio, weddingId]);

  if (!isOwner || setup.isPending) return <SessionLoading />;
  if (setup.isError || !setup.data) {
    return <ErrorState error={setup.error} retry={() => void setup.refetch()} />;
  }
  if (setup.data.setupCompleted) return <SessionLoading />;

  return (
    <WeddingOnboardingWizardBody
      key={setup.data.id}
      weddingId={weddingId}
      currentWedding={setup.data}
      templateStudio={templateStudio}
      onRefetchSetup={() => void setup.refetch()}
    />
  );
}

function WeddingOnboardingWizardBody({
  weddingId,
  currentWedding,
  templateStudio,
  onRefetchSetup,
}: {
  weddingId: string;
  currentWedding: WeddingSetup;
  /** Where to continue when a template was chosen before the wedding was set up. */
  templateStudio: string | null;
  onRefetchSetup: () => void;
}) {
  const { t } = useTranslation("weddings");
  const { t: tPlans } = useTranslation("plans");
  const { language } = useLocale();
  const router = useRouter();
  const { api } = useRuntime();
  const cache = useQueryClient();
  const plan = useWeddingPlan(weddingId, true);

  const [initial] = useState<OnboardingDraftStorage>(() =>
    buildInitialDraft(weddingId, currentWedding),
  );
  const [step, setStep] = useState<1 | 2 | 3>(initial.step);
  const [groomName, setGroomName] = useState(initial.groomName);
  const [brideName, setBrideName] = useState(initial.brideName);
  const [name, setName] = useState(initial.name);
  const [nameTouched, setNameTouched] = useState(initial.nameTouched);
  const [slug, setSlug] = useState(initial.slug);
  const [slugTouched, setSlugTouched] = useState(initial.slugTouched);
  const [eventDate, setEventDate] = useState(initial.eventDate);
  const [welcomeMessage, setWelcomeMessage] = useState(initial.welcomeMessage);
  const [groomParents, setGroomParents] = useState(initial.groomParents);
  const [brideParents, setBrideParents] = useState(initial.brideParents);
  const [contactPhone, setContactPhone] = useState(initial.contactPhone);
  const [showFamilyFields, setShowFamilyFields] = useState(
    Boolean(initial.groomParents || initial.brideParents || initial.contactPhone),
  );
  const [receptionModel, setReceptionModel] = useState<StarterReceptionModel>(
    initial.receptionModel,
  );
  const [receptionDrafts, setReceptionDrafts] = useState<OnboardingReceptionDraft[]>(
    initial.receptionDrafts,
  );

  const [stepError, setStepError] = useState("");
  const [slugError, setSlugError] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [coverBusy, setCoverBusy] = useState(false);
  const [failedCover, setFailedCover] = useState<string | null>(null);
  const alertRef = useRef<HTMLDivElement>(null);

  const slugSchema = useMemo(
    () =>
      createWeddingSlugSchema({
        min: t("validation.slugMin"),
        max: t("validation.slugMax"),
        pattern: t("validation.slugPattern"),
        reserved: t("validation.slugReserved"),
      }),
    [t],
  );

  // Save draft to sessionStorage so refresh doesn't lose user progress.
  useEffect(() => {
    writeDraftStorage(weddingId, {
      step,
      groomName,
      brideName,
      name,
      nameTouched,
      slug,
      slugTouched,
      eventDate,
      welcomeMessage,
      groomParents,
      brideParents,
      contactPhone,
      receptionModel,
      receptionDrafts,
    });
  }, [
    weddingId,
    step,
    groomName,
    brideName,
    name,
    nameTouched,
    slug,
    slugTouched,
    eventDate,
    welcomeMessage,
    groomParents,
    brideParents,
    contactPhone,
    receptionModel,
    receptionDrafts,
  ]);

  useEffect(() => {
    if (stepError) alertRef.current?.focus();
  }, [stepError]);

  const allowInitialCustomSlug =
    currentWedding.canEditSlugInitially || isTemporaryWeddingSlug(currentWedding.slug);
  const coverUrl = currentWedding.coverImageUrl
    ? resolveWeddingMediaUrl(currentWedding.coverImageUrl)
    : null;

  const receptionQuota = plan.data?.limits.receptions ?? null;
  const guestPlacesQuota = plan.data?.limits.guestPlaces ?? null;
  const dualReceptionLocked = receptionQuota !== null && receptionQuota < 2;
  const singleReceptionLocked = receptionQuota !== null && receptionQuota < 1;

  function syncSuggestions(nextGroom: string, nextBride: string) {
    const autoName = suggestedWeddingName(nextGroom, nextBride, language);
    if (!nameTouched) {
      setName(autoName);
    }
    if (!slugTouched) {
      const autoSlug = suggestedWeddingSlug(nextGroom, nextBride, nameTouched ? name : autoName);
      setSlug(autoSlug);
    }
  }

  function validateStep1(): boolean {
    setStepError("");
    setSlugError("");
    if (!groomName.trim()) {
      setStepError(t("onboarding.validation.groomRequired"));
      return false;
    }
    if (!brideName.trim()) {
      setStepError(t("onboarding.validation.brideRequired"));
      return false;
    }
    if (!name.trim()) {
      setStepError(t("validation.nameRequired"));
      return false;
    }
    const normalized = normalizeWeddingSlug(slug);
    const parsedSlug = slugSchema.safeParse(normalized);
    if (!parsedSlug.success) {
      const msg = parsedSlug.error.issues[0]?.message ?? t("validation.slugPattern");
      setSlugError(msg);
      setStepError(msg);
      return false;
    }
    if (isTemporaryWeddingSlug(normalized)) {
      const msg = t("validation.slugTemporary");
      setSlugError(msg);
      setStepError(msg);
      return false;
    }
    return true;
  }

  function goToStep(target: 1 | 2 | 3) {
    if (target > 1 && !validateStep1()) return;
    setStepError("");
    setStep(target);
  }

  function selectReceptionModel(model: StarterReceptionModel) {
    setStepError("");
    setReceptionModel(model);
    setReceptionDrafts(createStarterReceptionDrafts(model, eventDate, language));
  }

  function updateReceptionDraft(index: number, patch: Partial<OnboardingReceptionDraft>) {
    setReceptionDrafts((prev) =>
      prev.map((item, idx) => (idx === index ? { ...item, ...patch } : item)),
    );
  }

  async function handleSelectCover(file: File | null) {
    if (!file) return;
    const limit = plan.data?.limits.mediaImages;
    if (limit != null && plan.data && plan.data.usage.mediaImages >= limit) {
      setStepError(t("errors.coverQuotaReached"));
      void plan.refetch();
      return;
    }
    const validationErr = validateWeddingCover(file, weddingCoverMessages(t));
    if (validationErr) {
      setStepError(validationErr);
      return;
    }
    setCoverBusy(true);
    setStepError("");
    try {
      const uploaded = await uploadWeddingCover(api, weddingId, file, currentWedding.version);
      cache.setQueryData(weddingKeys.detail(weddingId), {
        ...currentWedding,
        coverImageUrl: uploaded.coverImageUrl,
        version: uploaded.version,
      });
      setFailedCover(null);
    } catch (error) {
      setStepError(mapSubmitError(error, t, language));
    } finally {
      void plan.refetch();
      setCoverBusy(false);
    }
  }

  async function handleRemoveCover() {
    setCoverBusy(true);
    setStepError("");
    try {
      const removed = await deleteWeddingCover(api, weddingId, currentWedding.version);
      cache.setQueryData(weddingKeys.detail(weddingId), {
        ...currentWedding,
        coverImageUrl: null,
        version: removed.version,
      });
    } catch (error) {
      setStepError(mapSubmitError(error, t, language));
    } finally {
      void plan.refetch();
      setCoverBusy(false);
    }
  }

  async function handleComplete() {
    if (!validateStep1()) {
      setStep(1);
      return;
    }
    if (receptionModel !== "skip") {
      for (const draft of receptionDrafts) {
        if (!draft.name.trim()) {
          setStepError(t("onboarding.validation.receptionNameRequired"));
          return;
        }
        if (draft.maxCapacity.trim()) {
          const cap = Number(draft.maxCapacity.trim());
          if (!Number.isInteger(cap) || cap <= 0) {
            setStepError(t("validation.capacityPositive"));
            return;
          }
          if (guestPlacesQuota !== null && cap > guestPlacesQuota) {
            setStepError(t("onboarding.validation.capacityPlanLimit", { limit: guestPlacesQuota }));
            return;
          }
        }
      }
    }

    setSubmitting(true);
    setStepError("");
    setSlugError("");
    try {
      const timezone = currentWedding.timeZoneId || WEDDING_TIME_ZONE;
      const eventDateTimeIso = eventDate
        ? localDateTimeToIso(`${eventDate}T11:00`, timezone)
        : null;
      const receptionsPayload = buildOnboardingReceptionsPayload(
        receptionModel,
        receptionDrafts,
        timezone,
      );

      const saved = await completeWeddingSetup(api, weddingId, {
        name: name.trim(),
        slug: normalizeWeddingSlug(slug),
        groomName: groomName.trim(),
        brideName: brideName.trim(),
        eventDateTime: eventDateTimeIso,
        welcomeMessage: welcomeMessage.trim() || null,
        groomParents: groomParents.trim() || null,
        brideParents: brideParents.trim() || null,
        contactPhone: contactPhone.trim() || null,
        coverImageUrl: currentWedding.coverImageUrl,
        expectedVersion: currentWedding.version,
        receptions: receptionsPayload.length > 0 ? receptionsPayload : undefined,
      });

      clearDraftStorage(weddingId);
      cache.setQueryData(weddingKeys.detail(weddingId), saved);
      await Promise.all([
        cache.invalidateQueries({ queryKey: ["wedding-workspace"] }),
        cache.invalidateQueries({ queryKey: weddingKeys.lists() }),
        cache.invalidateQueries({ queryKey: receptionKeys.list(weddingId) }),
      ]);
      router.replace(
        templateStudio ?? `/weddings/${encodeURIComponent(weddingId)}/overview?welcome=1`,
      );
    } catch (error) {
      const message = mapSubmitError(error, t, language);
      setStepError(message);
      if (error instanceof ApiError && error.backendCode === "WEDDING_SLUG_ALREADY_EXISTS") {
        setSlugError(message);
        setStep(1);
      }
      if (error instanceof ApiError && error.backendCode === "WEDDING_CONCURRENCY_CONFLICT") {
        onRefetchSetup();
      }
    } finally {
      setSubmitting(false);
    }
  }

  const previewDateFormatted = eventDate
    ? formatDate(`${eventDate}T11:00:00+07:00`, language, { dateStyle: "long" })
    : null;
  const previewCouple =
    groomName.trim() || brideName.trim()
      ? `${groomName.trim() || t("onboarding.groomFallback")} & ${brideName.trim() || t("onboarding.brideFallback")}`
      : t("onboarding.couplePlaceholder");
  const previewSlug = normalizeWeddingSlug(slug) || "ten-cap-doi";
  const presets = WELCOME_MESSAGE_PRESETS[language === "en" ? "en" : "vi"];

  const step1Done =
    Boolean(groomName.trim() && brideName.trim() && name.trim()) &&
    slugSchema.safeParse(normalizeWeddingSlug(slug)).success &&
    !isTemporaryWeddingSlug(normalizeWeddingSlug(slug));
  const step2Done = Boolean(currentWedding.coverImageUrl || welcomeMessage.trim());
  const step3Summary =
    receptionModel === "skip"
      ? t("onboarding.step3.skipSummary")
      : t("onboarding.step3.countSummary", { count: receptionDrafts.length });

  return (
    <section
      data-wedding-onboarding
      className="mx-auto max-w-6xl space-y-6 pb-12"
      aria-labelledby="wedding-onboarding-heading"
    >
      {/* Hero Banner */}
      <header className="relative overflow-hidden rounded-3xl border border-primary/20 bg-gradient-to-br from-card via-card to-primary/5 p-6 shadow-xs sm:p-8">
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -right-14 -top-14 size-56 rounded-full bg-primary/10 blur-3xl"
        />
        <div className="relative z-10 flex flex-col gap-5 lg:flex-row lg:items-center lg:justify-between">
          <div className="space-y-2">
            <span className="inline-flex items-center gap-2 rounded-full border border-primary/30 bg-primary/10 px-3 py-1 text-xs font-semibold text-primary">
              <Sparkles className="size-3.5" aria-hidden="true" />
              {t("onboarding.eyebrow")}
            </span>
            <h1
              id="wedding-onboarding-heading"
              className="font-display text-2xl font-semibold tracking-tight text-foreground sm:text-3xl"
            >
              {t("onboarding.title")}
            </h1>
            <p className="max-w-2xl text-sm leading-relaxed text-muted-foreground">
              {t("onboarding.subtitle")}
            </p>
          </div>

          {/* 3-Step Horizontal Stepper */}
          <nav aria-label={t("onboarding.stepsAria")} className="flex flex-wrap items-center gap-2">
            {([1, 2, 3] as const).map((idx) => {
              const active = step === idx;
              const completed = (idx === 1 && step1Done && step > 1) || (idx === 2 && step > 2);
              return (
                <button
                  key={idx}
                  type="button"
                  onClick={() => goToStep(idx)}
                  aria-current={active ? "step" : undefined}
                  className={`inline-flex items-center gap-2 rounded-full border px-3.5 py-2 text-xs font-medium transition ${
                    active
                      ? "border-primary bg-primary text-primary-foreground shadow-xs"
                      : completed
                        ? "border-emerald-200 bg-emerald-50 text-emerald-800 hover:bg-emerald-100"
                        : "border-border bg-card text-muted-foreground hover:border-primary/40 hover:text-foreground"
                  }`}
                >
                  <span className="grid size-5 place-items-center rounded-full bg-black/10 text-[11px] font-bold">
                    {completed ? <Check className="size-3" aria-hidden="true" /> : idx}
                  </span>
                  <span>{t(`onboarding.steps.step${idx}`)}</span>
                </button>
              );
            })}
          </nav>
        </div>
      </header>

      {stepError && (
        <div
          ref={alertRef}
          role="alert"
          tabIndex={-1}
          className="rounded-2xl border border-destructive/30 bg-destructive/10 px-4 py-3 text-sm text-destructive"
        >
          {stepError}
        </div>
      )}

      {/* Split-View Studio: Form Left + Live Preview Right */}
      <div className="grid items-start gap-6 xl:grid-cols-[minmax(0,1fr)_22rem]">
        {/* LEFT COLUMN */}
        <div className="space-y-5">
          {/* STEP 1: Couple Identity & Custom URL */}
          {step === 1 && (
            <div className="space-y-5 rounded-2xl border border-border bg-card p-5 shadow-xs sm:p-7">
              <div className="flex items-start gap-3 border-b border-border pb-4">
                <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-primary/10 text-primary">
                  <Heart className="size-5" aria-hidden="true" />
                </span>
                <div>
                  <p className="text-[11px] font-semibold uppercase tracking-[0.16em] text-primary">
                    {t("onboarding.step1.kicker")}
                  </p>
                  <h2 className="mt-0.5 font-display text-xl font-semibold">
                    {t("onboarding.step1.title")}
                  </h2>
                  <p className="mt-1 text-sm text-muted-foreground">
                    {t("onboarding.step1.description")}
                  </p>
                </div>
              </div>

              <div className="grid gap-4 sm:grid-cols-2">
                <label className="grid gap-1.5 text-sm">
                  <span className="font-medium">
                    {t("profile.groomName")} <span className="text-destructive">*</span>
                  </span>
                  <Input
                    value={groomName}
                    maxLength={120}
                    required
                    placeholder={t("profile.groomPlaceholder")}
                    className="h-11 rounded-xl"
                    onChange={(event) => {
                      const next = event.target.value;
                      setGroomName(next);
                      syncSuggestions(next, brideName);
                    }}
                  />
                </label>

                <label className="grid gap-1.5 text-sm">
                  <span className="font-medium">
                    {t("profile.brideName")} <span className="text-destructive">*</span>
                  </span>
                  <Input
                    value={brideName}
                    maxLength={120}
                    required
                    placeholder={t("profile.bridePlaceholder")}
                    className="h-11 rounded-xl"
                    onChange={(event) => {
                      const next = event.target.value;
                      setBrideName(next);
                      syncSuggestions(groomName, next);
                    }}
                  />
                </label>
              </div>

              <label className="grid gap-1.5 text-sm">
                <span className="font-medium">
                  {t("weddingNameRequired")} <span className="text-destructive">*</span>
                </span>
                <Input
                  value={name}
                  maxLength={200}
                  required
                  placeholder={t("weddingNamePlaceholder")}
                  className="h-11 rounded-xl"
                  onChange={(event) => {
                    const next = event.target.value;
                    setNameTouched(true);
                    setName(next);
                    if (!slugTouched) {
                      setSlug(suggestedWeddingSlug(groomName, brideName, next));
                    }
                  }}
                />
              </label>

              <WeddingSlugField
                value={slug}
                onChange={(next) => {
                  setSlugTouched(true);
                  setSlugError("");
                  setSlug(next);
                }}
                weddingId={weddingId}
                initialSlug={
                  isTemporaryWeddingSlug(currentWedding.slug) ? undefined : currentWedding.slug
                }
                allowInitialCustomSlug={allowInitialCustomSlug}
                error={slugError}
              />

              <label className="grid gap-1.5 text-sm">
                <span className="font-medium">{t("onboarding.step1.expectedDateLabel")}</span>
                <Input
                  type="date"
                  value={eventDate}
                  className="h-11 max-w-xs rounded-xl"
                  onChange={(event) => setEventDate(event.target.value)}
                />
                <span className="text-xs text-muted-foreground">
                  {t("onboarding.step1.expectedDateHint")}
                </span>
              </label>

              <div className="flex items-center justify-end border-t border-border pt-4">
                <Button
                  type="button"
                  className="min-h-11 gap-2 rounded-xl px-6"
                  onClick={() => goToStep(2)}
                >
                  <span>{t("onboarding.actions.nextStep2")}</span>
                  <ArrowRight className="size-4" aria-hidden="true" />
                </Button>
              </div>
            </div>
          )}

          {/* STEP 2: Cover Image, Welcome Message & Family Info */}
          {step === 2 && (
            <div className="space-y-5 rounded-2xl border border-border bg-card p-5 shadow-xs sm:p-7">
              <div className="flex items-start justify-between gap-3 border-b border-border pb-4">
                <div className="flex items-start gap-3">
                  <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-primary/10 text-primary">
                    <ImagePlus className="size-5" aria-hidden="true" />
                  </span>
                  <div>
                    <p className="text-[11px] font-semibold uppercase tracking-[0.16em] text-primary">
                      {t("onboarding.step2.kicker")}
                    </p>
                    <h2 className="mt-0.5 font-display text-xl font-semibold">
                      {t("onboarding.step2.title")}
                    </h2>
                    <p className="mt-1 text-sm text-muted-foreground">
                      {t("onboarding.step2.description")}
                    </p>
                  </div>
                </div>
                <span className="rounded-full bg-muted px-2.5 py-0.5 text-[11px] text-muted-foreground">
                  {t("onboarding.optionalBadge")}
                </span>
              </div>

              <WeddingCoverUploader
                currentUrl={currentWedding.coverImageUrl}
                disabled={coverBusy || submitting}
                busy={coverBusy}
                onSelect={(file) => {
                  void handleSelectCover(file);
                }}
                onRemove={handleRemoveCover}
              />

              <div className="space-y-2">
                <label className="grid gap-1.5 text-sm">
                  <span className="flex items-center justify-between gap-2 font-medium">
                    <span>{t("profile.welcomeMessage")}</span>
                    <span className="text-xs font-normal tabular-nums text-muted-foreground">
                      {welcomeMessage.length}/1000
                    </span>
                  </span>
                  <textarea
                    rows={3}
                    maxLength={1000}
                    value={welcomeMessage}
                    onChange={(event) => setWelcomeMessage(event.target.value)}
                    placeholder={t("profile.welcomePlaceholder")}
                    className="w-full rounded-xl border border-input bg-background px-3 py-2 text-sm shadow-xs placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                  />
                </label>

                <div className="flex flex-wrap gap-1.5">
                  {presets.map((sample, idx) => (
                    <button
                      key={idx}
                      type="button"
                      onClick={() => setWelcomeMessage(sample)}
                      className="rounded-full border border-border bg-muted/40 px-3 py-1 text-left text-xs text-muted-foreground transition hover:border-primary/40 hover:bg-primary/5 hover:text-foreground"
                    >
                      {t("onboarding.step2.sampleChip", { index: idx + 1 })}
                    </button>
                  ))}
                </div>
              </div>

              <div className="rounded-xl border border-border bg-muted/20">
                <button
                  type="button"
                  aria-expanded={showFamilyFields}
                  onClick={() => setShowFamilyFields((prev) => !prev)}
                  className="flex w-full items-center justify-between gap-3 px-4 py-3 text-left text-sm font-medium text-foreground"
                >
                  <span>{t("onboarding.step2.familyToggle")}</span>
                  {showFamilyFields ? (
                    <ChevronUp className="size-4 text-muted-foreground" aria-hidden="true" />
                  ) : (
                    <ChevronDown className="size-4 text-muted-foreground" aria-hidden="true" />
                  )}
                </button>
                {showFamilyFields && (
                  <div className="grid gap-3.5 border-t border-border p-4 sm:grid-cols-2">
                    <label className="grid gap-1.5 text-sm">
                      <span className="font-medium">{t("profile.groomParents")}</span>
                      <Input
                        value={groomParents}
                        maxLength={200}
                        onChange={(event) => setGroomParents(event.target.value)}
                        placeholder={t("profile.groomParentsPlaceholder")}
                      />
                    </label>
                    <label className="grid gap-1.5 text-sm">
                      <span className="font-medium">{t("profile.brideParents")}</span>
                      <Input
                        value={brideParents}
                        maxLength={200}
                        onChange={(event) => setBrideParents(event.target.value)}
                        placeholder={t("profile.brideParentsPlaceholder")}
                      />
                    </label>
                    <label className="grid gap-1.5 text-sm sm:col-span-2">
                      <span className="font-medium">{t("profile.contactPhone")}</span>
                      <Input
                        value={contactPhone}
                        maxLength={40}
                        onChange={(event) => setContactPhone(event.target.value)}
                        placeholder={t("profile.contactPhonePlaceholder")}
                        className="max-w-xs"
                      />
                    </label>
                  </div>
                )}
              </div>

              <div className="flex flex-wrap items-center justify-between gap-3 border-t border-border pt-4">
                <Button
                  type="button"
                  variant="outline"
                  className="min-h-11 gap-2 rounded-xl px-5"
                  onClick={() => setStep(1)}
                >
                  <ArrowLeft className="size-4" aria-hidden="true" />
                  <span>{t("onboarding.actions.back")}</span>
                </Button>
                <Button
                  type="button"
                  className="min-h-11 gap-2 rounded-xl px-6"
                  onClick={() => goToStep(3)}
                >
                  <span>{t("onboarding.actions.nextStep3")}</span>
                  <ArrowRight className="size-4" aria-hidden="true" />
                </Button>
              </div>
            </div>
          )}

          {/* STEP 3: Optional Starter Receptions */}
          {step === 3 && (
            <div className="space-y-5 rounded-2xl border border-border bg-card p-5 shadow-xs sm:p-7">
              <div className="flex items-start justify-between gap-3 border-b border-border pb-4">
                <div className="flex items-start gap-3">
                  <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-primary/10 text-primary">
                    <CalendarHeart className="size-5" aria-hidden="true" />
                  </span>
                  <div>
                    <p className="text-[11px] font-semibold uppercase tracking-[0.16em] text-primary">
                      {t("onboarding.step3.kicker")}
                    </p>
                    <h2 className="mt-0.5 font-display text-xl font-semibold">
                      {t("onboarding.step3.title")}
                    </h2>
                    <p className="mt-1 text-sm text-muted-foreground">
                      {t("onboarding.step3.description")}
                    </p>
                  </div>
                </div>
                {plan.data && (
                  <span className="inline-flex items-center gap-1.5 rounded-full border border-amber-200 bg-amber-50 px-2.5 py-1 text-[11px] font-medium text-amber-900">
                    <Crown className="size-3.5 text-amber-600" aria-hidden="true" />
                    {plan.data.legacy ? tPlans("manager.legacy") : plan.data.planName}
                  </span>
                )}
              </div>

              <div className="grid gap-3 sm:grid-cols-3">
                {(
                  [
                    {
                      id: "skip" as const,
                      title: t("onboarding.step3.models.skip.title"),
                      desc: t("onboarding.step3.models.skip.description"),
                      disabled: false,
                    },
                    {
                      id: "single" as const,
                      title: t("onboarding.step3.models.single.title"),
                      desc: t("onboarding.step3.models.single.description"),
                      disabled: singleReceptionLocked,
                    },
                    {
                      id: "dual" as const,
                      title: t("onboarding.step3.models.dual.title"),
                      desc: dualReceptionLocked
                        ? t("onboarding.step3.models.dual.planNote", {
                            limit: receptionQuota ?? 1,
                          })
                        : t("onboarding.step3.models.dual.description"),
                      disabled: dualReceptionLocked,
                    },
                  ] as const
                ).map((option) => {
                  const selected = receptionModel === option.id;
                  return (
                    <button
                      key={option.id}
                      type="button"
                      disabled={option.disabled}
                      aria-pressed={selected}
                      onClick={() => selectReceptionModel(option.id)}
                      className={`flex flex-col items-start gap-1.5 rounded-2xl border p-4 text-left transition disabled:cursor-not-allowed disabled:opacity-50 ${
                        selected
                          ? "border-primary bg-primary/5 ring-2 ring-primary/20"
                          : "border-border bg-background hover:border-primary/40 hover:bg-muted/30"
                      }`}
                    >
                      <span className="text-sm font-semibold text-foreground">{option.title}</span>
                      <span className="text-xs leading-relaxed text-muted-foreground">
                        {option.desc}
                      </span>
                    </button>
                  );
                })}
              </div>

              {receptionModel !== "skip" && receptionDrafts.length > 0 && (
                <div className="space-y-4">
                  {receptionDrafts.map((draft, idx) => (
                    <div
                      key={draft.id}
                      className="space-y-3.5 rounded-2xl border border-border bg-muted/20 p-4 sm:p-5"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-semibold uppercase tracking-wide text-primary">
                          {t("onboarding.step3.receptionCardLabel", { index: idx + 1 })}
                        </span>
                      </div>
                      <div className="grid gap-3 sm:grid-cols-2">
                        <label className="grid gap-1 text-sm sm:col-span-2">
                          <span className="font-medium">
                            {t("onboarding.step3.receptionName")} *
                          </span>
                          <Input
                            value={draft.name}
                            maxLength={120}
                            onChange={(e) => updateReceptionDraft(idx, { name: e.target.value })}
                          />
                        </label>
                        <label className="grid gap-1 text-sm">
                          <span className="font-medium">{t("onboarding.step3.receptionDate")}</span>
                          <Input
                            type="date"
                            value={draft.date}
                            onChange={(e) => updateReceptionDraft(idx, { date: e.target.value })}
                          />
                        </label>
                        <label className="grid gap-1 text-sm">
                          <span className="font-medium">{t("onboarding.step3.receptionTime")}</span>
                          <div className="flex items-center gap-2">
                            <Input
                              type="time"
                              value={draft.startTime}
                              onChange={(e) =>
                                updateReceptionDraft(idx, { startTime: e.target.value })
                              }
                            />
                            <button
                              type="button"
                              onClick={() =>
                                updateReceptionDraft(idx, {
                                  startTime: "11:00",
                                  welcomeTime: "10:30",
                                })
                              }
                              className="shrink-0 rounded-lg border border-border bg-card px-2.5 py-2 text-xs hover:border-primary/40"
                            >
                              11:00
                            </button>
                            <button
                              type="button"
                              onClick={() =>
                                updateReceptionDraft(idx, {
                                  startTime: "18:00",
                                  welcomeTime: "17:30",
                                })
                              }
                              className="shrink-0 rounded-lg border border-border bg-card px-2.5 py-2 text-xs hover:border-primary/40"
                            >
                              18:00
                            </button>
                          </div>
                        </label>
                        <label className="grid gap-1 text-sm sm:col-span-2">
                          <span className="font-medium">{t("onboarding.step3.venueName")}</span>
                          <Input
                            value={draft.venueName}
                            maxLength={200}
                            placeholder={t("onboarding.step3.venuePlaceholder")}
                            onChange={(e) =>
                              updateReceptionDraft(idx, { venueName: e.target.value })
                            }
                          />
                        </label>
                        <div className="space-y-2 sm:col-span-2">
                          <label className="grid gap-1 text-sm">
                            <span className="flex items-center justify-between gap-2 font-medium">
                              <span>{t("onboarding.step3.capacity")}</span>
                              {guestPlacesQuota !== null && (
                                <span className="text-xs font-normal text-muted-foreground">
                                  {t("onboarding.step3.capacityQuota", {
                                    limit: guestPlacesQuota,
                                  })}
                                </span>
                              )}
                            </span>
                            <Input
                              type="number"
                              min={1}
                              max={guestPlacesQuota ?? 2147483647}
                              step={1}
                              value={draft.maxCapacity}
                              placeholder="150"
                              onChange={(e) =>
                                updateReceptionDraft(idx, { maxCapacity: e.target.value })
                              }
                            />
                          </label>
                          <div className="flex flex-wrap gap-1.5">
                            {CAPACITY_PRESETS.map((cap) => {
                              const exceeds = guestPlacesQuota !== null && cap > guestPlacesQuota;
                              const active = draft.maxCapacity.trim() === String(cap);
                              return (
                                <button
                                  key={cap}
                                  type="button"
                                  disabled={exceeds}
                                  onClick={() =>
                                    updateReceptionDraft(idx, { maxCapacity: String(cap) })
                                  }
                                  className={`rounded-full border px-2.5 py-0.5 text-xs font-medium tabular-nums transition disabled:cursor-not-allowed disabled:opacity-40 ${
                                    active
                                      ? "border-primary bg-primary/10 text-primary"
                                      : "border-border bg-card text-foreground hover:border-primary/40"
                                  }`}
                                >
                                  {cap}
                                </button>
                              );
                            })}
                          </div>
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              )}

              <div className="flex flex-wrap items-center justify-between gap-3 border-t border-border pt-4">
                <Button
                  type="button"
                  variant="outline"
                  disabled={submitting}
                  className="min-h-11 gap-2 rounded-xl px-5"
                  onClick={() => setStep(2)}
                >
                  <ArrowLeft className="size-4" aria-hidden="true" />
                  <span>{t("onboarding.actions.back")}</span>
                </Button>
                <Button
                  type="button"
                  disabled={submitting || coverBusy}
                  className="min-h-11 gap-2 rounded-xl px-6 shadow-sm"
                  onClick={() => void handleComplete()}
                >
                  {submitting ? (
                    <>
                      <LoaderCircle className="size-4 animate-spin" aria-hidden="true" />
                      <span>{t("onboarding.actions.completing")}</span>
                    </>
                  ) : (
                    <>
                      <CheckCircle2 className="size-4" aria-hidden="true" />
                      <span>{t("onboarding.actions.finish")}</span>
                    </>
                  )}
                </Button>
              </div>
            </div>
          )}
        </div>

        {/* RIGHT COLUMN: Sticky Live Wedding Card Preview */}
        <aside className="xl:sticky xl:top-6 space-y-4">
          <div className="overflow-hidden rounded-3xl border border-border bg-card shadow-sm">
            <div className="relative h-44 bg-gradient-to-br from-rose-100 via-amber-50 to-stone-100">
              {coverUrl && failedCover !== coverUrl ? (
                <Image
                  src={coverUrl}
                  alt={name.trim() || previewCouple}
                  fill
                  className="object-cover"
                  onError={() => setFailedCover(coverUrl)}
                />
              ) : (
                <div className="flex h-full flex-col items-center justify-center gap-2 text-primary/60">
                  <Flower2 className="size-9" aria-hidden="true" />
                  <span className="text-xs font-medium">{t("onboarding.preview.noCoverYet")}</span>
                </div>
              )}
              <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/65 via-black/25 to-transparent p-4 text-white">
                <p className="text-[11px] font-medium uppercase tracking-widest text-white/80">
                  {t("onboarding.preview.badge")}
                </p>
                <p className="mt-0.5 truncate font-display text-xl font-semibold">
                  {previewCouple}
                </p>
              </div>
            </div>

            <div className="space-y-3.5 p-5">
              <div>
                <p className="text-sm font-semibold text-foreground">
                  {name.trim() || t("onboarding.preview.titleFallback")}
                </p>
                <p className="mt-0.5 break-all text-xs text-primary">/wedding/{previewSlug}</p>
              </div>

              {previewDateFormatted && (
                <div className="flex items-center gap-2 text-xs text-muted-foreground">
                  <Clock className="size-3.5 shrink-0 text-primary" aria-hidden="true" />
                  <span>{previewDateFormatted}</span>
                </div>
              )}

              {welcomeMessage.trim() && (
                <p className="line-clamp-3 rounded-xl bg-muted/40 p-3 text-xs italic leading-relaxed text-muted-foreground">
                  “{welcomeMessage.trim()}”
                </p>
              )}

              {receptionModel !== "skip" && receptionDrafts.length > 0 && (
                <div className="space-y-1.5 border-t border-border pt-3">
                  {receptionDrafts.map((draft) => (
                    <div
                      key={draft.id}
                      className="flex items-center justify-between gap-2 text-xs text-foreground"
                    >
                      <span className="inline-flex min-w-0 items-center gap-1.5 font-medium">
                        <MapPin className="size-3.5 shrink-0 text-primary" aria-hidden="true" />
                        <span className="truncate">{draft.name || "—"}</span>
                      </span>
                      {draft.maxCapacity && (
                        <span className="inline-flex shrink-0 items-center gap-1 text-muted-foreground tabular-nums">
                          <Users className="size-3" aria-hidden="true" />
                          {draft.maxCapacity}
                        </span>
                      )}
                    </div>
                  ))}
                </div>
              )}

              {/* Readiness Checklist */}
              <div className="space-y-2 border-t border-border pt-3 text-xs">
                <p className="font-semibold text-foreground">
                  {t("onboarding.preview.checklistTitle")}
                </p>
                <div className="flex items-center gap-2">
                  <CheckCircle2
                    className={`size-4 shrink-0 ${step1Done ? "text-emerald-600" : "text-muted-foreground/40"}`}
                    aria-hidden="true"
                  />
                  <span className={step1Done ? "text-foreground" : "text-muted-foreground"}>
                    {t("onboarding.preview.checkIdentity")}
                  </span>
                </div>
                <div className="flex items-center gap-2">
                  <CheckCircle2
                    className={`size-4 shrink-0 ${step2Done ? "text-emerald-600" : "text-muted-foreground/40"}`}
                    aria-hidden="true"
                  />
                  <span className={step2Done ? "text-foreground" : "text-muted-foreground"}>
                    {t("onboarding.preview.checkMedia")}
                  </span>
                </div>
                <div className="flex items-center gap-2">
                  <CheckCircle2 className="size-4 shrink-0 text-emerald-600" aria-hidden="true" />
                  <span className="text-foreground">{step3Summary}</span>
                </div>
              </div>
            </div>
          </div>
        </aside>
      </div>
    </section>
  );
}
