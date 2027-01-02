"use client";

import { useMemo, useState } from "react";
import {
  ArrowRight,
  Camera,
  CheckCircle2,
  Columns2,
  Download,
  GitCompareArrows,
  History,
  Layers,
  LayoutGrid,
  LoaderCircle,
  Map as MapIcon,
  Search,
  Sparkles,
  Table2,
  UserMinus,
  UserPlus,
} from "lucide-react";
import { Button } from "@/shared/ui/button";
import type {
  SeatingBaseline,
  SeatingComparison,
  SeatingGuestComparison,
  SeatingPlan,
} from "../api/planning-seating.api";
import {
  comparisonChangeLabel,
  filterComparisonGuests,
  tableStatusBadge,
  type ComparisonGuestFilter,
} from "../utils/seating-comparison";
import { buildComparisonVisualModel } from "../utils/seating-visual-diff";
import { SeatingVisualComparisonWorkspace } from "./seating-comparison-floor-map";

function formatCapturedAt(iso: string | null | undefined): string {
  if (!iso) return "";
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  return new Intl.DateTimeFormat("vi-VN", {
    hour: "2-digit",
    minute: "2-digit",
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
  }).format(date);
}

function triggerLabel(trigger: string | null | undefined): string {
  if (trigger === "AUTO_ON_RECEPTION_START") {
    return "Tự động chốt khi bắt đầu đón khách";
  }
  return "Chốt mốc thủ công";
}

function changePillClasses(kind: SeatingGuestComparison["changeKind"]): string {
  switch (kind) {
    case "MOVED_TABLE":
      return "border-sky-200 bg-sky-50 text-sky-800";
    case "ADDED_NEW":
      return "border-amber-200 bg-amber-50 text-amber-900";
    case "REMOVED_OR_RELEASED":
      return "border-rose-200 bg-rose-50 text-rose-800";
    default:
      return "border-emerald-200 bg-emerald-50 text-emerald-800";
  }
}

