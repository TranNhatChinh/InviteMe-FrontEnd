"use client";

import { useLayoutEffect, useMemo, useRef } from "react";
import type { ClipboardEvent } from "react";
import { Link2, Plus } from "lucide-react";
import { useTranslation } from "react-i18next";
import type { SmsTemplateField, SmsTemplateToken, SmsTemplateValues } from "../utils/sms-template";
import { createSmsToken, parseSmsTemplate } from "../utils/sms-template";

type Props = {
  value: string;
  onChange: (value: string) => void;
  sampleValues?: SmsTemplateValues;
  disabled?: boolean;
  defaultButtonLabel: string;
};

const fields: SmsTemplateField[] = [
  "GuestName",
  "CoupleNames",
  "WeddingTitle",
  "ReceptionName",
  "EventDateTime",
  "VenueName",
  "VenueAddress",
];

function isBlockElement(element: Element) {
  return element.tagName === "DIV" || element.tagName === "P";
}

function serializeNode(node: Node, defaultButtonLabel: string): string {
  if (node.nodeType === Node.TEXT_NODE) return node.textContent ?? "";
  if (!(node instanceof HTMLElement)) return "";
  const token = node.dataset.smsToken as SmsTemplateToken | undefined;
  if (token) {
    if (token === "RsvpButton") {
      const label = (node.textContent ?? "").replace(/\s+/g, " ").trim() || defaultButtonLabel;
      return createSmsToken("RsvpButton", label);
    }
    return `{{${token}}}`;
  }
  if (node.tagName === "BR") return "\n";
  return (
    Array.from(node.childNodes)
      .map((child) => serializeNode(child, defaultButtonLabel))
      .join("") + (isBlockElement(node) ? "\n" : "")
  );
}

function serializeEditor(root: HTMLElement, defaultButtonLabel: string) {
  return Array.from(root.childNodes)
    .map((node) => serializeNode(node, defaultButtonLabel))
    .join("")
    .replace(/\n{3,}/g, "\n\n");
}

function addTextWithBreaks(root: HTMLElement, value: string) {
  const lines = value.split("\n");
  lines.forEach((line, index) => {
    if (index > 0) root.append(document.createElement("br"));
    if (line) root.append(document.createTextNode(line));
  });
}

function fieldChipText(
  token: SmsTemplateField,
  labels: Record<SmsTemplateToken, string>,
  values?: SmsTemplateValues,
) {
  const actualValue = values?.[token]?.trim();
  return actualValue ? `${labels[token]}: ${actualValue}` : labels[token];
}

