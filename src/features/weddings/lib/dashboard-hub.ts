export type DashboardPrimaryStepId = "website" | "invitations" | "receptions";

export type DashboardQuickModuleId =
  | "receptions"
  | "guests"
  | "rsvp"
  | "seating"
  | "checkin"
  | "gifts"
  | "giftDesk"
  | "coHosts"
  | "settings";

export type DashboardPrimaryStep = {
  id: DashboardPrimaryStepId;
  href: string;
  highlightFirstReception?: boolean;
};

export type DashboardQuickModule = {
  id: DashboardQuickModuleId;
  href: string;
};

export type DashboardHubPlan = {
  hubHref: string;
  createReceptionHref: string;
  planHref: string;
  primarySteps: DashboardPrimaryStep[];
  quickModules: DashboardQuickModule[];
};

export function buildDashboardHubPlan({
  weddingId,
  isOwner,
  activeReceptionCount,
  receptionBasePath,
}: {
  weddingId: string;
  isOwner: boolean;
  activeReceptionCount: number;
  receptionBasePath?: string | null;
}): DashboardHubPlan {
  const encodedId = encodeURIComponent(weddingId);
  const weddingRoot = `/weddings/${encodedId}`;
  const receptionBase = receptionBasePath?.trim() ? receptionBasePath : weddingRoot;
  const hubHref = isOwner ? `${weddingRoot}/overview` : `${weddingRoot}/receptions`;
  const createReceptionHref = `${weddingRoot}/receptions?create=1`;
  const planHref = `${weddingRoot}/plan`;

  if (!isOwner) {
    return {
      hubHref,
      createReceptionHref,
      planHref,
      primarySteps: [],
      quickModules: [
        { id: "receptions", href: `${weddingRoot}/receptions` },
        { id: "guests", href: `${receptionBase}/guests` },
        { id: "checkin", href: `${receptionBase}/check-in` },
        { id: "giftDesk", href: `${receptionBase}/gift-desk` },
      ],
    };
  }

  return {
    hubHref,
    createReceptionHref,
    planHref,
    primarySteps: [
      { id: "website", href: `${weddingRoot}/website` },
      { id: "invitations", href: `${weddingRoot}/invitations` },
      {
        id: "receptions",
        href: activeReceptionCount > 0 ? `${weddingRoot}/receptions` : createReceptionHref,
        highlightFirstReception: activeReceptionCount === 0,
      },
    ],
    quickModules: [
      { id: "guests", href: `${receptionBase}/guests` },
      { id: "rsvp", href: `${receptionBase}/rsvp` },
      { id: "seating", href: `${receptionBase}/seating` },
      { id: "checkin", href: `${receptionBase}/check-in` },
      { id: "gifts", href: `${weddingRoot}/gifts` },
      { id: "coHosts", href: `${weddingRoot}/co-hosts` },
      { id: "settings", href: `${weddingRoot}/settings` },
    ],
  };
}