export function SeatingComparisonView({
  mode,
  officialPlan,
  baseline,
  comparison,
  loading,
  capturing,
  canCapture,
  onCaptureBaseline,
  onExportComparisonExcel,
  onBackToOfficial,
}: {
  mode: "baseline" | "comparison";
  officialPlan: SeatingPlan;
  baseline: SeatingBaseline | null | undefined;
  comparison: SeatingComparison | null | undefined;
  loading: boolean;
  capturing: boolean;
  canCapture: boolean;
  onCaptureBaseline: (confirmOverwrite?: boolean) => void;
  onExportComparisonExcel: () => void;
  onBackToOfficial: () => void;
}) {
  const [guestFilter, setGuestFilter] = useState<ComparisonGuestFilter>("changes");
  const [search, setSearch] = useState("");
  const [baselineDisplay, setBaselineDisplay] = useState<"map" | "list">("map");
  const [comparisonDisplay, setComparisonDisplay] = useState<
    "side-by-side" | "overlay" | "details"
  >("side-by-side");
  const [highlightedGuest, setHighlightedGuest] = useState<SeatingGuestComparison | null>(null);
  const [focusedTableId, setFocusedTableId] = useState<string | null>(null);

  const visualModel = useMemo(
    () => buildComparisonVisualModel(baseline, officialPlan, comparison),
    [baseline, officialPlan, comparison],
  );

  const filteredGuests = useMemo(
    () => filterComparisonGuests(comparison?.guests ?? [], guestFilter, search),
    [comparison?.guests, guestFilter, search],
  );

  const movedGuestsQuickList = useMemo(
    () => (comparison?.guests ?? []).filter((g) => g.changeKind === "MOVED_TABLE"),
    [comparison?.guests],
  );

  if (loading) {
    return (
      <div className="flex flex-1 items-center justify-center p-10 text-sm text-muted-foreground">
        <LoaderCircle className="mr-2 size-4 animate-spin text-primary" aria-hidden="true" />
        Đang tải dữ liệu sơ đồ dự kiến &amp; đối chiếu...
      </div>
    );
  }

  if (!baseline && !comparison?.summary.hasBaseline) {
    return (
      <div className="flex flex-1 items-center justify-center p-6">
        <div className="max-w-md space-y-4 rounded-2xl border bg-card p-6 text-center shadow-sm">
          <div className="mx-auto grid size-12 place-items-center rounded-full bg-primary/10 text-primary">
            <History className="size-6" aria-hidden="true" />
          </div>
          <div className="space-y-1.5">
            <h3 className="text-base font-semibold text-foreground">
              Chưa có mốc Sơ đồ dự kiến ban đầu
            </h3>
            <p className="text-xs leading-relaxed text-muted-foreground">
              Khi bấm <strong>Bắt đầu đón khách</strong>, hệ thống sẽ tự động chụp lại sơ đồ hiện
              tại làm mốc <strong>Dự kiến (Gợi ý)</strong>. Bạn cũng có thể chốt mốc thủ công ngay
              bây giờ trước ngày cưới.
            </p>
          </div>
          <div className="flex flex-wrap justify-center gap-2">
            <Button variant="outline" size="sm" onClick={onBackToOfficial}>
              Về sơ đồ hiện tại
            </Button>
            {canCapture && (
              <Button size="sm" disabled={capturing} onClick={() => onCaptureBaseline(false)}>
                <Camera className="mr-1.5 size-3.5" aria-hidden="true" />
                {capturing ? "Đang lưu mốc..." : "Chốt mốc sơ đồ dự kiến"}
              </Button>
            )}
          </div>
        </div>
      </div>
    );
  }

  if (mode === "baseline" && baseline) {
    const assignmentsByTable = new Map<string, SeatingBaseline["snapshot"]["assignments"]>();
    for (const a of baseline.snapshot.assignments) {
      const list = assignmentsByTable.get(a.tableId) ?? [];
      list.push(a);
      assignmentsByTable.set(a.tableId, list);
    }

    return (
      <div className="flex-1 overflow-y-auto p-4 sm:p-6">
        <div className="mx-auto max-w-[1600px] space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-amber-200/80 bg-amber-50/70 px-4 py-3 text-xs text-amber-950">
            <div className="flex items-center gap-2.5">
              <History className="size-4 shrink-0 text-amber-700" aria-hidden="true" />
              <div>
                <p className="font-semibold">
                  Sơ đồ dự kiến ban đầu (Chỉ đọc · Phiên bản #{baseline.meta.sourcePlanVersion})
                </p>
                <p className="text-[11px] text-amber-900/80">
                  {triggerLabel(baseline.meta.trigger)} · Lúc{" "}
                  {formatCapturedAt(baseline.meta.capturedAt)} ·{" "}
                  {baseline.snapshot.assignments.length} khách đã xếp trên{" "}
                  {baseline.snapshot.tables.length} bàn
                </p>
              </div>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <div
                role="tablist"
                aria-label="Kiểu xem sơ đồ dự kiến"
                className="inline-flex rounded-full border border-amber-300/80 bg-white/80 p-0.5 text-[11px]"
              >
                <button
                  type="button"
                  role="tab"
                  aria-selected={baselineDisplay === "map"}
                  onClick={() => setBaselineDisplay("map")}
                  className={`inline-flex items-center gap-1 rounded-full px-2.5 py-1 font-medium transition-colors ${
                    baselineDisplay === "map"
                      ? "bg-amber-700 text-white"
                      : "text-amber-950 hover:bg-amber-100/80"
                  }`}
                >
                  <MapIcon className="size-3" aria-hidden="true" />
                  Sơ đồ 2D
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={baselineDisplay === "list"}
                  onClick={() => setBaselineDisplay("list")}
                  className={`inline-flex items-center gap-1 rounded-full px-2.5 py-1 font-medium transition-colors ${
                    baselineDisplay === "list"
                      ? "bg-amber-700 text-white"
                      : "text-amber-950 hover:bg-amber-100/80"
                  }`}
                >
                  <LayoutGrid className="size-3" aria-hidden="true" />
                  Danh sách
                </button>
              </div>
              {canCapture && (
                <Button
                  size="sm"
                  variant="outline"
                  disabled={capturing}
                  onClick={() => onCaptureBaseline(false)}
                >
                  <Camera className="mr-1.5 size-3.5" aria-hidden="true" />
                  Chụp lại mốc
                </Button>
              )}
              <Button size="sm" onClick={onBackToOfficial}>
                Về sơ đồ chính thức
              </Button>
            </div>
          </div>

          {baselineDisplay === "map" ? (
            <SeatingVisualComparisonWorkspace
              mode="baseline"
              model={visualModel}
              highlightedGuest={null}
              onClearHighlightedGuest={() => {}}
              onHighlightGuest={() => {}}
            />
          ) : (
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {baseline.snapshot.tables.map((table) => {
                const seats = (assignmentsByTable.get(table.id) ?? []).sort(
                  (a, b) => a.seatNumber - b.seatNumber,
                );
                return (
                  <div key={table.id} className="rounded-2xl border bg-card p-4 shadow-2xs">
                    <div className="flex items-center justify-between gap-2 border-b pb-2.5">
                      <div>
                        <h4 className="text-sm font-semibold text-foreground">{table.name}</h4>
                        <p className="text-[11px] text-muted-foreground">
                          {table.isReserve
                            ? "Bàn dự phòng"
                            : table.side === "GROOM"
                              ? "Nhà trai"
                              : table.side === "BRIDE"
                                ? "Nhà gái"
                                : "Chung"}
                        </p>
                      </div>
                      <span className="rounded-full bg-stone-100 px-2.5 py-0.5 text-xs font-semibold text-stone-700 tabular-nums">
                        {seats.length}/{table.capacity} ghế
                      </span>
                    </div>
                    {seats.length === 0 ? (
                      <p className="py-4 text-center text-xs text-muted-foreground">
                        Chưa xếp khách ở bản dự kiến
                      </p>
                    ) : (
                      <ol className="mt-2.5 space-y-1.5 text-xs">
                        {seats.map((seat) => (
                          <li
                            key={seat.guestId}
                            className="flex items-center justify-between gap-2 rounded-lg bg-stone-50 px-2.5 py-1.5"
                          >
                            <span className="truncate font-medium text-foreground">
                              <span className="mr-1.5 font-mono text-[11px] text-muted-foreground">
                                #{seat.seatNumber}
                              </span>
                              {seat.displayName}
                            </span>
                          </li>
                        ))}
                      </ol>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>
    );
  }

  const summary = comparison?.summary;
  if (!comparison || !summary) return null;

  return (
    <div className="flex-1 overflow-y-auto p-4 sm:p-6">
      <div className="mx-auto max-w-[1600px] space-y-5">
        {/* Header Banner */}
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border bg-card px-4 py-3.5 shadow-2xs">
          <div className="flex items-center gap-2.5">
            <div className="grid size-9 place-items-center rounded-xl bg-primary/10 text-primary">
              <GitCompareArrows className="size-4.5" aria-hidden="true" />
            </div>
            <div>
              <h3 className="text-sm font-semibold text-foreground">
                So sánh Sơ đồ dự kiến (Gợi ý) ↔ Sơ đồ chính thức (Thực tế)
              </h3>
              <p className="text-xs text-muted-foreground">
                {triggerLabel(summary.trigger)} · Chốt lúc {formatCapturedAt(summary.capturedAt)}
              </p>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Button size="sm" variant="outline" onClick={onExportComparisonExcel}>
              <Download className="mr-1.5 size-3.5" aria-hidden="true" />
              Xuất Excel đối chiếu
            </Button>
            <Button size="sm" onClick={onBackToOfficial}>
              Về sơ đồ chính thức
            </Button>
          </div>
        </div>

        {/* KPI Cards */}
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <div className="rounded-2xl border bg-card p-4">
            <p className="flex items-center gap-1.5 text-xs font-medium text-muted-foreground">
              <CheckCircle2 className="size-3.5 text-emerald-600" aria-hidden="true" />
              Ngồi đúng bàn dự kiến
            </p>
            <p className="mt-1.5 text-2xl font-bold text-emerald-700 tabular-nums">
              {summary.adherenceRate != null ? `${summary.adherenceRate}%` : "—"}
            </p>
            <p className="mt-0.5 text-[11px] text-muted-foreground tabular-nums">
              {summary.stayedAtPlannedTableCount}/{summary.plannedSeatedCount} khách giữ nguyên bàn
            </p>
          </div>

          <div className="rounded-2xl border bg-card p-4">
            <p className="flex items-center gap-1.5 text-xs font-medium text-muted-foreground">
              <GitCompareArrows className="size-3.5 text-sky-600" aria-hidden="true" />
              Đổi bàn thực tế
            </p>
            <p className="mt-1.5 text-2xl font-bold text-sky-700 tabular-nums">
              {summary.movedTableCount}
            </p>
            <p className="mt-0.5 text-[11px] text-muted-foreground">
              Chuyển nhóm hoặc gộp mâm ngày tiệc
            </p>
          </div>

          <div className="rounded-2xl border bg-card p-4">
            <p className="flex items-center gap-1.5 text-xs font-medium text-muted-foreground">
              <UserPlus className="size-3.5 text-amber-600" aria-hidden="true" />
              Phát sinh / Xếp thêm mới
            </p>
            <p className="mt-1.5 text-2xl font-bold text-amber-700 tabular-nums">
              +{summary.newlySeatedCount}
            </p>
            <p className="mt-0.5 text-[11px] text-muted-foreground tabular-nums">
              Tổng chính thức: {summary.officialSeatedCount} chỗ ({summary.actualCheckedInCount} đã
              đến)
            </p>
          </div>

          <div className="rounded-2xl border bg-card p-4">
            <p className="flex items-center gap-1.5 text-xs font-medium text-muted-foreground">
              <UserMinus className="size-3.5 text-rose-600" aria-hidden="true" />
              Biến động mâm bàn
            </p>
            <p className="mt-1.5 text-2xl font-bold text-foreground tabular-nums">
              {summary.officialActiveTables} / {summary.plannedActiveTables} bàn
            </p>
            <p className="mt-0.5 text-[11px] text-muted-foreground tabular-nums">
              Mở thêm {summary.openedReserveTables} · Gộp trống {summary.mergedEmptyTables} · Rời
              ghế {summary.removedOrReleasedCount}
            </p>
          </div>
        </div>

        {/* Comparison Sub-view Switcher */}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div
            role="tablist"
            aria-label="Chế độ xem đối chiếu sơ đồ"
            className="inline-flex flex-wrap rounded-full border bg-card p-1 text-xs shadow-2xs"
          >
            <button
              type="button"
              role="tab"
              aria-selected={comparisonDisplay === "side-by-side"}
              onClick={() => setComparisonDisplay("side-by-side")}
              className={`inline-flex items-center gap-1.5 rounded-full px-3.5 py-1.5 font-medium transition-colors ${
                comparisonDisplay === "side-by-side"
                  ? "bg-primary text-primary-foreground shadow-2xs"
                  : "text-muted-foreground hover:bg-muted hover:text-foreground"
              }`}
            >
              <Columns2 className="size-3.5" aria-hidden="true" />
              Song song (2 sơ đồ)
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={comparisonDisplay === "overlay"}
              onClick={() => setComparisonDisplay("overlay")}
              className={`inline-flex items-center gap-1.5 rounded-full px-3.5 py-1.5 font-medium transition-colors ${
                comparisonDisplay === "overlay"
                  ? "bg-primary text-primary-foreground shadow-2xs"
                  : "text-muted-foreground hover:bg-muted hover:text-foreground"
              }`}
            >
              <Layers className="size-3.5" aria-hidden="true" />
              Sơ đồ biến động
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={comparisonDisplay === "details"}
              onClick={() => setComparisonDisplay("details")}
              className={`inline-flex items-center gap-1.5 rounded-full px-3.5 py-1.5 font-medium transition-colors ${
                comparisonDisplay === "details"
                  ? "bg-primary text-primary-foreground shadow-2xs"
                  : "text-muted-foreground hover:bg-muted hover:text-foreground"
              }`}
            >
              <Table2 className="size-3.5" aria-hidden="true" />
              Bảng chi tiết ({comparison.guests.length})
            </button>
          </div>

          {comparisonDisplay !== "details" && movedGuestsQuickList.length > 0 && (
            <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
              <span className="font-medium text-muted-foreground">Soi nhanh khách đổi bàn:</span>
              {movedGuestsQuickList.slice(0, 5).map((g, i) => {
                const active = highlightedGuest?.guestId && highlightedGuest.guestId === g.guestId;
                return (
                  <button
                    key={`quick-moved-${g.guestId ?? i}`}
                    type="button"
                    onClick={() => setHighlightedGuest(active ? null : g)}
                    className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 font-medium transition-colors ${
                      active
                        ? "border-sky-500 bg-sky-600 text-white"
                        : "border-sky-200 bg-sky-50 text-sky-900 hover:bg-sky-100"
                    }`}
                  >
                    <span className="max-w-28 truncate">{g.displayName}</span>
                    <span className="tabular-nums opacity-85">
                      {g.plannedTableName}→{g.officialTableName}
                    </span>
                  </button>
                );
              })}
              {movedGuestsQuickList.length > 5 && (
                <button
                  type="button"
                  onClick={() => {
                    setGuestFilter("MOVED_TABLE");
                    setComparisonDisplay("details");
                  }}
                  className="rounded-full border border-border bg-card px-2 py-0.5 font-medium text-muted-foreground hover:bg-muted"
                >
                  +{movedGuestsQuickList.length - 5} khác
                </button>
              )}
            </div>
          )}
        </div>

        {/* Visual Floor Map Modes */}
        {comparisonDisplay !== "details" ? (
          <SeatingVisualComparisonWorkspace
            key={focusedTableId ?? "workspace"}
            mode={comparisonDisplay}
            model={visualModel}
            highlightedGuest={highlightedGuest}
            onClearHighlightedGuest={() => setHighlightedGuest(null)}
            onHighlightGuest={(g) => setHighlightedGuest(g)}
            initialSelectedTableId={focusedTableId}
          />
        ) : (
          <>
            {/* Per-Table Diff Grid */}
            <section className="space-y-3">
              <h4 className="text-sm font-semibold text-foreground">
                Biến động theo từng bàn ({comparison.tables.length} bàn)
              </h4>
              <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                {comparison.tables.map((t) => {
                  const badge = tableStatusBadge(t.status);
                  const delta = t.officialCount - t.plannedCount;
                  return (
                    <button
                      key={t.tableId}
                      type="button"
                      onClick={() => {
                        setFocusedTableId(t.tableId);
                        setHighlightedGuest(null);
                        setComparisonDisplay("side-by-side");
                      }}
                      className="rounded-2xl border bg-card p-3.5 text-left text-xs transition-colors hover:border-primary/40 hover:bg-stone-50/70"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-sm font-semibold text-foreground">{t.tableName}</span>
                        <span
                          className={`rounded-full border px-2 py-0.5 text-[10.5px] font-semibold ${badge.className}`}
                        >
                          {badge.label}
                        </span>
                      </div>
                      <div className="mt-2.5 grid grid-cols-3 gap-2 rounded-xl bg-stone-50 p-2 text-center tabular-nums">
                        <div>
                          <p className="text-[10px] text-muted-foreground">Dự kiến</p>
                          <p className="font-semibold text-foreground">{t.plannedCount}</p>
                        </div>
                        <div>
                          <p className="text-[10px] text-muted-foreground">Chính thức</p>
                          <p className="font-semibold text-foreground">
                            {t.officialCount}
                            {delta !== 0 && (
                              <span
                                className={`ml-1 text-[10px] ${delta > 0 ? "text-amber-700" : "text-rose-700"}`}
                              >
                                ({delta > 0 ? `+${delta}` : delta})
                              </span>
                            )}
                          </p>
                        </div>
                        <div>
                          <p className="text-[10px] text-muted-foreground">Đã đến</p>
                          <p className="font-semibold text-emerald-700">{t.checkedInCount}</p>
                        </div>
                      </div>
                      {(t.movedInCount > 0 || t.movedOutCount > 0 || t.newlyAddedCount > 0) && (
                        <div className="mt-2 flex flex-wrap gap-1.5 text-[10.5px]">
                          {t.movedInCount > 0 && (
                            <span className="rounded-md bg-sky-50 px-1.5 py-0.5 font-medium text-sky-800">
                              +{t.movedInCount} chuyển vào
                            </span>
                          )}
                          {t.movedOutCount > 0 && (
                            <span className="rounded-md bg-rose-50 px-1.5 py-0.5 font-medium text-rose-800">
                              -{t.movedOutCount} rời bàn
                            </span>
                          )}
                          {t.newlyAddedCount > 0 && (
                            <span className="rounded-md bg-amber-50 px-1.5 py-0.5 font-medium text-amber-900">
                              +{t.newlyAddedCount} mới xếp
                            </span>
                          )}
                        </div>
                      )}
                    </button>
                  );
                })}
              </div>
            </section>

            {/* Per-Guest Diff Table */}
            <section className="space-y-3 rounded-2xl border bg-card p-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <h4 className="text-sm font-semibold text-foreground">
                  Chi tiết đối chiếu theo từng khách ({filteredGuests.length})
                </h4>
                <div className="relative w-full sm:w-64">
                  <Search
                    className="pointer-events-none absolute left-2.5 top-1/2 size-3.5 -translate-y-1/2 text-muted-foreground"
                    aria-hidden="true"
                  />
                  <input
                    type="search"
                    value={search}
                    onChange={(e) => setSearch(e.target.value)}
                    placeholder="Tìm tên khách hoặc tên bàn..."
                    className="h-8 w-full rounded-full border border-border bg-background pl-8 pr-3 text-xs focus:border-primary focus:outline-none"
                  />
                </div>
              </div>

              <div className="flex flex-wrap gap-1.5">
                {(
                  [
                    [
                      "changes",
                      `Có thay đổi (${summary.movedTableCount + summary.newlySeatedCount + summary.removedOrReleasedCount})`,
                    ],
                    ["MOVED_TABLE", `Đổi bàn (${summary.movedTableCount})`],
                    ["ADDED_NEW", `Phát sinh mới (${summary.newlySeatedCount})`],
                    ["REMOVED_OR_RELEASED", `Rời ghế (${summary.removedOrReleasedCount})`],
                    ["UNCHANGED", `Đúng dự kiến (${summary.stayedAtPlannedTableCount})`],
                    ["all", `Tất cả (${comparison.guests.length})`],
                  ] as const
                ).map(([key, label]) => (
                  <button
                    key={key}
                    type="button"
                    onClick={() => setGuestFilter(key)}
                    className={`rounded-full border px-2.5 py-1 text-xs font-medium transition-colors ${
                      guestFilter === key
                        ? "border-primary bg-primary/10 text-primary"
                        : "border-border bg-background text-muted-foreground hover:bg-muted"
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>

              {filteredGuests.length === 0 ? (
                <div className="flex flex-col items-center justify-center py-8 text-center text-xs text-muted-foreground">
                  <Sparkles className="mb-1.5 size-5 text-emerald-600" aria-hidden="true" />
                  Không có khách nào khớp bộ lọc hiện tại.
                </div>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs">
                    <thead>
                      <tr className="border-b text-[11px] text-muted-foreground">
                        <th className="py-2 pr-3 font-medium">Khách mời</th>
                        <th className="px-3 py-2 font-medium">Dự kiến (Gợi ý)</th>
                        <th className="px-3 py-2 font-medium">Chính thức (Thực tế)</th>
                        <th className="px-3 py-2 font-medium">Check-in</th>
                        <th className="py-2 pl-3 font-medium">Biến động</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-border/50">
                      {filteredGuests.map((g, idx) => (
                        <tr
                          key={`${g.guestId ?? g.arrivalId ?? g.displayName}-${idx}`}
                          onClick={() => {
                            setHighlightedGuest(g);
                            setFocusedTableId(g.officialTableId ?? g.plannedTableId ?? null);
                            setComparisonDisplay("side-by-side");
                          }}
                          className="cursor-pointer transition-colors hover:bg-sky-50/50"
                          title="Bấm để xem vị trí khách này trên 2 sơ đồ"
                        >
                          <td className="py-2.5 pr-3">
                            <p className="font-medium text-foreground">{g.displayName}</p>
                            {g.invitationName && g.invitationName !== g.displayName && (
                              <p className="text-[11px] text-muted-foreground">
                                {g.invitationName}
                              </p>
                            )}
                          </td>
                          <td className="px-3 py-2.5 tabular-nums text-muted-foreground">
                            {g.plannedTableName
                              ? `${g.plannedTableName}${g.plannedSeatNumber ? ` · G${g.plannedSeatNumber}` : ""}`
                              : "—"}
                          </td>
                          <td className="px-3 py-2.5 font-medium tabular-nums text-foreground">
                            {g.officialTableName ? (
                              <span className="inline-flex items-center gap-1">
                                {g.changeKind === "MOVED_TABLE" && (
                                  <ArrowRight className="size-3 text-sky-600" aria-hidden="true" />
                                )}
                                {g.officialTableName}
                                {g.officialSeatNumber ? ` · G${g.officialSeatNumber}` : ""}
                              </span>
                            ) : (
                              <span className="text-muted-foreground">Chưa xếp / Đã trả ghế</span>
                            )}
                          </td>
                          <td className="px-3 py-2.5">
                            {g.isCheckedIn ? (
                              <span className="rounded-full bg-emerald-50 px-2 py-0.5 text-[10.5px] font-semibold text-emerald-700">
                                Đã đến
                              </span>
                            ) : (
                              <span className="rounded-full bg-stone-100 px-2 py-0.5 text-[10.5px] font-medium text-stone-600">
                                Chưa đến
                              </span>
                            )}
                          </td>
                          <td className="py-2.5 pl-3">
                            <span
                              className={`inline-flex rounded-full border px-2 py-0.5 text-[10.5px] font-semibold ${changePillClasses(g.changeKind)}`}
                            >
                              {comparisonChangeLabel(g.changeKind, g.isWalkIn)}
                            </span>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </section>
          </>
        )}
      </div>
    </div>
  );
}
