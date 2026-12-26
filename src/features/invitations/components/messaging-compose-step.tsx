"use client";

import { useState } from "react";
import {
  AlertTriangle,
  ArrowRight,
  LoaderCircle,
  Mail,
  MessageSquareText,
  Plus,
  RefreshCw,
  Send,
  Sparkles,
  X,
} from "lucide-react";
import { useTranslation } from "react-i18next";
import { ConfirmDialog } from "@/shared/feedback/confirm-dialog";
import { Button } from "@/shared/ui/button";
import { cn } from "@/shared/lib/utils";
import type {
  InvitationChannel,
  InvitationDraft,
  InvitationPreview,
  InvitationSmsPreflight,
} from "../api/invitation-messaging.api";
import {
  AI_TONE_PRESET_KEYS,
  computeSmsMeter,
  type AiTonePresetKey,
} from "../lib/messaging-readiness";
import {
  countSmsSegments,
  MAX_SMS_SEGMENTS,
  MAX_SMS_UNICODE_UNITS,
  PREFERRED_SMS_SEGMENTS,
} from "../utils/sms-segments";
import {
  hasSmsTemplateTokens,
  toPersonalizedSmsTemplate,
  type SmsTemplateValues,
} from "../utils/sms-template";
import { SmsTemplateEditor } from "./sms-template-editor";

type FieldName = "subject" | "content" | "smsContent";

type PreviewGuestOption = {
  id: string;
  recipientName: string;
};

function renderSmsPreviewContent(content: string, rsvpLink: string, defaultLabel: string) {
  const linkIndex = content.lastIndexOf(rsvpLink);
  if (linkIndex < 0) return content;
  const beforeLink = content.slice(0, linkIndex);
  const lineBreak = beforeLink.lastIndexOf("\n");
  const ctaPrefix = beforeLink.slice(lineBreak + 1);
  const prose = beforeLink
    .slice(0, lineBreak < 0 ? beforeLink.length : lineBreak)
    .replace(/\n$/, "");
  const label =
    ctaPrefix
      .replace(/^[\s.,;—-]+/, "")
      .replace(/[:：]\s*$/, "")
      .trim() || defaultLabel;
  const afterLink = content.slice(linkIndex + rsvpLink.length);
  return (
    <>
      {prose && (
        <span className="whitespace-pre-wrap">
          {prose}
          {"\n"}
        </span>
      )}
      <a
        href={rsvpLink}
        target="_blank"
        rel="noreferrer"
        className="my-1 inline-flex max-w-full flex-col items-start rounded-xl bg-primary px-3 py-1.5 font-medium text-primary-foreground underline-offset-2 hover:underline"
      >
        {label}
        <span className="max-w-full break-all text-[10px] font-normal opacity-90">{rsvpLink}</span>
      </a>
      {afterLink && <span className="whitespace-pre-wrap">{afterLink}</span>}
    </>
  );
}

