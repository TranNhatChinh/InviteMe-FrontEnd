"use client";

import { useState, type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { CheckCheck } from "lucide-react";
import { cn } from "@/shared/lib/utils";
import { Button } from "@/shared/ui/button";
import type { PermissionScope } from "../api/co-host.api";
import { scopeValidationMessage } from "../utils/scopes";
import { ScopeEditor } from "./scope-editor";

export type ReceptionOption = { id: string; label: string };

export function ReceptionScopeEditor({
  groups,
  receptions,
  initialGrants = [],
  submitLabel,
  busy,
  onSubmit,
  footerStart,
  stepped = false,
}: {
  groups: { id: string; name: string }[];
  receptions: ReceptionOption[];
  initialGrants?: PermissionScope[];
  submitLabel: string;
  busy: boolean;
  onSubmit: (grants: PermissionScope[]) => void;
  footerStart?: ReactNode;
  stepped?: boolean;
}) {
  const { t } = useTranslation("cohost");
  const [legacy, setLegacy] = useState(
    () =>
      (!receptions.length && !initialGrants.some((g) => g.receptionId)) ||
      (initialGrants.length > 0 && initialGrants.every((grant) => !grant.receptionId)),
  );
  const [drafts, setDrafts] = useState<Record<string, PermissionScope[]>>(() => {
    const fromInitial = Object.fromEntries(
      receptions
        .filter(({ id }) => initialGrants.some((grant) => grant.receptionId === id))
        .map(({ id }) => [id, initialGrants.filter((grant) => grant.receptionId === id)]),
    );
    if (Object.keys(fromInitial).length > 0) return fromInitial;
    // When inviting into a wedding with a single reception, pre-select it so permissions are immediately visible.
    if (initialGrants.length === 0 && receptions.length === 1 && receptions[0]) {
      return { [receptions[0].id]: [] };
    }
    return {};
  });
  const [showErrors, setShowErrors] = useState(false);
  const selected = receptions.flatMap((reception) => {
    const grants = drafts[reception.id];
    return grants ? [{ ...reception, grants }] : [];
  });
  const allReceptionsSelected =
    receptions.length > 0 && receptions.every(({ id }) => Object.hasOwn(drafts, id));
  const totalSelectedPermissions = selected.reduce((sum, item) => sum + item.grants.length, 0);

  if (legacy)
    return (
      <div className="space-y-4">
        {receptions.length > 0 && (
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border bg-muted/25 px-3.5 py-2.5">
            <p className="text-xs text-muted-foreground">{t("legacyWeddingScope")}</p>
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={busy}
              onClick={() => setLegacy(false)}
            >
              {t("selectReceptions")}
            </Button>
          </div>
        )}
        <ScopeEditor
          groups={groups}
          initialGrants={initialGrants}
          submitLabel={submitLabel}
          busy={busy}
          onSubmit={onSubmit}
          footerStart={footerStart}
        />
      </div>
    );

  return (
    <div className="space-y-5">
      <div className="space-y-2.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className="text-sm font-semibold text-foreground">
            {stepped ? t("ui.stepReceptions") : t("selectReceptions")}
          </p>
          {receptions.length > 1 && (
            <button
              type="button"
              disabled={busy}
              onClick={() =>
                setDrafts((current) => {
                  if (allReceptionsSelected) return {};
                  const next = { ...current };
                  for (const reception of receptions) {
                    if (!Object.hasOwn(next, reception.id)) next[reception.id] = [];
                  }
                  return next;
                })
              }
              className="inline-flex items-center gap-1 text-xs font-medium text-primary-hover underline-offset-4 hover:underline disabled:opacity-50"
            >
              <CheckCheck className="size-3.5" aria-hidden="true" />
              {allReceptionsSelected ? t("ui.clearReceptions") : t("ui.selectAllReceptions")}
            </button>
          )}
        </div>
        <div className="flex flex-wrap gap-2">
          {receptions.map(({ id, label }) => {
            const isChecked = Object.hasOwn(drafts, id);
            return (
              <label
                key={id}
                className={cn(
                  "inline-flex min-h-10 cursor-pointer items-center gap-2 rounded-xl border px-3.5 py-2 text-sm transition-colors",
                  isChecked
                    ? "border-primary bg-primary/10 font-medium text-primary-hover"
                    : "border-border bg-background text-foreground hover:border-primary/40 hover:bg-muted/30",
                  busy && "pointer-events-none opacity-60",
                )}
              >
                <input
                  type="checkbox"
                  className="size-4 accent-primary"
                  disabled={busy}
                  checked={isChecked}
                  onChange={(event) => {
                    const checked = event.currentTarget.checked;
                    setDrafts((current) => {
                      const next = { ...current };
                      if (checked) next[id] = [];
                      else delete next[id];
                      return next;
                    });
                  }}
                />
                <span>{label}</span>
              </label>
            );
          })}
        </div>
      </div>

      {selected.length > 0 ? (
        <div className="space-y-4">
          {stepped && (
            <p className="text-sm font-semibold text-foreground">{t("ui.stepPermissions")}</p>
          )}
          {selected.map(({ id, label, grants }) => {
            const error =
              showErrors &&
              (!grants.length
                ? t("validation.selectPermission")
                : scopeValidationMessage(grants, t));
            return (
              <section
                key={id}
                aria-label={label}
                className="overflow-hidden rounded-2xl border border-border/80 bg-muted/10"
              >
                <div className="flex flex-wrap items-center justify-between gap-2 border-b bg-muted/35 px-4 py-2.5">
                  <h3 className="text-sm font-semibold text-foreground">{label}</h3>
                  <span
                    className={cn(
                      "rounded-full px-2.5 py-0.5 text-xs font-medium",
                      grants.length > 0
                        ? "bg-primary/12 text-primary-hover"
                        : "bg-background text-muted-foreground ring-1 ring-border",
                    )}
                  >
                    {t("selectedCount", { count: grants.length })}
                  </span>
                </div>
                <div className="space-y-3 p-3.5 sm:p-4">
                  <ScopeEditor
                    groups={groups}
                    initialGrants={grants}
                    submitLabel={submitLabel}
                    busy={busy}
                    reception
                    onChange={(next) => setDrafts((current) => ({ ...current, [id]: next }))}
                  />
                  {error && (
                    <p
                      role="alert"
                      className="rounded-lg border border-destructive/25 bg-destructive/5 px-3 py-2 text-xs text-destructive"
                    >
                      {error}
                    </p>
                  )}
                </div>
              </section>
            );
          })}
        </div>
      ) : (
        <p className="rounded-xl border border-dashed border-border bg-muted/15 px-4 py-5 text-center text-xs text-muted-foreground">
          {t("ui.chooseReceptionHint")}
        </p>
      )}

      {showErrors && !selected.length && (
        <p
          role="alert"
          className="rounded-lg border border-destructive/25 bg-destructive/5 px-3 py-2 text-xs text-destructive"
        >
          {t("selectReceptions")}
        </p>
      )}

      <div className="flex flex-wrap items-center justify-between gap-3 border-t pt-4">
        <div className="flex items-center gap-2">
          {footerStart}
          {!footerStart && selected.length > 0 && (
            <span className="text-xs text-muted-foreground" aria-live="polite">
              {t("selectedCount", { count: totalSelectedPermissions })}
            </span>
          )}
        </div>
        <Button
          type="button"
          disabled={busy}
          onClick={() => {
            setShowErrors(true);
            if (
              !selected.length ||
              selected.some(({ grants }) => !grants.length || scopeValidationMessage(grants, t))
            )
              return;
            onSubmit(
              selected.flatMap(({ id, grants }) =>
                grants.map((grant) => ({ ...grant, receptionId: id })),
              ),
            );
          }}
        >
          {busy ? t("saving") : submitLabel}
        </Button>
      </div>
    </div>
  );
}
