"use client";

import { planErrorMessage } from "@/shared/lib/plan-error";
import { useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Mail, RefreshCw, ShieldCheck, UserPlus, Users } from "lucide-react";
import { z } from "zod";
import { useRuntime } from "@/core/config/runtime";
import { ApiError } from "@/core/api/api-error";
import { usePermission } from "@/shared/components/permission-guard";
import { PageHeader } from "@/shared/components/page-header";
import { ConfirmDialog } from "@/shared/feedback/confirm-dialog";
import { EmptyState } from "@/shared/feedback/empty-state";
import { ErrorState } from "@/shared/feedback/error-state";
import { LoadingState } from "@/shared/feedback/loading-state";
import { Button } from "@/shared/ui/button";
import { Chip } from "@/shared/ui/chip";
import { Input } from "@/shared/ui/input";
import { FormField } from "@/shared/forms/form-field";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import {
  coHostKeys,
  createCoHostInvitation,
  isWeddingWideOnly,
  listCoHostInvitations,
  listCoHosts,
  listPlanningGroups,
  revokeCoHost,
  revokeCoHostInvitation,
  updateCoHostScopes,
  type CoHost,
  type PermissionScope,
} from "../api/co-host.api";
import { ReceptionScopeEditor, type ReceptionOption } from "./reception-scope-editor";
// eslint-disable-next-line architecture/boundaries -- Use the wedding reception catalog for co-host grants.
import { listReceptions } from "@/features/weddings";
import { env } from "@/core/config/env";
import { PERMISSION_LABELS } from "../utils/scopes";
import { useLocale } from "@/i18n/language-context";
import { formatDate, formatNumber } from "@/i18n/format";
// eslint-disable-next-line architecture/boundaries -- Wedding plan entitlements are shared by all wedding workspace features.
import { FeatureLimitNotice, planEntitlementState, useWeddingPlan } from "@/features/plans";

type InviteInput = { email: string };

function friendlyError(
  error: unknown,
  action: string,
  t: (key: string, options?: Record<string, unknown>) => string,
) {
  if (!(error instanceof ApiError)) return t("errors.actionFailed", { action });
  if (error.code === "network") return t("errors.network");
  if (error.backendCode === "PLAN_LIMIT_REACHED") return t("errors.planLimit");
  if (error.backendCode === "OWNER_ONLY") return t("errors.ownerOnly");
  if (error.status === 403) return t("errors.forbidden");
  if (error.status === 409) return t("errors.conflict");
  if (error.status === 422 || error.status === 400) return t("errors.invalidScopes");
  if (error.status === 404) return t("errors.notFound");
  return t("errors.actionFailedLater", { action });
}

function scopeDescription(
  grant: PermissionScope,
  names: Map<string, string>,
  t: (key: string) => string,
) {
  if (isWeddingWideOnly(grant.permission) && !grant.weddingWide) {
    return t("legacyScope");
  }
  return grant.weddingWide
    ? t(grant.receptionId ? "wholeReception" : "wholeWedding")
    : grant.groupIds.map((id) => names.get(id) ?? t("deletedGroup")).join(", ");
}

