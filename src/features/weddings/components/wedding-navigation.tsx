"use client";

import Link from "next/link";
import { CalendarHeart, ExternalLink, HeartHandshake, PanelsTopLeft } from "lucide-react";
import { useEffect, useMemo } from "react";
import { useTranslation } from "react-i18next";
import { useQuery } from "@tanstack/react-query";
import { usePermission } from "@/shared/components/permission-guard";
import {
  useWorkspaceContext,
  type WorkspaceNavigationIcon,
} from "@/shared/layout/workspace-context";
import { cn } from "@/shared/lib/utils";
import { Button } from "@/shared/ui/button";
import type { WeddingPermission } from "@/core/auth/auth.types";
import { useRuntime } from "@/core/config/runtime";
import { env } from "@/core/config/env";
import { getWeddingSetup, getWeddingAccess } from "../api/wedding.api";
import { weddingKeys } from "../api/wedding.keys";
import { getWebsite } from "../api/website.api";
import { listReceptions, receptionKeys } from "../api/reception.api";
import { useLocale } from "@/i18n/language-context";
import { formatDate } from "@/i18n/format";
import { ReceptionSelector, receptionPath, useSelectedReception } from "./reception-selector";
import { receptionToolHref } from "../lib/reception-navigation";
// eslint-disable-next-line architecture/boundaries -- The sidebar mirrors full plan-based feature availability from the shared plan contract.
import { planEntitlementState, useWeddingPlan, type PlanEntitlement } from "@/features/plans";

type SharedSection = {
  slug: string;
  label: string;
  permission: WeddingPermission;
  group: "Không gian cưới" | "Quản lý";
  icon: WorkspaceNavigationIcon;
  ownerOnly?: boolean;
  planEntitlement?: PlanEntitlement;
};

type ReceptionNavSection = {
  key: "info" | "guests" | "invitations" | "rsvp" | "seating" | "checkin" | "add";
  label: string;
  icon: WorkspaceNavigationIcon;
  permissions: WeddingPermission[];
  ownerOnly?: boolean;
  planEntitlement?: PlanEntitlement;
};

const sharedSections: SharedSection[] = [
  {
    slug: "overview",
    label: "Tổng quan",
    permission: "WEDDING_VIEW",
    group: "Không gian cưới",
    icon: "overview",
  },
  {
    slug: "website",
    label: "Website cưới",
    permission: "WEDDING_EDIT",
    group: "Không gian cưới",
    icon: "website",
    ownerOnly: true,
  },
  {
    slug: "announcement",
    label: "Thông báo hỷ",
    permission: "WEDDING_VIEW",
    group: "Không gian cưới",
    icon: "announcement",
  },
  {
    slug: "invitations",
    label: "Mẫu thiệp",
    permission: "WEDDING_EDIT",
    group: "Không gian cưới",
    icon: "templates",
    ownerOnly: true,
  },
  {
    slug: "gifts",
    label: "Quà mừng & lời chúc",
    permission: "GIFT_VIEW",
    group: "Không gian cưới",
    icon: "gifts",
    planEntitlement: "giftQr",
  },
  {
    slug: "thank-you",
    label: "Thư cảm ơn",
    permission: "GUEST_VIEW",
    group: "Không gian cưới",
    icon: "thank-you",
    ownerOnly: true,
    planEntitlement: "aiThankYouRuns",
  },
  {
    slug: "co-hosts",
    label: "Thành viên & phân quyền",
    permission: "WEDDING_EDIT",
    group: "Quản lý",
    icon: "co-hosts",
    ownerOnly: true,
  },
  {
    slug: "plan",
    label: "Gói dịch vụ",
    permission: "WEDDING_VIEW",
    group: "Quản lý",
    icon: "plans",
    ownerOnly: true,
  },
  {
    slug: "audit-logs",
    label: "Nhật ký hoạt động",
    permission: "WEDDING_VIEW",
    group: "Quản lý",
    icon: "audit",
    ownerOnly: true,
  },
  {
    slug: "settings",
    label: "Cài đặt",
    permission: "WEDDING_EDIT",
    group: "Quản lý",
    icon: "settings",
    ownerOnly: true,
  },
];