export function MessagingComposeStep({
  channels,
  composeChannel,
  onComposeChannelChange,
  draft,
  subject,
  content,
  smsContent,
  dirty,
  canViewGuests,
  isPublished,
  emailFallback,
  smsFallback,
  smsPreflight,
  emailInstructions,
  setEmailInstructions,
  smsInstructions,
  setSmsInstructions,
  saveMessage,
  templateErrors,
  conflictDraft,
  onRestoreLatest,
  onRetryOnLatest,
  savePending,
  generatePending,
  generateSmsPending,
  testPending,
  generateError,
  generateSmsError,
  testError,
  onUpdateField,
  onGenerateEmail,
  onGenerateSms,
  onSendTest,
  allRecipients,
  recipientsPending,
  recipientsError,
  previewGuestId,
  onPreviewGuestIdChange,
  preview,
  previewPending,
  previewError,
  onRefreshPreview,
  advancing,
  onSaveAndContinue,
}: {
  channels: readonly InvitationChannel[];
  composeChannel: InvitationChannel;
  onComposeChannelChange: (channel: InvitationChannel) => void;
  draft: InvitationDraft | null | undefined;
  subject: string;
  content: string;
  smsContent: string;
  dirty: boolean;
  canViewGuests: boolean;
  isPublished: boolean;
  emailFallback: boolean;
  smsFallback: boolean;
  smsPreflight: InvitationSmsPreflight | undefined;
  emailInstructions: string;
  setEmailInstructions: (value: string) => void;
  smsInstructions: string;
  setSmsInstructions: (value: string) => void;
  saveMessage: string;
  templateErrors: readonly string[];
  conflictDraft: InvitationDraft | null;
  onRestoreLatest: () => void;
  onRetryOnLatest: () => void;
  savePending: boolean;
  generatePending: boolean;
  generateSmsPending: boolean;
  testPending: boolean;
  generateError: string;
  generateSmsError: string;
  testError: string;
  onUpdateField: (key: FieldName, value: string) => void;
  onGenerateEmail: () => void;
  onGenerateSms: () => void;
  onSendTest: () => void;
  allRecipients: readonly PreviewGuestOption[];
  recipientsPending: boolean;
  recipientsError: boolean;
  previewGuestId: string;
  onPreviewGuestIdChange: (id: string) => void;
  preview: InvitationPreview | undefined;
  previewPending: boolean;
  previewError: string;
  onRefreshPreview: () => void;
  advancing: boolean;
  onSaveAndContinue: () => void;
}) {
  const { t } = useTranslation("invitations");
  const [aiOpen, setAiOpen] = useState(false);

  const smsEstimate = countSmsSegments(smsContent);
  const smsTemplateMode = hasSmsTemplateTokens(smsContent);
  const smsTemplateValues: SmsTemplateValues | undefined = preview?.smsTemplateValues
    ? {
        GuestName: preview.smsTemplateValues.guestName,
        CoupleNames: preview.smsTemplateValues.coupleNames,
        WeddingTitle: preview.smsTemplateValues.weddingTitle,
        ReceptionName: preview.smsTemplateValues.receptionName,
        EventDateTime: preview.smsTemplateValues.eventDateTime,
        VenueName: preview.smsTemplateValues.venueName,
        VenueAddress: preview.smsTemplateValues.venueAddress,
      }
    : undefined;
  const smsCopyLimit =
    smsPreflight?.recommendedCopyLimit ?? draft?.smsCopyLimit ?? MAX_SMS_UNICODE_UNITS;
  const previewSmsSegments = preview
    ? (preview.smsSegments ?? countSmsSegments(preview.smsContent).segments)
    : undefined;
  const smsMeter = computeSmsMeter(previewSmsSegments ?? smsEstimate.segments);
  const hasSmsOverLimit = previewSmsSegments !== undefined && previewSmsSegments > MAX_SMS_SEGMENTS;
  const hasSmsPreferredLimit =
    previewSmsSegments !== undefined &&
    previewSmsSegments > PREFERRED_SMS_SEGMENTS &&
    previewSmsSegments <= MAX_SMS_SEGMENTS;

  const bothChannelsEnabled = channels.includes("EMAIL") && channels.includes("SMS");
  const busyAi = generatePending || generateSmsPending;

  function applyTonePreset(preset: AiTonePresetKey) {
    const promptText = t(`messagingUi.aiTones.${preset}Prompt`);
    if (composeChannel === "EMAIL") {
      setEmailInstructions(promptText);
    } else {
      setSmsInstructions(promptText);
    }
  }

  return (
    <div className="space-y-4">
      <div className="grid gap-4 lg:grid-cols-12 lg:items-start">
        {/* LEFT (7/12): Clean, Distraction-Free Editor */}
        <section
          aria-label={t("stepComposeTitle")}
          className="min-w-0 space-y-4 rounded-2xl border border-border bg-card p-4 sm:p-5 lg:col-span-7"
        >
          {/* Single Compact Editor Bar */}
          <div className="flex flex-wrap items-center justify-between gap-2">
            {bothChannelsEnabled ? (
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
                  const active = composeChannel === channel;
                  return (
                    <button
                      key={channel}
                      type="button"
                      role="tab"
                      aria-selected={active}
                      onClick={() => onComposeChannelChange(channel)}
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
                {composeChannel === "EMAIL" ? (
                  <Mail className="size-4 text-sky-600" aria-hidden="true" />
                ) : (
                  <MessageSquareText className="size-4 text-emerald-600" aria-hidden="true" />
                )}
                <span>
                  {composeChannel === "EMAIL"
                    ? t("messagingUi.compose.emailEditorTitle")
                    : t("messagingUi.compose.smsEditorTitle")}
                </span>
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
              <span>{t("messagingUi.compact.aiButton")}</span>
            </Button>
          </div>

          {/* Collapsible AI Drawer (Only visible when user asks for AI) */}
          {aiOpen && (
            <div className="space-y-2.5 rounded-xl border border-primary/20 bg-primary/5 p-3.5">
              <div className="flex flex-wrap items-center gap-1.5">
                {AI_TONE_PRESET_KEYS.map((preset) => (
                  <button
                    key={preset}
                    type="button"
                    onClick={() => applyTonePreset(preset)}
                    className="rounded-full border border-border bg-card px-2.5 py-1 text-xs font-medium text-foreground transition hover:border-primary/40"
                  >
                    {t(`messagingUi.aiTones.${preset}`)}
                  </button>
                ))}
              </div>
              <textarea
                aria-label={t("aiInstructionsPlaceholder")}
                className="min-h-16 w-full resize-y rounded-lg border bg-background px-3 py-2 text-xs outline-none focus-visible:ring-2 focus-visible:ring-ring"
                rows={2}
                maxLength={500}
                value={composeChannel === "EMAIL" ? emailInstructions : smsInstructions}
                onChange={(event) =>
                  composeChannel === "EMAIL"
                    ? setEmailInstructions(event.target.value)
                    : setSmsInstructions(event.target.value)
                }
                placeholder={t("aiInstructionsPlaceholder")}
              />
              {composeChannel === "EMAIL" ? (
                draft || dirty ? (
                  <ConfirmDialog
                    trigger={
                      <Button
                        type="button"
                        size="sm"
                        className="h-8 w-full rounded-lg text-xs"
                        disabled={busyAi || savePending || Boolean(conflictDraft)}
                      >
                        {generatePending ? (
                          <LoaderCircle
                            className="mr-1.5 size-3.5 animate-spin"
                            aria-hidden="true"
                          />
                        ) : (
                          <Sparkles className="mr-1.5 size-3.5" aria-hidden="true" />
                        )}
                        {t("generateEmailWithAi")}
                      </Button>
                    }
                    title={t("generateEmailWithAi")}
                    description={t("replaceEmailConfirm")}
                    cancelLabel={t("cancelSend")}
                    confirmLabel={t("generateEmailWithAi")}
                    onConfirm={onGenerateEmail}
                  />
                ) : (
                  <Button
                    type="button"
                    size="sm"
                    className="h-8 w-full rounded-lg text-xs"
                    disabled={busyAi || savePending || Boolean(conflictDraft)}
                    onClick={onGenerateEmail}
                  >
                    {generatePending ? (
                      <LoaderCircle className="mr-1.5 size-3.5 animate-spin" aria-hidden="true" />
                    ) : (
                      <Sparkles className="mr-1.5 size-3.5" aria-hidden="true" />
                    )}
                    {t("generateEmailWithAi")}
                  </Button>
                )
              ) : smsContent.trim() ? (
                <ConfirmDialog
                  trigger={
                    <Button
                      type="button"
                      size="sm"
                      className="h-8 w-full rounded-lg text-xs"
                      disabled={busyAi || savePending || Boolean(conflictDraft)}
                    >
                      {generateSmsPending ? (
                        <LoaderCircle className="mr-1.5 size-3.5 animate-spin" aria-hidden="true" />
                      ) : (
                        <Sparkles className="mr-1.5 size-3.5" aria-hidden="true" />
                      )}
                      {t("generateSmsSuggestion")}
                    </Button>
                  }
                  title={t("generateSmsSuggestion")}
                  description={t("replaceSmsConfirm")}
                  cancelLabel={t("cancelSend")}
                  confirmLabel={t("generateSmsSuggestion")}
                  onConfirm={onGenerateSms}
                />
              ) : (
                <Button
                  type="button"
                  size="sm"
                  className="h-8 w-full rounded-lg text-xs"
                  disabled={busyAi || savePending || Boolean(conflictDraft)}
                  onClick={onGenerateSms}
                >
                  {generateSmsPending ? (
                    <LoaderCircle className="mr-1.5 size-3.5 animate-spin" aria-hidden="true" />
                  ) : (
                    <Sparkles className="mr-1.5 size-3.5" aria-hidden="true" />
                  )}
                  {t("generateSmsSuggestion")}
                </Button>
              )}
            </div>
          )}

          {!canViewGuests && (
            <p role="note" className="rounded-xl bg-amber-50 px-3 py-2 text-xs text-amber-950">
              {t("guestViewRequired")}
            </p>
          )}

          {/* Editor Fields */}
          {composeChannel === "EMAIL" ? (
            <div className="space-y-3.5">
              <label className="block space-y-1 text-xs font-medium text-muted-foreground">
                <span>{t("emailSubject")}</span>
                <input
                  className="h-10 w-full rounded-xl border bg-background px-3.5 text-sm font-normal text-foreground outline-none transition focus-visible:ring-2 focus-visible:ring-ring"
                  maxLength={200}
                  value={subject}
                  onChange={(event) => onUpdateField("subject", event.target.value)}
                  placeholder={t("emailSubjectPlaceholder")}
                />
              </label>

              <label className="block space-y-1 text-xs font-medium text-muted-foreground">
                <span className="flex items-center justify-between">
                  <span>{t("emailContent")}</span>
                  <span className="tabular-nums">{content.length}/10,000</span>
                </span>
                <textarea
                  className="min-h-56 w-full resize-y rounded-xl border bg-background p-3.5 text-sm font-normal leading-relaxed text-foreground outline-none transition focus-visible:ring-2 focus-visible:ring-ring"
                  maxLength={10000}
                  value={content}
                  onChange={(event) => onUpdateField("content", event.target.value)}
                  placeholder={t("emailContentPlaceholder")}
                />
              </label>

              {emailFallback && (
                <p className="text-xs text-muted-foreground">{t("emailFallback")}</p>
              )}
              {generateError && (
                <p role="alert" className="text-xs font-medium text-destructive">
                  {generateError}
                </p>
              )}
            </div>
          ) : (
            <div className="space-y-3.5">
              {/* Ultra-compact 1-row SMS segment bar */}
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
                  {t("messagingUi.smsMeter.badge", {
                    segments: smsMeter.segments,
                    max: smsMeter.maxSegments,
                  })}
                </span>
              </div>

              {smsTemplateMode ? (
                <SmsTemplateEditor
                  value={smsContent}
                  onChange={(value) => onUpdateField("smsContent", value)}
                  sampleValues={smsTemplateValues}
                  defaultButtonLabel={t("smsRsvpButtonDefault")}
                  disabled={generateSmsPending || savePending}
                />
              ) : (
                <>
                  <label className="block space-y-1 text-xs font-medium text-muted-foreground">
                    <span className="flex items-center justify-between">
                      <span>{t("smsContent")}</span>
                      <span
                        className={cn(
                          "tabular-nums",
                          smsContent.length > smsCopyLimit && "text-amber-800",
                        )}
                      >
                        {smsContent.length}/{smsCopyLimit}
                      </span>
                    </span>
                    <textarea
                      className="min-h-40 w-full resize-y rounded-xl border bg-background p-3.5 text-sm font-normal leading-relaxed text-foreground outline-none transition focus-visible:ring-2 focus-visible:ring-ring"
                      maxLength={10000}
                      disabled={generateSmsPending}
                      value={smsContent}
                      onChange={(event) => onUpdateField("smsContent", event.target.value)}
                      placeholder={t("smsContentPlaceholder")}
                    />
                  </label>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    className="h-8 rounded-full text-xs"
                    disabled={generateSmsPending || savePending}
                    onClick={() =>
                      onUpdateField(
                        "smsContent",
                        toPersonalizedSmsTemplate(smsContent, t("smsRsvpButtonDefault")),
                      )
                    }
                  >
                    <Plus className="mr-1 size-3.5" aria-hidden="true" />
                    {t("smsEnablePersonalization")}
                  </Button>
                </>
              )}

              {smsFallback && <p className="text-xs text-muted-foreground">{t("smsFallback")}</p>}
              {generateSmsError && (
                <p role="alert" className="text-xs font-medium text-destructive">
                  {generateSmsError}
                </p>
              )}
            </div>
          )}

          {templateErrors.length > 0 && (
            <ul
              role="alert"
              className="list-inside list-disc rounded-xl bg-destructive/5 p-3 text-xs text-destructive"
            >
              {templateErrors.map((error) => (
                <li key={error}>{error}</li>
              ))}
            </ul>
          )}

          {conflictDraft && (
            <div
              role="alert"
              className="space-y-2.5 rounded-xl border border-amber-200 bg-amber-50 p-3 text-xs text-amber-950"
            >
              <p className="flex items-start gap-2 font-medium">
                <AlertTriangle className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
                <span>{t("serverHasVersion", { version: conflictDraft.version })}</span>
              </p>
              <div className="flex flex-wrap gap-2">
                <Button type="button" size="sm" variant="outline" onClick={onRestoreLatest}>
                  {t("loadLatestDiscardEdits")}
                </Button>
                <Button type="button" size="sm" onClick={onRetryOnLatest}>
                  {t("keepEditsUseLatest")}
                </Button>
              </div>
            </div>
          )}

          {saveMessage && (
            <p role="status" className="text-xs text-muted-foreground">
              {saveMessage}
            </p>
          )}
        </section>

        {/* RIGHT (5/12): Clean Live Preview */}
        <section
          aria-label={t("livePreview")}
          className="min-w-0 space-y-3 rounded-2xl border border-border bg-card p-4 sm:p-5 lg:sticky lg:top-6 lg:col-span-5"
        >
          {/* Single-row Preview Toolbar */}
          <div className="flex min-w-0 items-center gap-2">
            <select
              aria-label={t("previewRecipient")}
              className="h-9 w-full max-w-full min-w-0 flex-1 rounded-xl border bg-background px-3 text-xs text-foreground outline-none focus-visible:ring-2 focus-visible:ring-ring"
              value={previewGuestId}
              disabled={recipientsPending || recipientsError}
              onChange={(event) => onPreviewGuestIdChange(event.target.value)}
            >
              <option value="">{t("selectGuest")}</option>
              {allRecipients.map((guest) => (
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
              title={dirty ? t("saveAndUpdatePreview") : t("updateExactPreview")}
              aria-label={dirty ? t("saveAndUpdatePreview") : t("updateExactPreview")}
              disabled={
                !previewGuestId ||
                !draft ||
                previewPending ||
                savePending ||
                templateErrors.length > 0
              }
              onClick={onRefreshPreview}
            >
              {previewPending || savePending ? (
                <LoaderCircle className="size-4 animate-spin" aria-hidden="true" />
              ) : (
                <RefreshCw className="size-4" aria-hidden="true" />
              )}
            </Button>

            {composeChannel === "EMAIL" && (
              <ConfirmDialog
                trigger={
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    className="h-9 shrink-0 gap-1.5 rounded-xl px-3 text-xs"
                    disabled={testPending || dirty || !isPublished || !previewGuestId}
                  >
                    {testPending ? (
                      <LoaderCircle className="size-3.5 animate-spin" aria-hidden="true" />
                    ) : (
                      <Send className="size-3.5" aria-hidden="true" />
                    )}
                    <span>{t("messagingUi.compact.testShort")}</span>
                  </Button>
                }
                title={t("sendTestToMyEmail")}
                description={t("testEmailConfirm")}
                cancelLabel={t("cancelSend")}
                confirmLabel={t("sendTestToMyEmail")}
                onConfirm={onSendTest}
              />
            )}
          </div>

          {testError && (
            <p role="alert" className="text-xs text-destructive">
              {testError}
            </p>
          )}
          {previewError && (
            <p role="alert" className="text-xs text-destructive">
              {previewError}
            </p>
          )}

          {!preview && !previewPending && !previewError && (
            <div className="flex min-h-60 items-center justify-center rounded-xl border border-dashed bg-muted/20 p-5 text-center text-xs text-muted-foreground">
              {t("previewEmpty")}
            </div>
          )}

          {previewPending && !preview && (
            <div
              role="status"
              className="flex min-h-60 items-center justify-center gap-2 rounded-xl bg-muted/30 text-xs text-muted-foreground"
            >
              <LoaderCircle className="size-4 animate-spin" aria-hidden="true" />
              {t("loadingPreview")}
            </div>
          )}

          {preview && composeChannel === "EMAIL" && (
            <div className="overflow-hidden rounded-xl border bg-white">
              <div className="border-b bg-slate-50 px-3 py-2">
                <p className="truncate text-xs font-semibold text-slate-900">{preview.subject}</p>
              </div>
              <iframe
                className="h-[min(46vh,460px)] min-h-72 w-full bg-white"
                srcDoc={preview.emailHtml}
                title={t("emailPreviewTitle")}
                sandbox=""
                loading="lazy"
              />
            </div>
          )}

          {preview && composeChannel === "SMS" && (
            <div className="mx-auto max-w-[18.5rem] overflow-hidden rounded-[1.75rem] border-[4px] border-slate-200 bg-white p-2">
              <div className="flex h-7 items-center justify-between border-b px-2 text-[10px] font-medium text-slate-500">
                <span>9:41</span>
                <span className="truncate px-2 font-semibold text-slate-800">
                  {preview.recipientName}
                </span>
                <span aria-hidden="true">•••</span>
              </div>
              <div className="flex min-h-[16rem] flex-col justify-end bg-white px-1 pb-2 pt-3">
                <p className="max-w-[94%] whitespace-pre-wrap break-words rounded-2xl rounded-bl-sm bg-slate-100 px-3 py-2 text-[13px] leading-relaxed text-slate-900">
                  {smsTemplateMode && preview.smsTemplateValues
                    ? renderSmsPreviewContent(
                        preview.smsContent,
                        preview.rsvpLink,
                        t("smsRsvpButtonDefault"),
                      )
                    : preview.smsContent}
                </p>
                {(hasSmsOverLimit || hasSmsPreferredLimit || preview.smsCopyWasShortened) && (
                  <p
                    className={cn(
                      "mt-2 text-[11px]",
                      hasSmsOverLimit ? "font-medium text-destructive" : "text-amber-800",
                    )}
                  >
                    {hasSmsOverLimit
                      ? t("smsOverLimit")
                      : preview.smsCopyWasShortened
                        ? t("smsCopyShortenedForGuest", { name: preview.recipientName })
                        : t("smsPreferredLimit")}
                  </p>
                )}
              </div>
            </div>
          )}
        </section>
      </div>

      {/* Single Primary Next Button (Auto-saves draft & approves server preview in 1 click) */}
      <div className="flex justify-end">
        <Button
          type="button"
          className="h-11 gap-2 rounded-full px-6 font-semibold"
          disabled={advancing || savePending || previewPending || templateErrors.length > 0}
          onClick={onSaveAndContinue}
        >
          {advancing || savePending || previewPending ? (
            <LoaderCircle className="size-4 animate-spin" aria-hidden="true" />
          ) : null}
          <span>{t("messagingUi.compact.continueToSend")}</span>
          <ArrowRight className="size-4" aria-hidden="true" />
        </Button>
      </div>
    </div>
  );
}
