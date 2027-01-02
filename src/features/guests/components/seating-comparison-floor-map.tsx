"use client";

import {
  useCallback,
  useId,
  useMemo,
  useRef,
  useState,
  type PointerEvent as ReactPointerEvent,
  type WheelEvent as ReactWheelEvent,
} from "react";
import {
  ArrowRight,
  Crosshair,
  Eye,
  GitCompareArrows,
  Link2,
  Link2Off,
  Minus,
  Plus,
  Route,
  X,
} from "lucide-react";
import {
  seatPositionsForShape,
  type GuestFloorScene,
  type PositionedGuestTable,
} from "@/shared/lib/guest-seating-map";
import type { SeatingGuestComparison } from "../api/planning-seating.api";
import { tableStatusBadge } from "../utils/seating-comparison";
import type {
  ComparisonVisualModel,
  FloorBounds,
  SeatVisualItem,
  SeatVisualKind,
  TableFlowArc,
  TableVisualDiff,
} from "../utils/seating-visual-diff";

export type MapViewport = {
  zoom: number;
  panX: number;
  panY: number;
};

const MIN_ZOOM = 0.4;
const MAX_ZOOM = 2.6;

function clampZoom(z: number): number {
  return Math.max(MIN_ZOOM, Math.min(MAX_ZOOM, z));
}

function objectLabel(type: string): string {
  switch (type) {
    case "stage":
      return "Sân khấu";
    case "danceFloor":
      return "Sàn nhảy";
    case "giftTable":
      return "Bàn lễ tân";
    case "entrance":
      return "Lối vào";
    case "aisle":
      return "Lối đi";
    default:
      return "Khu vực";
  }
}

function seatColorForKind(kind: SeatVisualKind | null): {
  fill: string;
  stroke: string;
  text: string;
  dashed?: boolean;
} {
  switch (kind) {
    case "UNCHANGED":
      return { fill: "#059669", stroke: "#ffffff", text: "#ffffff" };
    case "MOVED_IN":
      return { fill: "#0284c7", stroke: "#ffffff", text: "#ffffff" };
    case "MOVED_OUT":
      return { fill: "#fef3c7", stroke: "#d97706", text: "#92400e", dashed: true };
    case "ADDED_NEW":
      return { fill: "#d97706", stroke: "#ffffff", text: "#ffffff" };
    case "REMOVED":
      return { fill: "#ffe4e6", stroke: "#e11d48", text: "#9f1239", dashed: true };
    case "BASELINE_ONLY":
      return { fill: "#57534e", stroke: "#ffffff", text: "#ffffff" };
    default:
      return { fill: "#f5f5f4", stroke: "#d6d3d1", text: "#78716c" };
  }
}

function tableVisualPalette(
  lens: "baseline" | "official" | "overlay",
  diff: TableVisualDiff | undefined,
  isReserve: boolean,
): {
  fill: string;
  stroke: string;
  strokeDasharray?: string;
  badgeText?: string;
  badgeBg?: string;
  badgeColor?: string;
  opacity?: number;
} {
  if (lens === "baseline") {
    if (isReserve) {
      return {
        fill: "#fffbeb",
        stroke: "#d97706",
        strokeDasharray: "6 5",
        badgeText: "Dự phòng",
        badgeBg: "#fef3c7",
        badgeColor: "#92400e",
      };
    }
    return {
      fill: "#ffffff",
      stroke: "#a8a29e",
    };
  }

  const status = diff?.status ?? "UNCHANGED";
  switch (status) {
    case "MODIFIED":
      return {
        fill: "#f0f9ff",
        stroke: "#0284c7",
        badgeText: "Có đổi khách",
        badgeBg: "#e0f2fe",
        badgeColor: "#0369a1",
      };
    case "OPENED_RESERVE":
      return {
        fill: "#fffbeb",
        stroke: "#d97706",
        badgeText: "Mới mở",
        badgeBg: "#fef3c7",
        badgeColor: "#92400e",
      };
    case "EXTRA_EMERGENCY":
      return {
        fill: "#f5f3ff",
        stroke: "#7c3aed",
        badgeText: "Kê thêm",
        badgeBg: "#ede9fe",
        badgeColor: "#6d28d9",
      };
    case "MERGED_EMPTY":
      return {
        fill: "#f8fafc",
        stroke: "#94a3b8",
        strokeDasharray: "8 6",
        badgeText: "Đã gộp / Trống",
        badgeBg: "#f1f5f9",
        badgeColor: "#475569",
        opacity: 0.72,
      };
    default:
      return {
        fill: "#ffffff",
        stroke: (diff?.officialCount ?? 0) > 0 ? "#10b981" : "#cbd5e1",
      };
  }
}

function buildArcPath(
  from: PositionedGuestTable,
  to: PositionedGuestTable,
): {
  d: string;
  midX: number;
  midY: number;
} {
  const dx = to.cx - from.cx;
  const dy = to.cy - from.cy;
  const dist = Math.hypot(dx, dy) || 1;
  // Offset start & end slightly outside table core so arrowheads stay legible
  const startOffset = Math.min(72, dist * 0.25);
  const endOffset = Math.min(84, dist * 0.28);
  const sx = from.cx + (dx / dist) * startOffset;
  const sy = from.cy + (dy / dist) * startOffset;
  const ex = to.cx - (dx / dist) * endOffset;
  const ey = to.cy - (dy / dist) * endOffset;

  // Curve perpendicular to direction so A->B and B->A separate gracefully
  const curve = Math.min(120, Math.max(38, dist * 0.22));
  const nx = -dy / dist;
  const ny = dx / dist;
  const cx = (sx + ex) / 2 + nx * curve;
  const cy = (sy + ey) / 2 + ny * curve;

  // Quadratic midpoint at t = 0.5
  const midX = 0.25 * sx + 0.5 * cx + 0.25 * ex;
  const midY = 0.25 * sy + 0.5 * cy + 0.25 * ey;

  return {
    d: `M ${sx.toFixed(1)} ${sy.toFixed(1)} Q ${cx.toFixed(1)} ${cy.toFixed(1)} ${ex.toFixed(1)} ${ey.toFixed(1)}`,
    midX,
    midY,
  };
}

