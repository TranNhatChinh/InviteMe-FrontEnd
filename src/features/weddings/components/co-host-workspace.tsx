"use client";

import Link from "next/link";
import { useState } from "react";
import {
  ArrowRight,
  Armchair,
  CalendarDays,
  CalendarHeart,
  ExternalLink,
  ClipboardList,
  Flower2,
  Gift,
  HeartHandshake,
  Mail,
  MapPin,
  ScanLine,
  UsersRound,
  Wine,
  type LucideIcon,
} from "lucide-react";
import { useQuery } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import { useRuntime } from "@/core/config/runtime";
import { useLocale } from "@/i18n/language-context";
import { formatDate } from "@/i18n/format";
import type { WeddingAccess, WeddingPermission } from "@/core/auth/auth.types";
import { ErrorState } from "@/shared/feedback/error-state";
import { Button } from "@/shared/ui/button";
import { listReceptions, receptionKeys, type Reception } from "../api/reception.api";
import { receptionPath } from "../lib/reception-navigation";

const receptionIcons: Record<Reception["type"], LucideIcon> = {
  GROOM: HeartHandshake,
  BRIDE: Flower2,
  JOINT: Wine,
  UNCLASSIFIED: CalendarHeart,
};

function ReceptionDetails({
  reception,
  variant,
}: {
  reception: Reception;
  variant: "compact" | "full";
}) {
  const { t } = useTranslation("cohost");
  const { language } = useLocale();
  const hasStart = Boolean(reception.startsAt && Number.isFinite(Date.parse(reception.startsAt)));
  const venue = [reception.venueName, reception.venueAddress].filter(Boolean).join(" · ");
  const full = variant === "full";

  if (!full && !hasStart && !venue) return null;

  return (
    <div
      className={
        full
          ? "mt-5 grid gap-3 border-t border-[#eadbd6] pt-4 sm:grid-cols-2"
          : "mt-4 space-y-2 border-t border-[#f0e5e3] pt-4 text-sm"
      }
    >
      {(hasStart || full) && (
        <div className="flex min-w-0 items-start gap-2.5">
          <CalendarDays className="mt-0.5 size-4 shrink-0 text-[#985c6a]" aria-hidden="true" />
          <div className="min-w-0">
            {full && (
              <p className="text-[11px] font-semibold uppercase tracking-[0.12em] text-muted-foreground">
                {t("workspace.dateLabel")}
              </p>
            )}
            <p className="break-words text-sm leading-5 text-[#60494c]">
              {hasStart && reception.startsAt
                ? formatDate(reception.startsAt, language, {
                    dateStyle: full ? "long" : "medium",
                    timeStyle: "short",
                    timeZone: reception.timezone,
                  })
                : t("workspace.dateNotSet")}
            </p>
            {full && reception.endsAt && Number.isFinite(Date.parse(reception.endsAt)) && (
              <p className="mt-1 text-xs text-muted-foreground">
                {t("workspace.endsAt", {
                  time: formatDate(reception.endsAt, language, {
                    timeStyle: "short",
                    timeZone: reception.timezone,
                  }),
                })}
              </p>
            )}
          </div>
        </div>
      )}
      {(venue || full) && (
        <div className="flex min-w-0 items-start gap-2.5">
          <MapPin className="mt-0.5 size-4 shrink-0 text-[#985c6a]" aria-hidden="true" />
          <div className="min-w-0">
            {full && (
              <p className="text-[11px] font-semibold uppercase tracking-[0.12em] text-muted-foreground">
                {t("workspace.venueLabel")}
              </p>
            )}
            <p className="break-words text-sm leading-5 text-[#60494c]">
              {venue || t("workspace.venueNotSet")}
            </p>
          </div>
        </div>
      )}
    </div>
  );
}

