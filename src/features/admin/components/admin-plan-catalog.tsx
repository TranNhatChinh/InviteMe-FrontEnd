"use client";

import { Fragment, useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import { Check, Minus, Pencil, RotateCcw, TriangleAlert } from "lucide-react";
import { useRuntime } from "@/core/config/runtime";
import { ApiError } from "@/core/api/api-error";
import { formatCurrency, formatNumber } from "@/i18n/format";
import { useLocale } from "@/i18n/language-context";
import { Button } from "@/shared/ui/button";
import { Input } from "@/shared/ui/input";
import { Modal } from "@/shared/ui/modal";
import { adminApi, type AdminPlan } from "../api/admin.api";
import {
  featureValue,
  PLAN_LIMIT_GROUPS,
  planDraft,
  planDraftErrors,
  planLimitChanges,
  planUpdate,
  quotaValue,
  type FeatureKey,
  type PlanDraft,
  type PlanLimitRow,
  type QuotaKey,
} from "../lib/plan-limits";

export function AdminPlanCatalog({ plans }: { plans: AdminPlan[] }) {
  const { t } = useTranslation("plans");
  const [editing, setEditing] = useState<AdminPlan | null>(null);
  const [saved, setSaved] = useState<string | null>(null);

  return (
    <section className="space-y-4">
      <div role="status" className="empty:hidden">
        {saved && (
          <p className="rounded-xl border border-emerald-600/25 bg-emerald-50 px-4 py-3 text-sm text-emerald-800">
            {t("admin.saved", { name: saved })}
          </p>
        )}
      </div>
      <div
        className="overflow-x-auto rounded-2xl border border-border bg-card"
        tabIndex={0}
        role="region"
        aria-label={t("admin.catalogLabel")}
      >
        <table className="w-full min-w-[720px] table-fixed text-left text-sm">
          <thead>
            <tr className="border-b border-border align-top">
              <th scope="col" className="sticky left-0 w-[30%] bg-card p-5">
                <span className="text-muted-foreground">{t("admin.limit")}</span>
              </th>
              {plans.map((plan) => (
                <th key={plan.code} scope="col" className="p-5 font-normal">
                  <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                    <span className="text-lg font-semibold text-foreground">{plan.name}</span>
                    <span
                      className={`rounded-full px-2 py-0.5 text-xs font-medium ${
                        plan.status === "ACTIVE"
                          ? "bg-emerald-50 text-emerald-800"
                          : "bg-muted text-muted-foreground"
                      }`}
                    >
                      {t(`admin.planStatus.${plan.status}`, { defaultValue: plan.status })}
                    </span>
                  </div>
                  <p className="mt-1 text-lg font-semibold tabular-nums text-primary-hover">
                    {plan.price === 0 ? t("admin.free") : formatCurrency(plan.price, "vi")}
                  </p>
                  <p className="mt-1 text-sm text-muted-foreground">
                    {t("admin.usedBy", { count: plan.activeWeddings })}
                  </p>
                  <Button
                    variant="outline"
                    className="mt-3 gap-2"
                    aria-label={t("admin.editTitle", { name: plan.name })}
                    onClick={() => {
                      setSaved(null);
                      setEditing(plan);
                    }}
                  >
                    <Pencil className="size-4" aria-hidden="true" />
                    {t("admin.edit")}
                  </Button>
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {PLAN_LIMIT_GROUPS.map((group) => (
              <Fragment key={group.id}>
                <tr className="bg-muted">
                  <th
                    scope="rowgroup"
                    className="sticky left-0 bg-muted px-5 py-2.5 font-semibold text-foreground"
                  >
                    {t(`admin.group.${group.id}`)}
                  </th>
                  <td colSpan={plans.length} />
                </tr>
                {group.rows.map((row) => (
                  <tr key={row.key} className="border-t border-border/60">
                    <th scope="row" className="sticky left-0 bg-card px-5 py-3 font-normal">
                      {t(`admin.limits.${row.key}.label`)}
                    </th>
                    {plans.map((plan) => (
                      <td key={plan.code} className="px-5 py-3 tabular-nums">
                        <LimitCell plan={plan} row={row} />
                      </td>
                    ))}
                  </tr>
                ))}
              </Fragment>
            ))}
          </tbody>
        </table>
      </div>

      {editing && (
        <PlanEditor
          key={editing.code}
          plan={editing}
          onClose={() => setEditing(null)}
          onSaved={(plan) => {
            setSaved(plan.name);
            setEditing(null);
          }}
        />
      )}
    </section>
  );
}

function LimitCell({ plan, row }: { plan: AdminPlan; row: PlanLimitRow }) {
  const { t } = useTranslation("plans");
  const { language } = useLocale();
  if (row.kind === "feature") {
    const on = featureValue(plan.limits, row.key);
    const Icon = on ? Check : Minus;
    return (
      <span
        className={`inline-flex items-center gap-1.5 ${on ? "text-foreground" : "text-muted-foreground"}`}
      >
        <Icon className={`size-4 ${on ? "text-emerald-700" : ""}`} aria-hidden="true" />
        {t(on ? "admin.on" : "admin.off")}
      </span>
    );
  }
  const value = quotaValue(plan.limits, row.key);
  if (value === null) return <span className="font-medium">{t("admin.unlimited")}</span>;
  if (value === 0) return <span className="text-muted-foreground">{t("admin.notIncluded")}</span>;
  return <span className="font-medium">{formatNumber(value, language)}</span>;
}

function PlanEditor({
  plan,
  onClose,
  onSaved,
}: {
  plan: AdminPlan;
  onClose: () => void;
  onSaved: (plan: AdminPlan) => void;
}) {
  const { api } = useRuntime();
  const { t } = useTranslation("plans");
  const queryClient = useQueryClient();
  const [draft, setDraft] = useState<PlanDraft>(() => planDraft(plan));
  const [showErrors, setShowErrors] = useState(false);
  const free = plan.code === "FREE";
  const errors = planDraftErrors(draft, plan.code);
  const valid = Object.keys(errors).length === 0;
  const body = valid ? planUpdate(plan, draft) : null;
  const changes = body ? planLimitChanges(plan.limits, body.limits) : [];
  const orderChange = !!body && (body.price !== plan.price || body.status !== plan.status);
  const dirty = JSON.stringify(draft) !== JSON.stringify(planDraft(plan));
  const tighter = changes.filter((change) => change.tighter);

  const save = useMutation({
    mutationFn: (input: NonNullable<typeof body>) => adminApi.updatePlan(api, plan.code, input),
    onSuccess: (result) => {
      void queryClient.invalidateQueries({ queryKey: ["admin-plans"] });
      void queryClient.invalidateQueries({ queryKey: ["public-plans"] });
      void queryClient.invalidateQueries({ queryKey: ["admin-plan-orders"] });
      void queryClient.invalidateQueries({ queryKey: ["wedding-plan"] });
      onSaved(result);
    },
  });
  const close = () => {
    if (save.isPending) return;
    if (!dirty || window.confirm(t("admin.discardConfirm"))) onClose();
  };
  const errorText = (key: keyof typeof errors) =>
    showErrors && errors[key] ? t(`admin.fieldError.${errors[key]}`) : null;

  return (
    <Modal
      open
      onClose={close}
      title={t("admin.editTitle", { name: plan.name })}
      description={t("admin.editDescription", { count: plan.activeWeddings })}
    >
      <form
        noValidate
        className="space-y-8"
        onSubmit={(event) => {
          event.preventDefault();
          if (!body) {
            setShowErrors(true);
            const form = event.currentTarget;
            requestAnimationFrame(() =>
              form.querySelector<HTMLElement>('[aria-invalid="true"]')?.focus(),
            );
            return;
          }
          save.mutate(body);
        }}
      >
        <fieldset disabled={save.isPending} className="space-y-4">
          <legend className="mb-3 font-semibold">{t("admin.group.sale")}</legend>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field id="plan-name" label={t("admin.displayName")} error={errorText("name")}>
              <Input
                id="plan-name"
                value={draft.name}
                maxLength={100}
                aria-invalid={!!errorText("name")}
                aria-describedby="plan-name-note"
                onChange={(event) => setDraft({ ...draft, name: event.target.value })}
              />
            </Field>
            <Field
              id="plan-price"
              label={t("admin.price")}
              error={errorText("price")}
              hint={
                free
                  ? t("admin.freeLocked")
                  : /^\d+$/.test(draft.price)
                    ? formatCurrency(Number(draft.price), "vi")
                    : undefined
              }
            >
              <Input
                id="plan-price"
                inputMode="numeric"
                value={draft.price}
                disabled={free}
                aria-invalid={!!errorText("price")}
                aria-describedby="plan-price-note"
                onChange={(event) => setDraft({ ...draft, price: event.target.value })}
              />
            </Field>
          </div>
          <Toggle
            id="plan-status"
            label={t("admin.onSale")}
            hint={free ? t("admin.freeLocked") : t("admin.onSaleHint")}
            checked={draft.status === "ACTIVE"}
            disabled={free}
            onChange={(on) => setDraft({ ...draft, status: on ? "ACTIVE" : "INACTIVE" })}
          />
        </fieldset>

        {PLAN_LIMIT_GROUPS.map((group) => (
          <fieldset key={group.id} disabled={save.isPending}>
            <legend className="mb-1 font-semibold">{t(`admin.group.${group.id}`)}</legend>
            <div className="divide-y divide-border/70">
              {group.rows.map((row) =>
                row.kind === "quota" ? (
                  <QuotaField
                    key={row.key}
                    name={row.key}
                    value={draft.quotas[row.key]}
                    error={errorText(row.key)}
                    onChange={(next) =>
                      setDraft({ ...draft, quotas: { ...draft.quotas, [row.key]: next } })
                    }
                  />
                ) : (
                  <FeatureField
                    key={row.key}
                    name={row.key}
                    checked={draft.features[row.key]}
                    onChange={(on) =>
                      setDraft({ ...draft, features: { ...draft.features, [row.key]: on } })
                    }
                  />
                ),
              )}
            </div>
          </fieldset>
        ))}

        <div className="sticky -bottom-5 -mx-5 -mb-5 space-y-3 border-t border-border bg-card px-5 py-4">
          {tighter.length > 0 && plan.activeWeddings > 0 && (
            <Warning>
              {t("admin.tighterWarning", {
                count: plan.activeWeddings,
                limits: tighter
                  .map((change) => t(`admin.limits.${change.key}.label`).toLocaleLowerCase())
                  .join(", "),
              })}
            </Warning>
          )}
          {orderChange && <Warning>{t("admin.ordersWarning")}</Warning>}
          {save.isError && (
            <p role="alert" className="text-sm text-destructive">
              {save.error instanceof ApiError && save.error.code === "forbidden"
                ? t("admin.saveForbidden")
                : t("admin.saveError")}
            </p>
          )}
          {showErrors && !valid && (
            <p role="alert" className="text-sm text-destructive">
              {t("admin.fixErrors")}
            </p>
          )}
          <div className="flex flex-wrap items-center justify-end gap-2">
            <Button
              type="button"
              variant="ghost"
              className="mr-auto gap-2"
              disabled={!dirty || save.isPending}
              onClick={() => {
                setDraft(planDraft(plan));
                setShowErrors(false);
              }}
            >
              <RotateCcw className="size-4" aria-hidden="true" />
              {t("admin.reset")}
            </Button>
            <Button type="button" variant="outline" disabled={save.isPending} onClick={close}>
              {t("admin.close")}
            </Button>
            <Button type="submit" disabled={!dirty || save.isPending}>
              {save.isPending ? t("admin.saving") : t("admin.save")}
            </Button>
          </div>
        </div>
      </form>
    </Modal>
  );
}

function Warning({ children }: { children: React.ReactNode }) {
  return (
    <p className="flex gap-2 text-sm text-amber-800">
      <TriangleAlert className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
      <span>{children}</span>
    </p>
  );
}

function Field({
  id,
  label,
  hint,
  error,
  children,
}: {
  id: string;
  label: string;
  hint?: string;
  error: string | null;
  children: React.ReactNode;
}) {
  return (
    <div>
      <label htmlFor={id} className="mb-1.5 block text-sm font-medium">
        {label}
      </label>
      {children}
      <p
        id={`${id}-note`}
        className={`mt-1 text-sm ${error ? "text-destructive" : "text-muted-foreground"}`}
      >
        {error ?? hint}
      </p>
    </div>
  );
}

function QuotaField({
  name,
  value,
  error,
  onChange,
}: {
  name: QuotaKey;
  value: { unlimited: boolean; value: string };
  error: string | null;
  onChange: (value: { unlimited: boolean; value: string }) => void;
}) {
  const { t } = useTranslation("plans");
  const id = `plan-${name}`;
  return (
    <div className="grid items-center gap-x-4 gap-y-2 py-3 sm:grid-cols-[minmax(0,1fr)_8rem_auto]">
      <div>
        <label htmlFor={id} className="text-sm font-medium">
          {t(`admin.limits.${name}.label`)}
        </label>
        <p
          id={`${id}-note`}
          className={`text-sm ${error ? "text-destructive" : "text-muted-foreground"}`}
        >
          {error ?? t(`admin.limits.${name}.hint`)}
        </p>
      </div>
      <Input
        id={id}
        inputMode="numeric"
        className="tabular-nums"
        value={value.unlimited ? "" : value.value}
        placeholder={value.unlimited ? "∞" : undefined}
        disabled={value.unlimited}
        aria-invalid={!!error}
        aria-describedby={`${id}-note`}
        onChange={(event) => onChange({ ...value, value: event.target.value })}
      />
      <label className="flex min-h-11 cursor-pointer items-center gap-2 text-sm">
        <input
          type="checkbox"
          className="size-4 accent-primary"
          checked={value.unlimited}
          aria-label={t("admin.unlimitedFor", { name: t(`admin.limits.${name}.label`) })}
          onChange={(event) => onChange({ ...value, unlimited: event.target.checked })}
        />
        {t("admin.unlimited")}
      </label>
    </div>
  );
}

function FeatureField({
  name,
  checked,
  onChange,
}: {
  name: FeatureKey;
  checked: boolean;
  onChange: (on: boolean) => void;
}) {
  const { t } = useTranslation("plans");
  return (
    <div className="py-3">
      <Toggle
        id={`plan-${name}`}
        label={t(`admin.limits.${name}.label`)}
        hint={t(`admin.limits.${name}.hint`)}
        checked={checked}
        onChange={onChange}
      />
    </div>
  );
}

function Toggle({
  id,
  label,
  hint,
  checked,
  disabled,
  onChange,
}: {
  id: string;
  label: string;
  hint: string;
  checked: boolean;
  disabled?: boolean;
  onChange: (on: boolean) => void;
}) {
  return (
    <div className="flex items-center justify-between gap-4">
      <div>
        <label htmlFor={id} className="text-sm font-medium">
          {label}
        </label>
        <p id={`${id}-note`} className="text-sm text-muted-foreground">
          {hint}
        </p>
      </div>
      <span className="relative inline-flex shrink-0">
        <input
          id={id}
          type="checkbox"
          role="switch"
          checked={checked}
          disabled={disabled}
          aria-describedby={`${id}-note`}
          onChange={(event) => onChange(event.target.checked)}
          className="peer h-7 w-12 cursor-pointer appearance-none rounded-full bg-foreground/25 transition-colors checked:bg-primary focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary disabled:cursor-not-allowed disabled:opacity-50"
        />
        <span
          aria-hidden="true"
          className="pointer-events-none absolute left-1 top-1 size-5 rounded-full bg-white transition-transform peer-checked:translate-x-5 motion-reduce:transition-none"
        />
      </span>
    </div>
  );
}
