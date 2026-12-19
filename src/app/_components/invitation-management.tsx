"use client";

import Link from "next/link";
import { useQuery } from "@tanstack/react-query";
import { CalendarHeart, Plus } from "lucide-react";
import { useRuntime } from "@/core/config/runtime";
import { useCurrentUser } from "@/features/auth";
import { InvitationMessaging, PrintedQrCardsPanel } from "@/features/invitations";
import { SavedInvitation, getInvitationDesign } from "@/features/template-studio";
import { receptionPath } from "@/features/weddings";
import { listReceptions, receptionKeys } from "@/shared/api/receptions";
import { useReceptionScope } from "@/shared/layout/reception-scope-context";
import { Button } from "@/shared/ui/button";

export function InvitationManagement({ weddingId }: { weddingId: string }) {
  const { api } = useRuntime();
  const { user } = useCurrentUser();
  const scope = useReceptionScope();
  const design = useQuery({
    queryKey: ["invitation-design", weddingId],
    queryFn: ({ signal }) => getInvitationDesign(api, weddingId, signal),
  });
  const receptions = useQuery({
    queryKey: receptionKeys.list(weddingId),
    queryFn: ({ signal }) => listReceptions(api, weddingId, signal),
    enabled: !scope,
  });
  const isPublished = design.data?.status === "PUBLISHED";
  const printedCardsPublished = scope
    ? Boolean(design.data && (design.data.effectivePublished ?? design.data.status === "PUBLISHED"))
    : Boolean(design.data && (design.data.effectivePublished ?? isPublished));
  const printedCardsDesignLoading = design.isPending;

  if (!scope) {
    const activeReceptions = (receptions.data ?? []).filter((r) => r.status === "ACTIVE");
    return (
      <div className="space-y-6">
        <SavedInvitation weddingId={weddingId} />
        <section className="rounded-2xl border bg-card p-5 sm:p-6">
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div className="space-y-1">
              <h2 className="font-display text-xl font-semibold">
                Áp dụng mẫu thiệp chung &amp; gửi thiệp theo từng buổi tiệc
              </h2>
              <p className="max-w-2xl text-sm text-muted-foreground">
                Mẫu thiệp chung ở trên là khung thiết kế mặc định cho các buổi tiệc trong không gian
                cưới. Để gửi Email/SMS, sao chép link thiệp hoặc in thiệp QR, hãy mở mục{" "}
                <strong>Thiệp mời &amp; Gửi thiệp</strong> của buổi tiệc tương ứng.
              </p>
            </div>
            {activeReceptions.length === 0 && (
              <Button asChild size="sm" className="rounded-xl gap-1.5">
                <Link href={`${receptionPath(weddingId)}?create=1`}>
                  <Plus className="size-4" aria-hidden="true" />
                  Tạo tiệc đầu tiên
                </Link>
              </Button>
            )}
          </div>
          {activeReceptions.length > 0 && (
            <div className="mt-4 flex flex-wrap gap-2">
              {activeReceptions.map((rec) => (
                <Button
                  key={rec.id}
                  asChild
                  variant="outline"
                  size="sm"
                  className="rounded-xl gap-2"
                >
                  <Link href={`${receptionPath(weddingId, rec.id)}/invitations`}>
                    <CalendarHeart className="size-4 text-primary" aria-hidden="true" />
                    {rec.name} · Thiệp mời &amp; Gửi thiệp
                  </Link>
                </Button>
              ))}
            </div>
          )}
        </section>
      </div>
    );
  }

  return (
    <>
      <SavedInvitation weddingId={weddingId} />
      <InvitationMessaging
        key={`${weddingId}:${scope.receptionId}:${user?.id ?? "session"}`}
        weddingId={weddingId}
        storageUserId={user?.id}
        isPublished={isPublished}
      />
      <PrintedQrCardsPanel
        weddingId={weddingId}
        isPublished={printedCardsPublished}
        isDesignLoading={printedCardsDesignLoading}
        checkReceptionDesign={undefined}
      />
    </>
  );
}