export function CoHostWeddingWorkspace({
  weddingId,
  weddingName,
  weddingSlug,
  coverImageUrl,
}: {
  weddingId: string;
  weddingName: string;
  weddingSlug: string;
  coverImageUrl: string | null;
}) {
  const { api } = useRuntime();
  const { t } = useTranslation("cohost");
  const [failedCoverUrl, setFailedCoverUrl] = useState<string | null>(null);
  const receptions = useQuery({
    queryKey: receptionKeys.list(weddingId),
    queryFn: ({ signal }) => listReceptions(api, weddingId, signal),
  });
  const publicWebsitePath = `/wedding/${encodeURIComponent(weddingSlug)}`;

  return (
    <section className="mx-auto max-w-6xl space-y-6 pb-10 sm:space-y-8">
      <header className="grid overflow-hidden rounded-3xl border border-[#eadbd6] bg-gradient-to-br from-white via-[#fffafa] to-[#f9edf0] shadow-sm lg:grid-cols-[1.05fr_0.95fr]">
        <div className="flex min-w-0 flex-col justify-center p-5 sm:p-7">
          <div className="flex items-center gap-4">
            <span className="grid size-14 shrink-0 place-items-center rounded-2xl bg-white/85 text-[#985c6a] shadow-sm ring-1 ring-[#eadbd6] sm:size-16">
              <HeartHandshake className="size-7 sm:size-8" aria-hidden="true" />
            </span>
            <div className="min-w-0">
              <p className="text-xs font-semibold uppercase tracking-[0.16em] text-[#985c6a]">
                {t("workspace.eyebrow")}
              </p>
              <h1 className="mt-1 break-words font-display text-2xl leading-tight text-[#49383a] sm:text-3xl">
                {weddingName}
              </h1>
            </div>
          </div>
          <div className="mt-6 border-t border-[#eadbd6] pt-4">
            <p className="text-xs font-semibold uppercase tracking-[0.12em] text-muted-foreground">
              {t("workspace.websiteLabel")}
            </p>
            <p className="mt-1 break-all text-sm text-[#754953]">{publicWebsitePath}</p>
            <Button asChild variant="outline" className="mt-3 min-h-11 gap-2 rounded-xl">
              <Link href={publicWebsitePath} target="_blank" rel="noopener noreferrer">
                {t("workspace.openWebsite")}
                <ExternalLink className="size-4" aria-hidden="true" />
              </Link>
            </Button>
          </div>
        </div>
        <div className="relative min-h-56 overflow-hidden bg-[#f3ebe4] sm:min-h-72 lg:min-h-80">
          <div
            aria-hidden="true"
            className="absolute inset-0 bg-[radial-gradient(ellipse_at_50%_110%,rgba(195,151,132,0.24),transparent_62%)]"
          />
          {coverImageUrl && failedCoverUrl !== coverImageUrl ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={coverImageUrl}
              alt={t("workspace.coverAlt", { name: weddingName })}
              onError={() => setFailedCoverUrl(coverImageUrl)}
              className="absolute inset-0 size-full object-cover"
            />
          ) : (
            <div className="relative flex min-h-56 w-full flex-col items-center justify-center bg-white/35 px-6 text-center sm:min-h-72 lg:min-h-80">
              <span className="grid size-14 place-items-center rounded-full border border-[#d9cabe] bg-white/75 text-[#8b5960] shadow-sm">
                <Flower2 className="size-6" aria-hidden="true" />
              </span>
              <p className="mt-3 text-sm leading-5 text-muted-foreground">
                {coverImageUrl ? t("workspace.coverLoadFailed") : t("workspace.coverMissing")}
              </p>
            </div>
          )}
        </div>
      </header>

      {receptions.isPending ? (
        <div role="status" className="rounded-2xl border bg-card p-5 text-sm text-muted-foreground">
          {t("workspace.loadingReceptions")}
        </div>
      ) : receptions.isError ? (
        <ErrorState error={receptions.error} retry={() => void receptions.refetch()} />
      ) : (
        <CoHostReceptionList weddingId={weddingId} receptions={receptions.data} />
      )}
    </section>
  );
}