const receptionSections: ReceptionNavSection[] = [
  {
    key: "info",
    label: "Thông tin tiệc",
    icon: "calendar",
    permissions: ["WEDDING_VIEW"],
  },
  {
    key: "guests",
    label: "Khách mời",
    icon: "users",
    permissions: ["GUEST_VIEW"],
  },
  {
    key: "rsvp",
    label: "Thiệp & RSVP",
    icon: "invitations",
    permissions: ["RSVP_VIEW", "INVITATION_SEND"],
  },
  {
    key: "seating",
    label: "Sơ đồ bàn",
    icon: "seating",
    permissions: ["SEATING_VIEW"],
  },
  {
    key: "checkin",
    label: "Đón khách",
    icon: "checkin",
    permissions: ["CHECKIN_MANAGE", "WALK_IN_MANAGE", "RSVP_VIEW", "GIFT_RECORD"],
  },
  {
    key: "add",
    label: "+ Thêm tiệc",
    icon: "calendar",
    permissions: ["WEDDING_EDIT"],
    ownerOnly: true,
  },
];

function statusPresentation(status: string, isWebsiteStatus: boolean, t: (key: string) => string) {
  switch (status) {
    case "DRAFT":
      return {
        label: isWebsiteStatus ? t("unpublished") : t("preparing"),
        className: "bg-warning/45 text-warning-foreground",
      };
    case "PUBLISHED":
      return { label: t("published"), className: "bg-success/45 text-success-foreground" };
    case "UNPUBLISHED":
      return { label: t("temporarilyHidden"), className: "bg-petal text-muted-foreground" };
    default:
      return { label: status, className: "bg-petal text-foreground" };
  }
}

function formatEventDate(value: string | null, timeZone: string, language: "vi" | "en") {
  if (!value) return null;
  return formatDate(value, language, { dateStyle: "medium", timeZone });
}

function haveSameSidebarGroups(
  left: {
    label: string;
    scopeKey?: string;
    items: { href: string; label: string; icon: string; locked?: boolean }[];
  }[],
  right: {
    label: string;
    scopeKey?: string;
    items: { href: string; label: string; icon: string; locked?: boolean }[];
  }[],
) {
  return (
    left.length === right.length &&
    left.every(
      (group, groupIndex) =>
        group.label === right[groupIndex]?.label &&
        group.scopeKey === right[groupIndex]?.scopeKey &&
        group.items.length === right[groupIndex]?.items.length &&
        group.items.every(
          (item, itemIndex) =>
            item.href === right[groupIndex]?.items[itemIndex]?.href &&
            item.label === right[groupIndex]?.items[itemIndex]?.label &&
            item.icon === right[groupIndex]?.items[itemIndex]?.icon &&
            item.locked === right[groupIndex]?.items[itemIndex]?.locked,
        ),
    )
  );
}

