"use client";

import { useState, type ReactNode } from "react";
import { useTranslation } from "react-i18next";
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
}: {
  groups: { id: string; name: string }[];
  receptions: ReceptionOption[];
  initialGrants?: PermissionScope[];
  submitLabel: string;
  busy: boolean;
  onSubmit: (grants: PermissionScope[]) => void;
  footerStart?: ReactNode;
}) {
  const { t } = useTranslation("cohost");
  const [legacy, setLegacy] = useState(
    () =>
      (!receptions.length && !initialGrants.some((g) => g.receptionId)) ||
      (initialGrants.length > 0 && initialGrants.every((grant) => !grant.receptionId)),
  );
  const [drafts, setDrafts] = useState<Record<string, PermissionScope[]>>(() =>
    Object.fromEntries(
      receptions
        .filter(({ id }) => initialGrants.some((grant) => grant.receptionId === id))
        .map(({ id }) => [id, initialGrants.filter((grant) => grant.receptionId === id)]),
    ),
  );
  const [showErrors, setShowErrors] = useState(false);
  const selected = receptions.flatMap((reception) => {
    const grants = drafts[reception.id];
    return grants ? [{ ...reception, grants }] : [];
  });

  if (legacy)
    return (
      <div className="space-y-4">
        {receptions.length > 0 && (
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="text-sm text-muted-foreground">{t("legacyWeddingScope")}</p>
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
    <div className="space-y-4">
      <fieldset className="space-y-2" disabled={busy}>
        <legend className="text-sm font-semibold">{t("selectReceptions")}</legend>
        <div className="flex flex-wrap gap-3">
          {receptions.map(({ id, label }) => (
            <label key={id} className="flex items-center gap-2 rounded-lg border px-3 py-2 text-sm">
              <input
                type="checkbox"
                className="accent-primary"
                checked={Object.hasOwn(drafts, id)}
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
              {label}
            </label>
          ))}
        </div>
      </fieldset>
      {selected.map(({ id, label, grants }) => {
        const error =
          showErrors &&
          (!grants.length ? t("validation.selectPermission") : scopeValidationMessage(grants, t));
        return (
          <fieldset key={id} disabled={busy} className="space-y-3 rounded-xl border p-3">
            <legend className="font-medium">{label}</legend>
            <ScopeEditor
              groups={groups}
              initialGrants={grants}
              submitLabel={submitLabel}
              busy={busy}
              reception
              onChange={(next) => setDrafts((current) => ({ ...current, [id]: next }))}
            />
            {error && (
              <p role="alert" className="text-sm text-destructive">
                {error}
              </p>
            )}
          </fieldset>
        );
      })}
      {showErrors && !selected.length && (
        <p role="alert" className="text-sm text-destructive">
          {t("selectReceptions")}
        </p>
      )}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>{footerStart}</div>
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