export function CoHostReceptionList({
  weddingId,
  receptions,
}: {
  weddingId: string;
  receptions: Reception[];
}) {
  const { t } = useTranslation("cohost");
  const activeReceptions = receptions.filter((reception) => reception.status === "ACTIVE");
  const receptionGridClass =
    activeReceptions.length === 1
      ? "mx-auto grid w-full max-w-2xl gap-4"
      : "grid gap-4 sm:grid-cols-2 xl:grid-cols-3";

  return (
    <section aria-labelledby="assigned-receptions-title" className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2
          id="assigned-receptions-title"
          className="font-display text-2xl text-[#49383a] sm:text-3xl"
        >
          {t("assignedReceptions")}
        </h2>
        <span className="inline-flex min-h-8 items-center rounded-full border border-[#eadbd6] bg-white px-3 text-sm font-medium text-[#754953]">
          {t(
            activeReceptions.length === 1
              ? "workspace.receptionCountSingle"
              : "workspace.receptionCount",
            { count: activeReceptions.length },
          )}
        </span>
      </div>

      {activeReceptions.length ? (
        <div className={receptionGridClass}>
          {activeReceptions.map((reception) => {
            const Icon = receptionIcons[reception.type];

            return (
              <article
                key={reception.id}
                className="group relative flex min-w-0 flex-col overflow-hidden rounded-3xl border border-[#eadbd6] bg-gradient-to-br from-white via-white to-[#fff7f8] p-5 shadow-sm transition duration-200 hover:-translate-y-0.5 hover:border-[#d7b8bd] hover:shadow-lg focus-within:border-[#d7b8bd] focus-within:shadow-lg motion-reduce:transform-none motion-reduce:transition-none sm:p-6"
              >
                <span
                  aria-hidden="true"
                  className="absolute inset-x-6 top-0 h-1 rounded-b-full bg-gradient-to-r from-[#d96c89] via-[#f0a0b1] to-[#f8dbe1]"
                />
                <div className="flex items-center gap-4">
                  <span className="grid size-14 shrink-0 place-items-center rounded-2xl bg-[#f9edf0] text-[#985c6a] ring-1 ring-inset ring-[#f0dfe2] transition group-hover:scale-105 motion-reduce:transform-none">
                    <Icon className="size-7" aria-hidden="true" />
                  </span>
                  <h3 className="min-w-0 font-display text-xl leading-snug text-[#49383a] sm:text-2xl">
                    {t(`receptionTypes.${reception.type}`)}
                  </h3>
                </div>
                <p className="mt-4 min-h-10 text-sm leading-5 text-muted-foreground">
                  {t("workspace.receptionCardDescription")}
                </p>
                <ReceptionDetails reception={reception} variant="compact" />
                <Button asChild className="mt-5 min-h-12 w-full justify-between rounded-xl px-4">
                  <Link href={receptionPath(weddingId, reception.id)}>
                    {t("workspace.openReception")}
                    <ArrowRight
                      className="transition-transform group-hover:translate-x-0.5 motion-reduce:transform-none"
                      aria-hidden="true"
                    />
                  </Link>
                </Button>
              </article>
            );
          })}
        </div>
      ) : (
        <div className="rounded-2xl border border-dashed border-[#dec8c6] bg-white/80 p-6">
          <p className="font-medium text-[#49383a]">{t("workspace.noAssignedReceptions")}</p>
          <p className="mt-1 text-sm leading-6 text-muted-foreground">
            {t("workspace.noAssignedReceptionsDescription")}
          </p>
        </div>
      )}
    </section>
  );
}

