"use client";

import { useEffect, useRef, useState } from "react";
import Image from "next/image";
import { Download, MapPin, QrCode, X } from "lucide-react";
import { useQuery } from "@tanstack/react-query";
import { useRuntime } from "@/core/config/runtime";
import { env } from "@/core/config/env";
import { ApiError } from "@/core/api/api-error";
import { getGuestSeatingMap, getGuestSeats } from "@/features/rsvp";
import { GuestSeatingMapViewer } from "@/shared/components/guest-seating-map-viewer";
import { useTranslation } from "react-i18next";

function qrUrl(token: string, download = false) {
  if (!env.apiUrl) return null;
  const url = new URL(`/api/guest-invitations/${encodeURIComponent(token)}/qr`, env.apiUrl);
  url.searchParams.set("format", "png");
  if (download) url.searchParams.set("download", "true");
  return url.toString();
}

export function GuestInvitationAccess({ token }: { token: string }) {
  const { t } = useTranslation("guests");
  const { api } = useRuntime();
  const [open, setOpen] = useState(false);
  const [mapOpen, setMapOpen] = useState(false);
  const [qrFailed, setQrFailed] = useState(false);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const closeRef = useRef<HTMLButtonElement>(null);
  const dialogRef = useRef<HTMLElement>(null);
  const seats = useQuery({
    queryKey: ["guest-seats", token],
    queryFn: ({ signal }) => getGuestSeats(api, token, signal),
    enabled: open,
    retry: false,
    staleTime: 0,
  });
  const seatingMap = useQuery({
    queryKey: ["guest-seating-map", token],
    queryFn: ({ signal }) => getGuestSeatingMap(api, token, signal),
    enabled: mapOpen,
    retry: false,
    staleTime: 0,
  });
  const imageUrl = qrUrl(token);
  const downloadUrl = qrUrl(token, true);

  useEffect(() => {
    if (!open) return;

    const previousFocus =
      document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const frame = window.requestAnimationFrame(() => closeRef.current?.focus());
    document.body.style.overflow = "hidden";

    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") {
        setOpen(false);
        triggerRef.current?.focus();
        return;
      }
      if (event.key !== "Tab" || !dialogRef.current) return;

      const focusable = dialogRef.current.querySelectorAll<HTMLElement>(
        "a[href], button:not(:disabled), input:not(:disabled), select:not(:disabled), textarea:not(:disabled), [tabindex]:not([tabindex='-1'])",
      );
      const first = focusable.item(0);
      const last = focusable.item(focusable.length - 1);
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault();
        last?.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first?.focus();
      }
    }

    window.addEventListener("keydown", handleKeyDown);
    return () => {
      window.cancelAnimationFrame(frame);
      window.removeEventListener("keydown", handleKeyDown);
      document.body.style.overflow = "";
      previousFocus?.focus();
    };
  }, [open]);

  return (
    <>
      <button
        ref={triggerRef}
        type="button"
        onClick={() => {
          setQrFailed(false);
          setOpen(true);
        }}
        className="fixed bottom-4 right-4 z-[70] inline-flex min-h-12 items-center gap-2 rounded-full bg-card px-5 text-sm font-semibold text-foreground shadow-lg ring-1 ring-foreground/10 transition-colors hover:bg-muted focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring sm:bottom-6 sm:right-6"
        aria-haspopup="dialog"
        aria-expanded={open}
        aria-controls="guest-access-dialog"
      >
        <QrCode aria-hidden="true" />
        {t("qrAndSeating")}
      </button>

      {open && (
        <div
          className="fixed inset-0 z-[80] grid place-items-center overflow-y-auto bg-black/55 p-4"
          onMouseDown={(event) => {
            if (event.target === event.currentTarget) {
              setOpen(false);
              triggerRef.current?.focus();
            }
          }}
        >
          <section
            role="dialog"
            ref={dialogRef}
            id="guest-access-dialog"
            aria-modal="true"
            aria-labelledby="guest-access-title"
            className="my-auto max-h-[min(92dvh,52rem)] w-full max-w-md overflow-y-auto rounded-2xl border border-border bg-card p-5 text-foreground shadow-2xl sm:p-7"
          >
            <div className="flex items-start justify-between gap-4">
              <div>
                <p className="text-xs font-semibold uppercase tracking-[0.16em] text-muted-foreground">
                  {t("forYou")}
                </p>
                <h2 id="guest-access-title" className="mt-1 font-display text-2xl">
                  {t("qrAndSeatInfo")}
                </h2>
              </div>
              <button
                ref={closeRef}
                type="button"
                onClick={() => {
                  setOpen(false);
                  triggerRef.current?.focus();
                }}
                className="grid size-11 shrink-0 place-items-center rounded-full hover:bg-muted focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
                aria-label={t("closeDialog")}
              >
                <X aria-hidden="true" />
              </button>
            </div>

            <div className="mt-5 rounded-xl border border-border bg-card p-4 text-center">
              <h3 className="font-semibold">{t("personalCheckInQr")}</h3>
              <p className="mt-1 text-sm text-muted-foreground">{t("saveQrHint")}</p>
              {imageUrl && !qrFailed ? (
                <Image
                  src={imageUrl}
                  alt={t("invitationQrAlt")}
                  width={224}
                  height={224}
                  unoptimized
                  className="mx-auto mt-4 size-56 max-w-full rounded-lg bg-white object-contain p-2"
                  onError={() => setQrFailed(true)}
                />
              ) : (
                <p
                  role="alert"
                  className="mt-4 rounded-lg bg-destructive/15 p-3 text-sm text-foreground"
                >
                  {qrFailed ? t("qrLoadFailed") : t("qrApiMissing")}
                </p>
              )}
              {downloadUrl && !qrFailed && (
                <a
                  href={downloadUrl}
                  className="mt-4 inline-flex min-h-11 items-center justify-center gap-2 rounded-lg bg-primary px-4 text-sm font-semibold text-primary-foreground transition-colors hover:bg-primary-hover hover:text-white focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
                >
                  <Download aria-hidden="true" />
                  {t("downloadPng")}
                </a>
              )}
            </div>

            <div className="mt-4 rounded-xl border border-border bg-card p-4">
              <h3 className="font-semibold">{t("yourTable")}</h3>
              {seats.isPending ? (
                <p className="mt-2 text-sm text-muted-foreground">{t("checkingSeating")}</p>
              ) : seats.isError ? (
                <div className="mt-2 space-y-2 text-sm">
                  <p role="alert" className="text-foreground">
                    {seats.error instanceof ApiError && seats.error.status === 404
                      ? t("guestLinkUnavailable")
                      : t("seatInfoUnavailable")}
                  </p>
                  <button type="button" onClick={() => void seats.refetch()} className="underline">
                    {t("reload")}
                  </button>
                </div>
              ) : !seats.data?.published ? (
                <p className="mt-2 text-sm text-muted-foreground">{t("seatingNotPublished")}</p>
              ) : (
                <div className="mt-3 space-y-2">
                  {seats.data.seats
                    .filter((seat) => seat.status !== "UNUSED")
                    .map((seat, index) => (
                      <p
                        key={`${seat.table ?? "unassigned"}-${seat.seatNumber ?? "none"}-${seat.position}-${index}`}
                        className="rounded-lg bg-muted p-3 text-sm"
                      >
                        <span className="font-medium">
                          {seat.personName ?? t("guestNumber", { number: seat.position })}
                        </span>
                        <span>
                          {" · "}
                          {seat.table
                            ? `${seat.table}${seat.seatNumber ? `, ${t("seatNumber", { number: seat.seatNumber })}` : ""}`
                            : t("notAssigned")}
                        </span>
                      </p>
                    ))}
                  {seats.data.seats.every((seat) => seat.status === "UNUSED") && (
                    <p className="text-sm text-muted-foreground">{t("noSeatYet")}</p>
                  )}
                  <button
                    type="button"
                    data-testid="open-guest-seating-map"
                    onClick={() => {
                      setOpen(false);
                      setMapOpen(true);
                    }}
                    className="mt-3 inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-xl border border-primary/30 bg-primary/10 px-4 text-sm font-semibold text-primary transition hover:bg-primary/15 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
                  >
                    <MapPin className="size-4" aria-hidden="true" />
                    {t("seatingMap.openButton")}
                  </button>
                </div>
              )}
            </div>
          </section>
        </div>
      )}

      <GuestSeatingMapViewer
        open={mapOpen}
        onClose={() => setMapOpen(false)}
        receptions={seatingMap.data?.published ? seatingMap.data.receptions : []}
        loading={seatingMap.isPending}
        error={
          seatingMap.isError
            ? seatingMap.error instanceof ApiError && seatingMap.error.status === 404
              ? t("guestLinkUnavailable")
              : t("seatingMap.loadError")
            : null
        }
        onRetry={() => void seatingMap.refetch()}
        onShowQr={() => {
          setQrFailed(false);
          setOpen(true);
        }}
      />
    </>
  );
}