export function SmsTemplateEditor({
  value,
  onChange,
  sampleValues,
  disabled = false,
  defaultButtonLabel,
}: Props) {
  const { t } = useTranslation("invitations");
  const editorRef = useRef<HTMLDivElement>(null);
  const savedRange = useRef<Range | null>(null);
  const sampleSignature = JSON.stringify(sampleValues ?? {});
  const labels = useMemo<Record<SmsTemplateToken, string>>(
    () => ({
      GuestName: t("smsFields.guestName"),
      CoupleNames: t("smsFields.coupleNames"),
      WeddingTitle: t("smsFields.weddingTitle"),
      ReceptionName: t("smsFields.receptionName"),
      EventDateTime: t("smsFields.eventDateTime"),
      VenueName: t("smsFields.venueName"),
      VenueAddress: t("smsFields.venueAddress"),
      RsvpButton: defaultButtonLabel,
    }),
    [defaultButtonLabel, t],
  );
  const labelSignature = JSON.stringify(labels);
  const renderSignature = `${value}\u0000${sampleSignature}\u0000${labelSignature}`;
  const lastRenderedSignature = useRef("");

  useLayoutEffect(() => {
    const root = editorRef.current;
    if (!root || lastRenderedSignature.current === renderSignature) return;
    root.replaceChildren();
    for (const part of parseSmsTemplate(value)) {
      if (part.type === "text") {
        addTextWithBreaks(root, part.value);
        continue;
      }
      const chip = document.createElement("span");
      chip.dataset.smsToken = part.name;
      chip.className =
        part.name === "RsvpButton"
          ? "mx-0.5 inline-flex max-w-full min-w-0 cursor-text whitespace-normal break-words rounded-full border border-primary/30 bg-primary/10 px-2 py-0.5 align-middle text-xs font-semibold text-primary-hover"
          : "mx-0.5 inline-flex max-w-full min-w-0 whitespace-normal break-words rounded-md border border-primary/20 bg-primary/5 px-1.5 py-0.5 align-middle text-xs font-medium text-primary-hover";
      chip.setAttribute("contenteditable", part.name === "RsvpButton" ? "true" : "false");
      if (part.name === "RsvpButton") {
        chip.textContent = part.label || defaultButtonLabel;
      } else {
        chip.textContent = fieldChipText(part.name, labels, sampleValues);
        chip.title = `${labels[part.name]}: ${sampleValues?.[part.name]?.trim() || labels[part.name]}`;
        chip.setAttribute("aria-label", chip.title);
      }
      root.append(chip);
    }
    lastRenderedSignature.current = renderSignature;
  }, [
    defaultButtonLabel,
    labelSignature,
    labels,
    renderSignature,
    sampleSignature,
    sampleValues,
    value,
  ]);

  function saveSelection() {
    const root = editorRef.current;
    const selection = window.getSelection();
    if (root && selection?.rangeCount && root.contains(selection.anchorNode))
      savedRange.current = selection.getRangeAt(0).cloneRange();
  }

  function publishChange() {
    const root = editorRef.current;
    if (!root) return;
    const next = serializeEditor(root, defaultButtonLabel);
    lastRenderedSignature.current = `${next}\u0000${sampleSignature}\u0000${labelSignature}`;
    onChange(next);
  }

  function insertToken(name: SmsTemplateToken) {
    const root = editorRef.current;
    if (!root || disabled) return;
    const selection = window.getSelection();
    let range = savedRange.current;
    if (!range || !root.contains(range.commonAncestorContainer)) {
      range = document.createRange();
      range.selectNodeContents(root);
      range.collapse(false);
    }
    range.deleteContents();
    const chip = document.createElement("span");
    chip.dataset.smsToken = name;
    chip.className =
      name === "RsvpButton"
        ? "mx-0.5 inline-flex max-w-full min-w-0 cursor-text whitespace-normal break-words rounded-full border border-primary/30 bg-primary/10 px-2 py-0.5 align-middle text-xs font-semibold text-primary-hover"
        : "mx-0.5 inline-flex max-w-full min-w-0 whitespace-normal break-words rounded-md border border-primary/20 bg-primary/5 px-1.5 py-0.5 align-middle text-xs font-medium text-primary-hover";
    chip.setAttribute("contenteditable", name === "RsvpButton" ? "true" : "false");
    chip.textContent =
      name === "RsvpButton" ? defaultButtonLabel : fieldChipText(name, labels, sampleValues);
    if (name !== "RsvpButton") {
      chip.title = `${labels[name]}: ${sampleValues?.[name]?.trim() || labels[name]}`;
      chip.setAttribute("aria-label", chip.title);
    }
    range.insertNode(chip);
    range.setStartAfter(chip);
    range.collapse(true);
    selection?.removeAllRanges();
    selection?.addRange(range);
    root.focus();
    savedRange.current = range.cloneRange();
    publishChange();
  }

  function handlePaste(event: ClipboardEvent<HTMLDivElement>) {
    event.preventDefault();
    const text = event.clipboardData.getData("text/plain");
    const root = editorRef.current;
    const selection = window.getSelection();
    if (!root || !selection?.rangeCount) return;
    const range = selection.getRangeAt(0);
    range.deleteContents();
    const textNode = document.createTextNode(text);
    range.insertNode(textNode);
    range.setStartAfter(textNode);
    range.collapse(true);
    selection.removeAllRanges();
    selection.addRange(range);
    publishChange();
  }

  const hasButton = parseSmsTemplate(value).some(
    (part) => part.type === "token" && part.name === "RsvpButton",
  );

  return (
    <div className="space-y-2">
      <p className="text-xs text-muted-foreground">{t("smsInsertFieldHelp")}</p>
      <div className="flex flex-wrap items-center gap-1.5" aria-label={t("smsInsertField")}>
        {fields.map((field) => (
          <button
            key={field}
            type="button"
            disabled={disabled}
            onMouseDown={(event) => event.preventDefault()}
            onClick={() => insertToken(field)}
            className="inline-flex min-h-8 items-center gap-1 rounded-full border bg-background px-2.5 text-xs text-muted-foreground transition hover:border-primary/30 hover:text-foreground disabled:opacity-50"
          >
            <Plus className="size-3" />
            {t(`smsFields.${field.charAt(0).toLowerCase()}${field.slice(1)}`)}
          </button>
        ))}
        <button
          type="button"
          disabled={disabled || hasButton}
          onMouseDown={(event) => event.preventDefault()}
          onClick={() => insertToken("RsvpButton")}
          className="inline-flex min-h-8 items-center gap-1 rounded-full border border-primary/20 bg-primary/5 px-2.5 text-xs font-medium text-primary-hover transition hover:bg-primary/10 disabled:opacity-50"
        >
          <Link2 className="size-3" />
          {t("smsRsvpButton")}
        </button>
      </div>
      <div
        ref={editorRef}
        role="textbox"
        aria-multiline="true"
        aria-label={t("smsContent")}
        contentEditable={!disabled}
        suppressContentEditableWarning
        spellCheck
        onInput={publishChange}
        onKeyUp={saveSelection}
        onMouseUp={saveSelection}
        onBlur={saveSelection}
        onPaste={handlePaste}
        className={`min-h-36 w-full whitespace-pre-wrap break-words rounded-lg border bg-background p-3 text-sm leading-relaxed outline-none transition focus-visible:ring-2 focus-visible:ring-ring ${disabled ? "cursor-not-allowed opacity-60" : ""}`}
      />
      <p className="text-xs text-muted-foreground">{t("smsRsvpButtonHelp")}</p>
    </div>
  );
}
