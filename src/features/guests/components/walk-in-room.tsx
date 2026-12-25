"use client";

import { useState } from "react";
import Link from "next/link";
import { useQuery } from "@tanstack/react-query";
import type { ApiError } from "@/core/api/api-error";
import { useRuntime } from "@/core/config/runtime";
import { Button } from "@/shared/ui/button";
import { Input } from "@/shared/ui/input";
import { listArrivals } from "../api/reception-arrivals.api";

export type UnansweredPolicy = "REQUIRED" | "OPTIONAL";

export function useReceptionRoom(weddingId: string, receptionId: string, enabled = true) {
  const { api } = useRuntime();
  return useQuery({
    queryKey: ["reception-arrivals", weddingId, receptionId, 1],
    queryFn: ({ signal }) => listArrivals(api, weddingId, 1, signal),
    enabled,
  });
}

/** Shown before starting a reception: how many places are left once confirmed guests keep theirs. */
export function WalkInRoomSummary({
  weddingId,
  receptionId,
  requestsHref,
}: {
  weddingId: string;
  receptionId: string;
  requestsHref: string;
}) {
  const { data } = useReceptionRoom(weddingId, receptionId);
  const room = data?.walkInRoom;
  if (!data || room === undefined) return null;
  const reserves = data.reserveTables ?? [];
  const seats = reserves.reduce(
    (total, table) => total + Math.max(0, table.capacity - table.occupied),
    0,
  );
  const inside = data.otherPeopleInside ?? 0;
  const requests = data.pendingRsvpRequests ?? 0;
  const declined = data.declinedSeated ?? 0;

  return (
    <div className="space-y-1 rounded-xl border border-border bg-muted/30 p-3 text-sm">
      <p className="font-semibold text-foreground">
        {room === null
          ? "Không giới hạn sức chứa"
          : room > 0
            ? `Còn dư ${room} chỗ`
            : room === 0
              ? "Không còn chỗ dư"
              : `Đang vượt sức chứa ${-room} chỗ`}
      </p>
      <p className="text-xs text-muted-foreground">
        {`Đang giữ chỗ cho ${data.confirmedPeople ?? 0} khách đã xác nhận`}
        {inside > 0 && `, ${inside} người khác đã vào`}.
      </p>
      <p className="text-xs text-muted-foreground">
        {reserves.length
          ? `Bàn dự phòng: ${reserves.length} bàn · ${seats} ghế trống`
          : "Chưa có bàn dự phòng để xếp khách vãng lai"}
      </p>
      {declined > 0 && (
        <p className="text-xs text-amber-800">
          {`${declined} khách đã từ chối vẫn còn ghế trên sơ đồ bàn.`}
        </p>
      )}
      {requests > 0 && (
        <p className="text-xs text-amber-800">
          <Link href={requestsHref} className="font-semibold underline">
            {`${requests} yêu cầu đổi RSVP chưa xử lý`}
          </Link>
        </p>
      )}
    </div>
  );
}

/** What the desks do with guests who never answered; the owner decides it once, when starting. */
export function UnansweredGuestPolicy({
  value,
  people,
  onChange,
}: {
  value: UnansweredPolicy;
  people: number;
  onChange: (value: UnansweredPolicy) => void;
}) {
  const options = [
    ["OPTIONAL", "Cho quầy xác minh", "Quầy hỏi lại rồi check-in, tính vào chỗ dư."],
    ["REQUIRED", "Phải xác nhận trước", "Quầy không check-in được khách chưa trả lời."],
  ] as const;
  return (
    <fieldset className="space-y-2">
      <legend className="text-sm font-semibold text-foreground">
        {people > 0 ? `${people} khách chưa trả lời hoặc phân vân` : "Khách chưa trả lời"}
      </legend>
      <div className="grid gap-2 sm:grid-cols-2">
        {options.map(([option, label, help]) => (
          <label
            key={option}
            className={`flex cursor-pointer items-start gap-2 rounded-xl border p-3 text-sm ${
              value === option ? "border-primary bg-primary/5" : "border-border"
            }`}
          >
            <input
              type="radio"
              name="unanswered-policy"
              className="mt-0.5 size-4 shrink-0 accent-primary"
              value={option}
              checked={value === option}
              onChange={() => onChange(option)}
            />
            <span>
              <span className="block font-medium">{label}</span>
              <span className="text-xs text-muted-foreground">{help}</span>
            </span>
          </label>
        ))}
      </div>
    </fieldset>
  );
}

/** The desk gives away places kept for confirmed guests who have not arrived yet. */
export function WalkInOverrideForm({
  capacity,
  busy,
  error,
  onCancel,
  onConfirm,
}: {
  capacity: NonNullable<ApiError["capacity"]>;
  busy: boolean;
  error: string;
  onCancel: () => void;
  onConfirm: (reason: string) => void;
}) {
  const [reason, setReason] = useState("");
  const room = Math.max(0, capacity.maxCapacity - capacity.committed);

  return (
    <form
      className="space-y-3"
      onSubmit={(event) => {
        event.preventDefault();
        if (reason.trim()) onConfirm(reason.trim());
      }}
    >
      <p className="text-sm text-muted-foreground">
        {`Nhóm này có ${capacity.requested} người, ${room > 0 ? `tiệc chỉ còn dư ${room} chỗ` : "tiệc đã hết chỗ dư"}. Các chỗ khác đang giữ cho khách đã xác nhận nhưng chưa tới. Nếu vẫn cho vào, khách tới sau có thể phải kê thêm ghế.`}
      </p>
      <label className="grid gap-1 text-sm">
        Lý do
        <Input
          required
          maxLength={2000}
          placeholder="Ví dụ: họ hàng của cô dâu"
          value={reason}
          disabled={busy}
          onChange={(event) => setReason(event.target.value)}
        />
      </label>
      {error && (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      )}
      <div className="flex justify-end gap-2 pt-1">
        <Button type="button" variant="outline" disabled={busy} onClick={onCancel}>
          Quay lại
        </Button>
        <Button type="submit" disabled={busy || !reason.trim()}>
          Vẫn cho vào
        </Button>
      </div>
    </form>
  );
}