function InteractiveFloorCanvas({
  title,
  subtitle,
  badgeTone,
  lens,
  scene,
  bounds,
  seatsByTable,
  tableDiffById,
  flowArcs,
  showAllArcs,
  viewport,
  onViewportChange,
  selectedTableId,
  hoveredTableId,
  relatedTableIds,
  highlightedGuest,
  onSelectTable,
  onHoverTable,
  onSelectArc,
}: {
  title: string;
  subtitle: string;
  badgeTone: "amber" | "emerald" | "sky";
  lens: "baseline" | "official" | "overlay";
  scene: GuestFloorScene;
  bounds: FloorBounds;
  seatsByTable: Record<string, SeatVisualItem[]>;
  tableDiffById: Record<string, TableVisualDiff>;
  flowArcs: TableFlowArc[];
  showAllArcs: boolean;
  viewport: MapViewport;
  onViewportChange: (next: MapViewport) => void;
  selectedTableId: string | null;
  hoveredTableId: string | null;
  relatedTableIds: Set<string>;
  highlightedGuest: SeatingGuestComparison | null;
  onSelectTable: (tableId: string) => void;
  onHoverTable: (tableId: string | null) => void;
  onSelectArc?: (arc: TableFlowArc) => void;
}) {
  const markerId = useId();
  const dragRef = useRef<{
    pointerId: number;
    startX: number;
    startY: number;
    originPanX: number;
    originPanY: number;
    moved: boolean;
  } | null>(null);
  const [dragging, setDragging] = useState(false);

  const tableById = useMemo(() => new Map(scene.tables.map((t) => [t.id, t])), [scene.tables]);

  const visibleArcs = useMemo(() => {
    if (lens === "baseline" || flowArcs.length === 0) return [];
    if (highlightedGuest?.plannedTableId && highlightedGuest?.officialTableId) {
      return flowArcs.filter(
        (arc) =>
          arc.fromTableId === highlightedGuest.plannedTableId &&
          arc.toTableId === highlightedGuest.officialTableId,
      );
    }
    if (showAllArcs) return flowArcs;
    if (selectedTableId) {
      return flowArcs.filter(
        (arc) => arc.fromTableId === selectedTableId || arc.toTableId === selectedTableId,
      );
    }
    return [];
  }, [flowArcs, highlightedGuest, lens, selectedTableId, showAllArcs]);

  const handleWheel = useCallback(
    (event: ReactWheelEvent<HTMLDivElement>) => {
      event.preventDefault();
      const factor = event.deltaY < 0 ? 1.12 : 0.89;
      onViewportChange({
        ...viewport,
        zoom: clampZoom(Number((viewport.zoom * factor).toFixed(3))),
      });
    },
    [onViewportChange, viewport],
  );

  const handlePointerDown = useCallback(
    (event: ReactPointerEvent<HTMLDivElement>) => {
      if ((event.target as HTMLElement).closest("[data-map-interactive='true']")) return;
      event.currentTarget.setPointerCapture(event.pointerId);
      dragRef.current = {
        pointerId: event.pointerId,
        startX: event.clientX,
        startY: event.clientY,
        originPanX: viewport.panX,
        originPanY: viewport.panY,
        moved: false,
      };
      setDragging(true);
    },
    [viewport.panX, viewport.panY],
  );

  const handlePointerMove = useCallback(
    (event: ReactPointerEvent<HTMLDivElement>) => {
      const state = dragRef.current;
      if (!state || state.pointerId !== event.pointerId) return;
      const dx = event.clientX - state.startX;
      const dy = event.clientY - state.startY;
      if (Math.abs(dx) > 3 || Math.abs(dy) > 3) state.moved = true;
      onViewportChange({
        ...viewport,
        panX: state.originPanX + dx,
        panY: state.originPanY + dy,
      });
    },
    [onViewportChange, viewport],
  );

  const handlePointerUp = useCallback((event: ReactPointerEvent<HTMLDivElement>) => {
    if (dragRef.current?.pointerId === event.pointerId) {
      dragRef.current = null;
      setDragging(false);
    }
  }, []);

  const headerTone =
    badgeTone === "amber"
      ? "border-amber-200/80 bg-amber-50/80 text-amber-950"
      : badgeTone === "sky"
        ? "border-sky-200/80 bg-sky-50/80 text-sky-950"
        : "border-emerald-200/80 bg-emerald-50/80 text-emerald-950";

  return (
    <div className="flex min-h-[420px] flex-1 flex-col overflow-hidden rounded-2xl border bg-card shadow-2xs">
      <div className={`flex items-center justify-between gap-2 border-b px-3.5 py-2 ${headerTone}`}>
        <div className="min-w-0">
          <p className="truncate text-xs font-semibold">{title}</p>
          <p className="truncate text-[11px] opacity-80">{subtitle}</p>
        </div>
        <span className="shrink-0 rounded-full bg-white/80 px-2 py-0.5 text-[10.5px] font-semibold tabular-nums text-foreground shadow-2xs">
          {scene.tables.length} bàn
        </span>
      </div>

      <div
        role="region"
        aria-label={title}
        onWheel={handleWheel}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onPointerCancel={handlePointerUp}
        className={`relative flex-1 overflow-hidden bg-stone-50/80 select-none ${
          dragging ? "cursor-grabbing" : "cursor-grab"
        }`}
        style={{
          backgroundImage: "radial-gradient(circle, rgba(120,113,108,0.18) 1px, transparent 1px)",
          backgroundSize: "20px 20px",
        }}
      >
        <div
          className="flex size-full items-center justify-center"
          style={{
            transform: `translate(${viewport.panX}px, ${viewport.panY}px) scale(${viewport.zoom})`,
            transformOrigin: "center center",
            transition: dragging ? "none" : "transform 140ms ease-out",
          }}
        >
          <svg
            viewBox={`${bounds.minX} ${bounds.minY} ${bounds.width} ${bounds.height}`}
            className="h-full max-h-[620px] w-full"
          >
            <defs>
              <marker
                id={`arrow-${markerId}`}
                viewBox="0 0 10 10"
                refX="8"
                refY="5"
                markerWidth="7"
                markerHeight="7"
                orient="auto-start-reverse"
              >
                <path d="M 0 1 L 10 5 L 0 9 z" fill="#0284c7" />
              </marker>
            </defs>

            {/* Zones */}
            {scene.zones.map((zone) => {
              const isBride = zone.side === "BRIDE";
              return (
                <g key={`zone-${zone.side}`}>
                  <rect
                    x={zone.x}
                    y={zone.y}
                    width={zone.width}
                    height={zone.height}
                    rx={26}
                    fill={isBride ? "rgba(255, 241, 242, 0.55)" : "rgba(240, 249, 255, 0.55)"}
                    stroke={isBride ? "#fecdd3" : "#bae6fd"}
                    strokeWidth={2}
                    strokeDasharray="10 8"
                  />
                  <text
                    x={zone.x + 22}
                    y={zone.y + 30}
                    fill={isBride ? "#be123c" : "#0369a1"}
                    fontSize={16}
                    fontWeight={700}
                  >
                    {isBride ? "KHU NHÀ GÁI" : "KHU NHÀ TRAI"}
                  </text>
                </g>
              );
            })}

            {/* Auto Aisle */}
            {scene.aisle && (
              <g>
                <rect
                  x={scene.aisle.x}
                  y={scene.aisle.y}
                  width={scene.aisle.width}
                  height={scene.aisle.height}
                  rx={14}
                  fill="rgba(254, 243, 199, 0.45)"
                  stroke="#fcd34d"
                  strokeWidth={1.5}
                  strokeDasharray="6 6"
                />
                <text
                  x={scene.aisle.x + scene.aisle.width / 2}
                  y={scene.aisle.y + scene.aisle.height / 2}
                  textAnchor="middle"
                  fill="#b45309"
                  fontSize={13}
                  fontWeight={600}
                  transform={`rotate(-90 ${scene.aisle.x + scene.aisle.width / 2} ${scene.aisle.y + scene.aisle.height / 2})`}
                >
                  LỐI ĐI
                </text>
              </g>
            )}

            {/* Hall Objects */}
            {scene.objects.map((obj) => (
              <g key={obj.id}>
                <rect
                  x={obj.x}
                  y={obj.y}
                  width={obj.width}
                  height={obj.height}
                  rx={16}
                  fill="#ffffff"
                  stroke="#d6d3d1"
                  strokeWidth={2}
                />
                <text
                  x={obj.x + obj.width / 2}
                  y={obj.y + obj.height / 2 + 5}
                  textAnchor="middle"
                  fill="#57534e"
                  fontSize={14}
                  fontWeight={600}
                >
                  {objectLabel(obj.type)}
                </text>
              </g>
            ))}

            {/* Stage */}
            <g>
              <rect
                x={scene.stage.x}
                y={scene.stage.y}
                width={scene.stage.width}
                height={scene.stage.height}
                rx={20}
                fill="#1c1917"
                stroke="#44403c"
                strokeWidth={2}
              />
              <text
                x={scene.stage.x + scene.stage.width / 2}
                y={scene.stage.y + scene.stage.height / 2 + 6}
                textAnchor="middle"
                fill="#fafaf9"
                fontSize={17}
                fontWeight={700}
                letterSpacing={2}
              >
                SÂN KHẤU
              </text>
            </g>

            {/* Tables */}
            {scene.tables.map((table) => {
              const diff = tableDiffById[table.id];
              const seats = seatsByTable[table.id] ?? [];
              const seatByNumber = new Map(seats.map((s) => [s.seatNumber, s]));
              const palette = tableVisualPalette(lens, diff, Boolean(table.isReserve));
              const isSelected = selectedTableId === table.id;
              const isHovered = hoveredTableId === table.id;
              const isRelated = relatedTableIds.has(table.id);
              const isGuestSource =
                lens === "baseline" && highlightedGuest?.plannedTableId === table.id;
              const isGuestTarget =
                lens !== "baseline" && highlightedGuest?.officialTableId === table.id;
              const isGuestHighlight = isGuestSource || isGuestTarget;

              const dots = seatPositionsForShape(table.shape, table.capacity);
              const countLabel =
                lens === "baseline"
                  ? `${seats.length}/${table.capacity}`
                  : diff && diff.plannedCount !== diff.officialCount
                    ? `${diff.plannedCount}→${diff.officialCount}/${table.capacity}`
                    : `${seats.length}/${table.capacity}`;

              const deltaNet =
                diff && lens !== "baseline"
                  ? {
                      inCount: diff.movedInCount + diff.newlyAddedCount,
                      outCount: diff.movedOutCount,
                    }
                  : null;

              return (
                <g
                  key={table.id}
                  data-map-interactive="true"
                  data-table-id={table.id}
                  transform={`translate(${table.cx}, ${table.cy})`}
                  opacity={palette.opacity ?? 1}
                  className="cursor-pointer"
                  onClick={(event) => {
                    event.stopPropagation();
                    onSelectTable(table.id);
                  }}
                  onMouseEnter={() => onHoverTable(table.id)}
                  onMouseLeave={() => onHoverTable(null)}
                >
                  {/* Selection / Hover / Related halo */}
                  {(isSelected || isHovered || isRelated || isGuestHighlight) && (
                    <circle
                      r={114}
                      fill={
                        isGuestSource
                          ? "rgba(245, 158, 11, 0.14)"
                          : isGuestTarget
                            ? "rgba(2, 132, 199, 0.14)"
                            : isSelected
                              ? "rgba(190, 24, 93, 0.10)"
                              : "rgba(2, 132, 199, 0.08)"
                      }
                      stroke={
                        isGuestSource
                          ? "#d97706"
                          : isGuestTarget
                            ? "#0284c7"
                            : isSelected
                              ? "#be185d"
                              : "#0284c7"
                      }
                      strokeWidth={isSelected || isGuestHighlight ? 3.5 : 2}
                      strokeDasharray={isRelated && !isSelected ? "8 6" : undefined}
                    />
                  )}

                  {/* Table surface */}
                  {table.shape === "twoSided" || table.shape === "fourSided" ? (
                    <rect
                      x={-78}
                      y={-42}
                      width={156}
                      height={84}
                      rx={18}
                      fill={palette.fill}
                      stroke={palette.stroke}
                      strokeWidth={isSelected ? 4 : 2.8}
                      strokeDasharray={palette.strokeDasharray}
                    />
                  ) : (
                    <circle
                      cx={0}
                      cy={0}
                      r={56}
                      fill={palette.fill}
                      stroke={palette.stroke}
                      strokeWidth={isSelected ? 4 : 2.8}
                      strokeDasharray={palette.strokeDasharray}
                    />
                  )}

                  {/* Table Name */}
                  <text
                    x={0}
                    y={palette.badgeText ? -10 : -4}
                    textAnchor="middle"
                    fill="#1c1917"
                    fontSize={16}
                    fontWeight={700}
                  >
                    {table.name}
                  </text>

                  {/* Occupancy Count */}
                  <text
                    x={0}
                    y={palette.badgeText ? 9 : 16}
                    textAnchor="middle"
                    fill="#57534e"
                    fontSize={12.5}
                    fontWeight={600}
                  >
                    {countLabel}
                  </text>

                  {/* Status or delta pill inside table */}
                  {deltaNet && (deltaNet.inCount > 0 || deltaNet.outCount > 0) ? (
                    <g transform="translate(0, 26)">
                      <rect
                        x={-36}
                        y={-10}
                        width={72}
                        height={19}
                        rx={9.5}
                        fill="#e0f2fe"
                        stroke="#7dd3fc"
                        strokeWidth={1}
                      />
                      <text
                        x={0}
                        y={3.5}
                        textAnchor="middle"
                        fill="#0369a1"
                        fontSize={10.5}
                        fontWeight={700}
                      >
                        {deltaNet.inCount > 0 ? `+${deltaNet.inCount}` : ""}
                        {deltaNet.inCount > 0 && deltaNet.outCount > 0 ? " / " : ""}
                        {deltaNet.outCount > 0 ? `-${deltaNet.outCount}` : ""}
                      </text>
                    </g>
                  ) : palette.badgeText ? (
                    <g transform="translate(0, 26)">
                      <rect
                        x={-38}
                        y={-10}
                        width={76}
                        height={19}
                        rx={9.5}
                        fill={palette.badgeBg}
                      />
                      <text
                        x={0}
                        y={3.5}
                        textAnchor="middle"
                        fill={palette.badgeColor}
                        fontSize={10}
                        fontWeight={700}
                      >
                        {palette.badgeText}
                      </text>
                    </g>
                  ) : null}

                  {/* Seat Dots */}
                  {dots.map((dot) => {
                    const seat = seatByNumber.get(dot.seatNumber);
                    const style = seatColorForKind(seat?.kind ?? null);
                    const isHighlightedSeat =
                      (isGuestSource && highlightedGuest?.plannedSeatNumber === dot.seatNumber) ||
                      (isGuestTarget && highlightedGuest?.officialSeatNumber === dot.seatNumber);

                    return (
                      <g
                        key={dot.seatNumber}
                        transform={`translate(${(dot.x * 0.96).toFixed(1)}, ${(dot.y * 0.96).toFixed(1)})`}
                      >
                        {isHighlightedSeat && (
                          <circle
                            r={18}
                            fill="none"
                            stroke={isGuestSource ? "#d97706" : "#0284c7"}
                            strokeWidth={3}
                          />
                        )}
                        <circle
                          r={isHighlightedSeat ? 14 : 11.5}
                          fill={style.fill}
                          stroke={style.stroke}
                          strokeWidth={1.8}
                          strokeDasharray={style.dashed ? "3 2" : undefined}
                        />
                        <text
                          y={3.8}
                          textAnchor="middle"
                          fill={style.text}
                          fontSize={10}
                          fontWeight={700}
                        >
                          {dot.seatNumber}
                        </text>
                      </g>
                    );
                  })}
                </g>
              );
            })}

            {/* Flow Arcs (Overlay or selected guest/table route) */}
            {visibleArcs.map((arc) => {
              const from = tableById.get(arc.fromTableId);
              const to = tableById.get(arc.toTableId);
              if (!from || !to) return null;
              const { d, midX, midY } = buildArcPath(from, to);
              const isFocus =
                highlightedGuest?.plannedTableId === arc.fromTableId &&
                highlightedGuest?.officialTableId === arc.toTableId;
              return (
                <g
                  key={arc.id}
                  data-map-interactive="true"
                  className="cursor-pointer"
                  onClick={(event) => {
                    event.stopPropagation();
                    onSelectArc?.(arc);
                  }}
                >
                  <path
                    d={d}
                    fill="none"
                    stroke={isFocus ? "#0369a1" : "#0284c7"}
                    strokeWidth={isFocus ? 4.5 : 3}
                    strokeOpacity={isFocus ? 1 : 0.82}
                    strokeDasharray={isFocus ? undefined : "8 5"}
                    markerEnd={`url(#arrow-${markerId})`}
                  />
                  <g transform={`translate(${midX.toFixed(1)}, ${midY.toFixed(1)})`}>
                    <rect
                      x={-22}
                      y={-12}
                      width={44}
                      height={24}
                      rx={12}
                      fill="#0284c7"
                      stroke="#ffffff"
                      strokeWidth={2}
                    />
                    <text
                      x={0}
                      y={4}
                      textAnchor="middle"
                      fill="#ffffff"
                      fontSize={11.5}
                      fontWeight={700}
                    >
                      ×{arc.count}
                    </text>
                  </g>
                </g>
              );
            })}
          </svg>
        </div>
      </div>
    </div>
  );
}