const workAreas: {
  id: string;
  permissions: WeddingPermission[];
  path: string;
  title: string;
  description: string;
  icon: LucideIcon;
}[] = [
  {
    id: "guests",
    permissions: ["GUEST_VIEW", "GUEST_EDIT"],
    path: "guests",
    title: "workspace.areas.guests",
    description: "workspace.areaDescriptions.guests",
    icon: UsersRound,
  },
  {
    id: "invitations",
    permissions: ["INVITATION_SEND"],
    path: "invitations",
    title: "workspace.areas.invitations",
    description: "workspace.areaDescriptions.invitations",
    icon: Mail,
  },
  {
    id: "rsvp",
    permissions: ["RSVP_VIEW"],
    path: "rsvp",
    title: "workspace.areas.rsvp",
    description: "workspace.areaDescriptions.rsvp",
    icon: ClipboardList,
  },
  {
    id: "seating",
    permissions: ["SEATING_VIEW", "SEATING_EDIT"],
    path: "seating",
    title: "workspace.areas.seating",
    description: "workspace.areaDescriptions.seating",
    icon: Armchair,
  },
  {
    id: "checkIn",
    permissions: ["CHECKIN_MANAGE", "WALK_IN_MANAGE"],
    path: "check-in",
    title: "workspace.areas.checkIn",
    description: "workspace.areaDescriptions.checkIn",
    icon: ScanLine,
  },
  {
    id: "giftDesk",
    permissions: ["GIFT_RECORD"],
    path: "gift-desk",
    title: "workspace.areas.giftDesk",
    description: "workspace.areaDescriptions.giftDesk",
    icon: Gift,
  },
];

