"use client";

import { useEffect, useState, useSyncExternalStore } from "react";
import { useQuery } from "@tanstack/react-query";
import { useRuntime } from "@/core/config/runtime";
import { env } from "@/core/config/env";
import { listReceptions, type Reception } from "../api/reception.api";
import { getWeddingSetup } from "../api/wedding.api";

const selectionEvent = "inviteme:dashboard-reception";
function subscribeSelection(listener: () => void) {
  window.addEventListener("storage", listener);
  window.addEventListener(selectionEvent, listener);
  return () => {
    window.removeEventListener("storage", listener);
    window.removeEventListener(selectionEvent, listener);
  };
}

export function receptionTiming(
  reception: Pick<Reception, "startsAt" | "endsAt"> | undefined,
  now: number | null,
) {
  if (!reception?.startsAt || !Number.isFinite(Date.parse(reception.startsAt))) return "missing";
  if (now === null) return "loading";
  const start = Date.parse(reception.startsAt);
  if (now < start) return "upcoming";
  const end = reception.endsAt ? Date.parse(reception.endsAt) : NaN;
  if (!Number.isFinite(end) || end <= start) return "started";
  return now < end ? "ongoing" : "ended";
}

export function useDashboardReception(
  weddingId: string | undefined,
  accountKey: string | undefined,
  now: number | null,
) {
  const { api, session } = useRuntime();
  const generation = useSyncExternalStore(
    (listener) => session.subscribe(listener),
    () => session.getGeneration(),
    () => 0,
  );
  const storageKey =
    accountKey && weddingId
      ? `inviteme:dashboard-reception:${encodeURIComponent(accountKey)}:${weddingId}`
      : "";
  const stored = useSyncExternalStore(
    subscribeSelection,
    () => {
      try {
        return storageKey ? (localStorage.getItem(storageKey) ?? "") : "";
      } catch {
        return "";
      }
    },
    () => "",
  );
  const [manual, setManual] = useState<{ key: string; id: string } | null>(null);
  const receptions = useQuery({
    queryKey: ["dashboard-receptions", weddingId, generation],
    queryFn: ({ signal }) => listReceptions(api, weddingId ?? "", signal),
    enabled: Boolean(weddingId) && env.multiReception,
  });
  const legacy = useQuery({
    queryKey: ["dashboard-legacy-schedule", weddingId, generation],
    queryFn: ({ signal }) => getWeddingSetup(api, weddingId ?? "", signal),
    enabled: Boolean(weddingId) && !env.multiReception,
  });
  const active: Reception[] = env.multiReception
    ? (receptions.data ?? []).filter((row) => row.status === "ACTIVE")
    : legacy.data
      ? [
          {
            id: "legacy",
            weddingId: legacy.data.id,
            type: "UNCLASSIFIED",
            status: "ACTIVE",
            startsAt: legacy.data.eventDateTime,
            endsAt: null,
            timezone: legacy.data.timeZoneId,
            venueName: legacy.data.venueName,
            venueAddress: legacy.data.venueAddress,
            maxCapacity: legacy.data.capacity,
            rsvpDeadline: legacy.data.rsvpDeadline,
            version: legacy.data.version,
          },
        ]
      : [];
  const sorted = [...active]
    .filter((row) => row.startsAt && Number.isFinite(Date.parse(row.startsAt)))
    .sort((a, b) => Date.parse(a.startsAt ?? "") - Date.parse(b.startsAt ?? ""));
  const running = sorted.find((row) => receptionTiming(row, now) === "ongoing");
  const upcoming = sorted.find((row) => receptionTiming(row, now) === "upcoming");
  const choice =
    manual?.key === storageKey && active.some((row) => row.id === manual.id) ? manual.id : stored;
  const selected =
    active.find((row) => row.id === choice) ?? running ?? upcoming ?? sorted.at(-1) ?? active[0];
  const query = env.multiReception ? receptions : legacy;
  const selectedId = selected?.id;
  const validChoice = active.some((row) => row.id === choice);
  useEffect(() => {
    if (!storageKey || !selectedId || validChoice || !query.isSuccess) return;
    try {
      localStorage.setItem(storageKey, selectedId);
      window.dispatchEvent(new Event(selectionEvent));
    } catch {
      /* Remembering a selection is optional. */
    }
  }, [storageKey, selectedId, validChoice, query.isSuccess]);
  // A failed refresh must never show a stale countdown as a confirmed schedule.
  const timing = query.isError
    ? "unavailable"
    : query.isPending
      ? "loading"
      : receptionTiming(selected, now);
  const remaining =
    timing === "upcoming" && selected?.startsAt && now !== null
      ? Math.max(0, Math.floor((Date.parse(selected.startsAt) - now) / 60_000))
      : null;
  const base = weddingId
    ? `/weddings/${encodeURIComponent(weddingId)}${env.multiReception && selected ? `/receptions/${encodeURIComponent(selected.id)}` : ""}`
    : "/weddings";
  return {
    active,
    selected,
    timing,
    remaining,
    base,
    isError: query.isError,
    isPending: query.isPending,
    refetch: () => void query.refetch(),
    choose: (id: string) => {
      if (!active.some((row) => row.id === id)) return;
      setManual({ key: storageKey, id });
      try {
        if (storageKey) localStorage.setItem(storageKey, id);
      } catch {
        /* The current selection still works without storage. */
      }
      window.dispatchEvent(new Event(selectionEvent));
    },
  };
}