function MiniTableDiagram({
  label,
  tone,
  shape,
  capacity,
  seats,
  highlightSeatNumber,
}: {
  label: string;
  tone: "amber" | "emerald";
  shape: string;
  capacity: number;
  seats: SeatVisualItem[];
  highlightSeatNumber: number | null;
}) {
  const dots = useMemo(() => seatPositionsForShape(shape, capacity), [shape, capacity]);
  const seatByNum = useMemo(() => new Map(seats.map((s) => [s.seatNumber, s])), [seats]);

  return (
    <div className="flex flex-col items-center rounded-xl border bg-stone-50/70 p-2.5">
      <span
        className={`mb-1 rounded-full px-2 py-0.5 text-[10px] font-semibold ${
          tone === "amber" ? "bg-amber-100 text-amber-900" : "bg-emerald-100 text-emerald-900"
        }`}
      >
        {label} ({seats.length}/{capacity})
      </span>
      <svg viewBox="-115 -115 230 230" className="size-32 max-w-full" aria-hidden="true">
        {shape === "twoSided" || shape === "fourSided" ? (
          <rect
            x={-72}
            y={-36}
            width={144}
            height={72}
            rx={14}
            fill="#ffffff"
            stroke="#d6d3d1"
            strokeWidth={2}
          />
        ) : (
          <circle cx={0} cy={0} r={48} fill="#ffffff" stroke="#d6d3d1" strokeWidth={2} />
        )}
        {dots.map((dot) => {
          const seat = seatByNum.get(dot.seatNumber);
          const style = seatColorForKind(seat?.kind ?? null);
          const hi = highlightSeatNumber === dot.seatNumber;
          return (
            <g key={dot.seatNumber} transform={`translate(${dot.x}, ${dot.y})`}>
              {hi && <circle r={16} fill="none" stroke="#0284c7" strokeWidth={2.5} />}
              <circle
                r={12}
                fill={style.fill}
                stroke={style.stroke}
                strokeWidth={1.6}
                strokeDasharray={style.dashed ? "3 2" : undefined}
              />
              <text y={4} textAnchor="middle" fill={style.text} fontSize={10} fontWeight={700}>
                {dot.seatNumber}
              </text>
            </g>
          );
        })}
      </svg>
    </div>
  );
}

