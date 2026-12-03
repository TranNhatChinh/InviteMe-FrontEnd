"use client";

import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import { ApiError } from "@/core/api/api-error";
import { useRuntime } from "@/core/config/runtime";
import { ErrorState } from "@/shared/feedback/error-state";
import { LoadingState } from "@/shared/feedback/loading-state";
import { getMyRsvp } from "../api/rsvp.api";
import { RsvpForm } from "./guest-rsvp-form";
import { getGuestSeats } from "../api/guest-seats.api";

export function GuestRsvp({ token, embedded = false }: { token: string; embedded?: boolean }) {
  const { t } = useTranslation("guests");
  const { api } = useRuntime();
  const [notice, setNotice] = useState("");
  const query = useQuery({
    queryKey: ["guest-rsvp", token],
    queryFn: ({ signal }) => getMyRsvp(api, token, signal),
    retry: false,
    staleTime: 0,
  });
  const seats = useQuery({
    queryKey: ["guest-seats", token],
    queryFn: ({ signal }) => getGuestSeats(api, token, signal),
    enabled: !embedded,
  });
  if (query.isPending) return <LoadingState label={t("rsvp.loading")} />;
  if (query.isError) {
    if (query.error instanceof ApiError && query.error.backendCode === "INVITATION_UNAVAILABLE")
      return <p className="rounded-xl bg-card p-6 text-center">{t("rsvp.unavailable")}</p>;
    return <ErrorState error={query.error} retry={() => void query.refetch()} />;
  }
  const rsvp = query.data;
  return (
    <div className="space-y-5">
      <RsvpForm
        key={`${rsvp.version}:${rsvp.responseReceivedAt ?? "none"}`}
        token={token}
        rsvp={rsvp}
        refresh={() => void query.refetch()}
        notice={notice}
        setNotice={setNotice}
        t={t}
        embedded={embedded}
      />
      {!embedded && seats.data?.published && (
        <section className="rounded-2xl bg-card p-5 shadow-sm sm:p-7">
          <h2 className="text-xl font-semibold">{t("yourTable")}</h2>
          <div className="mt-3 space-y-2">
            {seats.data.seats
              .filter((seat) => seat.status !== "UNUSED")
              .map((seat) => (
                <p key={seat.position} className="rounded-lg border p-3 text-sm">
                  {seat.personName ?? t("guestNumber", { number: seat.position })} ·{" "}
                  {seat.table
                    ? `${seat.table}${seat.seatNumber ? `, ${t("seatNumber", { number: seat.seatNumber })}` : ""}`
                    : t("notAssigned")}
                </p>
              ))}
            {seats.data.seats.every((seat) => seat.status === "UNUSED") && (
              <p className="text-sm text-muted-foreground">{t("noSeatYet")}</p>
            )}
          </div>
        </section>
      )}
      {!embedded && seats.data && !seats.data.published && (
        <p className="text-center text-sm text-muted-foreground">{t("rsvp.seatingNotPublished")}</p>
      )}
    </div>
  );
}
