"use client";

import { useState, type ReactNode } from "react";
import {
  ArrowRight,
  ChevronDown,
  CopyPlus,
  HeartHandshake,
  History,
  LoaderCircle,
  Mail,
  MessageSquareText,
  RefreshCw,
  Save,
  ShieldCheck,
  Sparkles,
  Trash2,
  X,
} from "lucide-react";
import { useTranslation } from "react-i18next";
import { useLocale } from "@/i18n/language-context";
import { formatDate } from "@/i18n/format";
import { ConfirmDialog } from "@/shared/feedback/confirm-dialog";
import { Button } from "@/shared/ui/button";
import { cn } from "@/shared/lib/utils";
import type { ThankYouTemplate } from "../api/thank-you.api";
import {
  COUPLE_MARK,
  forFriend,
  fromMarks,
  GUEST_MARK,
  hasBrokenMark,
  renderForGuest,
  toMarks,
} from "../lib/thank-you-pronouns";
import {
  computeThankYouSmsMeter,
  THANK_YOU_AI_HINT_KEYS,
  THANK_YOU_TONES,
  type ThankYouChannel,
  type ThankYouTone,
} from "../lib/thank-you-readiness";

type PreviewGuestOption = {
  id: string;
  recipientName: string;
  plainName?: string;
  honorific?: string | null;
};

type EmailPreviewState = {
  templateId: string;
  version: number;
  guestId: string;
  content: string;
  kind: "saved" | "draft" | "sample";
};

type SmsRenderedItem = {
  content: string;
  encoding: string;
  units: number;
  segments: number;
};