function TableDiffInspector({
  mode,
  tableId,
  model,
  highlightedGuest,
  onClose,
  onJumpToTable,
  onHighlightGuest,
}: {
  mode: "baseline" | "comparison";
  tableId: string;
  model: ComparisonVisualModel;
  highlightedGuest: SeatingGuestComparison | null;
  onClose: () => void;
  onJumpToTable: (tableId: string) => void;
  onHighlightGuest: (guest: SeatingGuestComparison | null) => void;
}) {
  const diff = model.tableDiffById[tableId];
  const tableShape =
    model.officialScene.tables.find((t) => t.id === tableId)?.shape ??
    model.baselineScene?.tables.find((t) => t.id === tableId)?.shape ??
    "round";

  if (!diff) return null;

  const badge = tableStatusBadge(diff.status);

  return (
    <aside
      aria-label={`Chi tiết đối chiếu ${diff.tableName}`}
      className="flex w-full shrink-0 flex-col overflow-hidden rounded-2xl border bg-card shadow-sm lg:w-88"
    >
      <div className="flex items-start justify-between gap-2 border-b px-4 py-3">
        <div>
          <div className="flex items-center gap-2">
            <h4 className="text-sm font-bold text-foreground">{diff.tableName}</h4>
            {mode === "comparison" && (
              <span
                className={`rounded-full border px-2 py-0.5 text-[10px] font-semibold ${badge.className}`}
              >
                {badge.label}
              </span>
            )}
          </div>
          <p className="mt-0.5 text-[11px] text-muted-foreground tabular-nums">
            {mode === "baseline"
              ? `Dự kiến: ${diff.plannedSeats.length}/${diff.capacity} ghế`
              : `Dự kiến ${diff.plannedCount} → Chính thức ${diff.officialCount}/${diff.capacity} · Đã đến ${diff.checkedInCount}`}
          </p>
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label="Đóng chi tiết bàn"
          className="rounded-lg p-1 text-muted-foreground hover:bg-muted hover:text-foreground"
        >
          <X className="size-4" aria-hidden="true" />
        </button>
      </div>

      <div className="flex-1 space-y-4 overflow-y-auto p-3.5 text-xs">
        {mode === "baseline" ? (
          <>
            <MiniTableDiagram
              label="Sơ đồ dự kiến"
              tone="amber"
              shape={tableShape}
              capacity={diff.capacity}
              seats={diff.plannedSeats}
              highlightSeatNumber={null}
            />
            {diff.plannedSeats.length === 0 ? (
              <p className="py-4 text-center text-muted-foreground">
                Bàn chưa xếp khách ở bản dự kiến.
              </p>
            ) : (
              <ol className="space-y-1.5">
                {diff.plannedSeats.map((s) => (
                  <li
                    key={`${s.seatNumber}-${s.guestId ?? s.displayName}`}
                    className="flex items-center justify-between gap-2 rounded-lg bg-stone-50 px-2.5 py-1.5"
                  >
                    <span className="truncate font-medium text-foreground">
                      <span className="mr-1.5 font-mono text-[11px] text-muted-foreground">
                        G{s.seatNumber}
                      </span>
                      {s.displayName}
                    </span>
                  </li>
                ))}
              </ol>
            )}
          </>
        ) : (
          <>
            {/* Dual mini diagrams */}
            <div className="grid grid-cols-2 gap-2">
              <MiniTableDiagram
                label="Dự kiến"
                tone="amber"
                shape={tableShape}
                capacity={diff.capacity}
                seats={diff.plannedSeats}
                highlightSeatNumber={
                  highlightedGuest?.plannedTableId === tableId
                    ? (highlightedGuest.plannedSeatNumber ?? null)
                    : null
                }
              />
              <MiniTableDiagram
                label="Chính thức"
                tone="emerald"
                shape={tableShape}
                capacity={diff.capacity}
                seats={diff.officialSeats}
                highlightSeatNumber={
                  highlightedGuest?.officialTableId === tableId
                    ? (highlightedGuest.officialSeatNumber ?? null)
                    : null
                }
              />
            </div>

            {/* Arrived from other tables */}
            {diff.arrivedFromOtherTables.length > 0 && (
              <div className="space-y-1.5">
                <p className="font-semibold text-sky-800">
                  Chuyển từ bàn khác tới ({diff.arrivedFromOtherTables.length})
                </p>
                {diff.arrivedFromOtherTables.map((g, i) => (
                  <div
                    key={`in-${g.guestId ?? i}`}
                    className="flex items-center justify-between gap-2 rounded-lg border border-sky-200/80 bg-sky-50/70 px-2.5 py-1.5"
                  >
                    <button
                      type="button"
                      onClick={() => onHighlightGuest(g)}
                      className="min-w-0 flex-1 text-left"
                    >
                      <p className="truncate font-medium text-sky-950">{g.displayName}</p>
                      <p className="text-[10.5px] text-sky-800 tabular-nums">
                        Ghế G{g.officialSeatNumber ?? "?"} (cũ: {g.plannedTableName ?? "?"}
                        {g.plannedSeatNumber ? `·G${g.plannedSeatNumber}` : ""})
                      </p>
                    </button>
                    {g.plannedTableId && (
                      <button
                        type="button"
                        onClick={() => {
                          if (g.plannedTableId) onJumpToTable(g.plannedTableId);
                        }}
                        className="shrink-0 rounded-md bg-white px-1.5 py-0.5 text-[10px] font-semibold text-sky-700 shadow-2xs hover:bg-sky-100"
                      >
                        ← {g.plannedTableName}
                      </button>
                    )}
                  </div>
                ))}
              </div>
            )}

            {/* Newly added / Walk-in */}
            {diff.newlyAddedGuests.length > 0 && (
              <div className="space-y-1.5">
                <p className="font-semibold text-amber-800">
                  Phát sinh / Mới xếp ({diff.newlyAddedGuests.length})
                </p>
                {diff.newlyAddedGuests.map((g, i) => (
                  <div
                    key={`new-${g.guestId ?? g.arrivalId ?? i}`}
                    className="flex items-center justify-between gap-2 rounded-lg border border-amber-200/80 bg-amber-50/70 px-2.5 py-1.5"
                  >
                    <span className="truncate font-medium text-amber-950">
                      <span className="mr-1.5 font-mono text-[10.5px] text-amber-800">
                        G{g.officialSeatNumber ?? "?"}
                      </span>
                      {g.displayName}
                    </span>
                    <span className="shrink-0 rounded-full bg-amber-100 px-1.5 py-0.5 text-[10px] font-semibold text-amber-900">
                      {g.isWalkIn ? "Vãng lai" : "Mới xếp"}
                    </span>
                  </div>
                ))}
              </div>
            )}

            {/* Departed / Moved out */}
            {diff.departedGuests.length > 0 && (
              <div className="space-y-1.5">
                <p className="font-semibold text-rose-800">
                  Đã chuyển đi / Rời ghế ({diff.departedGuests.length})
                </p>
                {diff.departedGuests.map((g, i) => (
                  <div
                    key={`out-${g.guestId ?? i}`}
                    className="flex items-center justify-between gap-2 rounded-lg border border-dashed border-rose-200 bg-rose-50/60 px-2.5 py-1.5"
                  >
                    <button
                      type="button"
                      onClick={() => onHighlightGuest(g)}
                      className="min-w-0 flex-1 text-left"
                    >
                      <p className="truncate font-medium text-rose-950">{g.displayName}</p>
                      <p className="text-[10.5px] text-rose-800 tabular-nums">
                        Dự kiến G{g.plannedSeatNumber ?? "?"} →{" "}
                        {g.officialTableName
                          ? `${g.officialTableName}${g.officialSeatNumber ? `·G${g.officialSeatNumber}` : ""}`
                          : "Đã trả ghế"}
                      </p>
                    </button>
                    {g.officialTableId && (
                      <button
                        type="button"
                        onClick={() => {
                          if (g.officialTableId) onJumpToTable(g.officialTableId);
                        }}
                        className="shrink-0 rounded-md bg-white px-1.5 py-0.5 text-[10px] font-semibold text-rose-700 shadow-2xs hover:bg-rose-100"
                      >
                        {g.officialTableName} →
                      </button>
                    )}
                  </div>
                ))}
              </div>
            )}

            {/* Stayed unchanged */}
            {diff.stayedGuests.length > 0 && (
              <div className="space-y-1.5">
                <p className="font-semibold text-emerald-800">
                  Giữ nguyên bàn ({diff.stayedGuests.length})
                </p>
                <div className="space-y-1">
                  {diff.stayedGuests.map((g, i) => (
                    <div
                      key={`stay-${g.guestId ?? i}`}
                      className="flex items-center justify-between gap-2 rounded-lg bg-emerald-50/60 px-2.5 py-1.5"
                    >
                      <span className="truncate font-medium text-foreground">
                        <span className="mr-1.5 font-mono text-[10.5px] text-emerald-700">
                          G{g.officialSeatNumber ?? "?"}
                        </span>
                        {g.displayName}
                      </span>
                      {g.isCheckedIn && (
                        <span className="shrink-0 rounded-full bg-emerald-100 px-1.5 py-0.5 text-[10px] font-semibold text-emerald-800">
                          Đã đến
                        </span>
                      )}
                    </div>
                  ))}
                </div>
              </div>
            )}

            {diff.arrivedFromOtherTables.length === 0 &&
              diff.newlyAddedGuests.length === 0 &&
              diff.departedGuests.length === 0 &&
              diff.stayedGuests.length === 0 && (
                <p className="py-4 text-center text-muted-foreground">
                  Không có khách nào ngồi bàn này ở cả bản dự kiến lẫn chính thức.
                </p>
              )}
          </>
        )}
      </div>
    </aside>
  );
}

