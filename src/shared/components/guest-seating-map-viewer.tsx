"use client";

import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type PointerEvent,
  type ReactNode,
  type WheelEvent,
} from "react";
import {
  Crosshair,
  LoaderCircle,
  MapPin,
  Maximize2,
  Minus,
  Plus,
  QrCode,
  Sparkles,
  Users,
  X,
} from "lucide-react";
import { useTranslation } from "react-i18next";
import { defaultLanguage, isLanguage, type Language } from "@/i18n/config";
import {
  buildTableWayfindingHint,
  computeGuestFloorScene,
  seatPositionsForShape,
  type GuestMapReception,
  type PositionedGuestTable,
} from "../lib/guest-seating-map";

const MIN_ZOOM = 0.35;
const MAX_ZOOM = 2.4;

function clampZoom(value: number) {
  return Math.max(MIN_ZOOM, Math.min(MAX_ZOOM, value));
}

function TableSeatPopover({
  table,
  guestMembers,
  onClose,
}: {
  table: PositionedGuestTable;
  guestMembers: Array<{ name: string; seatNumber: number | null }>;
  onClose: () => void;
}) {
  const { t } = useTranslation("guests");
  const dots = useMemo(
    () => seatPositionsForShape(table.shape, table.capacity),
    [table.capacity, table.shape],
  );
  const mySeatSet = useMemo(() => new Set(table.mySeatNumbers), [table.mySeatNumbers]);

  return (
    <div
      className="fixed inset-0 z-[95] grid place-items-center bg-black/45 p-4"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label={t("seatingMap.seatPopoverTitle", { table: table.name })}
        className="w-full max-w-sm rounded-2xl border border-border bg-card p-5 text-foreground shadow-2xl"
      >
        <div className="flex items-start justify-between gap-3">
          <div>
            <p className="text-xs font-semibold uppercase tracking-wide text-primary">
              {t("seatingMap.yourTableBadge")}
            </p>
            <h3 className="mt-0.5 font-display text-xl font-semibold">
              {t("seatingMap.seatPopoverTitle", { table: table.name })}
            </h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label={t("closeDialog")}
            className="grid size-9 place-items-center rounded-full text-muted-foreground hover:bg-muted hover:text-foreground"
          >
            <X className="size-4" aria-hidden="true" />
          </button>
        </div>

        <div className="mt-4 flex justify-center rounded-xl border bg-stone-50/80 p-3">
          <svg viewBox="-115 -115 230 230" className="size-56 max-w-full" aria-hidden="true">
            {table.shape === "twoSided" || table.shape === "fourSided" ? (
              <rect
                x={-76}
                y={-40}
                width={152}
                height={80}
                rx={16}
                className="fill-white stroke-primary/50"
                strokeWidth={2.5}
              />
            ) : (
              <circle
                cx={0}
                cy={0}
                r={52}
                className="fill-white stroke-primary/50"
                strokeWidth={2.5}
              />
            )}

            <text
              x={0}
              y={4}
              textAnchor="middle"
              className="fill-foreground text-[13px] font-semibold"
            >
              {table.name}
            </text>

            {dots.map((dot) => {
              const mine = mySeatSet.has(dot.seatNumber);
              return (
                <g key={dot.seatNumber} transform={`translate(${dot.x}, ${dot.y})`}>
                  <circle
                    r={mine ? 15 : 12}
                    className={mine ? "fill-primary stroke-white" : "fill-muted stroke-border"}
                    strokeWidth={mine ? 2.5 : 1.5}
                  />
                  <text
                    y={4}
                    textAnchor="middle"
                    className={
                      mine
                        ? "fill-primary-foreground text-[11px] font-bold"
                        : "fill-muted-foreground text-[10px] font-medium"
                    }
                  >
                    {dot.seatNumber}
                  </text>
                </g>
              );
            })}
          </svg>
        </div>

        <div className="mt-3 flex items-center justify-center gap-4 text-xs text-muted-foreground">
          <span className="inline-flex items-center gap-1.5">
            <span className="size-3 rounded-full bg-primary" />
            {t("seatingMap.yourSeatLabel")}
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="size-3 rounded-full border border-border bg-muted" />
            {t("seatingMap.otherSeatLabel")}
          </span>
        </div>

        {guestMembers.length > 0 && (
          <ul className="mt-3 space-y-1.5 text-xs">
            {guestMembers.map((member, idx) => (
              <li
                key={`${member.name}-${member.seatNumber ?? idx}`}
                className="flex items-center justify-between rounded-lg bg-primary/5 px-3 py-2"
              >
                <span className="font-medium text-foreground">{member.name}</span>
                <span className="font-semibold text-primary">
                  {member.seatNumber ? t("seatNumber", { number: member.seatNumber }) : table.name}
                </span>
              </li>
            ))}
          </ul>
        )}

        <p className="mt-3 text-[11px] leading-relaxed text-muted-foreground">
          {t("seatingMap.seatPopoverHint")}
        </p>
      </div>
    </div>
  );
}

