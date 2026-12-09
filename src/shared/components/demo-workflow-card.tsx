"use client";

import { useState, type ReactNode } from "react";
import { Button } from "@/shared/ui/button";
import { Modal } from "@/shared/ui/modal";

export type DemoReceptionOption = {
  id: string;
  label: string;
};

export type DemoWorkflowCardProps = {
  title: string;
  description: string;
  compact?: boolean;
  compactRunningLabel?: string | null;
  receptions?: ReadonlyArray<DemoReceptionOption>;
  selectedReceptionId?: string;
  onSelectReception?: (id: string) => void;
  receptionSelectorLabel?: string;
  settingsLabel?: string;
  settingsContent?: ReactNode;
  settingsDisabled?: boolean;
  invalidMessage?: string | null;
  showProgress?: boolean;
  statusLine?: ReactNode;
  progress?: number;
  statsContent?: ReactNode;
  durationText?: string | null;
  resetNotice?: string | null;
  errorMessage?: string | null;
  errorAction?: ReactNode;
  startLabel: string;
  startDisabled?: boolean;
  onStart: () => void;
  resetLabel: string;
  resetDisabled?: boolean;
  onReset: () => void;
  backgroundHint?: string | null;
};

export function DemoWorkflowCard({
  title,
  description,
  compact = false,
  compactRunningLabel,
  receptions,
  selectedReceptionId,
  onSelectReception,
  receptionSelectorLabel,
  settingsLabel,
  settingsContent,
  settingsDisabled = false,
  invalidMessage,
  showProgress = false,
  statusLine,
  progress = 0,
  statsContent,
  durationText,
  resetNotice,
  errorMessage,
  errorAction,
  startLabel,
  startDisabled = false,
  onStart,
  resetLabel,
  resetDisabled = false,
  onReset,
  backgroundHint,
}: DemoWorkflowCardProps) {
  const [open, setOpen] = useState(false);
  const clampedProgress = Math.min(100, Math.max(0, progress));

  const card = (
    <section aria-label={title} className="space-y-4 rounded-xl border bg-card p-5">
      <div>
        <h2 className="font-display text-xl">{title}</h2>
        <p className="mt-1 text-sm text-muted-foreground">{description}</p>
      </div>
      {receptions && receptions.length > 0 && (
        <div
          className="flex flex-wrap items-center gap-2"
          role="group"
          aria-label={receptionSelectorLabel ?? title}
        >
          {receptionSelectorLabel ? (
            <span className="text-xs font-medium text-muted-foreground">
              {receptionSelectorLabel}
            </span>
          ) : null}
          {receptions.map((reception) => {
            const active = reception.id === selectedReceptionId;
            return (
              <button
                key={reception.id}
                type="button"
                aria-pressed={active}
                onClick={() => onSelectReception?.(reception.id)}
                className={`rounded-full border px-4 py-1.5 text-sm font-medium transition ${
                  active
                    ? "border-primary bg-primary/10 font-semibold text-primary"
                    : "border-border bg-background text-muted-foreground hover:bg-muted/60 hover:text-foreground"
                }`}
              >
                {reception.label}
              </button>
            );
          })}
        </div>
      )}
      {settingsContent != null && (
        <details>
          <summary className="cursor-pointer text-sm font-medium">{settingsLabel}</summary>
          <fieldset disabled={settingsDisabled} className="mt-4 space-y-4">
            {settingsContent}
          </fieldset>
        </details>
      )}
      {invalidMessage ? (
        <p role="alert" className="text-sm text-destructive">
          {invalidMessage}
        </p>
      ) : null}
      {showProgress && (
        <div role="status" aria-live="polite" className="space-y-2 text-sm">
          {statusLine != null && <p>{statusLine}</p>}
          <progress
            className="h-2 w-full accent-primary"
            aria-label={title}
            value={clampedProgress}
            max={100}
          />
          {statsContent}
          {durationText ? <p>{durationText}</p> : null}
        </div>
      )}
      {resetNotice ? (
        <p role="status" aria-live="polite" className="text-sm text-muted-foreground">
          {resetNotice}
        </p>
      ) : null}
      {errorMessage ? (
        errorAction ? (
          <div role="alert" className="flex flex-wrap items-center gap-2 text-sm text-destructive">
            <span>{errorMessage}</span>
            {errorAction}
          </div>
        ) : (
          <p role="alert" className="text-sm text-destructive">
            {errorMessage}
          </p>
        )
      ) : null}
      <div className="flex flex-wrap items-center gap-3">
        <Button type="button" disabled={startDisabled} onClick={onStart}>
          {startLabel}
        </Button>
        <Button type="button" variant="outline" disabled={resetDisabled} onClick={onReset}>
          {resetLabel}
        </Button>
        {backgroundHint ? <p className="text-sm text-muted-foreground">{backgroundHint}</p> : null}
      </div>
    </section>
  );

  if (!compact) return card;

  const hasError = Boolean(errorMessage);
  return (
    <>
      <Button
        type="button"
        size="sm"
        variant="outline"
        className={hasError ? "border-destructive text-destructive" : undefined}
        onClick={() => setOpen(true)}
      >
        {compactRunningLabel ? compactRunningLabel : hasError ? `${title} (!)` : title}
      </Button>
      <Modal open={open} onClose={() => setOpen(false)} title={title}>
        {card}
      </Modal>
    </>
  );
}
