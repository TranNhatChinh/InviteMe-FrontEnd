"use client";

import Link from "next/link";
import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { AlertTriangle, CalendarHeart, Eye, Layers, Pencil, Plus } from "lucide-react";
import { useRuntime } from "@/core/config/runtime";
import { useCurrentUser } from "@/features/auth";
import { listPlanningGuests } from "@/features/guests";
import { InvitationMessaging, PrintedQrCardsPanel } from "@/features/invitations";
import {
  InvitationBindingReactContext,
  SavedInvitation,
  TemplateThumbnail,
  getInvitationDesign,
  getInvitationDesignOverview,
  getResolvedInvitationPreview,
} from "@/features/template-studio";
import { receptionPath } from "@/features/weddings";
import { listReceptions, receptionKeys } from "@/shared/api/receptions";
import { usePermission } from "@/shared/components/permission-guard";
import { useReceptionScope } from "@/shared/layout/reception-scope-context";
import { Button } from "@/shared/ui/button";
import { Modal } from "@/shared/ui/modal";
import { ReceptionPreference } from "@/shared/components/reception-preference";
import { ReceptionDesignCopy } from "./reception-design-copy";

export function InvitationManagement({ weddingId }: { weddingId: string }) {
  const { api } = useRuntime();
  const { user } = useCurrentUser();
  const { can, isOwner } = usePermission();
  const scope = useReceptionScope();
  const [previewOpen, setPreviewOpen] = useState(false);
  const [selectedGuestId, setSelectedGuestId] = useState("");

  const design = useQuery({
    queryKey: ["invitation-design", weddingId],
    queryFn: ({ signal }) => getInvitationDesign(api, weddingId, signal),
  });
  const overview = useQuery({
    queryKey: ["invitation-design-overview", weddingId],
    queryFn: ({ signal }) => getInvitationDesignOverview(api, weddingId, signal),
    enabled: !scope,
  });
  const receptions = useQuery({
    queryKey: receptionKeys.list(weddingId),
    queryFn: ({ signal }) => listReceptions(api, weddingId, signal),
    enabled: !scope || isOwner,
  });
  const currentReception = receptions.data?.find(
    (r) => r.id === scope?.receptionId && r.status === "ACTIVE",
  );

  const canViewGuests = can("GUEST_VIEW");
  const receptionGuests = useQuery({
    queryKey: ["reception-invitation-preview-guests", weddingId, scope?.receptionId],
    queryFn: ({ signal }) => listPlanningGuests(api, weddingId, 1, "", signal),
    enabled: Boolean(scope) && previewOpen && canViewGuests,
  });
  const resolvedPreview = useQuery({
    queryKey: ["reception-resolved-preview", weddingId, scope?.receptionId, selectedGuestId],
    queryFn: ({ signal }) =>
      getResolvedInvitationPreview(api, weddingId, { guestId: selectedGuestId || null }, signal),
    enabled: Boolean(scope) && previewOpen,
  });

  const isPublished = design.data?.status === "PUBLISHED";
  const effectivePublished = Boolean(
    design.data && (design.data.effectivePublished ?? isPublished),
  );
  const printedCardsDesignLoading = design.isPending;

  if (!scope) {
    const activeReceptions = (receptions.data ?? []).filter((r) => r.status === "ACTIVE");
    const statusRows = overview.data?.receptions ?? [];
    return (
      <div className="space-y-6">
        <SavedInvitation weddingId={weddingId} />
        <section
          data-testid="wedding-template-receptions-overview"
          className="rounded-2xl border bg-card p-5 sm:p-6"
        >
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div className="space-y-1">
              <h2 className="font-display text-xl font-semibold">
                Áp dụng mẫu thiệp chung &amp; các bản thiết kế theo buổi tiệc
              </h2>
              <p className="max-w-2xl text-sm text-muted-foreground">
                Mẫu thiệp chung ở trên là khung thiết kế mặc định cho các buổi tiệc trong không gian
                cưới. Mỗi buổi tiệc tự động điền ngày giờ, địa điểm và tiêu đề riêng, hoặc có thể
                tách sang thiết kế riêng khi cần.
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

          {statusRows.length > 0 ? (
            <div className="mt-5 grid gap-3 sm:grid-cols-2">
              {statusRows.map((row) => (
                <div
                  key={row.receptionId}
                  data-overview-reception={row.receptionId}
                  className="flex flex-col justify-between gap-3 rounded-xl border bg-muted/20 p-4"
                >
                  <div className="space-y-1.5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="font-semibold text-foreground">{row.name}</span>
                      <span
                        className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-xs font-medium ${
                          row.designMode === "CUSTOM"
                            ? "bg-indigo-100 text-indigo-900"
                            : "bg-primary/10 text-primary"
                        }`}
                      >
                        <Layers className="size-3" aria-hidden="true" />
                        {row.designMode === "CUSTOM"
                          ? "Thiết kế riêng"
                          : `Mẫu chung${row.pinnedSharedVersion ? ` · v${row.pinnedSharedVersion}` : ""}`}
                      </span>
                    </div>
                    <p className="text-xs text-muted-foreground">
                      Tiêu đề trên thiệp: <strong>{row.invitationTitle}</strong>
                      {row.venueName ? ` · ${row.venueName}` : " · Chưa đặt địa điểm"}
                    </p>
                    <p className="text-xs text-muted-foreground">
                      Trạng thái:{" "}
                      <span className="font-medium text-foreground">
                        {row.effectivePublished ? "Đang xuất bản" : "Chưa xuất bản"}
                      </span>
                    </p>
                  </div>
                  <div>
                    <Button asChild variant="outline" size="sm" className="rounded-xl gap-1.5">
                      <Link href={`${receptionPath(weddingId, row.receptionId)}/invitations`}>
                        <CalendarHeart className="size-4 text-primary" aria-hidden="true" />
                        Mở Thiệp mời &amp; Gửi thiệp
                      </Link>
                    </Button>
                  </div>
                </div>
              ))}
            </div>
          ) : (
            activeReceptions.length > 0 && (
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
            )
          )}
        </section>
      </div>
    );
  }

  const missingFields: string[] = [];
  if (!scope.startsAt) missingFields.push("Ngày giờ khai tiệc");
  if (!scope.venueName) missingFields.push("Tên địa điểm");
  if (!scope.venueAddress) missingFields.push("Địa chỉ địa điểm");

  return (
    <div className="space-y-6">
      <section
        data-testid="reception-invitation-setup-card"
        className="rounded-2xl border bg-card p-5"
      >
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="space-y-1">
            <h2 className="font-display text-lg font-semibold">
              Dữ liệu hiển thị trên thiệp · {scope.name ?? "Buổi tiệc"}
            </h2>
            <p className="text-xs text-muted-foreground">
              Tiêu đề công khai:{" "}
              <strong className="text-foreground">
                {scope.invitationTitle?.trim() || scope.name || "Chưa đặt tên"}
              </strong>
              {" · "}
              Địa điểm:{" "}
              <strong className="text-foreground">
                {[scope.venueName, scope.venueAddress].filter(Boolean).join(" — ") ||
                  "Chưa bổ sung địa điểm"}
              </strong>
            </p>
            {missingFields.length > 0 && (
              <p className="mt-1.5 inline-flex items-center gap-1.5 rounded-lg bg-amber-50 px-2.5 py-1 text-xs text-amber-900">
                <AlertTriangle className="size-3.5 shrink-0" aria-hidden="true" />
                Thiếu thông tin thiệp ({missingFields.join(", ")}). Các trường trống sẽ được ẩn
                sạch, không hiển thị giá trị giả.
              </p>
            )}
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {(design.data?.document ?? design.data?.sharedDocument) && (
              <Button
                variant="outline"
                size="sm"
                className="rounded-xl gap-1.5"
                data-testid="open-guest-resolved-preview"
                onClick={() => setPreviewOpen(true)}
              >
                <Eye className="size-4" aria-hidden="true" />
                Xem thử theo khách mời
              </Button>
            )}
            <ReceptionDesignCopy weddingId={weddingId} />
            <Button asChild variant="outline" size="sm" className="rounded-xl gap-1.5">
              <Link href={receptionPath(weddingId, scope.receptionId)}>
                <Pencil className="size-3.5" aria-hidden="true" />
                {missingFields.length > 0 ? "Bổ sung thông tin tiệc" : "Sửa thông tin tiệc"}
              </Link>
            </Button>
          </div>
        </div>
      </section>

      {isOwner && currentReception && (
        <ReceptionPreference
          key={currentReception.id + ":" + currentReception.version}
          row={currentReception}
          field="invitationTitle"
        />
      )}
      <SavedInvitation weddingId={weddingId} />

      <InvitationMessaging
        key={`${weddingId}:${scope.receptionId}:${user?.id ?? "session"}`}
        weddingId={weddingId}
        storageUserId={user?.id}
        isPublished={effectivePublished}
      />

      <PrintedQrCardsPanel
        weddingId={weddingId}
        isPublished={effectivePublished}
        isDesignLoading={printedCardsDesignLoading}
        checkReceptionDesign={undefined}
      />

      <Modal
        open={previewOpen}
        onClose={() => setPreviewOpen(false)}
        title={`Xem thử thiệp · ${scope.name ?? "Buổi tiệc"}`}
      >
        <div className="space-y-4 text-sm">
          {canViewGuests && (
            <label className="block space-y-1">
              <span className="font-medium">Chọn khách mời để xem thử dữ liệu cá nhân:</span>
              <select
                aria-label="Chọn khách mời xem thử"
                className="w-full rounded-lg border bg-background px-3 py-2 text-sm"
                value={selectedGuestId}
                onChange={(e) => setSelectedGuestId(e.target.value)}
              >
                <option value="">Mặc định (Quý khách)</option>
                {(receptionGuests.data?.items ?? []).map((g) => (
                  <option key={g.id} value={g.id}>
                    {g.honorific ? `${g.honorific} ` : ""}
                    {g.recipientName}
                  </option>
                ))}
              </select>
            </label>
          )}
          {resolvedPreview.isPending ? (
            <p role="status" className="text-muted-foreground">
              Đang dựng bản xem thử…
            </p>
          ) : resolvedPreview.data?.document ? (
            <div className="space-y-3">
              <div className="rounded-xl border bg-muted/30 p-3 text-xs">
                <div>
                  <strong>Người nhận:</strong>{" "}
                  {resolvedPreview.data.bindingContext.recipientLabel || "Quý khách"}
                </div>
                <div>
                  <strong>Lời mời:</strong> {resolvedPreview.data.content}
                </div>
              </div>
              <div className="flex justify-center rounded-xl border bg-muted/40 p-4">
                <InvitationBindingReactContext value={resolvedPreview.data.bindingContext}>
                  <div className="w-60 overflow-hidden rounded-lg border bg-background">
                    <TemplateThumbnail
                      document={resolvedPreview.data.document}
                      scale={0.5}
                      height={360}
                    />
                  </div>
                </InvitationBindingReactContext>
              </div>
            </div>
          ) : (
            <p className="text-muted-foreground">Chưa có thiết kế để xem thử.</p>
          )}
        </div>
      </Modal>
    </div>
  );
}
