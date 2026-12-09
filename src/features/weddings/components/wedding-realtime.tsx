"use client";
import { useRouter, usePathname } from "next/navigation";
import { listReceptions, receptionKeys } from "../api/reception.api";
import { receptionPath } from "../lib/reception-navigation";
import { useEffect, useSyncExternalStore } from "react";
import { useRuntime } from "@/core/config/runtime";
import { StatusBadge } from "@/shared/components/status-badge";
import { weddingKeys } from "../api/wedding.keys";
import { REALTIME_EVENTS } from "@/core/realtime/realtime-events";
import { staleForResync } from "@/core/realtime/resync";
export function WeddingRealtime({ weddingId }: { weddingId: string }) {
  const { realtime, queryClient, api } = useRuntime();
  const router = useRouter();
  const pathname = usePathname();
  const status = useSyncExternalStore(
    realtime.subscribe,
    realtime.getStatus,
    realtime.getServerStatus,
  );
  useEffect(() => {
    let active = true;
    // since: see staleForResync; realtime events always refetch.
    const refresh = (queryKey: readonly unknown[], since: number | null) =>
      void queryClient.invalidateQueries({ queryKey, predicate: staleForResync(since) });
    const invalidate = (since: number | null = null) => {
      refresh(weddingKeys.detail(weddingId), since);
      refresh(weddingKeys.lists(), since);
    };
    const invalidateGuests = (since: number | null = null) => {
      refresh(["wedding-plan", weddingId], since);
      refresh(["host-rsvp", weddingId], since);
      refresh(["guests", weddingId], since);
      refresh(["guest-planning", weddingId], since);
      refresh(["guest-planning-detail", weddingId], since);
      refresh(["guest-planning-groups", weddingId], since);
      refresh(["co-hosts", weddingId, "groups"], since);
      refresh(["rsvp-reminders", weddingId], since);
      invalidate(since);
    };
    const invalidateRsvp = (since: number | null = null) => {
      refresh(["host-rsvp", weddingId], since);
      invalidateGuests(since);
      invalidateSeating(since);
      refresh(["check-in-summary", weddingId], since);
    };
    const invalidateSeating = (since: number | null = null) => {
      refresh(["planning-seating", weddingId], since);
    };
    const invalidatePublication = (since: number | null = null) => {
      refresh(["website", weddingId], since);
      refresh(["invitation-design", weddingId], since);
      refresh(["invitation-wording", weddingId], since);
      refresh(["printed-card-reception-design", weddingId], since);
      refresh(["printed-card-design-preview", weddingId], since);
    };
    const invalidateGifts = (since: number | null = null) => {
      refresh(["gift-summary", weddingId], since);
      refresh(["gift-ledger-overview", weddingId], since);
      refresh(["gift-ledger", weddingId], since);
      refresh(["gift-accounts", weddingId], since);
      refresh(["reception-gifts", weddingId], since);
    };
    const unsubscribers = [
      realtime.onPlanningChange((change) => {
        if (
          change.type === "ReceptionDataChanged" &&
          (pathname === receptionPath(weddingId, change.entityId) ||
            pathname.startsWith(receptionPath(weddingId, change.entityId) + "/"))
        ) {
          invalidateRsvp();
          invalidateSeating();
          refresh(["gift-desk", weddingId, change.entityId], null);
          return;
        }
        if (change.type !== "WeddingAccessChanged" || change.entityId !== weddingId) return;
        refresh(["weddings", "access", weddingId], null);
        refresh(receptionKeys.list(weddingId), null);
        invalidateGuests();
        invalidateSeating();
      }),
      realtime.onResync((since) => {
        invalidateRsvp(since);
        invalidateSeating(since);
        invalidatePublication(since);
        invalidateGifts(since);
      }),
      realtime.on(REALTIME_EVENTS.capacity, () => invalidate()),
      realtime.on(REALTIME_EVENTS.rsvp, () => invalidateRsvp()),
      realtime.on(REALTIME_EVENTS.waitlist, () => invalidateRsvp()),
      realtime.onPlanningChange((change) => {
        if (change.type === "ReceptionDeleting" || change.type === "ReceptionDeleted") {
          refresh(receptionKeys.list(weddingId), null);
          refresh(receptionKeys.detail(weddingId, change.entityId), null);
          refresh(["wedding-plan", weddingId], null);
          invalidateGuests();
          invalidateGifts();
          if (
            change.type === "ReceptionDeleted" &&
            pathname.startsWith(receptionPath(weddingId, change.entityId))
          )
            void listReceptions(api, weddingId)
              .then((rows) => {
                if (active)
                  router.replace(
                    receptionPath(weddingId, rows.find((r) => r.status === "ACTIVE")?.id),
                  );
              })
              .catch(() => {
                if (active) router.replace(receptionPath(weddingId));
              });
        }

        if (change.type === "RsvpRemindersChanged" && change.entityId === weddingId)
          refresh(["rsvp-reminders", weddingId], null);
        if (change.type === "WeddingSetupChanged") {
          invalidate();
          refresh(["website", weddingId], null);
          refresh(["wedding-events", weddingId], null);
        }
        if (change.type === "ReceptionCreated" || change.type === "ReceptionUpdated") {
          refresh(receptionKeys.list(weddingId), null);
          refresh(receptionKeys.detail(weddingId, change.entityId), null);
          refresh(["wedding-events", weddingId], null);
          refresh(["website", weddingId], null);
          refresh(["wedding-plan", weddingId], null);
          invalidate();
        }
        if (change.type === "ReceptionRsvpWindowChanged") {
          refresh(receptionKeys.list(weddingId), null);
          refresh(receptionKeys.detail(weddingId, change.entityId), null);
          refresh(["host-rsvp", weddingId], null);
        }
        if (change.type.startsWith("WeddingWebsite") || change.type.startsWith("Invitation"))
          invalidatePublication();
        if (change.type.startsWith("Rsvp")) invalidateRsvp();
        // RSVP answers and gifts may have added a bell notification for this account (notifications feature key).
        if (change.type.startsWith("Rsvp") || change.type.startsWith("Gift"))
          void queryClient.invalidateQueries({ queryKey: ["notifications"] });
        if (change.type.startsWith("Gift")) invalidateGifts();
        if (
          change.type === "PlanningGuestCreated" ||
          change.type === "PlanningGuestArchived" ||
          change.type === "PlanningGuestUpdated" ||
          change.type === "PlanningGuestRestored"
        ) {
          invalidateGuests();
          invalidateSeating();
        }
        if (change.type === "PlanningGuestsImported") invalidateRsvp();
        if (change.type === "PlanningWalkInAdded") invalidateRsvp();
        if (change.type === "GuestCheckedIn" || change.type === "GuestCheckInVoided")
          void queryClient.invalidateQueries({ queryKey: ["check-in-summary", weddingId] });
        if (
          change.type === "PlanningSeatingChanged" ||
          change.type === "PlanningGuestsImported" ||
          change.type === "PlanningSeatingNeedsAttention" ||
          change.type === "PlanningWalkInAdded"
        )
          invalidateSeating();
        if (change.type === "PlanningSeatingNeedsAttention") {
          invalidateRsvp();
        }
      }),
    ];
    void realtime.activate(weddingId);
    return () => {
      active = false;
      unsubscribers.forEach((unsubscribe) => unsubscribe());
      void realtime.activate(null);
    };
  }, [weddingId, realtime, queryClient, api, router, pathname]);
  if (status !== "reconnecting" && status !== "disconnected") return null;
  return (
    <StatusBadge tone="neutral" label="Đang kết nối lại. Thông tin có thể chưa được cập nhật." />
  );
}