export function WeddingNavigation({ weddingId }: { weddingId: string }) {
  const { t } = useTranslation("navigation");
  const { language } = useLocale();
  const { api } = useRuntime();
  const { access, can, isOwner } = usePermission();
  const selectedReceptionId = useSelectedReception(weddingId);
  const plan = useWeddingPlan(weddingId, isOwner || can("CHECKIN_MANAGE"));
  const { setWedding, setWeddingNavigation } = useWorkspaceContext();
  const weddingPath = `/weddings/${encodeURIComponent(weddingId)}`;
  const wedding = useQuery({
    queryKey: weddingKeys.detail(weddingId),
    queryFn: ({ signal }) => getWeddingSetup(api, weddingId, signal),
  });
  const website = useQuery({
    queryKey: ["website", weddingId],
    queryFn: ({ signal }) => getWebsite(api, weddingId, signal),
    enabled: isOwner,
  });
  const receptionsQuery = useQuery({
    queryKey: receptionKeys.list(weddingId),
    queryFn: ({ signal }) => listReceptions(api, weddingId, signal),
    enabled: env.multiReception,
  });
  const receptionIds = access?.receptionIds;
  const viewableReceptions = useMemo(
    () =>
      (receptionsQuery.data ?? []).filter(
        (row) => row.status !== "DELETING" && (!receptionIds || receptionIds.includes(row.id)),
      ),
    [receptionIds, receptionsQuery.data],
  );
  const activeReceptionId = useMemo(() => {
    if (selectedReceptionId && viewableReceptions.some((r) => r.id === selectedReceptionId))
      return selectedReceptionId;
    return viewableReceptions[0]?.id ?? null;
  }, [selectedReceptionId, viewableReceptions]);

  const scopedReceptionAccess = useQuery({
    queryKey: ["weddings", "access", weddingId, "nav-reception", activeReceptionId ?? ""],
    queryFn: ({ signal }) => getWeddingAccess(api, weddingId, signal, activeReceptionId ?? ""),
    enabled: Boolean(access?.receptionIds && activeReceptionId),
  });

  const availableShared = useMemo(
    () =>
      sharedSections.filter(
        (section) => can(section.permission) && (!section.ownerOnly || isOwner),
      ),
    [can, isOwner],
  );

  const scopedPermissions = scopedReceptionAccess.data?.permissions;

  const sidebarGroups = useMemo(() => {
    const canReceptionPerm = (perm: WeddingPermission) => {
      if (isOwner) return true;
      if (!receptionIds) return can(perm);
      if (perm === "WEDDING_VIEW") return true;
      return Boolean(scopedPermissions?.includes(perm));
    };

    const lockedFlag = (entitlement?: PlanEntitlement) =>
      Boolean(
        entitlement &&
        !plan.isError &&
        plan.data &&
        planEntitlementState(plan.data, entitlement).locked,
      );

    const weddingGroup = {
      label: "Không gian cưới",
      items: availableShared
        .filter((s) => s.group === "Không gian cưới")
        .map((s) => ({
          href: `${weddingPath}/${s.slug}`,
          label: s.label,
          icon: s.icon,
          locked: lockedFlag(s.planEntitlement),
        })),
    };

    const receptionItems = activeReceptionId
      ? receptionSections
          .filter(
            (s) => (!s.ownerOnly || isOwner) && s.permissions.some((p) => canReceptionPerm(p)),
          )
          .map((s) => {
            if (s.key === "info") {
              return {
                href: receptionPath(weddingId, activeReceptionId),
                label: s.label,
                icon: s.icon,
              };
            }
            if (s.key === "add") {
              return {
                href: `${receptionPath(weddingId)}?create=1`,
                label: s.label,
                icon: s.icon,
              };
            }
            if (s.key === "rsvp") {
              const targetSection = canReceptionPerm("RSVP_VIEW") ? "rsvp" : "invitations";
              return {
                href: receptionToolHref(weddingId, targetSection, activeReceptionId),
                label: s.label,
                icon: s.icon,
              };
            }
            if (s.key === "checkin") {
              const hasCheckInOrRsvp = (
                ["CHECKIN_MANAGE", "WALK_IN_MANAGE", "RSVP_VIEW"] as WeddingPermission[]
              ).some((p) => canReceptionPerm(p));
              const targetSection = hasCheckInOrRsvp ? "check-in" : "gift-desk";
              return {
                href: receptionToolHref(weddingId, targetSection, activeReceptionId),
                label: s.label,
                icon: s.icon,
              };
            }
            return {
              href: receptionToolHref(weddingId, s.key, activeReceptionId),
              label: s.label,
              icon: s.icon,
              locked: lockedFlag(s.planEntitlement),
            };
          })
      : [];

    const receptionGroup = {
      label: "Tiệc cưới",
      scopeKey: `${isOwner ? "owner" : "cohost"}:${activeReceptionId ?? "none"}:${viewableReceptions.length}`,
      content: env.multiReception ? (
        <ReceptionSelector
          weddingId={weddingId}
          isOwner={isOwner}
          assignedReceptionIds={receptionIds ?? null}
        />
      ) : undefined,
      items: receptionItems,
    };

    const manageGroup = {
      label: "Quản lý",
      items: availableShared
        .filter((s) => s.group === "Quản lý")
        .map((s) => ({
          href: `${weddingPath}/${s.slug}`,
          label: s.label,
          icon: s.icon,
          locked: lockedFlag(s.planEntitlement),
        })),
    };

    return [weddingGroup, receptionGroup, manageGroup].filter(
      (g) => g.items.length > 0 || ("content" in g && Boolean(g.content)),
    );
  }, [
    activeReceptionId,
    availableShared,
    can,
    isOwner,
    plan.data,
    plan.isError,
    receptionIds,
    scopedPermissions,
    viewableReceptions.length,
    weddingId,
    weddingPath,
  ]);

  const status = wedding.data
    ? statusPresentation(website.data?.status ?? wedding.data.status, website.data !== undefined, t)
    : null;

  useEffect(() => {
    if (!wedding.data) {
      setWeddingNavigation((current) => (current?.weddingId === weddingId ? null : current));
      return;
    }
    setWeddingNavigation((current) => {
      if (
        current?.weddingId === weddingId &&
        haveSameSidebarGroups(current.groups, sidebarGroups)
      ) {
        return current;
      }
      return { weddingId, groups: sidebarGroups };
    });
  }, [setWeddingNavigation, sidebarGroups, wedding.data, weddingId]);

  useEffect(
    () => () => {
      setWeddingNavigation((current) => (current?.weddingId === weddingId ? null : current));
    },
    [setWeddingNavigation, weddingId],
  );

  useEffect(() => {
    if (wedding.data) {
      const landingSection =
        availableShared.find((section) => section.slug === "overview") ?? availableShared[0];
      const href = landingSection
        ? `${weddingPath}/${landingSection.slug}`
        : activeReceptionId
          ? receptionPath(weddingId, activeReceptionId)
          : undefined;
      setWedding((current) => {
        if (
          current?.id === wedding.data.id &&
          current.name === wedding.data.name &&
          current.status === wedding.data.status &&
          current.href === href
        ) {
          return current;
        }
        return {
          id: wedding.data.id,
          name: wedding.data.name,
          status: wedding.data.status,
          href,
        };
      });
      return;
    }
    setWedding((current) => (current?.id === weddingId ? null : current));
  }, [activeReceptionId, availableShared, setWedding, wedding.data, weddingId, weddingPath]);

  return (
    <section aria-label={t("weddingInformation")} className="mb-6">
      <header className="flex flex-col gap-4 border-b border-border/80 pb-4 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex min-w-0 items-start gap-3">
          <span className="mt-0.5 grid size-10 shrink-0 place-items-center rounded-xl bg-petal text-primary-hover">
            <HeartHandshake className="size-5" aria-hidden="true" />
          </span>
          <div className="min-w-0">
            <p className="text-xs font-semibold uppercase tracking-[0.14em] text-muted-foreground">
              {t("weddingSpace")}
            </p>
            <h1 className="mt-1 truncate font-display text-xl tracking-tight text-foreground sm:text-2xl">
              {wedding.data?.name ?? (wedding.isError ? t("weddingFallback") : t("loadingWedding"))}
            </h1>
            <div className="mt-2 flex flex-wrap items-center gap-2">
              {status && (
                <span
                  className={cn(
                    "inline-flex min-h-6 items-center rounded-full px-2.5 text-xs font-medium",
                    status.className,
                  )}
                >
                  {status.label}
                </span>
              )}
              {wedding.data?.eventDateTime && (
                <span className="inline-flex items-center gap-1.5 text-xs text-muted-foreground">
                  <CalendarHeart className="size-3.5" aria-hidden="true" />
                  {formatEventDate(wedding.data.eventDateTime, wedding.data.timeZoneId, language)}
                </span>
              )}
            </div>
          </div>
        </div>
        {isOwner && can("WEDDING_EDIT") && (
          <div className="flex w-full flex-col gap-2 sm:w-auto sm:flex-row">
            <Button
              asChild
              variant="outline"
              className="min-h-10 rounded-xl border-border/90 bg-card"
            >
              <Link href={`${weddingPath}/website`}>
                <PanelsTopLeft aria-hidden="true" />
                {t("editWeddingWebsite")}
              </Link>
            </Button>
            {website.data?.status === "PUBLISHED" && wedding.data?.slug && (
              <Button asChild className="min-h-10 rounded-xl">
                <Link
                  href={`/wedding/${encodeURIComponent(wedding.data.slug)}`}
                  target="_blank"
                  rel="noreferrer"
                >
                  <ExternalLink aria-hidden="true" />
                  {t("openWeddingWebsite")}
                </Link>
              </Button>
            )}
          </div>
        )}
      </header>
    </section>
  );
}