export function CoHostManagement({ weddingId }: { weddingId: string }) {
  const { t } = useTranslation("cohost");
  const { t: tPlans } = useTranslation("plans");
  const { language } = useLocale();
  const { api } = useRuntime();
  const { isOwner, access } = usePermission();
  const plan = useWeddingPlan(weddingId, isOwner);
  const queryClient = useQueryClient();
  const [editing, setEditing] = useState<string | null>(null);
  const [inviteFormVersion, setInviteFormVersion] = useState(0);
  const [notice, setNotice] = useState("");
  const [actionError, setActionError] = useState("");
  const inviteSchema = useMemo(
    () =>
      z.object({
        email: z
          .string()
          .trim()
          .pipe(z.email(t("validation.emailInvalid")).max(256, t("validation.emailMax"))),
      }),
    [t],
  );
  const form = useForm<InviteInput>({
    resolver: zodResolver(inviteSchema),
    defaultValues: { email: "" },
  });

  const members = useQuery({
    queryKey: coHostKeys.members(weddingId),
    queryFn: ({ signal }) => listCoHosts(api, weddingId, signal),
    enabled: isOwner,
  });
  const invitations = useQuery({
    queryKey: coHostKeys.invitations(weddingId),
    queryFn: ({ signal }) => listCoHostInvitations(api, weddingId, signal),
    enabled: isOwner,
  });
  const groups = useQuery({
    queryKey: coHostKeys.groups(weddingId),
    queryFn: ({ signal }) => listPlanningGroups(api, weddingId, signal),
    enabled: isOwner,
  });

  const receptionsQuery = useQuery({
    queryKey: ["weddings", weddingId, "cohost-receptions"],
    queryFn: ({ signal }) => listReceptions(api, weddingId, signal),
    enabled: isOwner && env.multiReception,
  });

  async function refresh() {
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: coHostKeys.members(weddingId) }),
      queryClient.invalidateQueries({ queryKey: coHostKeys.invitations(weddingId) }),
      queryClient.invalidateQueries({ queryKey: ["wedding-plan", weddingId] }),
    ]);
  }

  const invite = useMutation({
    mutationFn: ({
      email,
      grants,
    }: {
      email: string;
      grants: PermissionScope[];
      resend?: boolean;
    }) => createCoHostInvitation(api, weddingId, email, grants),
    onSuccess: async (result, request) => {
      if (!request.resend) {
        form.reset();
        setInviteFormVersion((version) => version + 1);
      }
      setNotice(
        result.status === "SENT"
          ? t("inviteSent", { email: result.email })
          : t("inviteQueuedButEmailFailed", { email: result.email }),
      );
      setActionError("");
      await refresh();
    },
    onError: async (error, request) => {
      setNotice("");
      setActionError(
        planErrorMessage(error, language) ??
          friendlyError(
            error,
            t(request.resend ? "actions.resendInvite" : "actions.sendInvite"),
            t,
          ),
      );
      if (error instanceof ApiError && error.backendCode === "PLAN_LIMIT_REACHED")
        await queryClient.invalidateQueries({ queryKey: ["wedding-plan", weddingId] });
    },
  });
  const revokeInvitation = useMutation({
    mutationFn: (id: string) => revokeCoHostInvitation(api, weddingId, id),
    onSuccess: refresh,
    onError: (error) => setActionError(friendlyError(error, t("actions.revokeInvite"), t)),
  });
  const saveScopes = useMutation({
    mutationFn: ({ userId, grants }: { userId: string; grants: PermissionScope[] }) =>
      updateCoHostScopes(api, weddingId, userId, grants),
    onSuccess: async () => {
      setEditing(null);
      setNotice(t("scopesUpdated"));
      setActionError("");
      await queryClient.invalidateQueries({ queryKey: coHostKeys.members(weddingId) });
    },
    onError: (error) => setActionError(friendlyError(error, t("actions.updatePermissions"), t)),
  });
  const revokeMember = useMutation({
    mutationFn: (userId: string) => revokeCoHost(api, weddingId, userId),
    onSuccess: async () => {
      setEditing(null);
      setNotice(t("accessRevoked"));
      setActionError("");
      await refresh();
    },
    onError: (error) => setActionError(friendlyError(error, t("actions.revokeCoHost"), t)),
  });

  if (!isOwner)
    return <EmptyState title={t("ownerOnlyTitle")} description={t("ownerOnlyDescription")} />;
  if (members.isPending || invitations.isPending || groups.isPending)
    return <LoadingState label={t("loadingMembers")} />;
  if (members.isError)
    return <ErrorState error={members.error} retry={() => void members.refetch()} />;
  if (invitations.isError)
    return <ErrorState error={invitations.error} retry={() => void invitations.refetch()} />;
  if (groups.isError)
    return <ErrorState error={groups.error} retry={() => void groups.refetch()} />;

  const receptionOptions = (receptionsQuery.data ?? [])
    .filter((row) => row.status === "ACTIVE")
    .map((row) => ({ id: row.id, label: row.name }));
  const receptionNames = new Map(receptionOptions.map((row) => [row.id, row.label]));
  const receptionBackendMismatch = receptionOptions.length > 0 && !access?.supportsReceptionGrants;
  const receptionCatalogReady =
    !env.multiReception || (receptionsQuery.isSuccess && !receptionBackendMismatch);
  const groupNames = new Map(groups.data.map((group) => [group.id, group.name]));
  const activeMembers = members.data.filter((member) => member.status === "ACTIVE");
  const openInvitations = invitations.data.filter((invitation) =>
    ["PENDING", "SENT"].includes(invitation.status),
  );
  const planUnavailable = plan.isError || (!plan.isPending && !plan.data);
  const coHostGate =
    !planUnavailable && plan.data ? planEntitlementState(plan.data, "coHosts") : null;
  const invitationAvailable = Boolean(
    !planUnavailable && !plan.isPending && plan.data && coHostGate && !coHostGate.locked,
  );
  const quotaLimit = !planUnavailable ? plan.data?.limits.coHosts : undefined;
  const quotaLimitLabel =
    plan.data?.legacy || quotaLimit === null
      ? t("unlimited")
      : quotaLimit === undefined
        ? "—"
        : formatNumber(quotaLimit, language);
  const packageStatusText = planUnavailable
    ? t("planUnknown")
    : plan.isPending
      ? t("planChecking")
      : plan.data
        ? t("quotaSummary", {
            used: formatNumber(plan.data.usage.coHosts, language),
            limit: quotaLimitLabel,
            plan: plan.data.legacy ? tPlans("manager.legacy") : plan.data.planName,
          })
        : t("planUnknown");

  function scrollToInviteForm() {
    document
      .getElementById("co-host-invitation")
      ?.scrollIntoView({ behavior: "smooth", block: "center" });
  }

  return (
    <div className="space-y-6">
      <PageHeader title={t("title")} description={t("description")} />
      <section aria-describedby="co-host-package-status" className="grid gap-3 sm:grid-cols-3">
        <div className="rounded-2xl border border-border/80 bg-card px-4 py-3.5 shadow-xs">
          <p className="text-xs font-medium text-muted-foreground">{t("ui.statMembers")}</p>
          <p className="mt-1 text-2xl font-semibold tabular-nums text-foreground">
            {formatNumber(activeMembers.length, language)}
          </p>
        </div>
        <div className="rounded-2xl border border-border/80 bg-card px-4 py-3.5 shadow-xs">
          <p className="text-xs font-medium text-muted-foreground">{t("ui.statInvites")}</p>
          <p className="mt-1 text-2xl font-semibold tabular-nums text-foreground">
            {formatNumber(openInvitations.length, language)}
          </p>
        </div>
        <div className="rounded-2xl border border-border/80 bg-card px-4 py-3.5 shadow-xs">
          <p className="text-xs font-medium text-muted-foreground">
            {plan.data && !planUnavailable
              ? t("ui.statQuota", {
                  plan: plan.data.legacy ? tPlans("manager.legacy") : plan.data.planName,
                })
              : t("activeMembers")}
          </p>
          <div className="mt-1 flex items-baseline justify-between gap-2">
            <p className="text-2xl font-semibold tabular-nums text-primary-hover">
              {plan.data && !planUnavailable
                ? `${formatNumber(plan.data.usage.coHosts, language)} / ${quotaLimitLabel}`
                : "—"}
            </p>
          </div>
          <p id="co-host-package-status" className="sr-only">
            {packageStatusText}
          </p>
        </div>
      </section>
      {notice && (
        <p role="status" className="rounded-lg bg-success/10 px-4 py-3 text-sm text-foreground">
          {notice}
        </p>
      )}
      {actionError && (
        <p role="alert" className="rounded-lg bg-destructive/5 px-4 py-3 text-sm text-destructive">
          {actionError}
        </p>
      )}
      {receptionBackendMismatch && (
        <p role="status" className="text-sm text-muted-foreground">
          {t("receptionBackendMismatch")}
        </p>
      )}
      {coHostGate?.locked && (
        <FeatureLimitNotice
          title={t(
            coHostGate.reason === "limit-reached" ? "gate.limitTitle" : "gate.unsupportedTitle",
          )}
          description={t(
            coHostGate.reason === "limit-reached"
              ? "gate.limitDescription"
              : "gate.unsupportedDescription",
          )}
          usage={coHostGate.reason === "limit-reached" ? packageStatusText : undefined}
          variant="compact"
          upgradeHref={`/weddings/${encodeURIComponent(weddingId)}/plan`}
          upgradeLabel={tPlans("gate.viewPlans")}
        />
      )}
      {planUnavailable && (
        <div className="flex flex-col gap-3 rounded-xl border border-border/80 bg-muted/25 p-4 sm:flex-row sm:items-center sm:justify-between">
          <p role="status" className="text-sm text-muted-foreground">
            {t("errors.planUnavailable")}
          </p>
          <Button type="button" variant="outline" size="sm" onClick={() => void plan.refetch()}>
            <RefreshCw aria-hidden="true" /> {t("refresh")}
          </Button>
        </div>
      )}
      {plan.isPending && (
        <p role="status" className="text-sm text-muted-foreground">
          {t("planChecking")}
        </p>
      )}

      <div
        className={`grid gap-6 ${invitationAvailable ? "xl:grid-cols-[minmax(0,1fr)_minmax(0,32rem)] xl:items-start" : "grid-cols-1"}`}
      >
        <div className="space-y-8">
          <section aria-labelledby="co-host-members" className="space-y-3">
            <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
              <h2 id="co-host-members" className="text-lg font-semibold">
                {t("activeMembers")}{" "}
                <span className="font-normal text-muted-foreground">
                  {formatNumber(activeMembers.length, language)}
                </span>
              </h2>
              <Button
                type="button"
                className={`min-h-10 w-full rounded-xl sm:w-auto ${invitationAvailable ? "xl:hidden" : ""}`}
                disabled={!invitationAvailable}
                aria-describedby="co-host-package-status"
                onClick={scrollToInviteForm}
              >
                <UserPlus aria-hidden="true" /> {t("inviteButton")}
              </Button>
            </div>
            {activeMembers.length === 0 ? (
              <div className="flex items-center gap-3 rounded-2xl border border-dashed border-border bg-muted/15 px-4 py-6 text-sm text-muted-foreground">
                <span className="grid size-10 shrink-0 place-items-center rounded-full bg-primary/10 text-primary-hover">
                  <Users className="size-4" aria-hidden="true" />
                </span>
                <p>{t("noCoHostsDescription")}</p>
              </div>
            ) : (
              <ul className="space-y-3">
                {activeMembers.map((member) => (
                  <CoHostRow
                    key={member.userId}
                    member={member}
                    groups={groups.data}
                    receptions={receptionOptions}
                    receptionCatalogReady={receptionCatalogReady}
                    editing={editing === member.userId}
                    busy={saveScopes.isPending || revokeMember.isPending}
                    onEdit={() => setEditing(editing === member.userId ? null : member.userId)}
                    onSave={(grants) => saveScopes.mutate({ userId: member.userId, grants })}
                    onRevoke={() => revokeMember.mutate(member.userId)}
                  />
                ))}
              </ul>
            )}
          </section>

          <section aria-labelledby="co-host-invites" className="space-y-3">
            <div className="flex items-center justify-between gap-3">
              <h2 id="co-host-invites" className="text-lg font-semibold">
                {t("pendingInvites")}{" "}
                <span className="font-normal text-muted-foreground">
                  {formatNumber(openInvitations.length, language)}
                </span>
              </h2>
              <Button
                variant="ghost"
                size="sm"
                disabled={invitations.isFetching}
                onClick={() => void refresh()}
              >
                <RefreshCw aria-hidden="true" /> {t("refresh")}
              </Button>
            </div>
            {!openInvitations.length ? (
              <div className="flex items-center gap-3 rounded-2xl border border-dashed border-border bg-muted/15 px-4 py-6 text-sm text-muted-foreground">
                <span className="grid size-10 shrink-0 place-items-center rounded-full bg-muted text-muted-foreground">
                  <Mail className="size-4" aria-hidden="true" />
                </span>
                <p>{t("noPendingInvitesDescription")}</p>
              </div>
            ) : (
              <ul className="space-y-3">
                {openInvitations.map((invitation) => (
                  <li
                    key={invitation.id}
                    className="flex flex-col gap-3 rounded-xl border border-foreground/10 bg-card px-4 py-4 sm:flex-row sm:items-start sm:justify-between"
                  >
                    <div className="min-w-0 space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="truncate font-medium">{invitation.email}</span>
                        <Chip tone={invitation.status === "SENT" ? "success" : "neutral"}>
                          {invitation.status === "SENT" ? t("emailSent") : t("emailPending")}
                        </Chip>
                      </div>
                      <p className="text-sm text-muted-foreground">
                        {t("expiresAt")}{" "}
                        {formatDate(invitation.expiresAt, language, {
                          day: "2-digit",
                          month: "2-digit",
                          hour: "2-digit",
                          minute: "2-digit",
                        })}
                      </p>
                      <GrantSummary
                        grants={invitation.grants}
                        groupNames={groupNames}
                        receptionNames={receptionNames}
                      />
                    </div>
                    <div className="flex flex-wrap gap-2">
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        disabled={
                          invite.isPending ||
                          revokeInvitation.isPending ||
                          !invitation.grants.length
                        }
                        onClick={() =>
                          invite.mutate({
                            email: invitation.email,
                            grants: invitation.grants,
                            resend: true,
                          })
                        }
                      >
                        {invite.isPending &&
                        invite.variables?.resend &&
                        invite.variables.email === invitation.email
                          ? t("sendingInvite")
                          : t("resendInvite")}
                      </Button>
                      <ConfirmDialog
                        trigger={
                          <Button
                            type="button"
                            variant="ghost"
                            size="sm"
                            className="shrink-0 self-start"
                            disabled={invite.isPending || revokeInvitation.isPending}
                          >
                            {t("revokeInvite")}
                          </Button>
                        }
                        title={t("revokeInviteConfirmTitle")}
                        description={t("revokeInviteConfirmDescription", {
                          email: invitation.email,
                        })}
                        cancelLabel={t("keepInvite")}
                        confirmLabel={revokeInvitation.isPending ? t("revoking") : t("revoke")}
                        onConfirm={() => revokeInvitation.mutate(invitation.id)}
                      />
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </div>

        {invitationAvailable && (
          <section
            aria-labelledby="co-host-invite-form"
            id="co-host-invitation"
            className="overflow-hidden rounded-2xl border border-border/80 bg-card shadow-sm"
          >
            <div className="border-b border-border/70 bg-gradient-to-b from-primary/[0.06] to-transparent px-5 py-4 sm:px-6">
              <div className="flex items-center gap-2">
                <span className="grid size-8 shrink-0 place-items-center rounded-xl bg-primary/15 text-primary-hover">
                  <UserPlus className="size-4" aria-hidden="true" />
                </span>
                <div>
                  <h2 id="co-host-invite-form" className="text-base font-semibold text-foreground">
                    {t("sendInvite")}
                  </h2>
                  <p className="text-xs text-muted-foreground">{t("inviteDescription")}</p>
                </div>
              </div>
            </div>
            <div className="space-y-5 p-5 sm:p-6">
              <FormField control={form.control} name="email" label={t("ui.stepEmail")}>
                {(field) => (
                  <Input
                    {...field}
                    value={String(field.value ?? "")}
                    type="email"
                    autoComplete="email"
                    placeholder="linh.nguyen@gmail.com"
                  />
                )}
              </FormField>
              {receptionsQuery.isError && env.multiReception && (
                <ErrorState
                  error={receptionsQuery.error}
                  retry={() => void receptionsQuery.refetch()}
                />
              )}
              {receptionCatalogReady && (
                <ReceptionScopeEditor
                  key={inviteFormVersion}
                  groups={groups.data}
                  receptions={receptionOptions}
                  stepped
                  submitLabel={t("sendInvite")}
                  busy={invite.isPending || revokeInvitation.isPending}
                  onSubmit={(grants) =>
                    void form.handleSubmit((values) =>
                      invite.mutate({ email: values.email, grants }),
                    )()
                  }
                />
              )}
              {invite.isPending && !invite.variables?.resend && (
                <p role="status" className="text-sm text-muted-foreground">
                  {t("sendingInvite")}
                </p>
              )}
            </div>
          </section>
        )}
      </div>
    </div>
  );
}

// A stable pale tint per person, so the same co-host is recognised across lists.
function personHue(id: string) {
  let hash = 0;
  for (const char of id) hash = (hash * 31 + char.charCodeAt(0)) % 360;
  return hash;
}

function initials(name: string) {
  const words = name.trim().split(/\s+/).filter(Boolean);
  const last = words.at(-1) ?? "?";
  return last.charAt(0).toLocaleUpperCase("vi");
}

function CoHostRow({
  member,
  groups,
  receptions,
  receptionCatalogReady,
  editing,
  busy,
  onEdit,
  onSave,
  onRevoke,
}: {
  member: CoHost;
  receptions: ReceptionOption[];
  receptionCatalogReady: boolean;
  groups: { id: string; name: string }[];
  editing: boolean;
  busy: boolean;
  onEdit: () => void;
  onSave: (grants: PermissionScope[]) => void;
  onRevoke: () => void;
}) {
  const { t } = useTranslation("cohost");
  const groupNames = new Map(groups.map((group) => [group.id, group.name]));
  const grants =
    member.scopes ??
    member.permissions.flatMap((permission) => {
      if (!Object.hasOwn(PERMISSION_LABELS, permission)) return [];
      return [
        {
          permission: permission as keyof typeof PERMISSION_LABELS,
          weddingWide: true,
          groupIds: [],
        },
      ];
    });
  return (
    <li className="space-y-4 rounded-xl border border-foreground/10 bg-card px-4 py-4">
      <div className="flex items-start gap-3">
        <span
          aria-hidden="true"
          className="flex size-10 shrink-0 items-center justify-center rounded-full text-sm font-semibold text-foreground"
          style={{ backgroundColor: `hsl(${personHue(member.userId)} 70% 92%)` }}
        >
          {initials(member.fullName)}
        </span>
        <div className="min-w-0 flex-1 space-y-1">
          <p className="truncate font-medium">{member.fullName}</p>
          <p className="truncate text-sm text-muted-foreground">{member.email}</p>
          {!editing && (
            <GrantSummary
              grants={grants}
              groupNames={groupNames}
              receptionNames={new Map(receptions.map((row) => [row.id, row.label]))}
            />
          )}
        </div>
        <Button
          type="button"
          variant="outline"
          size="sm"
          className="shrink-0"
          disabled={!receptionCatalogReady}
          aria-expanded={editing}
          onClick={onEdit}
        >
          {editing ? t("closeEditor") : t("editScope")}
        </Button>
      </div>
      {editing && (
        <div className="sm:pl-[3.25rem]">
          <ReceptionScopeEditor
            groups={groups}
            receptions={receptions}
            initialGrants={grants}
            submitLabel={t("saveScope")}
            busy={busy}
            onSubmit={onSave}
            footerStart={
              <ConfirmDialog
                trigger={
                  <Button type="button" variant="ghost" size="sm" className="text-destructive">
                    {t("revokeAccess")}
                  </Button>
                }
                title={t("revokeAccessConfirmTitle")}
                description={t("revokeAccessConfirmDescription", { name: member.fullName })}
                cancelLabel={t("cancel")}
                confirmLabel={t("revokeAccess")}
                onConfirm={onRevoke}
              />
            }
          />
        </div>
      )}
    </li>
  );
}

/** What a co-host can do, grouped cleanly by reception with scannable permission pills. */
function GrantSummary({
  grants,
  groupNames,
  receptionNames,
}: {
  grants: PermissionScope[];
  groupNames: Map<string, string>;
  receptionNames: Map<string, string>;
}) {
  const { t } = useTranslation("cohost");
  if (!grants.length) return <p className="text-xs text-muted-foreground">{t("noPermissions")}</p>;
  const receptionIds = [...new Set(grants.map((grant) => grant.receptionId ?? null))];
  return (
    <ul className="mt-2.5 space-y-2.5">
      {receptionIds.map((receptionId) => {
        const receptionGrants = grants.filter(
          (grant) => (grant.receptionId ?? null) === receptionId,
        );
        return (
          <li
            key={receptionId ?? "wedding"}
            className="rounded-xl border border-border/60 bg-muted/20 p-2.5"
          >
            <p className="mb-1.5 inline-flex items-center gap-1.5 text-xs font-semibold text-foreground">
              <ShieldCheck className="size-3.5 text-primary-hover" aria-hidden="true" />
              {receptionId
                ? (receptionNames.get(receptionId) ?? t("unavailableReception"))
                : t("wholeWedding")}
            </p>
            <div className="flex flex-wrap gap-1.5">
              {receptionGrants.map((grant) => {
                const isRestricted = !grant.weddingWide && !isWeddingWideOnly(grant.permission);
                const detail = scopeDescription(grant, groupNames, t);
                return (
                  <span
                    key={`${receptionId ?? "wedding"}-${grant.permission}`}
                    title={`${t(`permissions.${grant.permission}`)} (${detail})`}
                    className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-[11px] font-medium ${isRestricted ? "border-primary/30 bg-primary/10 text-primary-hover" : "border-border/70 bg-background text-foreground/85"}`}
                  >
                    <span>{t(`permissions.${grant.permission}`)}</span>
                    {isRestricted && <span className="opacity-80">· {detail}</span>}
                  </span>
                );
              })}
            </div>
          </li>
        );
      })}
    </ul>
  );
}
