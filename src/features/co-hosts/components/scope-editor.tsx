"use client";

import { useId, useState, type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { Check, ClipboardCheck, LayoutGrid, Sparkles, Users } from "lucide-react";
import { Button } from "@/shared/ui/button";
import { cn } from "@/shared/lib/utils";
import {
  CO_HOST_PERMISSIONS,
  isWeddingWideOnly,
  type CoHostPermission,
  type PermissionScope,
} from "../api/co-host.api";
import {
  emptyScopeDraft,
  grantsFromScopeDraft,
  includeSeatingViewScope,
  PERMISSION_AREAS,
  permissionScopeError,
  scopeDraftFromGrants,
  scopeValidationMessage,
  type ScopeDraft,
} from "../utils/scopes";

const ROLE_PRESETS: {
  key: "presetReceptionDesk" | "presetGuestAndSeating" | "presetAllAccess";
  permissions: readonly CoHostPermission[];
}[] = [
  {
    key: "presetReceptionDesk",
    permissions: ["GUEST_VIEW", "CHECKIN_MANAGE", "WALK_IN_MANAGE", "GIFT_RECORD"],
  },
  {
    key: "presetGuestAndSeating",
    permissions: ["GUEST_VIEW", "GUEST_EDIT", "RSVP_VIEW", "SEATING_VIEW", "SEATING_EDIT"],
  },
  {
    key: "presetAllAccess",
    permissions: CO_HOST_PERMISSIONS,
  },
];

function AreaIcon({ area }: { area: "guests" | "seating" | "reception" }) {
  if (area === "guests")
    return <Users className="size-3.5 text-primary-hover" aria-hidden="true" />;
  if (area === "seating")
    return <LayoutGrid className="size-3.5 text-primary-hover" aria-hidden="true" />;
  return <ClipboardCheck className="size-3.5 text-primary-hover" aria-hidden="true" />;
}

export function ScopeEditor({
  groups,
  initialGrants,
  submitLabel,
  busy,
  onSubmit,
  footerStart,
  reception = false,
  onChange,
}: {
  groups: { id: string; name: string }[];
  initialGrants?: PermissionScope[] | null;
  submitLabel: string;
  busy: boolean;
  onSubmit?: (grants: PermissionScope[]) => void;
  reception?: boolean;
  onChange?: (grants: PermissionScope[]) => void;
  /** Rendered at the left of the save row, e.g. a destructive action that belongs to the same object. */
  footerStart?: ReactNode;
}) {
  const { t } = useTranslation("cohost");
  const idPrefix = useId();
  const [draft, setDraft] = useState<ScopeDraft>(() => scopeDraftFromGrants(initialGrants));
  const [error, setError] = useState("");
  const [showErrors, setShowErrors] = useState(false);

  function updateDraft(update: (current: ScopeDraft) => ScopeDraft) {
    const next = includeSeatingViewScope(update(draft));
    setDraft(next);
    onChange?.(grantsFromScopeDraft(next));
  }

  function setScope(permission: CoHostPermission, patch: Partial<ScopeDraft[CoHostPermission]>) {
    updateDraft((current) => ({ ...current, [permission]: { ...current[permission], ...patch } }));
  }

  function togglePermission(permission: CoHostPermission, enabled: boolean) {
    if (!enabled) {
      setScope(permission, { enabled: false });
      return;
    }
    setScope(permission, { enabled: true, weddingWide: true, groupIds: [] });
  }

  function applyPreset(permissions: readonly CoHostPermission[]) {
    updateDraft(() => {
      const next = emptyScopeDraft();
      for (const permission of permissions) {
        next[permission] = { enabled: true, weddingWide: true, groupIds: [] };
      }
      return next;
    });
    setError("");
  }

  function toggleGroup(permission: CoHostPermission, groupId: string) {
    updateDraft((current) => {
      const selected = current[permission].groupIds;
      return {
        ...current,
        [permission]: {
          ...current[permission],
          groupIds: selected.includes(groupId)
            ? selected.filter((id) => id !== groupId)
            : [...selected, groupId],
        },
      };
    });
  }

  const grants = grantsFromScopeDraft(draft);
  const activePermissionsSet = new Set(grants.map((grant) => grant.permission));

  function isPresetActive(permissions: readonly CoHostPermission[]) {
    return (
      permissions.length === grants.length &&
      permissions.every((permission) => activePermissionsSet.has(permission)) &&
      grants.every((grant) => grant.weddingWide)
    );
  }

  function save() {
    setShowErrors(true);
    if (!grants.length) {
      setError(t("validation.selectPermission"));
      return;
    }
    const validationMessage = scopeValidationMessage(grants, t);
    if (validationMessage) {
      setError(validationMessage);
      return;
    }
    setError("");
    onSubmit?.(grants);
  }

  return (
    <div className="space-y-4">
      <div className="space-y-2 rounded-xl border border-border/70 bg-muted/25 p-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="inline-flex items-center gap-1.5 text-xs font-medium text-foreground">
            <Sparkles className="size-3.5 text-primary-hover" aria-hidden="true" />
            {t("ui.quickPresets")}
          </span>
          {grants.length > 0 && (
            <button
              type="button"
              disabled={busy}
              onClick={() => applyPreset([])}
              className="text-xs font-medium text-muted-foreground underline-offset-4 hover:text-foreground hover:underline disabled:opacity-50"
            >
              {t("ui.presetClear")}
            </button>
          )}
        </div>
        <div className="flex flex-wrap gap-1.5">
          {ROLE_PRESETS.map((preset) => {
            const active = isPresetActive(preset.permissions);
            return (
              <button
                key={preset.key}
                type="button"
                disabled={busy}
                aria-pressed={active}
                onClick={() => applyPreset(preset.permissions)}
                className={cn(
                  "inline-flex min-h-8 items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-medium transition-colors",
                  active
                    ? "border-primary bg-primary/15 text-primary-hover"
                    : "border-border bg-background text-foreground hover:border-primary/40 hover:bg-primary/5",
                )}
              >
                {active && <Check className="size-3 shrink-0" aria-hidden="true" />}
                <span>{t(`ui.${preset.key}`)}</span>
              </button>
            );
          })}
        </div>
        <p className="text-[11px] leading-relaxed text-muted-foreground">
          {t("ui.defaultWideNote")}
        </p>
      </div>

      {PERMISSION_AREAS.map((area) => {
        const enabledInArea = area.permissions.filter((p) => draft[p].enabled).length;
        return (
          <div key={area.key} className="space-y-2">
            <div className="flex items-center justify-between gap-2 px-0.5">
              <p className="inline-flex items-center gap-1.5 text-xs font-semibold uppercase tracking-[0.06em] text-muted-foreground">
                <AreaIcon area={area.key} />
                {t(`areas.${area.key}`)}
              </p>
              {enabledInArea > 0 && (
                <span className="rounded-full bg-primary/12 px-2 py-0.5 text-[11px] font-semibold tabular-nums text-primary-hover">
                  {enabledInArea}/{area.permissions.length}
                </span>
              )}
            </div>

            <div className="divide-y divide-border/70 overflow-hidden rounded-xl border border-border/80 bg-card">
              {area.permissions.map((permission) => {
                const scope = draft[permission];
                const inputId = `${idPrefix}-${permission}`;
                const hintId = `${inputId}-hint`;
                const errorKey = showErrors ? permissionScopeError(permission, draft) : "";
                const errorId = `${inputId}-error`;
                const lockedBySeatingEdit =
                  permission === "SEATING_VIEW" && draft.SEATING_EDIT.enabled;

                return (
                  <div
                    key={permission}
                    className={cn(
                      "space-y-3 px-3.5 py-3 transition-colors",
                      scope.enabled && "bg-primary/[0.04]",
                    )}
                  >
                    <div className="flex items-start gap-3">
                      <input
                        id={inputId}
                        type="checkbox"
                        className="mt-0.5 size-4 shrink-0 cursor-pointer accent-primary"
                        checked={scope.enabled}
                        disabled={busy || lockedBySeatingEdit}
                        aria-describedby={cn(hintId, errorKey && errorId)}
                        onChange={(event) =>
                          togglePermission(permission, event.currentTarget.checked)
                        }
                      />
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center justify-between gap-x-2 gap-y-1">
                          <label
                            htmlFor={inputId}
                            className="cursor-pointer text-sm font-medium text-foreground"
                          >
                            {t(`permissions.${permission}`)}
                          </label>
                          {scope.enabled && isWeddingWideOnly(permission) && scope.weddingWide && (
                            <span className="rounded-full bg-primary/10 px-2 py-0.5 text-[11px] font-medium text-primary-hover">
                              {t(reception ? "wholeReception" : "wholeWedding")}
                            </span>
                          )}
                        </div>
                        <p
                          id={hintId}
                          className="mt-0.5 text-xs leading-relaxed text-muted-foreground"
                        >
                          {lockedBySeatingEdit
                            ? t("seatingViewLocked")
                            : reception && isWeddingWideOnly(permission)
                              ? t("receptionWideHint")
                              : t(`permissionHints.${permission}`)}
                        </p>
                      </div>
                    </div>

                    {scope.enabled && !isWeddingWideOnly(permission) && (
                      <div className="space-y-2.5 rounded-xl border border-border/60 bg-muted/25 p-2.5">
                        <div
                          role="radiogroup"
                          aria-label={t("scopeFor", { permission: t(`permissions.${permission}`) })}
                          className="grid w-full grid-cols-2 gap-1 rounded-lg bg-muted/80 p-1"
                        >
                          {[
                            {
                              value: true,
                              label: t(reception ? "wholeReception" : "wholeWedding"),
                            },
                            { value: false, label: t("selectedGroups") },
                          ].map((option) => (
                            <label
                              key={String(option.value)}
                              className={cn(
                                "relative flex min-h-8 cursor-pointer items-center justify-center rounded-md px-2.5 py-1.5 text-center text-xs font-medium leading-tight transition-colors",
                                "has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-ring",
                                scope.weddingWide === option.value
                                  ? "bg-card text-foreground shadow-xs ring-1 ring-border/70"
                                  : "text-muted-foreground hover:text-foreground",
                              )}
                            >
                              <input
                                type="radio"
                                className="sr-only left-0 top-0"
                                disabled={busy}
                                name={`${inputId}-scope`}
                                aria-label={option.label}
                                checked={scope.weddingWide === option.value}
                                onChange={() =>
                                  setScope(
                                    permission,
                                    option.value
                                      ? { weddingWide: true, groupIds: [] }
                                      : { weddingWide: false },
                                  )
                                }
                              />
                              <span>{option.label}</span>
                            </label>
                          ))}
                        </div>

                        {!scope.weddingWide &&
                          (groups.length ? (
                            <div
                              role="group"
                              aria-label={t("groupsFor", {
                                permission: t(`permissions.${permission}`),
                              })}
                              className="flex flex-wrap gap-1.5"
                            >
                              {groups.map((group) => {
                                const pressed = scope.groupIds.includes(group.id);
                                return (
                                  <button
                                    key={group.id}
                                    type="button"
                                    disabled={busy}
                                    aria-pressed={pressed}
                                    onClick={() => toggleGroup(permission, group.id)}
                                    className={cn(
                                      "inline-flex min-h-8 items-center gap-1 rounded-full border px-2.5 py-1 text-xs font-medium transition-colors",
                                      "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                                      pressed
                                        ? "border-primary bg-primary/12 text-primary-hover"
                                        : "border-border bg-card text-muted-foreground hover:border-primary/40 hover:text-foreground",
                                    )}
                                  >
                                    {pressed && (
                                      <Check className="size-3 shrink-0" aria-hidden="true" />
                                    )}
                                    <span>{group.name}</span>
                                  </button>
                                );
                              })}
                            </div>
                          ) : (
                            <p className="text-xs text-muted-foreground">{t("noGroupsHint")}</p>
                          ))}
                      </div>
                    )}

                    {errorKey && (
                      <p id={errorId} className="text-xs text-destructive">
                        {t(errorKey)}
                      </p>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        );
      })}

      {onSubmit && (
        <div className="flex flex-wrap items-center justify-between gap-3 border-t pt-4">
          <div className="flex items-center gap-3">{footerStart}</div>
          <div className="flex flex-wrap items-center gap-3">
            <span className="text-xs text-muted-foreground" aria-live="polite">
              {t("selectedCount", { count: grants.length })}
            </span>
            <Button type="button" disabled={busy} onClick={save}>
              {busy ? t("saving") : submitLabel}
            </Button>
          </div>
        </div>
      )}
      {error && (
        <p role="alert" className="text-right text-xs text-destructive">
          {error}
        </p>
      )}
    </div>
  );
}