export function SeatingVisualComparisonWorkspace({
  mode,
  model,
  highlightedGuest,
  onClearHighlightedGuest,
  onHighlightGuest,
  initialSelectedTableId,
}: {
  mode: "baseline" | "side-by-side" | "overlay";
  model: ComparisonVisualModel;
  highlightedGuest: SeatingGuestComparison | null;
  onClearHighlightedGuest: () => void;
  onHighlightGuest: (guest: SeatingGuestComparison | null) => void;
  initialSelectedTableId?: string | null;
}) {
  const [syncViewports, setSyncViewports] = useState(true);
  const [showAllArcs, setShowAllArcs] = useState(false);
  const [leftViewport, setLeftViewport] = useState<MapViewport>({ zoom: 1, panX: 0, panY: 0 });
  const [rightViewport, setRightViewport] = useState<MapViewport>({ zoom: 1, panX: 0, panY: 0 });
  const [selectedTableId, setSelectedTableId] = useState<string | null>(
    initialSelectedTableId ?? null,
  );
  const [hoveredTableId, setHoveredTableId] = useState<string | null>(null);

  const activeSelectedTableId =
    selectedTableId ??
    highlightedGuest?.officialTableId ??
    highlightedGuest?.plannedTableId ??
    null;

  const handleLeftViewport = useCallback(
    (next: MapViewport) => {
      setLeftViewport(next);
      if (syncViewports) setRightViewport(next);
    },
    [syncViewports],
  );

  const handleRightViewport = useCallback(
    (next: MapViewport) => {
      setRightViewport(next);
      if (syncViewports) setLeftViewport(next);
    },
    [syncViewports],
  );

  const zoomBy = useCallback(
    (factor: number) => {
      setLeftViewport((prev) => {
        const next = { ...prev, zoom: clampZoom(Number((prev.zoom * factor).toFixed(2))) };
        if (syncViewports) setRightViewport(next);
        return next;
      });
      if (!syncViewports) {
        setRightViewport((prev) => ({
          ...prev,
          zoom: clampZoom(Number((prev.zoom * factor).toFixed(2))),
        }));
      }
    },
    [syncViewports],
  );

  const resetViewport = useCallback(() => {
    const reset = { zoom: 1, panX: 0, panY: 0 };
    setLeftViewport(reset);
    setRightViewport(reset);
  }, []);

  const relatedTableIds = useMemo(() => {
    const set = new Set<string>();
    const focus = hoveredTableId ?? activeSelectedTableId;
    if (focus) {
      for (const arc of model.flowArcs) {
        if (arc.fromTableId === focus) set.add(arc.toTableId);
        if (arc.toTableId === focus) set.add(arc.fromTableId);
      }
    }
    if (highlightedGuest?.plannedTableId) set.add(highlightedGuest.plannedTableId);
    if (highlightedGuest?.officialTableId) set.add(highlightedGuest.officialTableId);
    return set;
  }, [activeSelectedTableId, highlightedGuest, hoveredTableId, model.flowArcs]);

  const handleSelectArc = useCallback(
    (arc: TableFlowArc) => {
      setSelectedTableId(arc.toTableId);
      if (arc.guests[0]) onHighlightGuest(arc.guests[0]);
    },
    [onHighlightGuest],
  );

  return (
    <div className="flex flex-col gap-3">
      {/* Map Controls & Color Legend */}
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border bg-card px-3 py-2 text-xs">
        <div className="flex flex-wrap items-center gap-3 text-[11px] text-muted-foreground">
          {mode === "baseline" ? (
            <>
              <span className="inline-flex items-center gap-1.5">
                <span className="size-2.5 rounded-full bg-stone-600" />
                Ghế đã xếp dự kiến
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="size-2.5 rounded-full border border-stone-300 bg-stone-100" />
                Ghế trống
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="size-2.5 rounded-full border border-dashed border-amber-500 bg-amber-50" />
                Bàn dự phòng
              </span>
            </>
          ) : (
            <>
              <span className="inline-flex items-center gap-1.5">
                <span className="size-2.5 rounded-full bg-emerald-500" />
                Giữ nguyên
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="size-2.5 rounded-full bg-sky-500" />
                Đổi bàn
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="size-2.5 rounded-full bg-amber-500" />
                Mới xếp / Mở dự phòng
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="size-2.5 rounded-full border border-dashed border-rose-500 bg-rose-100" />
                Rời ghế / Đã gộp
              </span>
            </>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          {mode === "side-by-side" && (
            <button
              type="button"
              onClick={() => {
                setSyncViewports((prev) => {
                  const next = !prev;
                  if (next) setRightViewport(leftViewport);
                  return next;
                });
              }}
              className={`inline-flex h-7 items-center gap-1.5 rounded-full border px-2.5 text-[11px] font-medium transition-colors ${
                syncViewports
                  ? "border-primary/40 bg-primary/10 text-primary"
                  : "border-border bg-background text-muted-foreground hover:bg-muted"
              }`}
            >
              {syncViewports ? (
                <Link2 className="size-3.5" aria-hidden="true" />
              ) : (
                <Link2Off className="size-3.5" aria-hidden="true" />
              )}
              Đồng bộ kéo &amp; zoom
            </button>
          )}

          {mode !== "baseline" && model.flowArcs.length > 0 && (
            <button
              type="button"
              onClick={() => setShowAllArcs((v) => !v)}
              className={`inline-flex h-7 items-center gap-1.5 rounded-full border px-2.5 text-[11px] font-medium transition-colors ${
                showAllArcs
                  ? "border-sky-300 bg-sky-50 text-sky-800"
                  : "border-border bg-background text-muted-foreground hover:bg-muted"
              }`}
            >
              <Route className="size-3.5" aria-hidden="true" />
              Luồng đổi bàn ({model.flowArcs.length})
            </button>
          )}

          <div className="inline-flex items-center rounded-full border bg-background p-0.5">
            <button
              type="button"
              onClick={() => zoomBy(0.85)}
              aria-label="Thu nhỏ sơ đồ"
              className="grid size-6 place-items-center rounded-full text-muted-foreground hover:bg-muted hover:text-foreground"
            >
              <Minus className="size-3.5" aria-hidden="true" />
            </button>
            <span className="px-1.5 text-[11px] font-semibold tabular-nums text-foreground">
              {Math.round(leftViewport.zoom * 100)}%
            </span>
            <button
              type="button"
              onClick={() => zoomBy(1.18)}
              aria-label="Phóng to sơ đồ"
              className="grid size-6 place-items-center rounded-full text-muted-foreground hover:bg-muted hover:text-foreground"
            >
              <Plus className="size-3.5" aria-hidden="true" />
            </button>
            <button
              type="button"
              onClick={resetViewport}
              title="Căn vừa sảnh"
              aria-label="Căn vừa sảnh"
              className="ml-0.5 grid size-6 place-items-center rounded-full text-muted-foreground hover:bg-muted hover:text-foreground"
            >
              <Crosshair className="size-3.5" aria-hidden="true" />
            </button>
          </div>
        </div>
      </div>

      {/* Active highlighted guest banner */}
      {highlightedGuest && (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-sky-200 bg-sky-50/90 px-3.5 py-2 text-xs text-sky-950">
          <div className="flex flex-wrap items-center gap-2">
            <GitCompareArrows className="size-4 text-sky-700" aria-hidden="true" />
            <span className="font-semibold">{highlightedGuest.displayName}</span>
            <span className="inline-flex items-center gap-1 rounded-full bg-white px-2 py-0.5 text-[11px] font-medium tabular-nums shadow-2xs">
              {highlightedGuest.plannedTableName
                ? `${highlightedGuest.plannedTableName}${highlightedGuest.plannedSeatNumber ? `·G${highlightedGuest.plannedSeatNumber}` : ""}`
                : "Chưa xếp"}
              <ArrowRight className="size-3 text-sky-600" aria-hidden="true" />
              {highlightedGuest.officialTableName
                ? `${highlightedGuest.officialTableName}${highlightedGuest.officialSeatNumber ? `·G${highlightedGuest.officialSeatNumber}` : ""}`
                : "Đã rời ghế"}
            </span>
          </div>
          <button
            type="button"
            onClick={onClearHighlightedGuest}
            className="inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-medium text-sky-800 hover:bg-sky-100"
          >
            <X className="size-3" aria-hidden="true" />
            Bỏ chọn khách
          </button>
        </div>
      )}

      {/* Main Map Stage + Inspector */}
      <div className="flex flex-col gap-3 lg:flex-row">
        <div className="grid min-w-0 flex-1 gap-3 lg:grid-cols-1">
          {mode === "baseline" && model.baselineScene && (
            <InteractiveFloorCanvas
              title="Sơ đồ dự kiến ban đầu (Chỉ đọc)"
              subtitle="Bấm vào từng bàn để xem danh sách khách đã sắp xếp theo mốc dự kiến"
              badgeTone="amber"
              lens="baseline"
              scene={model.baselineScene}
              bounds={model.baselineScene.bounds}
              seatsByTable={model.baselineSeatsByTable}
              tableDiffById={model.tableDiffById}
              flowArcs={[]}
              showAllArcs={false}
              viewport={leftViewport}
              onViewportChange={handleLeftViewport}
              selectedTableId={activeSelectedTableId}
              hoveredTableId={hoveredTableId}
              relatedTableIds={relatedTableIds}
              highlightedGuest={null}
              onSelectTable={setSelectedTableId}
              onHoverTable={setHoveredTableId}
            />
          )}

          {mode === "side-by-side" && model.baselineScene && (
            <div className="grid gap-3 xl:grid-cols-2">
              <InteractiveFloorCanvas
                title="1. Sơ đồ dự kiến (Gợi ý ban đầu)"
                subtitle="Chốt mốc gốc · Rê hoặc bấm bàn để đối chiếu song song"
                badgeTone="amber"
                lens="baseline"
                scene={model.baselineScene}
                bounds={model.unifiedBounds}
                seatsByTable={model.baselineSeatsByTable}
                tableDiffById={model.tableDiffById}
                flowArcs={[]}
                showAllArcs={false}
                viewport={leftViewport}
                onViewportChange={handleLeftViewport}
                selectedTableId={activeSelectedTableId}
                hoveredTableId={hoveredTableId}
                relatedTableIds={relatedTableIds}
                highlightedGuest={highlightedGuest}
                onSelectTable={setSelectedTableId}
                onHoverTable={setHoveredTableId}
              />
              <InteractiveFloorCanvas
                title="2. Sơ đồ chính thức (Thực tế)"
                subtitle="Tô màu theo biến động thực tế · Bấm bàn để xem ghế đổi"
                badgeTone="emerald"
                lens="official"
                scene={model.officialScene}
                bounds={model.unifiedBounds}
                seatsByTable={model.officialSeatsByTable}
                tableDiffById={model.tableDiffById}
                flowArcs={model.flowArcs}
                showAllArcs={showAllArcs}
                viewport={rightViewport}
                onViewportChange={handleRightViewport}
                selectedTableId={activeSelectedTableId}
                hoveredTableId={hoveredTableId}
                relatedTableIds={relatedTableIds}
                highlightedGuest={highlightedGuest}
                onSelectTable={setSelectedTableId}
                onHoverTable={setHoveredTableId}
                onSelectArc={handleSelectArc}
              />
            </div>
          )}

          {mode === "overlay" && (
            <InteractiveFloorCanvas
              title="Sơ đồ biến động tổng hợp (Dự kiến ↔ Chính thức)"
              subtitle="Bấm vào một bàn có đổi khách để xem mũi tên dịch chuyển giữa các bàn"
              badgeTone="sky"
              lens="overlay"
              scene={model.overlayScene}
              bounds={model.unifiedBounds}
              seatsByTable={model.officialSeatsByTable}
              tableDiffById={model.tableDiffById}
              flowArcs={model.flowArcs}
              showAllArcs={showAllArcs}
              viewport={leftViewport}
              onViewportChange={handleLeftViewport}
              selectedTableId={activeSelectedTableId}
              hoveredTableId={hoveredTableId}
              relatedTableIds={relatedTableIds}
              highlightedGuest={highlightedGuest}
              onSelectTable={setSelectedTableId}
              onHoverTable={setHoveredTableId}
              onSelectArc={handleSelectArc}
            />
          )}
        </div>

        {activeSelectedTableId && (
          <TableDiffInspector
            mode={mode === "baseline" ? "baseline" : "comparison"}
            tableId={activeSelectedTableId}
            model={model}
            highlightedGuest={highlightedGuest}
            onClose={() => {
              setSelectedTableId(null);
              onClearHighlightedGuest();
            }}
            onJumpToTable={(id) => setSelectedTableId(id)}
            onHighlightGuest={onHighlightGuest}
          />
        )}
      </div>

      {!activeSelectedTableId && (
        <p className="flex items-center justify-center gap-1.5 text-[11px] text-muted-foreground">
          <Eye className="size-3.5" aria-hidden="true" />
          Bấm vào bất kỳ bàn nào trên sơ đồ để soi chi tiết từng ghế Dự kiến ↔ Chính thức.
        </p>
      )}
    </div>
  );
}