export function GuestSeatingMapViewer({
  open,
  onClose,
  receptions,
  loading = false,
  error = null,
  onRetry,
  onShowQr,
  headerExtra,
}: {
  open: boolean;
  onClose: () => void;
  receptions: GuestMapReception[];
  loading?: boolean;
  error?: string | null;
  onRetry?: () => void;
  onShowQr?: () => void;
  headerExtra?: ReactNode;
}) {
  const { t, i18n } = useTranslation("guests");
  const language: Language = isLanguage(i18n.resolvedLanguage)
    ? i18n.resolvedLanguage
    : defaultLanguage;

  const [activeReceptionIdx, setActiveReceptionIdx] = useState(0);
  const [selectedTableId, setSelectedTableId] = useState<string | null>(null);
  const [zoom, setZoom] = useState(1);
  const [offset, setOffset] = useState({ x: 0, y: 0 });
  const [dragging, setDragging] = useState(false);

  const viewportRef = useRef<HTMLDivElement>(null);
  const dragRef = useRef<{
    pointerId: number;
    startX: number;
    startY: number;
    originX: number;
    originY: number;
    moved: boolean;
  } | null>(null);
  const activePointersRef = useRef<Map<number, { x: number; y: number }>>(new Map());
  const pinchStartRef = useRef<{ distance: number; zoom: number } | null>(null);

  const safeReceptionIdx = activeReceptionIdx < receptions.length ? activeReceptionIdx : 0;
  const currentReception = receptions[safeReceptionIdx] ?? null;

  const scene = useMemo(
    () => (currentReception ? computeGuestFloorScene(currentReception) : null),
    [currentReception],
  );

  const myTables = useMemo(
    () => (scene ? scene.tables.filter((table) => table.isMyTable) : []),
    [scene],
  );

  const primaryMyTable = myTables[0] ?? null;

  const focusPoint = useCallback((targetX: number, targetY: number, targetZoom: number) => {
    const container = viewportRef.current;
    if (!container) return;
    const rect = container.getBoundingClientRect();
    if (rect.width === 0 || rect.height === 0) return;
    const clamped = clampZoom(targetZoom);
    setZoom(clamped);
    setOffset({
      x: rect.width / 2 - targetX * clamped,
      y: rect.height / 2 - targetY * clamped,
    });
  }, []);

  const fitFullHall = useCallback(() => {
    const container = viewportRef.current;
    if (!container || !scene) return;
    const rect = container.getBoundingClientRect();
    if (rect.width === 0 || rect.height === 0) return;
    const scaleX = (rect.width - 32) / scene.bounds.width;
    const scaleY = (rect.height - 32) / scene.bounds.height;
    const fitZoom = clampZoom(Math.min(scaleX, scaleY, 1.15));
    const centerX = scene.bounds.minX + scene.bounds.width / 2;
    const centerY = scene.bounds.minY + scene.bounds.height / 2;
    focusPoint(centerX, centerY, fitZoom);
  }, [focusPoint, scene]);

  const focusTable = useCallback(
    (table: PositionedGuestTable) => {
      const container = viewportRef.current;
      const desiredZoom = container && container.clientWidth < 640 ? 0.72 : 0.88;
      focusPoint(table.cx, table.cy, desiredZoom);
    },
    [focusPoint],
  );

  // Auto-focus on guest's table (or fit entire hall) whenever modal opens or reception switches.
  useEffect(() => {
    if (!open || !scene) return;
    const frame = window.requestAnimationFrame(() => {
      if (primaryMyTable) {
        focusTable(primaryMyTable);
      } else {
        fitFullHall();
      }
    });
    return () => window.cancelAnimationFrame(frame);
  }, [fitFullHall, focusTable, open, primaryMyTable, scene]);

  useEffect(() => {
    if (!open) return;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        if (selectedTableId) {
          setSelectedTableId(null);
        } else {
          onClose();
        }
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => {
      document.body.style.overflow = previousOverflow;
      window.removeEventListener("keydown", onKeyDown);
    };
  }, [onClose, open, selectedTableId]);

  if (!open) return null;

  const activeSeats = (currentReception?.seats ?? []).filter((s) => s.status !== "UNUSED");
  const selectedTable =
    selectedTableId && scene
      ? (scene.tables.find((table) => table.id === selectedTableId) ?? null)
      : null;

  const wayfindingText =
    primaryMyTable && scene ? buildTableWayfindingHint(primaryMyTable, scene, language) : null;

  function handlePointerDown(event: PointerEvent<HTMLDivElement>) {
    if (event.button !== 0 && event.pointerType === "mouse") return;
    event.currentTarget.setPointerCapture(event.pointerId);
    activePointersRef.current.set(event.pointerId, { x: event.clientX, y: event.clientY });

    if (activePointersRef.current.size === 2) {
      const pts = [...activePointersRef.current.values()];
      const p0 = pts[0];
      const p1 = pts[1];
      if (p0 && p1) {
        pinchStartRef.current = {
          distance: Math.hypot(p1.x - p0.x, p1.y - p0.y),
          zoom,
        };
      }
      dragRef.current = null;
      setDragging(false);
      return;
    }

    dragRef.current = {
      pointerId: event.pointerId,
      startX: event.clientX,
      startY: event.clientY,
      originX: offset.x,
      originY: offset.y,
      moved: false,
    };
    setDragging(true);
  }

  function handlePointerMove(event: PointerEvent<HTMLDivElement>) {
    if (activePointersRef.current.has(event.pointerId)) {
      activePointersRef.current.set(event.pointerId, { x: event.clientX, y: event.clientY });
    }

    if (activePointersRef.current.size === 2 && pinchStartRef.current) {
      const pts = [...activePointersRef.current.values()];
      const p0 = pts[0];
      const p1 = pts[1];
      if (p0 && p1 && pinchStartRef.current.distance > 0) {
        const dist = Math.hypot(p1.x - p0.x, p1.y - p0.y);
        const factor = dist / pinchStartRef.current.distance;
        setZoom(clampZoom(pinchStartRef.current.zoom * factor));
      }
      return;
    }

    const drag = dragRef.current;
    if (!drag || drag.pointerId !== event.pointerId) return;
    const dx = event.clientX - drag.startX;
    const dy = event.clientY - drag.startY;
    if (Math.abs(dx) > 4 || Math.abs(dy) > 4) {
      drag.moved = true;
    }
    setOffset({ x: drag.originX + dx, y: drag.originY + dy });
  }

  function handlePointerUp(event: PointerEvent<HTMLDivElement>) {
    activePointersRef.current.delete(event.pointerId);
    if (activePointersRef.current.size < 2) {
      pinchStartRef.current = null;
    }
    if (dragRef.current?.pointerId === event.pointerId) {
      dragRef.current = null;
      setDragging(false);
    }
  }

  function handleWheel(event: WheelEvent<HTMLDivElement>) {
    event.preventDefault();
    const factor = event.deltaY < 0 ? 1.12 : 0.89;
    const container = viewportRef.current;
    if (!container) {
      setZoom((prev) => clampZoom(prev * factor));
      return;
    }
    const rect = container.getBoundingClientRect();
    const cursorX = event.clientX - rect.left;
    const cursorY = event.clientY - rect.top;
    const nextZoom = clampZoom(zoom * factor);
    const ratio = nextZoom / zoom;
    setZoom(nextZoom);
    setOffset((prev) => ({
      x: cursorX - (cursorX - prev.x) * ratio,
      y: cursorY - (cursorY - prev.y) * ratio,
    }));
  }

  function objectLabel(type: string) {
    const key = `seatingMap.objects.${type}`;
    const translated = t(key);
    return translated === key ? type : translated;
  }

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={t("seatingMap.title")}
      data-testid="guest-seating-map-modal"
      className="fixed inset-0 z-[90] flex flex-col bg-background text-foreground"
    >
      {/* Top Header */}
      <header className="shrink-0 border-b bg-card px-4 py-3 shadow-2xs sm:px-6">
        <div className="mx-auto flex max-w-5xl flex-wrap items-center justify-between gap-3">
          <div className="flex min-w-0 items-center gap-3">
            <button
              type="button"
              onClick={onClose}
              aria-label={t("seatingMap.close")}
              className="grid size-10 shrink-0 place-items-center rounded-full border border-border bg-background text-foreground transition hover:bg-muted"
            >
              <X className="size-4" aria-hidden="true" />
            </button>
            <div className="min-w-0">
              <h2 className="truncate font-display text-lg font-semibold sm:text-xl">
                {t("seatingMap.title")}
                {currentReception ? ` · ${currentReception.receptionName}` : ""}
              </h2>
              {currentReception?.venueName && (
                <p className="truncate text-xs text-muted-foreground">
                  {currentReception.venueName}
                </p>
              )}
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {onShowQr && (
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onShowQr();
                }}
                className="inline-flex h-9 items-center gap-1.5 rounded-full border border-border bg-background px-3.5 text-xs font-semibold text-foreground transition hover:bg-muted"
              >
                <QrCode className="size-3.5 text-primary" aria-hidden="true" />
                {t("seatingMap.showQr")}
              </button>
            )}
          </div>
        </div>

        {headerExtra && <div className="mx-auto mt-3 max-w-5xl">{headerExtra}</div>}

        {receptions.length > 1 && (
          <div className="mx-auto mt-3 flex max-w-5xl flex-wrap gap-1.5" role="tablist">
            {receptions.map((rec, index) => (
              <button
                key={rec.receptionId ?? rec.receptionName}
                type="button"
                role="tab"
                aria-selected={index === safeReceptionIdx}
                onClick={() => {
                  setActiveReceptionIdx(index);
                  setSelectedTableId(null);
                }}
                className={`rounded-full border px-3 py-1 text-xs font-medium transition ${
                  index === safeReceptionIdx
                    ? "border-primary bg-primary/10 text-primary"
                    : "border-border bg-background text-muted-foreground hover:bg-muted"
                }`}
              >
                {rec.receptionName}
              </button>
            ))}
          </div>
        )}

        {wayfindingText ? (
          <div className="mx-auto mt-2.5 flex max-w-5xl flex-wrap items-center gap-2 rounded-xl border border-primary/25 bg-primary/5 px-3.5 py-2 text-xs text-foreground">
            <MapPin className="size-4 shrink-0 text-primary" aria-hidden="true" />
            <span className="font-semibold text-primary">{t("seatingMap.yourTableBadge")}:</span>
            <span className="truncate font-medium">{wayfindingText}</span>
            {activeSeats.some(
              (s) => s.plannedTableName && s.tableName && s.plannedTableName !== s.tableName,
            ) && (
              <span className="ml-auto inline-flex items-center gap-1 rounded-full border border-sky-200 bg-sky-50 px-2.5 py-0.5 text-[11px] font-semibold text-sky-800">
                Đã cập nhật chỗ ngồi:{" "}
                {activeSeats
                  .filter(
                    (s) => s.plannedTableName && s.tableName && s.plannedTableName !== s.tableName,
                  )
                  .map((s) => `${s.plannedTableName} → ${s.tableName}`)
                  .filter((v, i, arr) => arr.indexOf(v) === i)
                  .join(", ")}
              </span>
            )}
          </div>
        ) : (
          !loading &&
          !error &&
          currentReception && (
            <div className="mx-auto mt-2.5 flex max-w-5xl items-center gap-2 rounded-xl border border-amber-200 bg-amber-50/80 px-3.5 py-2 text-xs text-amber-950">
              <Sparkles className="size-4 shrink-0 text-amber-700" aria-hidden="true" />
              <span>{t("seatingMap.unassignedNotice")}</span>
            </div>
          )
        )}
      </header>

      {/* Interactive Floor Viewport */}
      <div
        ref={viewportRef}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onPointerCancel={handlePointerUp}
        onWheel={handleWheel}
        style={{ touchAction: "none" }}
        className={`relative flex-1 overflow-hidden bg-stone-50/80 select-none ${
          dragging ? "cursor-grabbing" : "cursor-grab"
        }`}
      >
        {loading ? (
          <div className="flex h-full items-center justify-center gap-2 text-sm text-muted-foreground">
            <LoaderCircle className="size-5 animate-spin" aria-hidden="true" />
            <span>{t("seatingMap.loading")}</span>
          </div>
        ) : error ? (
          <div className="flex h-full flex-col items-center justify-center gap-3 p-6 text-center text-sm">
            <p role="alert" className="text-foreground">
              {error}
            </p>
            {onRetry && (
              <button
                type="button"
                onClick={onRetry}
                className="rounded-lg border border-border bg-card px-4 py-2 text-xs font-medium hover:bg-muted"
              >
                {t("reload")}
              </button>
            )}
          </div>
        ) : !scene ? (
          <div className="flex h-full items-center justify-center p-6 text-center text-sm text-muted-foreground">
            {t("seatingNotPublished")}
          </div>
        ) : (
          <>
            <svg className="h-full w-full" aria-label={t("seatingMap.title")}>
              <defs>
                <pattern id="guest-floor-dots" width="24" height="24" patternUnits="userSpaceOnUse">
                  <circle cx="2" cy="2" r="1" fill="#d6d3d1" opacity="0.65" />
                </pattern>
              </defs>
              <rect width="100%" height="100%" fill="url(#guest-floor-dots)" />

              <g transform={`translate(${offset.x}, ${offset.y}) scale(${zoom})`}>
                {/* Zones */}
                {scene.zones.map((zone) => (
                  <g key={zone.side}>
                    <rect
                      x={zone.x}
                      y={zone.y}
                      width={zone.width}
                      height={zone.height}
                      rx={24}
                      fill={zone.side === "BRIDE" ? "#fff1f2" : "#eff6ff"}
                      fillOpacity={0.55}
                      stroke={zone.side === "BRIDE" ? "#fecdd3" : "#bfdbfe"}
                      strokeWidth={2}
                      strokeDasharray="8 6"
                    />
                    <text
                      x={zone.x + 20}
                      y={zone.y + 30}
                      fill={zone.side === "BRIDE" ? "#9f1239" : "#075985"}
                      className="text-[14px] font-semibold tracking-wide"
                    >
                      {zone.side === "BRIDE"
                        ? t("seatingMap.brideZone")
                        : t("seatingMap.groomZone")}
                    </text>
                  </g>
                ))}

                {/* Central aisle */}
                {scene.aisle && (
                  <g>
                    <rect
                      x={scene.aisle.x}
                      y={scene.aisle.y}
                      width={scene.aisle.width}
                      height={scene.aisle.height}
                      rx={20}
                      fill="#fafaf9"
                      fillOpacity={0.9}
                      stroke="#d6d3d1"
                      strokeWidth={1.5}
                      strokeDasharray="6 6"
                    />
                    <text
                      x={scene.aisle.x + scene.aisle.width / 2}
                      y={scene.aisle.y + 28}
                      textAnchor="middle"
                      fill="#78716c"
                      className="text-[12px] font-semibold uppercase tracking-wider"
                    >
                      {objectLabel("aisle")}
                    </text>
                  </g>
                )}

                {/* Stage */}
                <g>
                  <rect
                    x={scene.stage.x}
                    y={scene.stage.y}
                    width={scene.stage.width}
                    height={scene.stage.height}
                    rx={20}
                    fill="#3b2820"
                    fillOpacity={0.92}
                  />
                  <text
                    x={scene.stage.x + scene.stage.width / 2}
                    y={scene.stage.y + scene.stage.height / 2 + 5}
                    textAnchor="middle"
                    fill="#ffffff"
                    className="text-[16px] font-semibold tracking-wider uppercase"
                  >
                    {t("seatingMap.stage")}
                  </text>
                </g>

                {/* Decor objects */}
                {scene.objects.map((obj) => (
                  <g key={obj.id}>
                    <rect
                      x={obj.x}
                      y={obj.y}
                      width={obj.width}
                      height={obj.height}
                      rx={14}
                      fill="#f5f5f4"
                      stroke="#d6d3d1"
                      strokeWidth={1.5}
                    />
                    <text
                      x={obj.x + obj.width / 2}
                      y={obj.y + obj.height / 2 + 4}
                      textAnchor="middle"
                      className="fill-stone-600 text-[12px] font-medium"
                    >
                      {objectLabel(obj.type)}
                    </text>
                  </g>
                ))}

                {/* Tables */}
                {scene.tables.map((table) => {
                  const isMine = table.isMyTable;
                  const rx = table.width / 2;
                  const ry = table.height / 2;
                  const chairDots = seatPositionsForShape(table.shape, table.capacity);
                  const isRect = table.shape === "twoSided" || table.shape === "fourSided";
                  const bodyFill = isMine
                    ? undefined
                    : table.isReserve
                      ? "#f5f3ff"
                      : table.side === "BRIDE"
                        ? "#fff1f2"
                        : table.side === "GROOM"
                          ? "#f0f9ff"
                          : "#ffffff";
                  const bodyStroke = isMine
                    ? undefined
                    : table.isReserve
                      ? "#8b5cf6"
                      : table.side === "BRIDE"
                        ? "#fda4af"
                        : table.side === "GROOM"
                          ? "#7dd3fc"
                          : "#d6d3d1";
                  const textFill = isMine
                    ? undefined
                    : table.isReserve
                      ? "#5b21b6"
                      : table.side === "BRIDE"
                        ? "#881337"
                        : table.side === "GROOM"
                          ? "#0c4a6e"
                          : "#44403c";

                  return (
                    <g
                      key={table.id}
                      transform={`translate(${table.cx}, ${table.cy})`}
                      onClick={(event) => {
                        event.stopPropagation();
                        if (dragRef.current?.moved) return;
                        if (isMine) setSelectedTableId(table.id);
                      }}
                      className={isMine ? "cursor-pointer" : undefined}
                    >
                      {isMine && (
                        <circle
                          r={rx + 6}
                          fill="currentColor"
                          className="text-primary/15 animate-pulse"
                        />
                      )}

                      {/* Mini chair dots around perimeter (matching SeatingCanvas 234x234 proportions) */}
                      {chairDots.map((dot) => {
                        const isMySeat = isMine && table.mySeatNumbers.includes(dot.seatNumber);
                        const dotX = dot.x * (isRect ? 1.08 : 1.18);
                        const dotY = dot.y * (isRect ? 1.18 : 1.18);
                        return (
                          <circle
                            key={dot.seatNumber}
                            cx={dotX}
                            cy={dotY}
                            r={isMySeat ? 11 : 7}
                            className={
                              isMySeat
                                ? "fill-primary stroke-white"
                                : isMine
                                  ? "fill-primary/25 stroke-primary/40"
                                  : "fill-stone-200 stroke-stone-300"
                            }
                            strokeWidth={isMySeat ? 2 : 1.5}
                          />
                        );
                      })}

                      {/* Table body (58% round or 72%x50% rect, matching SeatingCanvas) */}
                      {isRect ? (
                        <rect
                          x={-table.width * 0.36}
                          y={-table.height * 0.25}
                          width={table.width * 0.72}
                          height={table.height * 0.5}
                          rx={16}
                          fill={bodyFill}
                          stroke={bodyStroke}
                          strokeDasharray={!isMine && table.isReserve ? "6 4" : undefined}
                          className={isMine ? "fill-primary stroke-white" : undefined}
                          strokeWidth={isMine ? 3.5 : 2}
                        />
                      ) : (
                        <circle
                          r={table.width * 0.29}
                          fill={bodyFill}
                          stroke={bodyStroke}
                          strokeDasharray={!isMine && table.isReserve ? "6 4" : undefined}
                          className={isMine ? "fill-primary stroke-white" : undefined}
                          strokeWidth={isMine ? 3.5 : 2}
                        />
                      )}

                      {/* Table name */}
                      <text
                        y={isMine && table.mySeatNumbers.length > 0 ? -2 : 5}
                        textAnchor="middle"
                        fill={textFill}
                        className={
                          isMine
                            ? "fill-primary-foreground text-[16px] font-bold"
                            : "text-[15px] font-semibold"
                        }
                      >
                        {table.name}
                      </text>

                      {isMine && table.mySeatNumbers.length > 0 && (
                        <text
                          y={18}
                          textAnchor="middle"
                          className="fill-primary-foreground/95 text-[12px] font-semibold"
                        >
                          {table.mySeatNumbers.map((n) => `#${n}`).join(", ")}
                        </text>
                      )}

                      {/* Floating badge above guest's table */}
                      {isMine && (
                        <g transform={`translate(0, ${-ry - 8})`}>
                          <rect x={-58} y={-15} width={116} height={26} rx={13} fill="#1c1917" />
                          <text
                            y={2}
                            textAnchor="middle"
                            fill="#ffffff"
                            className="text-[11px] font-semibold"
                          >
                            ★ {t("seatingMap.yourTableBadge")}
                          </text>
                        </g>
                      )}
                    </g>
                  );
                })}
              </g>
            </svg>

            {/* Floating Map Hint */}
            <div className="pointer-events-none absolute left-3 top-3 hidden rounded-full border border-border/80 bg-card/90 px-3 py-1 text-[11px] text-muted-foreground shadow-xs backdrop-blur-xs sm:block">
              {t("seatingMap.tapTableHint")}
            </div>

            {/* Floating Zoom & Focus Controls */}
            <div className="absolute bottom-4 right-4 flex flex-col gap-1.5">
              <button
                type="button"
                aria-label={t("seatingMap.controls.zoomIn")}
                title={t("seatingMap.controls.zoomIn")}
                onClick={() => setZoom((prev) => clampZoom(prev * 1.2))}
                className="grid size-10 place-items-center rounded-xl border border-border bg-card text-foreground shadow-md transition hover:bg-muted"
              >
                <Plus className="size-4" aria-hidden="true" />
              </button>
              <button
                type="button"
                aria-label={t("seatingMap.controls.zoomOut")}
                title={t("seatingMap.controls.zoomOut")}
                onClick={() => setZoom((prev) => clampZoom(prev / 1.2))}
                className="grid size-10 place-items-center rounded-xl border border-border bg-card text-foreground shadow-md transition hover:bg-muted"
              >
                <Minus className="size-4" aria-hidden="true" />
              </button>
              {primaryMyTable && (
                <button
                  type="button"
                  aria-label={t("seatingMap.controls.focusMyTable")}
                  title={t("seatingMap.controls.focusMyTable")}
                  onClick={() => focusTable(primaryMyTable)}
                  className="grid size-10 place-items-center rounded-xl border border-primary/40 bg-primary text-primary-foreground shadow-md transition hover:bg-primary-hover"
                >
                  <Crosshair className="size-4" aria-hidden="true" />
                </button>
              )}
              <button
                type="button"
                aria-label={t("seatingMap.controls.fitAll")}
                title={t("seatingMap.controls.fitAll")}
                onClick={fitFullHall}
                className="grid size-10 place-items-center rounded-xl border border-border bg-card text-foreground shadow-md transition hover:bg-muted"
              >
                <Maximize2 className="size-4" aria-hidden="true" />
              </button>
            </div>
          </>
        )}
      </div>

      {/* Bottom Seat Summary Bar */}
      {currentReception && activeSeats.length > 0 && (
        <footer className="shrink-0 border-t bg-card px-4 py-3 shadow-sm sm:px-6">
          <div className="mx-auto max-w-5xl space-y-2">
            <div className="flex items-center justify-between gap-2 text-xs text-muted-foreground">
              <span className="inline-flex items-center gap-1.5 font-semibold text-foreground">
                <Users className="size-3.5 text-primary" aria-hidden="true" />
                {t("seatingMap.yourSeatSummary", { count: activeSeats.length })}
              </span>
              <span className="sm:hidden">{t("seatingMap.tapTableHint")}</span>
            </div>
            <div className="flex gap-2 overflow-x-auto pb-1">
              {activeSeats.map((seat) => {
                const table =
                  seat.tableId && scene
                    ? scene.tables.find((item) => item.id === seat.tableId)
                    : undefined;
                return (
                  <button
                    key={`${seat.position}-${seat.tableId ?? "none"}-${seat.seatNumber ?? "none"}`}
                    type="button"
                    disabled={!table}
                    onClick={() => {
                      if (!table) return;
                      focusTable(table);
                      setSelectedTableId(table.id);
                    }}
                    className={`flex shrink-0 items-center gap-2 rounded-xl border px-3 py-2 text-left text-xs transition ${
                      table
                        ? "border-primary/25 bg-primary/5 hover:border-primary hover:bg-primary/10"
                        : "border-border bg-muted/40 opacity-75"
                    }`}
                  >
                    <div className="min-w-0">
                      <p className="font-semibold text-foreground">
                        {seat.personName ?? t("guestNumber", { number: seat.position })}
                      </p>
                      <p className="text-[11px] text-muted-foreground">
                        {seat.tableName
                          ? `${seat.tableName}${seat.seatNumber ? ` · ${t("seatNumber", { number: seat.seatNumber })}` : ""}`
                          : t("notAssigned")}
                      </p>
                    </div>
                    {table && <Crosshair className="size-3.5 shrink-0 text-primary" />}
                  </button>
                );
              })}
            </div>
          </div>
        </footer>
      )}

      {selectedTable && (
        <TableSeatPopover
          table={selectedTable}
          guestMembers={activeSeats
            .filter((s) => s.tableId === selectedTable.id)
            .map((s) => ({
              name: s.personName ?? t("guestNumber", { number: s.position }),
              seatNumber: s.seatNumber,
            }))}
          onClose={() => setSelectedTableId(null)}
        />
      )}
    </div>
  );
}