export function CoHostReceptionWorkspace({
  weddingId,
  reception,
  access,
}: {
  weddingId: string;
  reception: Reception;
  access: WeddingAccess;
}) {
  const { t } = useTranslation("cohost");
  const ReceptionIcon = receptionIcons[reception.type];
  const areas = workAreas.flatMap((area) => {
    const granted = area.permissions.filter((permission) =>
      access.permissions.includes(permission),
    );
    if (!granted.length) return [];

    const groupScopes = granted.flatMap((permission) => {
      const scope = access.scopes?.find((item) => item.permission === permission);
      return scope && !scope.weddingWide && scope.groups.length
        ? [{ permission, groups: scope.groups.map((group) => group.name).join(", ") }]
        : [];
    });
    const description =
      area.id === "guests"
        ? granted.includes("GUEST_EDIT")
          ? "workspace.areaDescriptions.guestsEdit"
          : "workspace.areaDescriptions.guestsView"
        : area.id === "seating"
          ? granted.includes("SEATING_EDIT")
            ? "workspace.areaDescriptions.seatingEdit"
            : "workspace.areaDescriptions.seatingView"
          : area.id === "checkIn" &&
              !granted.includes("CHECKIN_MANAGE") &&
              granted.includes("WALK_IN_MANAGE")
            ? "workspace.areaDescriptions.walkIn"
            : area.description;
    return [{ ...area, description, groupScopes }];
  });
  const areaGridClass =
    areas.length === 1
      ? "mx-auto grid w-full max-w-2xl gap-4"
      : areas.length === 2
        ? "mx-auto grid w-full max-w-4xl gap-4 sm:grid-cols-2"
        : "grid gap-4 sm:grid-cols-2 xl:grid-cols-3";

  return (
    <section data-reception-screen className="mx-auto max-w-6xl space-y-5 pb-10 sm:space-y-7">
      <Link
        href={receptionPath(weddingId)}
        className="group inline-flex min-h-10 items-center gap-2 rounded-full border border-[#eadbd6] bg-white/80 px-4 text-sm font-medium text-[#754953] shadow-sm transition hover:border-[#d7b8bd] hover:bg-white hover:shadow focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
      >
        <ArrowRight
          className="size-4 rotate-180 transition-transform group-hover:-translate-x-0.5 motion-reduce:transform-none"
          aria-hidden="true"
        />
        {t("workspace.backToAssignedReceptions")}
      </Link>

      <header className="relative isolate overflow-hidden rounded-3xl border border-[#eadbd6] bg-gradient-to-br from-white via-[#fffafa] to-[#f9edf0] p-5 shadow-sm sm:p-7">
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -right-12 -top-20 size-64 rounded-full border border-[#edd8dc]/70"
        />
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -right-3 -top-11 size-44 rounded-full border border-[#edd8dc]/70"
        />
        <div className="relative flex items-center gap-4">
          <span className="grid size-14 shrink-0 place-items-center rounded-2xl bg-white/85 text-[#985c6a] shadow-sm ring-1 ring-[#eadbd6] sm:size-16">
            <ReceptionIcon className="size-7 sm:size-8" aria-hidden="true" />
          </span>
          <div className="min-w-0">
            <p className="text-xs font-semibold uppercase tracking-[0.16em] text-[#985c6a]">
              {t("workspace.receptionWorkspace")}
            </p>
            <h1 className="mt-1 break-words font-display text-2xl leading-tight text-[#49383a] sm:text-3xl">
              {t(`receptionTypes.${reception.type}`)}
            </h1>
            <p className="mt-1.5 text-sm leading-5 text-muted-foreground">
              {t("workspace.receptionWorkspaceDescription")}
            </p>
          </div>
        </div>
        <ReceptionDetails reception={reception} variant="full" />
      </header>

      <div className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className="font-display text-2xl text-[#49383a] sm:text-3xl">
            {t("workspace.availableWork")}
          </h2>
          <span className="inline-flex min-h-8 items-center rounded-full border border-[#eadbd6] bg-white px-3 text-sm font-medium text-[#754953]">
            {t(areas.length === 1 ? "workspace.areaCountSingle" : "workspace.areaCount", {
              count: areas.length,
            })}
          </span>
        </div>
        {areas.length ? (
          <div className={areaGridClass}>
            {areas.map((area) => {
              const Icon = area.icon;
              return (
                <article
                  key={area.id}
                  className="group relative flex h-full min-w-0 flex-col overflow-hidden rounded-3xl border border-[#eadbd6] bg-gradient-to-br from-white via-white to-[#fff7f8] p-5 shadow-sm transition duration-200 hover:-translate-y-0.5 hover:border-[#d7b8bd] hover:shadow-lg focus-within:border-[#d7b8bd] focus-within:shadow-lg motion-reduce:transform-none motion-reduce:transition-none sm:p-6"
                >
                  <span
                    aria-hidden="true"
                    className="absolute inset-x-6 top-0 h-1 rounded-b-full bg-gradient-to-r from-[#d96c89] via-[#f0a0b1] to-[#f8dbe1]"
                  />
                  <div className="flex items-center gap-4">
                    <span className="grid size-12 shrink-0 place-items-center rounded-2xl bg-[#f9edf0] text-[#985c6a] ring-1 ring-inset ring-[#f0dfe2] transition group-hover:scale-105 motion-reduce:transform-none">
                      <Icon className="size-6" aria-hidden="true" />
                    </span>
                    <h3 className="min-w-0 font-display text-lg leading-snug text-[#49383a] sm:text-xl">
                      {t(area.title)}
                    </h3>
                  </div>
                  <p className="mt-4 min-h-10 text-sm leading-5 text-muted-foreground">
                    {t(area.description)}
                  </p>
                  {area.groupScopes.map(({ permission, groups }) => (
                    <p
                      key={permission}
                      className="mt-3 rounded-xl bg-[#fbf3f4] px-3 py-2 text-xs leading-5 text-[#754953]"
                    >
                      {t("workspace.groupScope", {
                        groups,
                      })}
                    </p>
                  ))}
                  <Button
                    asChild
                    variant="outline"
                    className="mt-auto min-h-11 w-full justify-between rounded-xl border-[#f0dfe2] bg-white/80 px-4"
                  >
                    <Link href={`${receptionPath(weddingId, reception.id)}/${area.path}`}>
                      {t("workspace.openArea")}
                      <ArrowRight
                        className="transition-transform group-hover:translate-x-0.5 motion-reduce:transform-none"
                        aria-hidden="true"
                      />
                    </Link>
                  </Button>
                </article>
              );
            })}
          </div>
        ) : (
          <div className="rounded-3xl border border-dashed border-[#dec8c6] bg-white/80 p-6 shadow-sm">
            <p className="font-medium text-[#49383a]">{t("workspace.noReceptionPermissions")}</p>
            <p className="mt-1 text-sm leading-6 text-muted-foreground">
              {t("workspace.noReceptionPermissionsDescription")}
            </p>
          </div>
        )}
      </div>
    </section>
  );
}