export function ThankYouComposeStep({
  sendChannels,
  editorChannel,
  onEditorChannelChange,
  templates,
  templatesPending,
  templatesError,
  onReloadTemplates,
  activeTemplate,
  recentOptionIds,
  onSelectTemplate,
  content,
  dirty,
  onContentChange,
  onSaveTemplate,
  savePending,
  onDuplicateApproved,
  duplicatePending,
  onDeleteTemplate,
  deletePending,
  includeGiftAmount,
  onIncludeGiftAmountChange,
  aiTone,
  onAiToneChange,
  aiVariantCount,
  onAiVariantCountChange,
  aiInstructions,
  onAiInstructionsChange,
  aiSmsInstructions,
  onAiSmsInstructionsChange,
  aiQuotaText,
  aiDisabled,
  generatePending,
  onGenerateEmail,
  smsContent,
  onSmsContentChange,
  generateSmsPending,
  onGenerateSms,
  previewGuests,
  effectivePreviewGuest,
  onPreviewGuestChange,
  currentPreview,
  previewPending,
  onRefreshEmailPreview,
  effectiveSmsGuest,
  onSmsGuestChange,
  smsShownPreview,
  smsPreviewMaxSegments,
  smsPreviewChecking,
  smsPreviewError,
  smsInvalidNames,
  previewSingleSmsPending,
  onRefreshSmsPreview,
  pronounNotices,
  locked,
  conflict,
  onContinueToSend,
}: {
  sendChannels: readonly string[];
  editorChannel: ThankYouChannel;
  onEditorChannelChange: (channel: ThankYouChannel) => void;
  templates: readonly ThankYouTemplate[];
  templatesPending: boolean;
  templatesError: boolean;
  onReloadTemplates: () => void;
  activeTemplate: ThankYouTemplate | undefined;
  recentOptionIds: readonly string[];
  onSelectTemplate: (template: ThankYouTemplate) => void;
  content: string;
  dirty: boolean;
  onContentChange: (value: string) => void;
  onSaveTemplate: () => void;
  savePending: boolean;
  onDuplicateApproved: () => void;
  duplicatePending: boolean;
  onDeleteTemplate: (template: ThankYouTemplate) => void;
  deletePending: boolean;
  includeGiftAmount: boolean;
  onIncludeGiftAmountChange: (checked: boolean) => void;
  aiTone: ThankYouTone;
  onAiToneChange: (tone: ThankYouTone) => void;
  aiVariantCount: 1 | 3;
  onAiVariantCountChange: (count: 1 | 3) => void;
  aiInstructions: string;
  onAiInstructionsChange: (value: string) => void;
  aiSmsInstructions: string;
  onAiSmsInstructionsChange: (value: string) => void;
  aiQuotaText: string | null;
  aiDisabled: boolean;
  generatePending: boolean;
  onGenerateEmail: () => void;
  smsContent: string;
  onSmsContentChange: (value: string) => void;
  generateSmsPending: boolean;
  onGenerateSms: () => void;
  previewGuests: readonly PreviewGuestOption[];
  effectivePreviewGuest: string;
  onPreviewGuestChange: (id: string) => void;
  currentPreview: EmailPreviewState | null;
  previewPending: boolean;
  onRefreshEmailPreview: () => void;
  effectiveSmsGuest: string;
  onSmsGuestChange: (id: string) => void;
  smsShownPreview: {
    content: string;
    guestId: string;
    rendered?: SmsRenderedItem;
  } | null;
  smsPreviewMaxSegments: number | null;
  smsPreviewChecking: boolean;
  smsPreviewError: boolean;
  smsInvalidNames: readonly string[];
  previewSingleSmsPending: boolean;
  onRefreshSmsPreview: () => void;
  pronounNotices: ReactNode;
  locked: boolean;
  conflict: boolean;
  onContinueToSend: () => void;
}) {
  const { t } = useTranslation("thankYou");
  const { language } = useLocale();
  const [aiOpen, setAiOpen] = useState(false);

  const bothChannels = sendChannels.includes("EMAIL") && sendChannels.includes("SMS");
  const recentOptions = recentOptionIds
    .map((id) => templates.find((tpl) => tpl.id === id))
    .filter((tpl): tpl is ThankYouTemplate => Boolean(tpl));

  const selectedEmailGuest = previewGuests.find((g) => g.id === effectivePreviewGuest);
  const selectedSmsGuest = previewGuests.find((g) => g.id === effectiveSmsGuest);

  const renderedEmailPreview =
    currentPreview?.content ??
    (activeTemplate
      ? selectedEmailGuest
        ? renderForGuest(
            content,
            selectedEmailGuest.plainName ?? selectedEmailGuest.recipientName,
            selectedEmailGuest.honorific,
            activeTemplate.includesGiftAmount ? t("giftThanksPreview") : "",
          )
        : forFriend(content)
            .replaceAll("{{GuestName}}", t("illustrativeGuest"))
            .replaceAll(
              "{{GiftThanks}}",
              activeTemplate.includesGiftAmount ? t("giftThanksPreview") : "",
            )
      : "");

  const smsSegmentsToShow =
    smsShownPreview?.content === smsContent && smsShownPreview.rendered
      ? smsShownPreview.rendered.segments
      : (smsPreviewMaxSegments ?? Math.max(1, Math.ceil((toMarks(smsContent).length + 45) / 67)));
  const smsMeter = computeThankYouSmsMeter(smsSegmentsToShow);

  const renderedSmsBubble =
    smsShownPreview &&
    smsShownPreview.content === smsContent &&
    smsShownPreview.guestId === effectiveSmsGuest &&
    smsShownPreview.rendered
      ? smsShownPreview.rendered.content
      : selectedSmsGuest
        ? `${selectedSmsGuest.recipientName} ${t("smsIllustrativeGreeting")} ${renderForGuest(smsContent, selectedSmsGuest.plainName ?? selectedSmsGuest.recipientName, selectedSmsGuest.honorific)}\n— ${t("smsWeddingTitle")}`
        : `${t("illustrativeGuest")} ${t("smsIllustrativeGreeting")} ${forFriend(smsContent)}\n— ${t("smsWeddingTitle")}`;

  return (
    <div className="space-y-4">
      <div className="grid gap-4 lg:grid-cols-12 lg:items-start">
        {/* LEFT (7/12): Clean Distraction-Free Editor */}
        <section
          aria-label={t("composeTitle")}
          className="space-y-4 rounded-2xl border border-border bg-card p-4 sm:p-5 lg:col-span-7"
        >
          {/* Single Compact Editor Header */}
          <div className="flex flex-wrap items-center justify-between gap-2">
            {bothChannels ? (
              <div
                role="tablist"
                aria-label={t("composeChannel")}
                className="inline-flex rounded-xl bg-muted/70 p-0.5"
              >
                {(
                  [
                    ["EMAIL", "Email", Mail],
                    ["SMS", "SMS", MessageSquareText],
                  ] as const
                ).map(([channel, label, Icon]) => {
                  const active = editorChannel === channel;
                  return (
                    <button
                      key={channel}
                      type="button"
                      role="tab"
                      aria-selected={active}
                      onClick={() => onEditorChannelChange(channel)}
                      className={cn(
                        "inline-flex h-8 items-center gap-1.5 rounded-lg px-3 text-xs font-semibold transition",
                        active
                          ? "bg-card text-foreground shadow-xs"
                          : "text-muted-foreground hover:text-foreground",
                      )}
                    >
                      <Icon className="size-3.5" aria-hidden="true" />
                      <span>{label}</span>
                    </button>
                  );
                })}
              </div>
            ) : (
              <span className="inline-flex items-center gap-1.5 text-sm font-semibold text-foreground">
                {editorChannel === "EMAIL" ? (
                  <Mail className="size-4 text-sky-600" aria-hidden="true" />
                ) : (
                  <MessageSquareText className="size-4 text-emerald-600" aria-hidden="true" />
                )}
                <span>{editorChannel === "EMAIL" ? t("composeTitle") : t("smsTitle")}</span>
              </span>
            )}

            <div className="flex flex-wrap items-center gap-2">
              {aiQuotaText && (
                <span className="hidden text-[11px] text-muted-foreground sm:inline">
                  {aiQuotaText}
                </span>
              )}
              <Button
                type="button"
                variant={aiOpen ? "default" : "outline"}
                size="sm"
                className="h-8 gap-1.5 rounded-full px-3 text-xs"
                onClick={() => setAiOpen((prev) => !prev)}
              >
                {aiOpen ? (
                  <X className="size-3.5" aria-hidden="true" />
                ) : (
                  <Sparkles className="size-3.5 text-primary" aria-hidden="true" />
                )}
                <span>{t("compact.aiButton")}</span>
              </Button>
            </div>
          </div>

          {/* Collapsible AI Drawer (Tone + 1/3 Options + Hints + Instructions) */}
          {aiOpen && (
            <div className="space-y-3 rounded-xl border border-primary/20 bg-primary/5 p-3.5">
              {editorChannel === "EMAIL" ? (
                <>
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="text-[11px] font-semibold text-muted-foreground">
                        {t("tone")}:
                      </span>
                      {THANK_YOU_TONES.map((tone) => (
                        <button
                          key={tone}
                          type="button"
                          onClick={() => onAiToneChange(tone)}
                          className={cn(
                            "rounded-full border px-2.5 py-1 text-xs font-medium transition",
                            aiTone === tone
                              ? "border-primary bg-primary text-primary-foreground"
                              : "border-border bg-card text-foreground hover:border-primary/40",
                          )}
                        >
                          {t(`tones.${tone}`)}
                        </button>
                      ))}
                    </div>

                    <div className="inline-flex rounded-full bg-background/80 p-0.5 ring-1 ring-border">
                      {([1, 3] as const).map((count) => (
                        <button
                          key={count}
                          type="button"
                          onClick={() => onAiVariantCountChange(count)}
                          className={cn(
                            "rounded-full px-2.5 py-0.5 text-[11px] font-semibold transition",
                            aiVariantCount === count
                              ? "bg-primary/15 text-primary-hover"
                              : "text-muted-foreground hover:text-foreground",
                          )}
                        >
                          {count === 1 ? t("oneOption") : t("compact.threeOptionsShort")}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-1.5">
                    {THANK_YOU_AI_HINT_KEYS.map((hintKey) => (
                      <button
                        key={hintKey}
                        type="button"
                        onClick={() =>
                          onAiInstructionsChange(t(`compact.aiHints.${hintKey}Prompt`))
                        }
                        className="rounded-full border border-border bg-card px-2.5 py-0.5 text-[11px] font-medium text-muted-foreground transition hover:border-primary/40 hover:text-foreground"
                      >
                        + {t(`compact.aiHints.${hintKey}`)}
                      </button>
                    ))}
                  </div>

                  <textarea
                    rows={2}
                    maxLength={500}
                    aria-label={t("compact.aiInstructionsPlaceholder")}
                    value={aiInstructions}
                    onChange={(event) => onAiInstructionsChange(event.target.value)}
                    placeholder={t("compact.aiInstructionsPlaceholder")}
                    className="min-h-14 w-full resize-y rounded-lg border bg-background px-3 py-2 text-xs outline-none focus-visible:ring-2 focus-visible:ring-ring"
                  />

                  <label className="flex cursor-pointer items-center gap-2 text-xs text-foreground">
                    <input
                      type="checkbox"
                      className="size-3.5 accent-primary"
                      checked={includeGiftAmount}
                      disabled={locked}
                      onChange={(event) => onIncludeGiftAmountChange(event.target.checked)}
                    />
                    <span>{t("compact.includeGiftShort")}</span>
                  </label>

                  <Button
                    type="button"
                    size="sm"
                    className="h-8 w-full rounded-lg text-xs"
                    disabled={aiDisabled || generatePending}
                    onClick={onGenerateEmail}
                  >
                    {generatePending ? (
                      <LoaderCircle className="mr-1.5 size-3.5 animate-spin" aria-hidden="true" />
                    ) : (
                      <Sparkles className="mr-1.5 size-3.5" aria-hidden="true" />
                    )}
                    {generatePending
                      ? t("generating")
                      : aiVariantCount === 3
                        ? t("compact.generateThreeBtn")
                        : t("generateButton")}
                  </Button>
                </>
              ) : (
                <>
                  <div className="flex flex-wrap items-center gap-1.5">
                    {THANK_YOU_AI_HINT_KEYS.map((hintKey) => (
                      <button
                        key={hintKey}
                        type="button"
                        onClick={() =>
                          onAiSmsInstructionsChange(t(`compact.aiHints.${hintKey}Prompt`))
                        }
                        className="rounded-full border border-border bg-card px-2.5 py-0.5 text-[11px] font-medium text-muted-foreground transition hover:border-primary/40 hover:text-foreground"
                      >
                        + {t(`compact.aiHints.${hintKey}`)}
                      </button>
                    ))}
                  </div>
                  <textarea
                    rows={2}
                    maxLength={300}
                    aria-label={t("compact.aiSmsInstructionsPlaceholder")}
                    value={aiSmsInstructions}
                    onChange={(event) => onAiSmsInstructionsChange(event.target.value)}
                    placeholder={t("compact.aiSmsInstructionsPlaceholder")}
                    className="min-h-14 w-full resize-y rounded-lg border bg-background px-3 py-2 text-xs outline-none focus-visible:ring-2 focus-visible:ring-ring"
                  />
                  <Button
                    type="button"
                    size="sm"
                    className="h-8 w-full rounded-lg text-xs"
                    disabled={aiDisabled || generateSmsPending}
                    onClick={onGenerateSms}
                  >
                    {generateSmsPending ? (
                      <LoaderCircle className="mr-1.5 size-3.5 animate-spin" aria-hidden="true" />
                    ) : (
                      <Sparkles className="mr-1.5 size-3.5" aria-hidden="true" />
                    )}
                    {t("smsGenerate")}
                  </Button>
                </>
              )}
            </div>
          )}

          {/* EMAIL EDITOR */}
          {editorChannel === "EMAIL" ? (
            <div className="space-y-3.5">
              {/* Quick 3-option picker right after generating multiple variants */}
              {recentOptions.length > 1 && (
                <div className="flex flex-wrap items-center gap-1.5 rounded-xl bg-muted/40 p-2">
                  <span className="px-1 text-[11px] font-semibold text-muted-foreground">
                    {t("compact.generatedOptionsLabel")}
                  </span>
                  {recentOptions.map((option, idx) => (
                    <button
                      key={option.id}
                      type="button"
                      onClick={() => onSelectTemplate(option)}
                      className={cn(
                        "rounded-full border px-3 py-1 text-xs font-semibold transition",
                        option.id === activeTemplate?.id
                          ? "border-primary bg-primary text-primary-foreground"
                          : "border-border bg-card text-foreground hover:border-primary/40",
                      )}
                    >
                      {t("compact.optionLabel", { number: idx + 1 })}
                    </button>
                  ))}
                </div>
              )}

              {templatesPending ? (
                <p role="status" className="py-10 text-center text-xs text-muted-foreground">
                  {t("loadingTemplates")}
                </p>
              ) : templatesError ? (
                <div
                  role="alert"
                  className="rounded-xl bg-destructive/5 p-3.5 text-xs text-destructive"
                >
                  <p>{t("templatesFailed")}</p>
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    className="mt-2 h-8"
                    onClick={onReloadTemplates}
                  >
                    {t("reloadTemplate")}
                  </Button>
                </div>
              ) : activeTemplate ? (
                <>
                  {/* Compact status & actions bar */}
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span
                        className={cn(
                          "inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[11px] font-semibold",
                          activeTemplate.status === "APPROVED"
                            ? "bg-emerald-50 text-emerald-800 ring-1 ring-emerald-200"
                            : "bg-muted text-muted-foreground",
                        )}
                      >
                        {activeTemplate.status === "APPROVED" && (
                          <ShieldCheck className="size-3" aria-hidden="true" />
                        )}
                        {t(`statuses.${activeTemplate.status}`)}
                      </span>
                      <span className="rounded-full bg-muted/60 px-2 py-0.5 text-[11px] text-muted-foreground">
                        {t(`tones.${activeTemplate.tone}`, { defaultValue: activeTemplate.tone })}
                      </span>
                      {activeTemplate.includesGiftAmount && (
                        <span className="rounded-full bg-primary/10 px-2 py-0.5 text-[11px] font-medium text-primary-hover">
                          {t("giftOptionEnabled")}
                        </span>
                      )}
                      {activeTemplate.usedFallback && (
                        <span className="text-[11px] text-muted-foreground">{t("fallback")}</span>
                      )}
                    </div>

                    <div className="flex items-center gap-1.5">
                      {activeTemplate.status === "DRAFT" ? (
                        <>
                          {dirty && (
                            <Button
                              type="button"
                              size="sm"
                              variant="outline"
                              className="h-7 rounded-full px-2.5 text-xs"
                              disabled={locked || conflict || hasBrokenMark(content) || savePending}
                              onClick={onSaveTemplate}
                            >
                              {savePending ? (
                                <LoaderCircle className="mr-1 size-3 animate-spin" />
                              ) : (
                                <Save className="mr-1 size-3" />
                              )}
                              {t("compact.saveShort")}
                            </Button>
                          )}
                          <ConfirmDialog
                            trigger={
                              <Button
                                type="button"
                                size="icon"
                                variant="ghost"
                                className="size-7 rounded-full text-muted-foreground hover:text-destructive"
                                aria-label={t("compact.deleteDraft")}
                                title={t("compact.deleteDraft")}
                                disabled={locked || deletePending}
                              >
                                <Trash2 className="size-3.5" aria-hidden="true" />
                              </Button>
                            }
                            title={t("compact.deleteDraftTitle")}
                            description={t("compact.deleteDraftDescription")}
                            cancelLabel={t("cancelSend")}
                            confirmLabel={t("compact.deleteDraftConfirm")}
                            onConfirm={() => onDeleteTemplate(activeTemplate)}
                          />
                        </>
                      ) : (
                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          className="h-7 gap-1.5 rounded-full px-2.5 text-xs"
                          disabled={locked || duplicatePending}
                          onClick={onDuplicateApproved}
                        >
                          {duplicatePending ? (
                            <LoaderCircle className="size-3 animate-spin" aria-hidden="true" />
                          ) : (
                            <CopyPlus className="size-3" aria-hidden="true" />
                          )}
                          <span>{t("compact.duplicateToEdit")}</span>
                        </Button>
                      )}
                    </div>
                  </div>

                  {/* Letter Editor */}
                  <div
                    className="rounded-xl border bg-background/50 p-3.5 text-sm leading-7"
                    aria-label={t("templateContent")}
                  >
                    {content
                      .split(/(\{\{GuestName\}\}|\{\{GiftThanks\}\})/)
                      .map((part, index, parts) =>
                        part === "{{GuestName}}" || part === "{{GiftThanks}}" ? (
                          <span
                            key={index}
                            className="inline-block rounded-md bg-primary/15 px-2 py-0.5 text-xs font-medium text-primary-hover"
                          >
                            {t(part === "{{GuestName}}" ? "guestNameLabel" : "giftThanksLabel")}
                          </span>
                        ) : (
                          <textarea
                            key={index}
                            aria-label={t("letterPart", { number: Math.floor(index / 2) + 1 })}
                            className="block min-h-10 w-full resize-y border-0 bg-transparent p-0 text-sm leading-7 focus:outline-none focus:ring-0"
                            rows={Math.max(
                              1,
                              Math.min(10, part.split("\n").length + Math.floor(part.length / 85)),
                            )}
                            value={toMarks(part)}
                            readOnly={activeTemplate.status === "APPROVED" || locked}
                            onChange={(event) => {
                              const next = [...parts];
                              next[index] = fromMarks(event.target.value);
                              onContentChange(next.join(""));
                            }}
                          />
                        ),
                      )}
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-muted-foreground">
                    <span>
                      {t("compact.pronounsShort", { guest: GUEST_MARK, couple: COUPLE_MARK })}
                    </span>
                    <span className="tabular-nums">{content.length}/3.000</span>
                  </div>

                  {pronounNotices}
                </>
              ) : (
                <div className="flex min-h-52 flex-col items-center justify-center rounded-xl border border-dashed bg-muted/20 px-6 py-8 text-center">
                  <HeartHandshake
                    className="mb-3 size-9 text-primary-hover/60"
                    aria-hidden="true"
                  />
                  <h3 className="font-display text-lg text-foreground">{t("emptyTitle")}</h3>
                  <p className="mt-1 max-w-sm text-xs text-muted-foreground">
                    {t("emptyTemplates")}
                  </p>
                  <Button
                    type="button"
                    size="sm"
                    className="mt-4 rounded-full px-4"
                    disabled={aiDisabled || generatePending}
                    onClick={() => {
                      setAiOpen(true);
                      onGenerateEmail();
                    }}
                  >
                    {generatePending ? (
                      <LoaderCircle className="mr-1.5 size-3.5 animate-spin" />
                    ) : (
                      <Sparkles className="mr-1.5 size-3.5" />
                    )}
                    {t("generateButton")}
                  </Button>
                </div>
              )}

              {/* Saved Templates Collapsible List */}
              {templates.length > 1 && (
                <details className="border-t pt-3">
                  <summary className="flex cursor-pointer list-none items-center gap-2 text-xs font-semibold text-muted-foreground hover:text-foreground">
                    <History className="size-3.5" aria-hidden="true" />
                    <span>{t("savedTemplates", { count: templates.length })}</span>
                    <ChevronDown className="ml-auto size-3.5" aria-hidden="true" />
                  </summary>
                  <div className="mt-2.5 grid max-h-56 gap-2 overflow-auto sm:grid-cols-2">
                    {templates.map((template) => (
                      <button
                        type="button"
                        key={template.id}
                        disabled={locked}
                        onClick={() => onSelectTemplate(template)}
                        className={cn(
                          "rounded-xl border p-2.5 text-left transition-colors hover:bg-muted/40",
                          template.id === activeTemplate?.id
                            ? "border-primary bg-primary/10"
                            : "border-border",
                        )}
                      >
                        <span className="flex items-center justify-between gap-1 text-[11px] font-semibold text-primary-hover">
                          <span>
                            {t(`statuses.${template.status}`)} ·{" "}
                            {t(`tones.${template.tone}`, { defaultValue: template.tone })}
                          </span>
                          <span className="font-normal text-muted-foreground">
                            {formatDate(template.createdAt, language, {
                              dateStyle: "short",
                              timeStyle: "short",
                            })}
                          </span>
                        </span>
                        <span className="mt-1 line-clamp-2 block text-[11px] text-muted-foreground">
                          {toMarks(template.content)
                            .replaceAll("{{GuestName}}", t("guestNameLabel"))
                            .replaceAll("{{GiftThanks}}", t("giftThanksLabel"))}
                        </span>
                      </button>
                    ))}
                  </div>
                </details>
              )}
            </div>
          ) : (
            /* SMS EDITOR */
            <div className="space-y-3.5">
              {!activeTemplate && !templatesPending && (
                <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-amber-200 bg-amber-50/80 px-3 py-2.5 text-xs text-amber-950">
                  <span>{t("flow.smsBaseLetterNeeded")}</span>
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    className="h-7 rounded-full border-amber-300 bg-white px-2.5 text-xs text-amber-950 hover:bg-amber-100"
                    disabled={aiDisabled || generatePending}
                    onClick={onGenerateEmail}
                  >
                    <Sparkles className="mr-1 size-3" aria-hidden="true" />
                    {t("flow.createBaseLetter")}
                  </Button>
                </div>
              )}

              {/* Compact 1-row 3-segment SMS budget meter */}
              <div className="flex items-center gap-3 rounded-xl bg-muted/40 px-3 py-2">
                <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-muted">
                  <div
                    className={cn(
                      "h-full rounded-full transition-all",
                      smsMeter.tone === "over"
                        ? "bg-destructive"
                        : smsMeter.tone === "warning"
                          ? "bg-amber-500"
                          : "bg-emerald-500",
                    )}
                    style={{ width: `${smsMeter.percent}%` }}
                  />
                </div>
                <span
                  className={cn(
                    "shrink-0 text-xs font-semibold tabular-nums",
                    smsMeter.tone === "over"
                      ? "text-destructive"
                      : smsMeter.tone === "warning"
                        ? "text-amber-800"
                        : "text-emerald-700",
                  )}
                >
                  {t("compact.smsMeterBadge", {
                    segments: smsMeter.segments,
                    max: smsMeter.maxSegments,
                  })}
                </span>
              </div>

              <label className="block space-y-1 text-xs font-medium text-muted-foreground">
                <span className="flex items-center justify-between">
                  <span>{t("smsTitle")}</span>
                  <span className="tabular-nums">{toMarks(smsContent).length}/500</span>
                </span>
                <textarea
                  id="thank-you-sms"
                  value={toMarks(smsContent)}
                  maxLength={500}
                  disabled={locked}
                  onChange={(event) => onSmsContentChange(fromMarks(event.target.value))}
                  className="min-h-32 w-full resize-y rounded-xl border bg-background p-3 text-sm font-normal text-foreground outline-none focus-visible:ring-2 focus-visible:ring-ring"
                />
              </label>

              <p className="text-[11px] text-muted-foreground">{t("smsHint")}</p>
              {pronounNotices}
            </div>
          )}
        </section>

        {/* RIGHT (5/12): Sticky Visual Live Preview */}
        <section
          aria-label={t("previewTitle")}
          className="space-y-3 rounded-2xl border border-border bg-card p-4 sm:p-5 lg:sticky lg:top-6 lg:col-span-5"
        >
          {editorChannel === "EMAIL" ? (
            <>
              <div className="flex items-center gap-2">
                <select
                  aria-label={t("previewGuest")}
                  className="h-9 min-w-0 flex-1 rounded-xl border bg-background px-3 text-xs text-foreground outline-none focus-visible:ring-2 focus-visible:ring-ring"
                  value={effectivePreviewGuest}
                  disabled={locked}
                  onChange={(event) => onPreviewGuestChange(event.target.value)}
                >
                  <option value="">{t("illustrativeGuest")}</option>
                  {previewGuests.map((guest) => (
                    <option key={guest.id} value={guest.id}>
                      {guest.recipientName}
                    </option>
                  ))}
                </select>
                <Button
                  type="button"
                  variant="outline"
                  size="icon"
                  className="size-9 shrink-0 rounded-xl"
                  title={t("preview")}
                  aria-label={t("preview")}
                  disabled={
                    !activeTemplate ||
                    locked ||
                    previewPending ||
                    hasBrokenMark(content) ||
                    (!dirty && conflict)
                  }
                  onClick={onRefreshEmailPreview}
                >
                  {previewPending ? (
                    <LoaderCircle className="size-4 animate-spin" aria-hidden="true" />
                  ) : (
                    <RefreshCw className="size-4" aria-hidden="true" />
                  )}
                </Button>
              </div>

              {activeTemplate ? (
                <article className="rounded-xl border border-[#eadbd0] bg-[#fffdfa] p-5 text-[#4a2c2f] shadow-2xs">
                  {currentPreview?.kind === "draft" && (
                    <p className="mb-2 text-[11px] font-medium text-primary-hover">
                      {t("draftPreview")}
                    </p>
                  )}
                  {!currentPreview && (
                    <p className="mb-2 text-[11px] font-medium text-muted-foreground">
                      {t("illustrativePreview")}
                    </p>
                  )}
                  <div className="whitespace-pre-wrap text-sm leading-7">
                    {renderedEmailPreview}
                  </div>
                </article>
              ) : (
                <div className="flex min-h-52 items-center justify-center rounded-xl border border-dashed bg-muted/20 p-5 text-center text-xs text-muted-foreground">
                  {t("selectTemplateHint")}
                </div>
              )}
            </>
          ) : (
            <>
              <div className="flex items-center gap-2">
                <select
                  aria-label={t("smsPreviewGuest")}
                  className="h-9 min-w-0 flex-1 rounded-xl border bg-background px-3 text-xs text-foreground outline-none focus-visible:ring-2 focus-visible:ring-ring"
                  value={effectiveSmsGuest}
                  disabled={locked}
                  onChange={(event) => onSmsGuestChange(event.target.value)}
                >
                  <option value="">{t("illustrativeGuest")}</option>
                  {previewGuests.map((guest) => (
                    <option key={guest.id} value={guest.id}>
                      {guest.recipientName}
                    </option>
                  ))}
                </select>
                <Button
                  type="button"
                  variant="outline"
                  size="icon"
                  className="size-9 shrink-0 rounded-xl"
                  title={t("preview")}
                  aria-label={t("preview")}
                  disabled={locked || !smsContent.trim() || previewSingleSmsPending}
                  onClick={onRefreshSmsPreview}
                >
                  {previewSingleSmsPending ? (
                    <LoaderCircle className="size-4 animate-spin" aria-hidden="true" />
                  ) : (
                    <RefreshCw className="size-4" aria-hidden="true" />
                  )}
                </Button>
              </div>

              <div className="mx-auto max-w-[18.5rem] overflow-hidden rounded-[1.75rem] border-[4px] border-slate-200 bg-white p-2">
                <div className="flex h-7 items-center justify-between border-b px-2 text-[10px] font-medium text-slate-500">
                  <span>9:41</span>
                  <span className="truncate px-2 font-semibold text-slate-800">SMS</span>
                  <span aria-hidden="true">•••</span>
                </div>
                <div className="flex min-h-[14rem] flex-col justify-end bg-white px-1 pb-2 pt-3">
                  <p className="max-w-[94%] whitespace-pre-wrap break-words rounded-2xl rounded-bl-sm bg-slate-100 px-3 py-2 text-[13px] leading-relaxed text-slate-900">
                    {renderedSmsBubble}
                  </p>
                  {smsShownPreview?.rendered && (
                    <p className="mt-2 text-[11px] text-slate-500">
                      {smsShownPreview.rendered.encoding} · {smsShownPreview.rendered.units} ·{" "}
                      {t("smsSegments", { count: smsShownPreview.rendered.segments })}
                    </p>
                  )}
                </div>
              </div>

              {smsPreviewChecking && (
                <p role="status" className="text-xs text-muted-foreground">
                  {t("smsChecking")}
                </p>
              )}
              {smsPreviewError && (
                <p role="alert" className="text-xs text-destructive">
                  {t("smsPreviewError")}
                </p>
              )}
              {smsInvalidNames.length > 0 && (
                <p role="alert" className="text-xs text-destructive">
                  {t("smsInvalidGuests", { names: smsInvalidNames.join(", ") })}
                </p>
              )}
            </>
          )}
        </section>
      </div>

      {/* Primary Step 1 -> Step 2 Action */}
      <div className="flex justify-end">
        <Button
          type="button"
          className="h-11 gap-2 rounded-full px-6 font-semibold"
          onClick={onContinueToSend}
        >
          <span>{t("compact.continueToSend")}</span>
          <ArrowRight className="size-4" aria-hidden="true" />
        </Button>
      </div>
    </div>
  );
}
