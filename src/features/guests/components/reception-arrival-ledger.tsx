"use client";
import { useEffect, useRef, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useRuntime } from "@/core/config/runtime";
import { ApiError } from "@/core/api/api-error";
import { sharedGuestQuotaError } from "@/shared/lib/guest-quota-error";
import { usePermission } from "@/shared/components/permission-guard";
import { Button } from "@/shared/ui/button";
import { Input } from "@/shared/ui/input";
import { searchReceptionGuests, type ReceptionGuest } from "../api/seat-lookup.api";
import {
  listArrivals,
  recordArrival,
  changeArrival,
  admitArrival,
  deleteArrival,
  type Arrival,
} from "../api/reception-arrivals.api";

const labels: Record<Arrival["status"], string> = {
  WAITING: "Chờ tiếp nhận",
  OFFICIAL: "Đã tiếp nhận chính thức",
  WALK_IN_ADMITTED: "Đã tiếp nhận khách vãng lai",
  NOT_ADMITTED: "Không tiếp nhận / Đã rời đi",
  EXCEPTION_ENTRY: "Đã vào ngoài hạn mức",
};
const knownErrors: Record<string, string> = {
  ARRIVAL_CONCURRENCY_CONFLICT: "Bản ghi đã thay đổi. Tải lại trước khi xử lý.",
  ARRIVAL_ALREADY_ADMITTED: "Bản ghi đã được tiếp nhận, không tạo thêm khách.",
  ARRIVAL_NOT_ENOUGH_PLACES:
    "Lời mời không còn đủ khách chưa check-in. Kiểm tra số người hoặc chọn thêm người đi kèm phát sinh.",
  ARRIVAL_OWNER_REQUIRED: "Chỉ chủ tiệc được xác nhận, sửa hoặc hủy ngoại lệ ngoài hạn mức.",
  WALK_IN_DUPLICATE_GUEST:
    "Tên này trùng khách đã có. Tìm lời mời bên dưới và check-in cho khách có sẵn; không tạo khách trùng.",
  RSVP_CONFIRMATION_REQUIRED: "Khách cần xác nhận RSVP trước khi tiếp nhận theo chính sách tiệc.",
  RSVP_DECLINED: "Khách đã từ chối RSVP. Không thể dùng sổ đến quầy để bỏ qua trạng thái này.",
  WALK_INS_DISABLED: "Tiệc chưa bật tiếp nhận khách vãng lai. Bản ghi vẫn được giữ chờ xử lý.",
  CAPACITY_EXCEEDED: "Tiệc không còn đủ sức chứa để tiếp nhận chính thức. Bản ghi vẫn chờ xử lý.",
  ARRIVAL_NOT_WAITING: "Bản ghi không còn chờ tiếp nhận. Tải lại danh sách.",
};
export function ReceptionArrivalLedger({
  weddingId,
  initialGuest,
}: {
  weddingId: string;
  initialGuest: { id: string; name: string } | null;
}) {
  const { api } = useRuntime();
  const cache = useQueryClient();
  const { isOwner } = usePermission();
  const [page, setPage] = useState(1);
  const [name, setName] = useState(initialGuest?.name ?? "");
  const [people, setPeople] = useState(1);
  const [note, setNote] = useState("");
  const [related, setRelated] = useState(!!initialGuest);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const alertRef = useRef<HTMLParagraphElement>(null);
  const actionRef = useRef<HTMLFormElement>(null);
  useEffect(() => {
    if (error) alertRef.current?.scrollIntoView({ block: "center" });
  }, [error]);
  const attempt = useRef<{ signature: string; id: string } | null>(null);
  const [action, setAction] = useState<{
    row: Arrival;
    kind: "ADMIT" | "EDIT" | "NOT_ADMITTED" | "EXCEPTION_ENTRY" | "WAITING" | "DELETE";
  } | null>(null);
  const [reason, setReason] = useState("");
  const [editName, setEditName] = useState("");
  const [editPeople, setEditPeople] = useState(1);
  useEffect(() => {
    if (action) actionRef.current?.scrollIntoView({ block: "center" });
  }, [action]);
  const [convertMode, setConvertMode] = useState("NEW");
  const [search, setSearch] = useState("");
  const [matches, setMatches] = useState<ReceptionGuest[]>([]);
  const [existing, setExisting] = useState<string | null>(null);
  const data = useQuery({
    queryKey: ["reception-arrivals", weddingId, page],
    queryFn: ({ signal }) => listArrivals(api, weddingId, page, signal),
  });
  async function refresh() {
    await Promise.all([
      data.refetch(),
      cache.invalidateQueries({ queryKey: ["check-in-summary", weddingId] }),
      cache.invalidateQueries({ queryKey: ["guest-planning", weddingId] }),
      cache.invalidateQueries({ queryKey: ["wedding-plan", weddingId] }),
    ]);
  }
  function show(row: Arrival, kind: NonNullable<typeof action>["kind"]) {
    setAction({ row, kind });
    setReason("");
    setEditName(row.guestName);
    setEditPeople(row.peopleCount);
    setExisting(row.linkedGuestId);
    setConvertMode(row.linkedGuestId ? "EXTRA" : "NEW");
    setMatches([]);
    setSearch("");
    setError("");
    setNotice("");
  }
  async function run(work: () => Promise<unknown>, success: string, closeAction = true) {
    setBusy(true);
    setError("");
    setNotice("");
    try {
      await work();
      setNotice(success);
      if (closeAction) setAction(null);
      await refresh();
    } catch (cause) {
      setError(
        sharedGuestQuotaError(cause) ??
          (cause instanceof ApiError
            ? (knownErrors[cause.backendCode ?? ""] ??
              "Không thực hiện được thao tác. Kiểm tra quyền, dữ liệu và tải lại.")
            : "Không kết nối được hệ thống. Thử lại thao tác."),
      );
    } finally {
      setBusy(false);
    }
  }
  return (
    <section aria-label="Sổ ghi nhận khách đến quầy" className="space-y-5 p-4">
      <header>
        <h2 className="text-2xl font-semibold">Sổ đến quầy</h2>
        <p className="mt-2 text-sm text-muted-foreground">
          Ghi nhận người đã đến, không phải check-in thành công. Số người của bản ghi không tự tiêu
          thụ quota. Với khách đã check-in, chỉ ghi số người phát sinh để tránh đếm trùng.
        </p>
      </header>
      {data.data && (
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-3">
          {[
            ["Người đã ghi nhận đến quầy", data.data.summary.recordedPeople],
            ["Đang chờ tiếp nhận", data.data.summary.waitingPeople],
            ["Không tiếp nhận", data.data.summary.notAdmittedPeople],
            ["Check-in chính thức của tiệc", data.data.summary.officialCheckedIn],
            ["Ngoại lệ đã vào thực tế", data.data.summary.exceptionPeople],
            ["Tổng thực tế đã vào", data.data.summary.actualEntered],
          ].map(([label, value]) => (
            <div key={label} className="rounded-xl border bg-white p-3">
              <p className="text-xs text-muted-foreground">{label}</p>
              <p className="mt-1 text-2xl font-semibold">{value}</p>
            </div>
          ))}
        </div>
      )}
      <p className="text-xs text-muted-foreground">
        Tổng thực tế đã vào = check-in chính thức + ngoại lệ được chủ tiệc xác nhận. Bản ghi chờ/rời
        đi không được cộng vào số đã tham dự.
      </p>
      {error && (
        <p
          ref={alertRef}
          role="alert"
          className="rounded-xl border border-red-300 bg-red-50 p-4 text-sm text-red-900"
        >
          {error}
        </p>
      )}
      {notice && (
        <p role="status" className="rounded-xl bg-emerald-50 p-4 text-sm text-emerald-900">
          {notice}
        </p>
      )}
      <form
        className="space-y-3 rounded-xl border bg-white p-4"
        onSubmit={(e) => {
          e.preventDefault();
          const body = {
            guestName: name.trim(),
            peopleCount: people,
            note: note.trim(),
            linkedGuestId: related ? (initialGuest?.id ?? null) : null,
          };
          const signature = JSON.stringify(body);
          if (attempt.current?.signature !== signature)
            attempt.current = { signature, id: crypto.randomUUID() };
          const recordId = attempt.current?.id;
          if (!recordId) return;
          void run(async () => {
            await recordArrival(api, weddingId, { ...body, id: recordId });
            attempt.current = null;
            setName("");
            setNote("");
            setRelated(false);
            setPage(1);
          }, "Đã ghi nhận đến quầy. Chưa tạo khách chính thức và chưa check-in.");
        }}
      >
        <h3 className="font-semibold">Ghi nhận lượt đến quầy</h3>
        {initialGuest && (
          <label className="flex gap-2 text-sm">
            <input
              type="checkbox"
              checked={related}
              onChange={(e) => setRelated(e.target.checked)}
            />
            Người phát sinh của {initialGuest.name} — chỉ nhập số người thêm
          </label>
        )}
        <div className="grid gap-3 sm:grid-cols-2">
          <label className="text-sm">
            Tên người đại diện
            <Input
              required
              maxLength={150}
              value={name}
              onChange={(e) => setName(e.target.value)}
            />
          </label>
          <label className="text-sm">
            Số người đến quầy
            <Input
              type="number"
              required
              min={1}
              max={50}
              value={people}
              onChange={(e) => setPeople(Number(e.target.value))}
            />
          </label>
        </div>
        <label className="block text-sm">
          Ghi chú
          <Input maxLength={2000} value={note} onChange={(e) => setNote(e.target.value)} />
        </label>
        <Button type="submit" disabled={busy}>
          Chỉ ghi nhận đã đến quầy
        </Button>
      </form>
      {action && (
        <form
          ref={actionRef}
          className="space-y-3 rounded-xl border border-amber-300 bg-amber-50 p-4"
          onSubmit={(e) => {
            e.preventDefault();
            const { row, kind } = action;
            void run(
              async () => {
                if (kind === "ADMIT")
                  await admitArrival(
                    api,
                    weddingId,
                    row,
                    convertMode === "NEW" ? null : existing,
                    convertMode === "EXISTING",
                  );
                else if (kind === "DELETE") await deleteArrival(api, weddingId, row, reason);
                else
                  await changeArrival(
                    api,
                    weddingId,
                    row,
                    kind === "EDIT" ? row.status : kind,
                    reason,
                    kind === "EDIT" ? editName : undefined,
                    kind === "EDIT" ? editPeople : undefined,
                  );
              },
              kind === "ADMIT"
                ? "Đã tiếp nhận chính thức và ghi nhận check-in. Không cộng lượt đến quầy thêm lần nữa."
                : "Đã cập nhật sổ đến quầy.",
            );
          }}
        >
          <h3 className="font-semibold">
            {action.row.guestName} · {action.row.peopleCount} người
          </h3>
          {action.kind === "ADMIT" ? (
            <>
              <label className="block text-sm">
                Cách tiếp nhận
                <select
                  className="mt-1 block w-full rounded border bg-white p-2"
                  value={convertMode}
                  onChange={(e) => setConvertMode(e.target.value)}
                >
                  <option value="NEW" disabled={!!action.row.linkedGuestId}>
                    Tạo khách vãng lai chính thức
                  </option>
                  <option value="EXISTING">Đã có lời mời — check-in khách chưa đến</option>
                  <option value="EXTRA">Thêm người phát sinh vào khách đã có</option>
                </select>
              </label>
              {convertMode !== "NEW" && (
                <div className="space-y-2">
                  <label className="block text-sm">
                    Tìm lời mời có sẵn
                    <Input value={search} onChange={(e) => setSearch(e.target.value)} />
                  </label>
                  <Button
                    type="button"
                    variant="outline"
                    disabled={busy || search.trim().length < 2}
                    onClick={() =>
                      void run(
                        async () => {
                          setMatches(await searchReceptionGuests(api, weddingId, search));
                        },
                        "Chọn đúng lời mời tìm thấy trước khi tiếp nhận.",
                        false,
                      )
                    }
                  >
                    Tìm khách đã có
                  </Button>
                  {matches.map((g) => (
                    <label
                      key={g.guestId}
                      className="flex gap-2 rounded border bg-white p-2 text-sm"
                    >
                      <input
                        type="radio"
                        name="existingGuest"
                        checked={existing === g.guestId}
                        onChange={() => setExisting(g.guestId)}
                      />
                      {g.recipientName} · {g.checkedIn}/{g.places} đã check-in
                    </label>
                  ))}
                  {existing && <p className="text-xs">Đã chọn lời mời liên kết.</p>}
                </div>
              )}
              <p className="text-sm">
                Thêm khách mới cần đủ cả hạn mức gói và sức chứa tiệc. Check-in khách có sẵn không tính
                quota lần thứ hai.
              </p>
            </>
          ) : (
            <>
              {action.kind === "EDIT" && (
                <div className="grid gap-3 sm:grid-cols-2">
                  <label>
                    Tên người đại diện
                    <Input
                      required
                      maxLength={150}
                      value={editName}
                      onChange={(e) => setEditName(e.target.value)}
                    />
                  </label>
                  <label>
                    Số người
                    <Input
                      type="number"
                      min={1}
                      max={50}
                      required
                      value={editPeople}
                      onChange={(e) => setEditPeople(Number(e.target.value))}
                    />
                  </label>
                </div>
              )}
              {action.kind === "EXCEPTION_ENTRY" && (
                <p className="text-sm font-medium">
                  Chỉ xác nhận sự việc đã thực tế xảy ra. Không tạo Guest, thiệp, QR, RSVP, chỗ ngồi
                  hoặc Official Check-in.
                </p>
              )}
              {action.kind === "DELETE" && action.row.status === "OFFICIAL" && (
                <p className="text-sm">
                  Hủy bản ghi sổ không hủy check-in chính thức. Nếu ghi sai check-in, dùng chức năng
                  hủy check-in tại quầy.
                </p>
              )}
              <label className="block text-sm">
                Lý do (bắt buộc)
                <Input
                  required
                  maxLength={2000}
                  value={reason}
                  onChange={(e) => setReason(e.target.value)}
                />
              </label>
            </>
          )}
          <div className="flex flex-wrap gap-2">
            <Button
              type="submit"
              disabled={busy || (action.kind === "ADMIT" && convertMode !== "NEW" && !existing)}
            >
              {action.kind === "ADMIT"
                ? "Tiếp nhận và check-in chính thức"
                : action.kind === "EXCEPTION_ENTRY"
                  ? "Xác nhận đã thực tế vào ngoài hạn mức"
                  : action.kind === "DELETE"
                    ? "Hủy bản ghi sai"
                    : "Lưu kết quả"}
            </Button>
            <Button type="button" variant="outline" disabled={busy} onClick={() => setAction(null)}>
              Đóng thao tác
            </Button>
          </div>
        </form>
      )}
      <div className="flex items-center justify-between">
        <h3 className="font-semibold">Các lượt đã ghi nhận ({data.data?.totalItems ?? 0})</h3>
        <Button variant="outline" disabled={busy} onClick={() => void refresh()}>
          Tải lại sổ
        </Button>
      </div>
      {data.isPending && <p>Đang tải sổ đến quầy…</p>}
      {data.isError && <p role="alert">Không tải được sổ. Kiểm tra quyền và bấm tải lại.</p>}
      {data.data?.items.map((row) => (
        <article key={row.id} className="space-y-3 rounded-xl border bg-white p-4">
          <div className="flex flex-wrap justify-between gap-2">
            <div>
              <h4 className="font-semibold">
                {row.guestName} · {row.peopleCount} người
              </h4>
              <p className="text-xs text-muted-foreground">
                Đến quầy lúc {new Date(row.arrivedAt).toLocaleString("vi-VN")}
              </p>
            </div>
            <span
              className={
                row.status === "EXCEPTION_ENTRY"
                  ? "rounded-full bg-red-100 px-3 py-1 text-sm text-red-900"
                  : "rounded-full bg-amber-50 px-3 py-1 text-sm"
              }
            >
              {labels[row.status]}
            </span>
          </div>
          {row.note && <p className="text-sm">{row.note}</p>}
          {row.status === "OFFICIAL" && (
            <p className="text-sm text-emerald-800">
              {row.officialCheckedIn} người hiện có check-in chính thức được liên kết. Không cộng
              thêm {row.peopleCount} người từ sổ vào attendance.
            </p>
          )}
          {row.decidedAt && (
            <p className="text-xs text-muted-foreground">
              Kết quả được xác nhận lúc {new Date(row.decidedAt).toLocaleString("vi-VN")}; người xác
              nhận và lý do được lưu trong nhật ký.
            </p>
          )}
          <div className="flex flex-wrap gap-2">
            {row.status === "WAITING" && (
              <>
                <Button disabled={busy} onClick={() => show(row, "ADMIT")}>
                  Tiếp nhận chính thức
                </Button>
                <Button variant="outline" disabled={busy} onClick={() => show(row, "NOT_ADMITTED")}>
                  Không tiếp nhận / Rời đi
                </Button>
                {isOwner && (
                  <Button
                    variant="outline"
                    disabled={busy}
                    onClick={() => show(row, "EXCEPTION_ENTRY")}
                  >
                    Đã vào ngoài hạn mức
                  </Button>
                )}
                <Button variant="outline" disabled={busy} onClick={() => show(row, "EDIT")}>
                  Sửa ghi nhận
                </Button>
              </>
            )}
            {row.status === "NOT_ADMITTED" && (
              <Button variant="outline" disabled={busy} onClick={() => show(row, "WAITING")}>
                Mở lại chờ tiếp nhận
              </Button>
            )}
            {(row.status !== "EXCEPTION_ENTRY" || isOwner) && (
              <Button variant="outline" disabled={busy} onClick={() => show(row, "DELETE")}>
                Hủy bản ghi sai
              </Button>
            )}
          </div>
        </article>
      ))}
      <div className="flex items-center justify-between">
        <Button
          variant="outline"
          disabled={page === 1 || busy}
          onClick={() => setPage((p) => p - 1)}
        >
          Trước
        </Button>
        <span>Trang {page}</span>
        <Button
          variant="outline"
          disabled={busy || page * 20 >= (data.data?.totalItems ?? 0)}
          onClick={() => setPage((p) => p + 1)}
        >
          Sau
        </Button>
      </div>
    </section>
  );
}
