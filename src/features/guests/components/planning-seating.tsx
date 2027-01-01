"use client";
import { useLocale } from "@/i18n/language-context";
import { planErrorMessage, planLimitMessage } from "@/shared/lib/plan-error";
import { SeatingInsights } from "./seating-insights";
import { SeatingComparisonView } from "./seating-comparison-view";
import { SeatingExportDialog } from "./seating-export-dialog";
import { SeatingQuickFind } from "./seating-quick-find";
import { buildUndoAction, createDebouncedCallback } from "../utils/seating-search-and-undo";
import { changesSeatingCheckIn, seatingCheckedInCount } from "../utils/seating-check-in";

import {
  useEffect,
  useCallback,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
  type ReactNode,
  type CSSProperties,
} from "react";
import {
  DndContext,
  DragOverlay,
  PointerSensor,
  KeyboardSensor,
  useSensor,
  useSensors,
  useDraggable,
  useDroppable,
  pointerWithin,
  closestCenter,
  type KeyboardCoordinateGetter,
  TraversalOrder,
} from "@dnd-kit/core";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import Link from "next/link";
import {
  ArrowLeft,
  ArrowLeftRight,
  Camera,
  ChevronDown,
  Eye,
  GitCompareArrows,
  Info,
  Maximize2,
  Minimize2,
  MoreHorizontal,
  PanelLeft,
  Pencil,
  Plus,
  Undo2,
  UsersRound,
  WifiOff,
  X,
} from "lucide-react";
import { BrandLogo } from "@/shared/components/brand-logo";
import { GuestSeatingMapViewer } from "@/shared/components/guest-seating-map-viewer";
import type { GuestMapReception } from "@/shared/lib/guest-seating-map";
import { getReception, receptionKeys } from "@/shared/api/receptions";
import { useReceptionScope } from "@/shared/layout/reception-scope-context";
import { canLeaveReception } from "@/shared/lib/reception-switch";
import { useRuntime } from "@/core/config/runtime";
import { ApiError } from "@/core/api/api-error";
// eslint-disable-next-line architecture/boundaries -- Seating publication follows the shared Wedding plan entitlement.
import { planEntitlementState, useWeddingPlan } from "@/features/plans";
import { REALTIME_EVENTS } from "@/core/realtime/realtime-events";
import { staleForResync } from "@/core/realtime/resync";
import { usePermission } from "@/shared/components/permission-guard";
import { Button } from "@/shared/ui/button";
import { trapDialogFocus } from "@/shared/lib/dialog-focus";
import {
  applySeatingGeneration,
  type CanvasLayout,
  type TableShape,
  applySeatingArrangement,
  type ArrangeSeatingInput,
  type SeatingGenerationApply,
  captureSeatingBaseline,
  exportSeatingExcel,
  getSeatingBaseline,
  getSeatingComparison,
  getSeatingPlan,
  getSeatingPublication,
  setSeatingPublication,
  seatingBaselineKey,
  seatingComparisonKey,
  seatingPublicationKey,
  changeSeatingPlan,
  seatingKey,
  type SeatingChange,
  type SeatingPlan,
} from "../api/planning-seating.api";
import { sideLabels, type PlanningGuest } from "../api/planning.api";
import { previewSeatMove } from "../utils/planning-seat-move";
import { moveSeatingWithRetry } from "../utils/seating-conflict-retry";
import { ArrangeSeatingDialog } from "./arrange-seating-dialog";
import { GenerateSeatingDialog } from "./generate-seating-dialog";
import {
  SeatingObjectPalette,
  type SeatingCanvasObject,
  type SeatingTableItem,
} from "./seating-object-palette";
import { tableSeatPoint } from "../utils/seating-table-shape";
import { tableSideColors } from "../utils/seating-table-side";
import { SeatingArrivalMark, SeatingSeatBadge } from "./seating-seat-badge";
import { SeatingArrivalTicker, SeatingLiveBar } from "./seating-live-bar";
import { SeatingLiveAlertsModal } from "./seating-live-alerts-modal";
import {
  computeSeatingLiveProgress,
  diffNewlyArrivedPlaces,
  type LiveArrivalItem,
} from "../utils/seating-live-progress";
import { seatingRuleMessageKey } from "../utils/seating-error-message";
import { computeOperationalSeatingAlerts } from "../utils/seating-live-alerts";
import { SeatingCanvas } from "./seating-canvas";
import { hasMainTables, sideSlots, nextSeatingTableNumber } from "../utils/seating-layout";
import { wouldSplitParty } from "../utils/seating-layout";
import {
  changeGenerationDraft,
  generationDraftPlan,
  generationDraftInput,
} from "../utils/seating-generation-draft";
import { Modal } from "@/shared/ui/modal";
import { AddSeatingTableDialog, type TableSlot } from "./add-seating-table-dialog";
import { SeatingLegend } from "./seating-legend";
import { SeatingReserveDialog } from "./seating-reserve-dialog";
import { SeatingQueue, type SeatingQueueFilter } from "./seating-queue";
import { SeatingTableDrawer } from "./seating-table-drawer";
import { SeatingDragPreview } from "./seating-drag-preview";
import { useSeatingCollaboration } from "../hooks/use-seating-collaboration";
import { SeatingRemoteCursors } from "./seating-remote-cursors";
import {
  DraggingLabel,
  SeatingDragPresenceContext,
  useSeatingDragLock,
} from "./seating-drag-presence";
import {
  offsetDragPreview,
  seatingDropFeedback,
  type SeatingDropPosition,
} from "../utils/seating-drag-preview";

// Arrow keys jump between tables rather than moving a few pixels through a long guest list.
const tableCoordinates: KeyboardCoordinateGetter = (event, { currentCoordinates, context }) => {
  const direction = { ArrowRight: [1, 0], ArrowLeft: [-1, 0], ArrowDown: [0, 1], ArrowUp: [0, -1] }[
    event.code
  ];
  if (!direction) return;
  const activeRect = context.collisionRect;
  if (!activeRect) return;
  const center = {
    x: activeRect.left + activeRect.width / 2,
    y: activeRect.top + activeRect.height / 2,
  };
  const candidates = context.droppableContainers
    .getEnabled()
    .filter((c) => String(c.id).startsWith("table:") || c.id === "unassigned")
    .flatMap((c) => {
      const rect = context.droppableRects.get(c.id);
      if (!rect) return [];
      const x = rect.left + rect.width / 2,
        y = rect.top + rect.height / 2;
      const dx = x - center.x,
        dy = y - center.y;
      if (dx * (direction[0] ?? 0) + dy * (direction[1] ?? 0) <= 1) return [];
      return [{ x, y, distance: dx * dx + dy * dy }];
    })
    .sort((a, b) => a.distance - b.distance);
  const next = candidates[0];
  if (next)
    return {
      x: currentCoordinates.x + next.x - center.x,
      y: currentCoordinates.y + next.y - center.y,
    };
};

type DropPosition = SeatingDropPosition;
function DragSource({
  id,
  ids,
  disabled,
  onClick,
  className,
  children,
  label,
}: {
  id: string;
  ids: string[];
  disabled: boolean;
  onClick: () => void;
  className?: string;
  children: ReactNode;
  label?: string;
}) {
  const { t } = useTranslation("guestPlanning");
  const lock = useSeatingDragLock(ids);
  const { setNodeRef, attributes, listeners, isDragging } = useDraggable({
    id,
    data: { ids },
    disabled: disabled || !!lock,
  });
  return (
    <button
      ref={setNodeRef}
      data-seating-canvas-interactive
      {...attributes}
      {...listeners}
      type="button"
      aria-label={label}
      title={lock ? t("seating.lockBy", { name: lock.displayName }) : undefined}
      onClick={onClick}
      className={className}
      style={{ touchAction: "none", opacity: isDragging || lock ? 0.4 : 1 }}
    >
      {children}
    </button>
  );
}
function DropTarget({
  id,
  target,
  disabled,
  className,
  style,
  children,
  label,
  invalid = false,
  hint,
  anchor,
  highlighted = false,
}: {
  id: string;
  target: DropPosition;
  disabled: boolean;
  className?: string;
  style?: CSSProperties;
  children: ReactNode;
  label?: string;
  invalid?: boolean;
  hint?: string;
  anchor?: string;
  highlighted?: boolean;
}) {
  const { setNodeRef, isOver } = useDroppable({ id, data: target, disabled });
  return (
    <div
      ref={setNodeRef}
      data-seating-pointer-anchor={anchor}
      aria-label={label}
      title={hint}
      style={style}
      className={`${className ?? ""} ${isOver || highlighted ? (invalid ? "ring-2 ring-red-500" : "ring-2 ring-primary") : ""}`}
    >
      {children}
      {(isOver || highlighted) && hint && (
        <p
          role="status"
          className={`pointer-events-none absolute -top-8 left-0 z-10 whitespace-nowrap rounded-lg border bg-white px-2 py-1 text-xs shadow-sm ${invalid ? "border-red-200 text-red-700" : "border-primary/30 text-foreground"}`}
        >
          {hint}
        </p>
      )}
    </div>
  );
}
function recipient(g: PlanningGuest) {
  return `${g.honorific ? `${g.honorific.toLocaleLowerCase("vi")} ` : ""}${g.recipientName}`;
}

const compactSeatingMedia = "(width < 768px)";
function subscribeToCompactSeating(listener: () => void) {
  const query = window.matchMedia(compactSeatingMedia);
  query.addEventListener("change", listener);
  return () => query.removeEventListener("change", listener);
}

export function PlanningSeating({
  weddingId,
  receptionId,
  headerAction,
  secondaryTools,
  initialView,
  initialQueueFilter,
  initialLens = "official",
}: {
  weddingId: string;
  receptionId?: string;
  headerAction?: ReactNode;
  secondaryTools?: ReactNode;
  initialView?: "floor" | "list";
  initialQueueFilter?: SeatingQueueFilter;
  initialLens?: "official" | "baseline" | "comparison";
}) {
  const [sidebarOpen, setSidebarOpen] = useState(true);
  const [preferredView, setPreferredView] = useState(initialView);
  const compact = useSyncExternalStore(
    subscribeToCompactSeating,
    () => window.matchMedia(compactSeatingMedia).matches,
    () => false,
  );
  const view = preferredView ?? (compact ? "list" : "floor");

  function selectView(mode: "floor" | "list") {
    setPreferredView(mode);
    const url = new URL(window.location.href);
    url.searchParams.set("view", mode);
    window.history.replaceState(null, "", url);
  }
  const [paletteOpen, setPaletteOpen] = useState(false);
  const [objects, setObjects] = useState<SeatingCanvasObject[] | null>(null);
  const canvasDraft = useRef<CanvasLayout | undefined>(undefined);
  const { t } = useTranslation("guestPlanning");
  const { t: tGuests } = useTranslation("guests", { keyPrefix: "receptionTools" });
  const { t: tSeatingMap } = useTranslation("guests", { keyPrefix: "seatingMap" });
  const { api, realtime } = useRuntime();
  const receptionScope = useReceptionScope();
  const receptionName = receptionScope?.name;
  const { can, scope, isWeddingWide } = usePermission();
  const editable = can("SEATING_EDIT") && can("SEATING_VIEW");
  const canPublishSeating = isWeddingWide("SEATING_EDIT");
  const { language } = useLocale();
  const weddingPlan = useWeddingPlan(weddingId, editable || canPublishSeating);
  const tableLimit = weddingPlan.data?.limits.seatingTables;
  const usedTables = weddingPlan.data?.usage.seatingTables ?? 0;
  const publicationLocked = weddingPlan.data
    ? planEntitlementState(weddingPlan.data, "publicSeatLookup").locked
    : false;
  const isAllGroupsSeating = isWeddingWide("SEATING_EDIT");
  const allowedGroupIds = useMemo(
    () =>
      isAllGroupsSeating ? null : new Set(scope("SEATING_EDIT")?.groups.map((g) => g.id) ?? []),
    [isAllGroupsSeating, scope],
  );
  const cache = useQueryClient();
  const key = seatingKey(weddingId, receptionId);
  const planQuery = useQuery({
    queryKey: key,
    queryFn: ({ signal }) => getSeatingPlan(api, weddingId, signal, receptionId),
    enabled: can("SEATING_VIEW"),
    refetchOnWindowFocus: true,
  });
  const receptionQuery = useQuery({
    queryKey: receptionKeys.detail(weddingId, receptionId ?? ""),
    queryFn: ({ signal }) => getReception(api, weddingId, receptionId ?? "", signal),
    enabled: can("SEATING_VIEW") && Boolean(receptionId),
  });
  const publication = useQuery({
    queryKey: seatingPublicationKey(weddingId, receptionId),
    queryFn: ({ signal }) => getSeatingPublication(api, weddingId, signal, receptionId),
    enabled: can("SEATING_VIEW"),
  });
  const [planLens, setPlanLens] = useState<"official" | "baseline" | "comparison">(initialLens);
  const [capturingBaseline, setCapturingBaseline] = useState(false);
  const [confirmOverwriteBaseline, setConfirmOverwriteBaseline] = useState(false);
  const baselineQuery = useQuery({
    queryKey: seatingBaselineKey(weddingId, receptionId),
    queryFn: ({ signal }) => getSeatingBaseline(api, weddingId, signal, receptionId),
    enabled: can("SEATING_VIEW") && planLens !== "official",
  });
  const comparisonQuery = useQuery({
    queryKey: seatingComparisonKey(weddingId, receptionId),
    queryFn: ({ signal }) => getSeatingComparison(api, weddingId, signal, receptionId),
    enabled: can("SEATING_VIEW") && planLens === "comparison",
  });
  const canCaptureBaseline =
    editable && isWeddingWide("SEATING_EDIT") && isWeddingWide("SEATING_VIEW");

  async function handleCaptureBaseline(confirmOverwrite = false) {
    if (!canCaptureBaseline || capturingBaseline) return;
    setCapturingBaseline(true);
    setFailure(false);
    setMessage("");
    try {
      await captureSeatingBaseline(api, weddingId, confirmOverwrite, receptionId);
      setConfirmOverwriteBaseline(false);
      await Promise.all([
        cache.invalidateQueries({ queryKey: key }),
        cache.invalidateQueries({ queryKey: seatingBaselineKey(weddingId, receptionId) }),
        cache.invalidateQueries({ queryKey: seatingComparisonKey(weddingId, receptionId) }),
      ]);
      setMessage(
        "Đã chốt mốc Sơ đồ dự kiến (Gợi ý). Từ giờ bạn có thể so sánh với Sơ đồ chính thức.",
      );
    } catch (error) {
      if (error instanceof ApiError && error.backendCode === "SEATING_BASELINE_ALREADY_CAPTURED") {
        setConfirmOverwriteBaseline(true);
      } else {
        setFailure(true);
        setMessage(
          error instanceof ApiError ? error.message : "Không thể chốt mốc sơ đồ dự kiến lúc này.",
        );
      }
    } finally {
      setCapturingBaseline(false);
    }
  }

  async function handleExportComparisonExcel() {
    try {
      const blob = await exportSeatingExcel(api, weddingId, receptionId);
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = "so-do-cho-ngoi-doi-chieu.xlsx";
      document.body.appendChild(link);
      link.click();
      link.remove();
      URL.revokeObjectURL(url);
    } catch (error) {
      setFailure(true);
      setMessage(
        error instanceof ApiError ? error.message : "Không thể xuất file Excel đối chiếu.",
      );
    }
  }
  const [publishing, setPublishing] = useState(false);
  const [publicationError, setPublicationError] = useState("");
  const [guestPreviewOpen, setGuestPreviewOpen] = useState(false);
  const [previewCanvas, setPreviewCanvas] = useState<CanvasLayout | null>(null);
  const [previewReceptionInvitationId, setPreviewReceptionInvitationId] = useState("");
  async function togglePublication() {
    if (!canPublishSeating || !publication.data) return;
    setPublicationError("");
    setPublishing(true);
    try {
      await setSeatingPublication(api, weddingId, !publication.data.published, receptionId);
      await cache.invalidateQueries({ queryKey: seatingPublicationKey(weddingId, receptionId) });
    } catch (error) {
      setPublicationError(
        error instanceof ApiError && error.backendCode === "PLAN_LIMIT_REACHED"
          ? t("seating.publicationPlanRequired")
          : t("seating.publicationFailed"),
      );
    } finally {
      setPublishing(false);
    }
  }
  const [pendingSplit, setPendingSplit] = useState<{
    ids: string[];
    target: string | null;
    seatNumber?: number;
  } | null>(null);
  const [pendingDelete, setPendingDelete] = useState<{ id: string; name: string } | null>(null);
  const [tableShape, setTableShape] = useState<TableShape>("round");
  const [tableShapes, setTableShapes] = useState<Record<string, TableShape>>({});
  const [tableDrop, setTableDrop] = useState<{ x: number; y: number } | undefined>();
  const [tablePositions, setTablePositions] = useState<Record<string, { x: number; y: number }>>(
    {},
  );
  const [tableSlot, setTableSlot] = useState<TableSlot | null>(null);
  const [preview, setPreview] = useState<SeatingPlan | null>(null);
  const [generationDraft, setGenerationDraft] = useState<{
    plan: SeatingPlan;
    input: SeatingGenerationApply;
  } | null>(null);
  useEffect(() => {
    if (!generationDraft) return;
    const warn = (event: BeforeUnloadEvent) => {
      event.preventDefault();
      event.returnValue = "";
    };
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [generationDraft]);
  const [saving, setSaving] = useState(false);
  const savingRef = useRef(false);
  const [message, setMessage] = useState("");
  const [failure, setFailure] = useState(false);
  const [selection, setSelection] = useState<string[]>([]);
  const [guestId, setGuestId] = useState<string | null>(null);
  const [tableId, setTableId] = useState<string | null>(null);
  const [seat, setSeat] = useState<number | null>(null);
  const detailsRef = useRef<HTMLDialogElement>(null);
  function closeDetails() {
    setTableId(null);
    setGuestId(null);
    setSeat(null);
  }
  useEffect(() => {
    const dialog = detailsRef.current;
    if (!dialog) return;
    if (tableId || guestId) {
      if (!dialog.open) dialog.showModal();
      dialog.querySelector<HTMLElement>("[data-drawer-heading]")?.focus({ preventScroll: true });
    } else if (dialog.open) {
      dialog.close();
    }
  }, [tableId, guestId]);
  const [dragIds, setDragIds] = useState<string[]>([]);
  const [dragTarget, setDragTarget] = useState<DropPosition | null>(null);
  const [dragEpoch, setDragEpoch] = useState(0);
  const abortDrag = useCallback(() => {
    setDragIds([]);
    setDragTarget(null);
    setDragEpoch((value) => value + 1);
  }, []);
  const collaborationError = useCallback(
    (error?: unknown) => {
      setFailure(true);
      const message = error instanceof Error ? error.message : String(error ?? "");
      if (/SEATING_SCOPE_DENIED|PLACE_NOT_FOUND/.test(message)) {
        setMessage(t("seating.scopeDenied"));
      } else if (/SEATING_PLACE_LOCKED/.test(message)) {
        setMessage(t("seating.placeLocked"));
      } else {
        setMessage(t("seating.connectionLost"));
      }
    },
    [t],
  );
  const collaboration = useSeatingCollaboration(
    weddingId,
    abortDrag,
    collaborationError,
    receptionId,
  );
  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 6 } }),
    useSensor(KeyboardSensor, { coordinateGetter: tableCoordinates }),
  );
  const status = useSyncExternalStore(
    realtime.subscribe,
    realtime.getStatus,
    realtime.getServerStatus,
  );
  useEffect(() => {
    const debouncedInvalidate = createDebouncedCallback(() => {
      void cache.invalidateQueries({ queryKey: seatingKey(weddingId, receptionId) });
    }, 250);
    const invalidatePublication = () => {
      void cache.invalidateQueries({ queryKey: seatingPublicationKey(weddingId, receptionId) });
    };
    const stopEvent = realtime.on(REALTIME_EVENTS.seating, () => debouncedInvalidate.schedule());
    const stopPublication = realtime.onPlanningChange((change) => {
      if (
        change.type === "PlanningSeatingPublished" ||
        change.type === "PlanningSeatingUnpublished"
      )
        invalidatePublication();
      if (changesSeatingCheckIn(change.type)) debouncedInvalidate.schedule();
      if (change.type === "ReceptionStarted" && receptionId && change.entityId === receptionId)
        void cache.invalidateQueries({ queryKey: receptionKeys.detail(weddingId, receptionId) });
    });
    const stopResync = realtime.onResync((since) => {
      const predicate = staleForResync(since);
      void cache.invalidateQueries({ queryKey: seatingKey(weddingId, receptionId), predicate });
      void cache.invalidateQueries({
        queryKey: seatingPublicationKey(weddingId, receptionId),
        predicate,
      });
      setFailure(false);
      setMessage((current) => (current === t("seating.connectionLost") ? "" : current));
    });
    const onOnline = () => {
      debouncedInvalidate.schedule();
      invalidatePublication();
      if (receptionId)
        void cache.invalidateQueries({ queryKey: receptionKeys.detail(weddingId, receptionId) });
    };
    window.addEventListener("online", onOnline);
    return () => {
      debouncedInvalidate.cancel();
      stopEvent();
      stopPublication();
      stopResync();
      window.removeEventListener("online", onOnline);
    };
  }, [realtime, cache, weddingId, receptionId, t]);

  const isStaleConnectionError =
    status === "connected" && failure && message === t("seating.connectionLost");
  const activeFailure = isStaleConnectionError ? false : failure;
  const activeMessage = isStaleConnectionError ? "" : message;

  const plan = generationDraft?.plan ?? preview ?? planQuery.data;
  const checkedInCount = seatingCheckedInCount(
    planQuery.data?.places ?? [],
    receptionQuery.data?.receptionStartedAt,
  );
  const liveProgress = useMemo(() => (plan ? computeSeatingLiveProgress(plan) : null), [plan]);
  const [liveModeOverride, setLiveModeOverride] = useState<boolean | null>(null);
  const [liveAlertsOpen, setLiveAlertsOpen] = useState(false);
  const [arrangeOpenRequest, setArrangeOpenRequest] = useState(0);
  const [swapSourceId, setSwapSourceId] = useState<string | null>(null);
  const [highlightedSeat, setHighlightedSeat] = useState<{
    tableId: string;
    seatNumber: number;
  } | null>(null);
  const [undoAction, setUndoAction] = useState<SeatingChange | null>(null);
  const [focusMode, setFocusMode] = useState(false);
  const [legendOpen, setLegendOpen] = useState(false);
  const [publicationMenuOpen, setPublicationMenuOpen] = useState(false);
  const [moreMenuOpen, setMoreMenuOpen] = useState(false);
  const legendPopoverRef = useRef<HTMLDivElement>(null);
  const publicationPopoverRef = useRef<HTMLDivElement>(null);
  const moreMenuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!legendOpen && !publicationMenuOpen && !moreMenuOpen) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setLegendOpen(false);
        setPublicationMenuOpen(false);
        setMoreMenuOpen(false);
      }
    };
    const onPointerDown = (event: PointerEvent) => {
      const target = event.target as Node | null;
      if (legendOpen && legendPopoverRef.current && !legendPopoverRef.current.contains(target)) {
        setLegendOpen(false);
      }
      if (
        publicationMenuOpen &&
        publicationPopoverRef.current &&
        !publicationPopoverRef.current.contains(target)
      ) {
        setPublicationMenuOpen(false);
      }
      if (moreMenuOpen && moreMenuRef.current && !moreMenuRef.current.contains(target)) {
        setMoreMenuOpen(false);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    window.addEventListener("pointerdown", onPointerDown);
    return () => {
      window.removeEventListener("keydown", onKeyDown);
      window.removeEventListener("pointerdown", onPointerDown);
    };
  }, [legendOpen, publicationMenuOpen, moreMenuOpen]);
  const isOnline = useSyncExternalStore(
    (onStoreChange) => {
      window.addEventListener("online", onStoreChange);
      window.addEventListener("offline", onStoreChange);
      return () => {
        window.removeEventListener("online", onStoreChange);
        window.removeEventListener("offline", onStoreChange);
      };
    },
    () => navigator.onLine,
    () => true,
  );
  useEffect(() => {
    if (!highlightedSeat) return;
    const timer = setTimeout(() => setHighlightedSeat(null), 3500);
    return () => clearTimeout(timer);
  }, [highlightedSeat]);
  useEffect(() => {
    if (!undoAction) return;
    const timer = setTimeout(() => setUndoAction(null), 10_000);
    return () => clearTimeout(timer);
  }, [undoAction]);
  const assignmentsByTable = useMemo(() => {
    const map = new Map<string, SeatingPlan["assignments"]>();
    for (const a of plan?.assignments ?? []) {
      const list = map.get(a.tableId);
      if (list) list.push(a);
      else map.set(a.tableId, [a]);
    }
    return map;
  }, [plan]);
  const arrivalsByTable = useMemo(() => {
    const map = new Map<string, NonNullable<SeatingPlan["arrivalSeats"]>>();
    for (const a of plan?.arrivalSeats ?? []) {
      const list = map.get(a.tableId);
      if (list) list.push(a);
      else map.set(a.tableId, [a]);
    }
    return map;
  }, [plan]);
  const tablesById = useMemo(() => new Map((plan?.tables ?? []).map((tb) => [tb.id, tb])), [plan]);
  const [nowMs, setNowMs] = useState(() => Date.now());
  const [queueFilterOverride, setQueueFilterOverride] = useState<SeatingQueueFilter | null>(null);
  const [recentArrivals, setRecentArrivals] = useState<LiveArrivalItem[]>([]);
  const seenCheckedInRef = useRef<Set<string> | null>(null);
  const liveMode =
    liveModeOverride ?? ((checkedInCount ?? 0) > 0 || (liveProgress?.totalArrived ?? 0) > 0);
  const activeQueueFilter = queueFilterOverride ?? initialQueueFilter;

  useEffect(() => {
    if (!liveMode) return;
    const timer = setInterval(() => setNowMs(Date.now()), 60_000);
    return () => clearInterval(timer);
  }, [liveMode]);

  const operationalAlerts = useMemo(
    () =>
      plan
        ? computeOperationalSeatingAlerts(plan, receptionQuery.data?.receptionStartedAt, nowMs)
        : null,
    [plan, receptionQuery.data?.receptionStartedAt, nowMs],
  );

  useEffect(() => {
    const expectedKey = JSON.stringify(seatingKey(weddingId, receptionId));
    seenCheckedInRef.current = null;
    return cache.getQueryCache().subscribe((event) => {
      if (event.type !== "updated" || event.action.type !== "success") return;
      if (JSON.stringify(event.query.queryKey) !== expectedKey) return;
      const latestPlan = event.query.state.data as SeatingPlan | undefined;
      if (!latestPlan) return;
      if (seenCheckedInRef.current === null) {
        seenCheckedInRef.current = new Set(
          latestPlan.places.filter((p) => p.isCheckedIn && !p.isDeclined).map((p) => p.id),
        );
        return;
      }
      const newly = diffNewlyArrivedPlaces(seenCheckedInRef.current, latestPlan);
      for (const item of newly) seenCheckedInRef.current.add(item.guestId);
      if (newly.length > 0) {
        setRecentArrivals((current) => [...newly, ...current].slice(0, 5));
      }
    });
  }, [cache, weddingId, receptionId]);
  const hasUnsavedCanvasOptions =
    objects !== null ||
    plan?.tables.some(({ id }) => {
      const saved = plan.canvasLayout?.tables[id];
      const point = tablePositions[id];
      return Boolean(
        (tableShapes[id] && tableShapes[id] !== saved?.shape) ||
        (point && (point.x !== saved?.x || point.y !== saved?.y)),
      );
    });
  const roomObjects: SeatingCanvasObject[] = objects ?? [
    ...(plan?.canvasLayout?.objects.map(({ id, type }) => ({ id, kind: type })) ?? []),
  ];

  function addCanvasItem(
    kind: SeatingCanvasObject["kind"] | SeatingTableItem,
    point?: { x: number; y: number },
  ) {
    if (!plan || !editable || saving) return;
    if (kind !== "table" && kind !== "tableTwoSided" && kind !== "tableFourSided") {
      setObjects([...roomObjects, { id: "object:" + crypto.randomUUID(), kind, point }]);
      return;
    }
    setTableShape(
      kind === "tableTwoSided" ? "twoSided" : kind === "tableFourSided" ? "fourSided" : "round",
    );
    if (plan.tables.length >= 100) return;
    const slot = [
      ...sideSlots(plan.tables, "BRIDE", plan.brideTablesPerRow ?? 2),
      ...sideSlots(plan.tables, "GROOM", plan.groomTablesPerRow ?? 2),
    ]
      .filter((slot) => !slot.table)
      .sort((a, b) => a.row - b.row)[0];
    if (slot) {
      setTableDrop(point);
      setTableSlot(slot);
    }
  }
  const groupNames = new Map(
    (plan?.guests ?? []).flatMap((guest) =>
      guest.group ? [[guest.group.id, guest.group.name] as const] : [],
    ),
  );
  async function change(
    input: SeatingChange,
    optimistic?: SeatingPlan,
    expectedVersion?: number,
    onChanged?: (plan: SeatingPlan) => void,
  ) {
    if (!editable || savingRef.current || !planQuery.data) return false;
    if (generationDraft) {
      try {
        const next = changeGenerationDraft(generationDraft.plan, input);
        setGenerationDraft({ ...generationDraft, plan: next });
        onChanged?.(next);
        setFailure(false);
        setMessage(t("generation.draftChanged"));
        setSelection([]);
        if (input.action === "DELETE_TABLE") closeDetails();
        return true;
      } catch (error) {
        setFailure(true);
        setMessage(error instanceof Error ? error.message : t("generation.applyFailed"));
        return false;
      }
    }
    const added =
      input.action === "CREATE_TABLE"
        ? 1
        : input.action === "CREATE_TABLES" || input.action === "ADD_RESERVE_TABLE"
          ? input.tableCount
          : 0;
    if (added > 0 && tableLimit != null && usedTables + added > tableLimit) {
      setFailure(true);
      setMessage(
        planLimitMessage(
          { feature: "seatingTables", limit: tableLimit, used: usedTables, requested: added },
          language,
        ),
      );
      void weddingPlan.refetch();
      return false;
    }
    if (realtime.getStatus() !== "connected") {
      collaborationError();
      return false;
    }
    savingRef.current = true;
    setSaving(true);
    setFailure(false);
    setMessage(t("seating.saving"));
    if (optimistic) setPreview(optimistic);
    try {
      const source = planQuery.data;
      const computedUndo = buildUndoAction(source, input);
      const latest =
        input.action === "MOVE_PLACES"
          ? await collaboration.run(input.guestIds, (token) =>
              moveSeatingWithRetry(
                api,
                weddingId,
                source,
                input,
                token,
                () =>
                  receptionId
                    ? realtime.invokeSeating(
                        "RenewReceptionSeatingDrag",
                        weddingId,
                        receptionId,
                        token,
                      )
                    : realtime.invokeSeating("RenewSeatingDrag", weddingId, token),
                receptionId,
              ),
            )
          : await changeSeatingPlan(
              api,
              weddingId,
              expectedVersion ?? source.version,
              input,
              undefined,
              receptionId,
            );
      if (
        added ||
        input.action === "DELETE_TABLE" ||
        input.action === "MERGE_TABLES" ||
        input.action === "SET_RESERVE_TABLES"
      )
        void cache.invalidateQueries({ queryKey: ["wedding-plan", weddingId] });
      onChanged?.(latest);
      cache.setQueryData<SeatingPlan>(key, (current) =>
        current && current.version > latest.version ? current : latest,
      );
      if (input.action === "MOVE_PLACES") {
        const destination = latest.tables.find((t) => t.id === input.tableId);
        const notice = destination
          ? t("seating.assigned", { count: input.guestIds.length, table: destination.name })
          : t("seating.unassigned", { count: input.guestIds.length });
        setMessage(notice);
        setUndoAction(computedUndo);
      } else if (input.action === "SWAP_PLACES") {
        setMessage(t("seating.swapped"));
        setUndoAction(computedUndo);
      } else {
        setMessage(t("seating.saved"));
        setUndoAction(null);
      }
      setSelection([]);
      if (input.action === "DELETE_TABLE") {
        setTableId(null);
        setSeat(null);
      }
      return true;
    } catch (error) {
      setFailure(true);
      const quotaError = planErrorMessage(error, language);
      if (quotaError) {
        setMessage(quotaError);
        void weddingPlan.refetch();
        return false;
      }
      const dragProblem =
        error instanceof Error &&
        /SEATING_(PLACE_LOCKED|DRAG_EXPIRED|DRAG_CANCELLED|REALTIME_DISCONNECTED)/.test(
          error.message,
        );
      const rule = seatingRuleMessageKey(error);
      setMessage(
        dragProblem
          ? t("seating.dragConflict")
          : error instanceof ApiError && error.backendCode === "SEATING_PLACE_LOCKED"
            ? t("seating.placeLocked")
            : error instanceof ApiError && error.backendCode === "SEATING_DRAG_EXPIRED"
              ? t("seating.dragExpired")
              : error instanceof ApiError && error.status === 409
                ? t("seating.dataConflict")
                : error instanceof ApiError && error.status === 403
                  ? t("seating.forbidden")
                  : rule
                    ? t(`seating.${rule}`)
                    : error instanceof ApiError && error.status === 422 && error.message
                      ? error.message
                      : t("seating.saveFailed"),
      );
      return false;
    } finally {
      setPreview(null);
      savingRef.current = false;
      setSaving(false);
      await cache.invalidateQueries({ queryKey: key });
    }
  }
  async function saveGenerationDraft() {
    if (!generationDraft || savingRef.current) return;
    const saved = await applyProposal(() =>
      applySeatingGeneration(
        api,
        weddingId,
        {
          ...generationDraftInput(generationDraft.plan, generationDraft.input),
          canvasLayout: canvasDraft.current && {
            ...canvasDraft.current,
            tables: Object.fromEntries(
              generationDraft.plan.tables.flatMap(({ id }) => {
                const position = canvasDraft.current?.tables[id];
                return position ? [[id, position]] : [];
              }),
            ),
          },
        },
        receptionId,
      ),
    );
    if (saved) {
      setObjects(null);
      setGenerationDraft(null);
      await cache.invalidateQueries({ queryKey: ["guest-planning", weddingId] });
    }
  }
  function applyArrangement(input: ArrangeSeatingInput) {
    return applyProposal(() => applySeatingArrangement(api, weddingId, input, receptionId));
  }
  async function applyProposal(operation: () => Promise<SeatingPlan>) {
    if (
      !editable ||
      savingRef.current ||
      !isWeddingWide("SEATING_EDIT") ||
      !isWeddingWide("SEATING_VIEW")
    )
      return false;
    savingRef.current = true;
    setSaving(true);
    setFailure(false);
    setMessage("");
    try {
      const latest = await operation();
      cache.setQueryData<SeatingPlan>(key, (current) =>
        current && current.version > latest.version ? current : latest,
      );
      setSelection([]);
      closeDetails();
      void cache.invalidateQueries({ queryKey: ["wedding-plan", weddingId] });
      setMessage(t("seating.saved"));
      return true;
    } catch (error) {
      setFailure(true);
      setMessage(
        t(
          error instanceof ApiError && error.status === 409
            ? "generation.stale"
            : error instanceof ApiError && error.backendCode === "PLAN_LIMIT_REACHED"
              ? "generation.quota"
              : "generation.applyFailed",
        ),
      );
      return false;
    } finally {
      savingRef.current = false;
      setSaving(false);
      await cache.invalidateQueries({ queryKey: key });
    }
  }
  function swapPlaces(firstGuestId: string, secondGuestId: string) {
    if (!plan || !editable || savingRef.current || generationDraft) return;
    if (firstGuestId === secondGuestId) {
      setSwapSourceId(null);
      return;
    }
    setSwapSourceId(null);
    void change({ action: "SWAP_PLACES", guestIds: [firstGuestId, secondGuestId] });
  }
  async function mergeTables(sourceTableId: string, targetTableId: string, arrivedOnly = false) {
    if (!plan || !editable || savingRef.current || generationDraft) return;
    setSwapSourceId(null);
    const saved = await change({
      action: "MERGE_TABLES",
      tableId: sourceTableId,
      targetTableId,
      ...(arrivedOnly ? { arrivedOnly: true } : {}),
    });
    if (saved) closeDetails();
  }
  function move(
    ids: string[],
    target: string | null,
    seatNumber?: number,
    splitConfirmed = false,
    releaseGuestIds?: string[],
  ) {
    if (!plan || !editable || savingRef.current) return;
    const lockedIds = releaseGuestIds?.length ? [...ids, ...releaseGuestIds] : ids;
    const lock = collaboration.leases.find(
      (lease) =>
        lease.connectionId !== collaboration.connectionId &&
        lockedIds.some((id) => lease.guestIds.includes(id)),
    );
    if (lock && !generationDraft) {
      collaboration.cancel(false);
      setFailure(true);
      setMessage(t("seating.lockedBy", { name: lock.displayName }));
      return;
    }
    const basePlan =
      releaseGuestIds?.length && target
        ? {
            ...plan,
            assignments: plan.assignments.filter((a) => !releaseGuestIds.includes(a.guestId)),
          }
        : plan;
    const next = previewSeatMove(basePlan, ids, target, seatNumber);
    if (!next) {
      collaboration.cancel(false);
      setFailure(true);
      const table = plan.tables.find((t) => t.id === target);
      const occupied =
        basePlan.assignments.filter((a) => a.tableId === target && !ids.includes(a.guestId))
          .length + (plan.arrivalSeats ?? []).filter((a) => a.tableId === target).length;
      const shortage = table ? ids.length - (table.capacity - occupied) : 0;
      setMessage(
        shortage > 0
          ? t("seating.shortage", { table: table?.name, count: shortage })
          : t("seating.placeUnavailable"),
      );
      return;
    }
    if (!splitConfirmed && wouldSplitParty(basePlan, ids, target)) {
      collaboration.cancel(false);
      setPendingSplit({ ids, target, seatNumber });
      return;
    }
    void change(
      {
        action: "MOVE_PLACES",
        guestIds: ids,
        tableId: target,
        ...(seatNumber ? { seatNumber } : {}),
        ...(releaseGuestIds?.length ? { releaseGuestIds } : {}),
      },
      next,
    );
  }
  const remoteLeases = useMemo(
    () =>
      generationDraft
        ? []
        : collaboration.leases.filter((lease) => lease.connectionId !== collaboration.connectionId),
    [generationDraft, collaboration.leases, collaboration.connectionId],
  );
  const sortedPreviewGuests = useMemo(() => {
    if (!plan) return [];
    const assignedGuestIds = new Set(plan.assignments.map((item) => item.guestId));
    const seatedReceptionInvitationIds = new Set(
      plan.places
        .filter((place) => !place.isDeclined && assignedGuestIds.has(place.id))
        .map((place) => place.receptionInvitationId),
    );
    return [...plan.guests].sort((a, b) => {
      const aSeated = seatedReceptionInvitationIds.has(a.id) ? 0 : 1;
      const bSeated = seatedReceptionInvitationIds.has(b.id) ? 0 : 1;
      if (aSeated !== bSeated) return aSeated - bSeated;
      return a.recipientName.localeCompare(b.recipientName, "vi");
    });
  }, [plan]);
  const selectedPreviewGuest = useMemo(
    () =>
      sortedPreviewGuests.find((guest) => guest.id === previewReceptionInvitationId) ??
      sortedPreviewGuests[0] ??
      null,
    [sortedPreviewGuests, previewReceptionInvitationId],
  );
  const hostPreviewReceptions = useMemo<GuestMapReception[]>(() => {
    if (!guestPreviewOpen || !plan) return [];
    const assignmentByPlace = new Map(plan.assignments.map((item) => [item.guestId, item]));
    const tableById = new Map(plan.tables.map((item) => [item.id, item]));
    const guestPlaces = selectedPreviewGuest
      ? plan.places
          .filter((place) => place.receptionInvitationId === selectedPreviewGuest.id)
          .sort((a, b) => a.position - b.position)
      : [];

    const mySeatNumbersByTable = new Map<string, number[]>();
    const seats = guestPlaces.map((place) => {
      const attendance = place.person?.attendanceStatus ?? "";
      const status: "PENDING" | "USED" | "UNUSED" =
        place.isDeclined || attendance === "DECLINED"
          ? "UNUSED"
          : attendance === "ATTENDING" || place.isCheckedIn
            ? "USED"
            : "PENDING";
      const assignment = status === "UNUSED" ? undefined : assignmentByPlace.get(place.id);
      const table = assignment ? tableById.get(assignment.tableId) : undefined;
      if (assignment && table) {
        const list = mySeatNumbersByTable.get(table.id) ?? [];
        list.push(assignment.seatNumber);
        mySeatNumbersByTable.set(table.id, list);
      }
      return {
        position: place.position,
        personName: place.person?.fullName ?? null,
        status,
        tableId: table?.id ?? null,
        tableName: table?.name ?? null,
        seatNumber: assignment?.seatNumber ?? null,
      };
    });

    const canvas = previewCanvas ?? plan.canvasLayout;
    const zones: Record<string, { x: number; y: number; width: number; height: number }> = {};
    if (canvas?.zones.BRIDE) zones.BRIDE = canvas.zones.BRIDE;
    if (canvas?.zones.GROOM) zones.GROOM = canvas.zones.GROOM;

    const visibleTables = plan.tables
      .filter(
        (table) =>
          !table.isReserve || Boolean(table.reserveOpenedAt) || mySeatNumbersByTable.has(table.id),
      )
      .map((table) => {
        const layoutTable = canvas?.tables[table.id];
        const livePoint = tablePositions[table.id];
        const mySeats = [...(mySeatNumbersByTable.get(table.id) ?? [])].sort((a, b) => a - b);
        return {
          id: table.id,
          name: table.name,
          capacity: table.capacity,
          side: table.side ?? layoutTable?.side ?? null,
          row: table.row ?? null,
          column: table.column ?? null,
          shape: tableShapes[table.id] ?? layoutTable?.shape ?? "round",
          x: livePoint?.x ?? layoutTable?.x ?? null,
          y: livePoint?.y ?? layoutTable?.y ?? null,
          isMyTable: mySeats.length > 0,
          mySeatNumbers: mySeats,
          isReserve: Boolean(table.isReserve),
        };
      });

    return [
      {
        receptionId: receptionId ?? null,
        receptionName: receptionScope?.name ?? tSeatingMap("title"),
        venueName: receptionScope?.venueName ?? null,
        startsAt: receptionScope?.startsAt ?? null,
        timezone: receptionScope?.timezone ?? "Asia/Ho_Chi_Minh",
        seats,
        tables: visibleTables,
        layout: {
          splitZones: canvas?.splitZones ?? false,
          brideTablesPerRow: plan.brideTablesPerRow ?? 2,
          groomTablesPerRow: plan.groomTablesPerRow ?? 2,
          stage: canvas?.stage ?? null,
          zones,
          objects: canvas?.objects ?? [],
          receptionMode: canvas?.receptionMode ?? null,
        },
      },
    ];
  }, [
    guestPreviewOpen,
    plan,
    previewCanvas,
    selectedPreviewGuest,
    tablePositions,
    tableShapes,
    receptionId,
    receptionScope,
    tSeatingMap,
  ]);
  if (planQuery.isPending) return <p role="status">{t("seating.loadingPlan")}</p>;
  if (planQuery.isError || !plan)
    return (
      <div className="space-y-4">
        <div role="alert">
          {t("seating.loadFailed")}{" "}
          <Button onClick={() => void planQuery.refetch()}>{t("retry")}</Button>
        </div>
        {headerAction && <div className="flex flex-wrap items-center gap-2">{headerAction}</div>}
      </div>
    );
  const guests = new Map(plan.guests.map((g) => [g.id, g]));
  const inspectedPlace = plan.places.find((p) => p.id === guestId);
  const inspectedGuest = inspectedPlace ? guests.get(inspectedPlace.receptionInvitationId) : undefined;
  const inspectedTable = plan.tables.find((t) => t.id === tableId);
  const assignedPlaces = new Set(plan.assignments.map((item) => item.guestId));
  const seatsNeedingAttention = plan.places.filter((place) => {
    if (!assignedPlaces.has(place.id)) return false;
    const status = place.person?.attendanceStatus ?? "";
    const declinedUnarrived = !place.isCheckedIn && (place.isDeclined || status === "DECLINED");
    return declinedUnarrived || status === "MAYBE" || status === "WAITLISTED";
  });
  function locateInsightTable(id: string, openDrawer = true) {
    selectView("floor");
    if (openDrawer) setTableId(id);
    setGuestId(null);
    setSeat(null);
    requestAnimationFrame(() =>
      document
        .getElementById("seating-table-" + id)
        ?.scrollIntoView({ behavior: "smooth", block: "center", inline: "center" }),
    );
  }
  function locateSearchedSeat(targetTableId: string, seatNumber: number) {
    closeDetails();
    setHighlightedSeat({ tableId: targetTableId, seatNumber });
    requestAnimationFrame(() =>
      document
        .getElementById("seating-table-" + targetTableId)
        ?.scrollIntoView({ behavior: "smooth", block: "center", inline: "center" }),
    );
  }
  const placesById = new Map(plan.places.map((place) => [place.id, place]));
  const attentionGuestIds = new Set(seatsNeedingAttention.map((item) => item.id));
  const dragFeedback = seatingDropFeedback(plan, dragIds, dragTarget);
  const placeName = (id: string) => {
    const p = placesById.get(id),
      g = p ? guests.get(p.receptionInvitationId) : undefined;
    return (
      p?.person?.fullName ??
      t("seating.plannedPlace", {
        position: p?.position ?? "",
        guest: g ? recipient(g) : t("seating.noName"),
      })
    );
  };
  const swapSourceAssignment = swapSourceId
    ? plan.assignments.find((a) => a.guestId === swapSourceId)
    : undefined;
  const swapSourceTable = swapSourceAssignment
    ? tablesById.get(swapSourceAssignment.tableId)
    : undefined;
  const swapTargets = swapSourceId
    ? plan.assignments
        .filter((a) => a.guestId !== swapSourceId)
        .map((a) => ({
          guestId: a.guestId,
          tableName: tablesById.get(a.tableId)?.name ?? "",
          seatNumber: a.seatNumber,
          label: placeName(a.guestId),
        }))
        .sort(
          (a, b) =>
            a.tableName.localeCompare(b.tableName, "vi", { numeric: true }) ||
            a.seatNumber - b.seatNumber,
        )
    : [];
  return (
    <SeatingDragPresenceContext.Provider value={remoteLeases}>
      <Modal
        open={!!pendingDelete}
        onClose={() => {
          if (!saving) setPendingDelete(null);
        }}
        title={t("layout.deleteTable", { name: pendingDelete?.name ?? "" })}
        description={t("layout.deleteDescription")}
      >
        {activeFailure && activeMessage && (
          <p role="alert" className="mb-3 text-sm text-destructive">
            {activeMessage}
          </p>
        )}
        <div className="flex justify-end gap-2">
          <Button variant="outline" disabled={saving} onClick={() => setPendingDelete(null)}>
            {t("layout.cancel")}
          </Button>
          <Button
            variant="destructive"
            disabled={saving}
            onClick={async () => {
              if (
                pendingDelete &&
                (await change({ action: "DELETE_TABLE", tableId: pendingDelete.id }))
              )
                setPendingDelete(null);
            }}
          >
            {t("layout.deleteTable", { name: pendingDelete?.name ?? "" })}
          </Button>
        </div>
      </Modal>
      <Modal
        open={!!pendingSplit}
        onClose={() => setPendingSplit(null)}
        title={t("layout.splitTitle")}
        description={t("layout.splitDescription")}
      >
        <div className="flex gap-3">
          <Button type="button" variant="outline" onClick={() => setPendingSplit(null)}>
            {t("layout.cancel")}
          </Button>
          <Button
            type="button"
            disabled={saving}
            onClick={() => {
              if (pendingSplit) {
                const pending = pendingSplit;
                setPendingSplit(null);
                move(pending.ids, pending.target, pending.seatNumber, true);
              }
            }}
          >
            {t("layout.splitConfirm")}
          </Button>
        </div>
      </Modal>
      {!generationDraft && (
        <SeatingRemoteCursors
          weddingId={weddingId}
          plan={plan}
          leases={collaboration.leases.filter(
            (lease) => lease.connectionId !== collaboration.connectionId,
          )}
        />
      )}
      <DndContext
        key={dragEpoch}
        autoScroll={{
          enabled: true,
          order: TraversalOrder.ReversedTreeOrder,
          threshold: { x: 0.15, y: 0.15 },
          acceleration: 8,
        }}
        accessibility={{
          screenReaderInstructions: {
            draggable: t("seating.screenReaderHelp"),
          },
          announcements: {
            onDragStart: () => t("seating.dragStart"),
            onDragOver: () => t("seating.dragOver"),
            onDragEnd: () => t("seating.dragEnd"),
            onDragCancel: () => t("seating.dragCancel"),
          },
        }}
        sensors={sensors}
        collisionDetection={(args) =>
          (args.pointerCoordinates
            ? pointerWithin(args)
            : closestCenter({
                ...args,
                droppableContainers: args.droppableContainers.filter(
                  (c) => String(c.id).startsWith("table:") || c.id === "unassigned",
                ),
              })
          ).sort(
            (a, b) =>
              Number(String(b.id).startsWith("seat:")) - Number(String(a.id).startsWith("seat:")),
          )
        }
        onDragStart={({ active, activatorEvent }) => {
          if (savingRef.current || (!generationDraft && realtime.getStatus() !== "connected"))
            return;
          const ids = (active.data.current?.ids as string[] | undefined) ?? [];
          if (!generationDraft)
            collaboration.begin(
              ids,
              "clientX" in activatorEvent && "clientY" in activatorEvent
                ? { x: Number(activatorEvent.clientX), y: Number(activatorEvent.clientY) }
                : undefined,
            );
          setDragIds(ids);
          setDragTarget(null);
          setSelection([]);
        }}
        onDragOver={({ over }) => {
          const target = (over?.data.current as DropPosition | undefined) ?? null;
          setDragTarget((current) =>
            current?.tableId === target?.tableId && current?.seatNumber === target?.seatNumber
              ? current
              : target,
          );
          if (!generationDraft) collaboration.hover(target);
        }}
        onDragCancel={() => {
          setDragIds([]);
          setDragTarget(null);
          collaboration.cancel(false);
        }}
        onDragEnd={({ active, over }) => {
          setDragIds([]);
          setDragTarget(null);
          const ids = active.data.current?.ids as string[] | undefined;
          const target = over?.data.current as DropPosition | undefined;
          if (ids && target) move(ids, target.tableId, target.seatNumber);
          else collaboration.cancel(false);
        }}
      >
        <section
          data-seating-studio
          data-reception-dirty={Boolean(generationDraft || hasUnsavedCanvasOptions)}
          data-reception-saving={saving || publishing || dragIds.length > 0}
          className="fixed inset-0 z-30 flex h-dvh flex-col overflow-auto bg-background lg:overflow-hidden [&>*]:shrink-0"
        >
          <header
            data-testid="seating-studio-header"
            className={
              focusMode
                ? "hidden"
                : "relative z-30 flex min-h-12 flex-wrap items-center gap-x-2.5 gap-y-1.5 border-b border-border/80 bg-card px-3 py-1.5 sm:px-5"
            }
          >
            <BrandLogo
              size="sm"
              className="hidden border-r border-border/80 pr-3 2xl:inline-flex"
            />
            <Button
              variant="ghost"
              size="sm"
              className="h-8 rounded-full px-2.5 text-xs text-muted-foreground hover:text-foreground"
              asChild
            >
              <Link
                href={
                  receptionId
                    ? `/weddings/${weddingId}/receptions/${receptionId}`
                    : `/weddings/${weddingId}/overview`
                }
                aria-label={receptionId ? tGuests("backToReception") : t("studio.exit")}
                onClick={(event) => {
                  if (!canLeaveReception(tGuests("discardChanges"))) event.preventDefault();
                }}
              >
                <ArrowLeft aria-hidden="true" className="size-3.5" />
                <span className="hidden sm:inline">
                  {receptionId ? tGuests("backToReception") : t("seating.back")}
                </span>
              </Link>
            </Button>
            <div className="flex min-w-0 items-center gap-2 border-l border-border/70 pl-2.5">
              <h1 className="truncate font-display text-base font-semibold leading-tight sm:text-lg">
                {t("seating.headerTitle")}
              </h1>
              {!headerAction && receptionName && (
                <span className="inline-flex items-center gap-1 rounded-full bg-primary/10 px-2 py-0.5 text-[11px] font-medium text-primary">
                  <UsersRound className="size-3" aria-hidden="true" />
                  {receptionName}
                </span>
              )}
            </div>
            {headerAction && (
              <fieldset
                disabled={saving || publishing || dragIds.length > 0}
                className="flex min-w-0 flex-wrap items-center gap-1.5"
              >
                {headerAction}
              </fieldset>
            )}

            {/* Center: Single Data Lens Switcher (Official / Baseline / Comparison) */}
            <div
              role="group"
              aria-label="Chế độ Sơ đồ dự kiến và Chính thức"
              className="flex items-center gap-1.5 lg:mx-auto"
            >
              {plan.baseline ? (
                <div className="flex rounded-full border border-border/80 bg-muted/60 p-0.5">
                  {(
                    [
                      ["official", "Chính thức"],
                      ["baseline", "Dự kiến"],
                      ["comparison", "So sánh"],
                    ] as const
                  ).map(([lens, label]) => (
                    <button
                      key={lens}
                      type="button"
                      aria-pressed={planLens === lens}
                      disabled={saving || dragIds.length > 0}
                      onClick={() => setPlanLens(lens)}
                      className={`inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-xs font-semibold transition-colors disabled:opacity-50 ${
                        planLens === lens
                          ? "bg-background text-primary shadow-xs"
                          : "text-muted-foreground hover:text-foreground"
                      }`}
                    >
                      {lens === "comparison" && (
                        <GitCompareArrows className="size-3" aria-hidden="true" />
                      )}
                      {label}
                    </button>
                  ))}
                </div>
              ) : (
                canCaptureBaseline &&
                !generationDraft &&
                hasMainTables(plan) && (
                  <button
                    type="button"
                    disabled={capturingBaseline || saving}
                    onClick={() => void handleCaptureBaseline(false)}
                    className="inline-flex h-8 items-center gap-1.5 rounded-full border border-primary/30 bg-primary/5 px-3 text-xs font-semibold text-primary transition-colors hover:bg-primary/10 disabled:opacity-50"
                  >
                    <Camera className="size-3.5" aria-hidden="true" />
                    <span>{capturingBaseline ? "Đang chốt..." : "Chốt mốc dự kiến"}</span>
                  </button>
                )
              )}
            </div>

            {/* Right: Focused Primary Actions + Publish + Overflow More Tools */}
            <div className="ml-auto flex flex-wrap items-center gap-1.5 lg:ml-0">
              {generationDraft && (
                <span className="rounded-full bg-primary/10 px-2 py-0.5 text-xs font-medium text-primary">
                  Bản nháp
                </span>
              )}
              {!isOnline && (
                <span
                  role="alert"
                  className="inline-flex items-center gap-1 rounded-full border border-amber-300 bg-amber-50 px-2.5 py-1 text-xs font-semibold text-amber-900"
                >
                  <WifiOff className="size-3.5" aria-hidden="true" />
                  {t("seating.offlineBadge")}
                </span>
              )}
              <SeatingQuickFind
                compact
                plan={plan}
                onLocateSeat={(targetTableId, seatNumber) =>
                  locateSearchedSeat(targetTableId, seatNumber)
                }
              />
              <SeatingInsights
                compact
                plan={plan}
                kind="attention"
                onLocate={locateInsightTable}
                editable={editable && !generationDraft}
                saving={saving}
                onReleaseDeclined={(guestIds) => {
                  if (guestIds.length > 0) move(guestIds, null, undefined, true);
                }}
                onOpenArrange={
                  hasMainTables(plan) &&
                  isWeddingWide("SEATING_EDIT") &&
                  isWeddingWide("SEATING_VIEW")
                    ? () => setArrangeOpenRequest((n) => n + 1)
                    : undefined
                }
              />
              {!hasMainTables(plan) &&
                !generationDraft &&
                editable &&
                isWeddingWide("SEATING_EDIT") &&
                isWeddingWide("SEATING_VIEW") && (
                  <GenerateSeatingDialog
                    plan={plan}
                    disabled={saving}
                    receptionId={receptionId}
                    onPreview={(value, config) => {
                      if (value.sourceVersion !== plan.version) return;
                      canvasDraft.current = undefined;
                      setGenerationDraft({
                        plan: generationDraftPlan(plan, value, config),
                        input: {
                          ...config,
                          positionPriority: value.positionPriority ?? config.positionPriority,
                          sourceFingerprint: value.sourceFingerprint,
                          algorithmVersion: value.algorithmVersion,
                        },
                      });
                      setSelection([]);
                      closeDetails();
                      setFailure(false);
                      setMessage("");
                    }}
                    saveError={failure ? message : undefined}
                  />
                )}
              {hasMainTables(plan) &&
                !generationDraft &&
                editable &&
                isWeddingWide("SEATING_EDIT") &&
                isWeddingWide("SEATING_VIEW") && (
                  <ArrangeSeatingDialog
                    plan={plan}
                    disabled={saving}
                    onApply={applyArrangement}
                    saveError={failure ? message : undefined}
                    receptionId={receptionId}
                    objects={roomObjects}
                    getCanvasLayout={() => canvasDraft.current}
                    openRequest={arrangeOpenRequest}
                  />
                )}
              {generationDraft && (
                <>
                  {planQuery.data?.version !== generationDraft.input.expectedVersion && (
                    <p role="alert" className="text-xs text-destructive">
                      {t("generation.stale")}
                    </p>
                  )}
                  <div className="flex gap-1.5">
                    <Button
                      size="sm"
                      variant="outline"
                      disabled={saving}
                      onClick={() => {
                        setObjects(null);
                        setGenerationDraft(null);
                        setSelection([]);
                        closeDetails();
                        setTableSlot(null);
                        setMessage("");
                        setFailure(false);
                        collaboration.cancel(false);
                        abortDrag();
                      }}
                    >
                      {t("generation.discardDraft")}
                    </Button>
                    <Button
                      size="sm"
                      disabled={
                        saving || planQuery.data?.version !== generationDraft.input.expectedVersion
                      }
                      onClick={() => void saveGenerationDraft()}
                    >
                      {saving ? t("generation.applying") : t("generation.saveDraft")}
                    </Button>
                  </div>
                </>
              )}

              {/* Publication Popover — promoted to primary Header */}
              <div ref={publicationPopoverRef} className="relative">
                <button
                  type="button"
                  data-testid="seating-publish-button"
                  aria-expanded={publicationMenuOpen}
                  onClick={() => {
                    setLegendOpen(false);
                    setMoreMenuOpen(false);
                    setPublicationMenuOpen((open) => !open);
                  }}
                  className="inline-flex h-8 items-center gap-1.5 rounded-full border border-border bg-background px-2.5 text-xs font-medium text-foreground transition-colors hover:bg-muted/60 focus-visible:outline-2 focus-visible:outline-primary"
                >
                  <span
                    aria-hidden="true"
                    className={`size-2 rounded-full ${
                      publicationError || publication.isError
                        ? "bg-red-500"
                        : publication.data?.published
                          ? "bg-emerald-500"
                          : "bg-stone-400"
                    }`}
                  />
                  <span>
                    {publication.isPending
                      ? t("studio.publicationButton")
                      : publication.data?.published
                        ? t("studio.publishedShort")
                        : t("studio.unpublishedShort")}
                  </span>
                  <ChevronDown className="size-3.5 text-muted-foreground" aria-hidden="true" />
                </button>
                {publicationMenuOpen && (
                  <div className="absolute right-0 top-full z-50 mt-1.5 w-72 space-y-2.5 rounded-xl border bg-card p-3 text-xs shadow-lg">
                    <div className="space-y-1">
                      {publication.isPending ? (
                        <p role="status" className="text-muted-foreground">
                          {tGuests("seatingPublicationLoading")}
                        </p>
                      ) : publication.isError ? (
                        <div className="flex items-center justify-between gap-2">
                          <p role="status" className="text-muted-foreground">
                            {tGuests("seatingPublicationError")}
                          </p>
                          <Button
                            type="button"
                            size="sm"
                            variant="outline"
                            onClick={() => void publication.refetch()}
                          >
                            {tGuests("retry")}
                          </Button>
                        </div>
                      ) : (
                        <p className="font-medium text-foreground">
                          {t(
                            publication.data.published
                              ? "seating.visibleToGuests"
                              : "seating.notPublished",
                          )}
                        </p>
                      )}
                    </div>
                    <div className="flex flex-wrap gap-2">
                      {editable && canPublishSeating && publication.data && (
                        <Button
                          size="sm"
                          variant={publication.data.published ? "outline" : "default"}
                          className="h-8 text-xs"
                          disabled={
                            publishing ||
                            !!generationDraft ||
                            (!publication.data.published &&
                              (weddingPlan.isPending || weddingPlan.isError || publicationLocked))
                          }
                          onClick={() => void togglePublication()}
                        >
                          {publishing
                            ? t("seating.updating")
                            : publication.data.published
                              ? t("seating.unpublish")
                              : t("seating.publish")}
                        </Button>
                      )}
                      {plan.tables.length > 0 && (
                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          className="h-8 text-xs"
                          onClick={() => {
                            setPublicationMenuOpen(false);
                            setPreviewCanvas(canvasDraft.current ?? plan.canvasLayout ?? null);
                            setGuestPreviewOpen(true);
                          }}
                        >
                          <Eye className="mr-1.5 size-3.5" aria-hidden="true" />
                          {tSeatingMap("hostPreviewButton")}
                        </Button>
                      )}
                    </div>
                    {editable &&
                      canPublishSeating &&
                      !publication.data?.published &&
                      publicationLocked && (
                        <p className="text-muted-foreground">
                          {t("seating.publicationPlanRequired")}{" "}
                          <Link
                            className="font-medium text-primary underline"
                            href={`/weddings/${encodeURIComponent(weddingId)}/plan`}
                          >
                            {t("seating.viewPlans")}
                          </Link>
                        </p>
                      )}
                    {editable &&
                      canPublishSeating &&
                      !publication.data?.published &&
                      weddingPlan.isError && (
                        <button
                          type="button"
                          className="text-primary underline"
                          onClick={() => void weddingPlan.refetch()}
                        >
                          {t("seating.retryPublicationPlan")}
                        </button>
                      )}
                    {editable && !canPublishSeating && (
                      <p className="text-muted-foreground">{t("seating.publishPermission")}</p>
                    )}
                    {can("SEATING_VIEW") && !can("SEATING_EDIT") && (
                      <p role="status" className="text-amber-900">
                        {t("seating.readOnly")}
                      </p>
                    )}
                    {publicationError && (
                      <p role="alert" className="text-red-800">
                        {publicationError}
                      </p>
                    )}
                  </div>
                )}
              </div>

              {/* Overflow Menu: Export, Priority, Table Stats & Secondary Tools */}
              <div ref={moreMenuRef} className="relative">
                <Button
                  type="button"
                  size="icon"
                  variant="outline"
                  data-testid="seating-more-tools-button"
                  aria-label="Công cụ khác"
                  title="Công cụ khác"
                  aria-expanded={moreMenuOpen}
                  onClick={() => {
                    setPublicationMenuOpen(false);
                    setLegendOpen(false);
                    setMoreMenuOpen((open) => !open);
                  }}
                  className="size-8 rounded-full"
                >
                  <MoreHorizontal className="size-4" aria-hidden="true" />
                </Button>
                <div
                  data-testid="seating-more-tools-menu"
                  className={
                    moreMenuOpen
                      ? "absolute right-0 top-full z-50 mt-1.5 w-60 space-y-1 rounded-xl border border-border bg-card p-1.5 text-xs shadow-lg"
                      : "hidden"
                  }
                >
                  {!generationDraft && (
                    <SeatingExportDialog
                      menuItem
                      onOpenModal={() => setMoreMenuOpen(false)}
                      plan={plan}
                      weddingId={weddingId}
                      receptionId={receptionId}
                      receptionName={receptionName}
                      getLayout={() => canvasDraft.current ?? null}
                      disabled={saving}
                    />
                  )}
                  <SeatingInsights
                    menuItem
                    onAction={() => setMoreMenuOpen(false)}
                    plan={plan}
                    kind="tools"
                    onLocate={locateInsightTable}
                  />
                  {secondaryTools && (
                    <div className="border-t border-border/70 pt-1.5">{secondaryTools}</div>
                  )}
                </div>
              </div>
            </div>
          </header>
          {status !== "connected" && (
            <p role="status" className="border-b bg-amber-50/70 px-4 py-1 text-xs text-amber-800">
              {t("seating.reconnecting")}
            </p>
          )}
          {collaboration.leases.some(
            (lease) => lease.connectionId !== collaboration.connectionId,
          ) && (
            <div aria-live="polite" className="flex flex-wrap gap-1.5 border-b bg-card px-3 py-1">
              {collaboration.leases
                .filter((lease) => lease.connectionId !== collaboration.connectionId)
                .map((lease) => (
                  <span
                    key={lease.connectionId}
                    className="inline-flex items-center gap-2 rounded-lg border bg-card px-2 py-0.5 text-xs"
                  >
                    <DraggingLabel presence={lease} />
                    <span>
                      {t("seating.people", { count: lease.guestIds.length })}
                      {lease.tableId
                        ? ` → ${plan.tables.find((table) => table.id === lease.tableId)?.name ?? t("seating.table")}`
                        : ""}
                    </span>
                  </span>
                ))}
            </div>
          )}
          {activeMessage && activeFailure && (
            <p
              role={activeFailure ? "alert" : "status"}
              className={`border-b px-4 py-1.5 text-xs ${activeFailure ? "border-red-300 bg-red-50 text-red-800" : "text-emerald-800"}`}
            >
              {activeMessage}
            </p>
          )}
          <div
            className={`flex min-h-[20rem] flex-1 flex-col overflow-hidden bg-card lg:grid lg:min-h-0 ${sidebarOpen && planLens === "official" ? "lg:grid-cols-[320px_minmax(0,1fr)] xl:grid-cols-[340px_minmax(0,1fr)]" : "lg:grid-cols-[minmax(0,1fr)]"}`}
          >
            {sidebarOpen && planLens === "official" && (
              <aside
                data-testid="seating-guest-sidebar"
                className="min-h-0 min-w-0 max-h-[30dvh] shrink-0 overflow-auto border-b bg-card lg:max-h-none lg:border-b-0 lg:border-r"
              >
                {editable && paletteOpen ? (
                  <SeatingObjectPalette
                    tableDisabled={saving || plan.tables.length >= 100}
                    onClose={() => setPaletteOpen(false)}
                    onObject={(kind) => addCanvasItem(kind)}
                    onTable={(shape) =>
                      addCanvasItem(
                        shape === "twoSided"
                          ? "tableTwoSided"
                          : shape === "fourSided"
                            ? "tableFourSided"
                            : "table",
                      )
                    }
                  />
                ) : (
                  <DropTarget
                    id="unassigned"
                    anchor="queue"
                    target={{ tableId: null }}
                    disabled={!editable || saving}
                    className="space-y-3 p-4"
                    label={t("seating.filterGroup")}
                  >
                    <SeatingQueue
                      key={activeQueueFilter ?? "default"}
                      plan={plan}
                      disabled={!editable || saving || (!generationDraft && status !== "connected")}
                      selection={selection}
                      allowedGroupIds={allowedGroupIds}
                      initialFilter={activeQueueFilter}
                      onSelect={(ids) => {
                        closeDetails();
                        setSelection(ids);
                      }}
                      onQuickAssign={
                        editable && !generationDraft
                          ? (ids, targetTableId, releaseGuestIds) =>
                              move(
                                ids,
                                targetTableId,
                                undefined,
                                Boolean(releaseGuestIds?.length),
                                releaseGuestIds,
                              )
                          : undefined
                      }
                      onTable={(id) => {
                        setSelection([]);
                        setTableId(id);
                        setSeat(null);
                        setGuestId(null);
                        document
                          .getElementById("seating-table-" + id)
                          ?.scrollIntoView({ behavior: "smooth", block: "center" });
                      }}
                    />
                    {selection.length > 0 && (
                      <div
                        className="space-y-2 rounded-lg border border-primary/30 bg-primary/5 p-3 text-xs"
                        role="status"
                      >
                        <p>{t("seating.selectionSummary", { count: selection.length })}</p>
                        <div className="flex flex-wrap gap-2">
                          <Button
                            size="sm"
                            variant="outline"
                            disabled={saving || !editable}
                            onClick={() => move(selection, null)}
                          >
                            {t("seating.unassign")}
                          </Button>
                          <Button size="sm" variant="ghost" onClick={() => setSelection([])}>
                            {t("seating.clearSelection")}
                          </Button>
                        </div>
                      </div>
                    )}
                    <p className="text-xs text-muted-foreground">{t("seating.unassignDrop")}</p>
                  </DropTarget>
                )}
              </aside>
            )}
            <section
              data-seating-pointer-anchor="board"
              className="flex min-h-0 min-w-0 flex-1 flex-col [&>*]:shrink-0"
              aria-label={generationDraft ? t("generation.draftTitle") : t("seating.savedPlan")}
            >
              {planLens === "official" && (
                <div
                  data-testid="seating-canvas-toolbar"
                  className="relative z-20 flex flex-wrap items-center justify-between gap-x-2 gap-y-1.5 border-b border-border/70 bg-muted/15 px-3 py-1.5 text-xs"
                >
                  <div className="flex flex-wrap items-center gap-1.5">
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon"
                      className="size-8 rounded-full bg-background ring-1 ring-border/70"
                      aria-label={t("studio.toggleSidebar")}
                      aria-expanded={sidebarOpen}
                      onClick={() => setSidebarOpen((open) => !open)}
                    >
                      <PanelLeft className="size-4" />
                    </Button>
                    {editable && (
                      <Button
                        type="button"
                        size="sm"
                        className="h-8 rounded-full bg-stone-950 px-3 text-xs text-white hover:bg-stone-800"
                        aria-expanded={paletteOpen && sidebarOpen}
                        onClick={() => {
                          setPaletteOpen(!(paletteOpen && sidebarOpen));
                          setSidebarOpen(true);
                        }}
                      >
                        <Plus className="size-3.5" />
                        {t("studio.addObjects")}
                      </Button>
                    )}
                    <div
                      role="group"
                      aria-label={t("studio.viewMode")}
                      className="flex rounded-full border border-border/70 bg-background p-0.5"
                    >
                      {(["floor", "list"] as const).map((mode) => (
                        <button
                          key={mode}
                          type="button"
                          aria-pressed={view === mode}
                          disabled={saving || dragIds.length > 0}
                          onClick={() => selectView(mode)}
                          className={`rounded-full px-2.5 py-0.5 text-xs font-semibold transition-colors disabled:opacity-50 ${view === mode ? "bg-muted text-foreground shadow-2xs" : "text-muted-foreground hover:text-foreground"}`}
                        >
                          {t(mode === "floor" ? "studio.floorPlan" : "studio.listView")}
                        </button>
                      ))}
                    </div>
                    {isWeddingWide("SEATING_VIEW") &&
                    isWeddingWide("RSVP_VIEW") &&
                    planQuery.data ? (
                      <SeatingReserveDialog
                        compact
                        weddingId={weddingId}
                        receptionId={receptionId}
                        receptionLabel={receptionName || t("seating.headerTitle")}
                        plan={planQuery.data}
                        checkedInCount={checkedInCount}
                        hasDraft={Boolean(generationDraft)}
                        canManageReserve={isWeddingWide("SEATING_EDIT")}
                        isReceiving={Boolean(
                          receptionQuery.data?.status === "ACTIVE" &&
                          receptionQuery.data.receptionStartedAt,
                        )}
                        onLocateReserve={(id) => locateInsightTable(id, false)}
                      />
                    ) : (
                      checkedInCount !== null && (
                        <span className="inline-flex h-8 items-center rounded-full bg-background px-2.5 text-xs font-semibold tabular-nums ring-1 ring-border/70">
                          {t("seating.checkedInCount", { count: checkedInCount })}
                        </span>
                      )
                    )}
                    {editable && tableSlot && (
                      <AddSeatingTableDialog
                        draft={!!generationDraft}
                        key={
                          tableSlot
                            ? `${tableSlot.side}:${tableSlot.row}:${tableSlot.column}`
                            : "toolbar"
                        }
                        plan={plan}
                        disabled={saving}
                        slot={tableSlot}
                        shape={tableShape}
                        onCloseSlot={() => setTableSlot(null)}
                        onChange={(input) =>
                          change(input, undefined, undefined, (next) => {
                            const created = next.tables.find(
                              (table) => !plan.tables.some((existing) => existing.id === table.id),
                            );
                            if (created)
                              setTableShapes((current) => ({
                                ...current,
                                [created.id]: tableShape,
                              }));
                            if (created && tableDrop)
                              setTablePositions((current) => ({
                                ...current,
                                [created.id]: tableDrop,
                              }));
                          })
                        }
                        quotaError={
                          !generationDraft && tableLimit != null && usedTables >= tableLimit
                            ? planLimitMessage(
                                {
                                  feature: "seatingTables",
                                  limit: tableLimit,
                                  used: usedTables,
                                  requested: 1,
                                },
                                language,
                              )
                            : undefined
                        }
                        error={failure ? message : undefined}
                      />
                    )}
                  </div>
                  <div className="ml-auto flex flex-wrap items-center gap-1.5">
                    {!generationDraft && liveProgress && (
                      <SeatingLiveBar
                        inline
                        liveMode={liveMode}
                        onToggleLiveMode={() => setLiveModeOverride(!liveMode)}
                        summary={liveProgress}
                        recentArrivals={recentArrivals}
                        onDismissTicker={() => setRecentArrivals([])}
                        onJumpArrivedUnseated={() => {
                          setPaletteOpen(false);
                          setSidebarOpen(true);
                          setQueueFilterOverride("arrived-unseated");
                        }}
                        operationalAlertCount={operationalAlerts?.totalAlerts ?? 0}
                        onOpenOperationalAlerts={() => setLiveAlertsOpen(true)}
                      />
                    )}
                    <div ref={legendPopoverRef} className="relative">
                      <button
                        type="button"
                        aria-expanded={legendOpen}
                        onClick={() => {
                          setPublicationMenuOpen(false);
                          setMoreMenuOpen(false);
                          setLegendOpen((open) => !open);
                        }}
                        className={`inline-flex h-8 items-center gap-1.5 rounded-full border px-2.5 text-xs font-medium transition-colors focus-visible:outline-2 focus-visible:outline-primary ${
                          legendOpen
                            ? "border-primary/40 bg-primary/10 text-primary"
                            : "border-border bg-background text-muted-foreground hover:bg-muted/60 hover:text-foreground"
                        }`}
                      >
                        <Info className="size-3.5" aria-hidden="true" />
                        <span>{t("studio.legendButton")}</span>
                      </button>
                      {legendOpen && (
                        <div className="absolute right-0 top-full z-40 mt-1.5 w-80 space-y-3 rounded-xl border bg-card p-3.5 text-xs shadow-lg sm:w-[26rem]">
                          <div className="flex items-center justify-between gap-2 border-b pb-2">
                            <span className="font-semibold text-foreground">
                              {t("studio.legendTitle")}
                            </span>
                            <button
                              type="button"
                              aria-label={t("seating.hideNotice")}
                              onClick={() => setLegendOpen(false)}
                              className="rounded-full p-0.5 text-muted-foreground hover:bg-muted hover:text-foreground"
                            >
                              <X className="size-3.5" aria-hidden="true" />
                            </button>
                          </div>
                          <SeatingLegend canvas />
                          <div className="border-t pt-2.5">
                            <ul
                              aria-label={t("layout.side")}
                              className="flex flex-wrap gap-x-4 gap-y-1.5 text-xs text-stone-600"
                            >
                              {(["GROOM", "BRIDE", null] as const).map((side) => (
                                <li key={side ?? "none"} className="flex items-center gap-1.5">
                                  <span
                                    aria-hidden="true"
                                    className={`size-3 rounded-full ${tableSideColors(side).surface}`}
                                  />
                                  {t(`layout.${tableSideColors(side).label}`)}
                                </li>
                              ))}
                              <li className="flex items-center gap-1.5 font-medium text-violet-900">
                                <span
                                  aria-hidden="true"
                                  className="size-3 rounded-full border border-dashed border-violet-500 bg-violet-200"
                                />
                                {t("layout.reserveTable")}
                              </li>
                            </ul>
                          </div>
                          {liveMode && (
                            <div className="space-y-1.5 border-t pt-2.5">
                              <p className="text-[11px] font-semibold text-muted-foreground">
                                {t("studio.liveLegendHeading")}
                              </p>
                              <div className="flex flex-wrap items-center gap-3 text-[11px] text-muted-foreground">
                                <span className="inline-flex items-center gap-1">
                                  <span
                                    aria-hidden="true"
                                    className="size-2.5 rounded-full bg-emerald-500"
                                  />
                                  {t("seating.live.legendReady")}
                                </span>
                                <span className="inline-flex items-center gap-1">
                                  <span
                                    aria-hidden="true"
                                    className="size-2.5 rounded-full bg-amber-400"
                                  />
                                  {t("seating.live.legendFilling")}
                                </span>
                                <span className="inline-flex items-center gap-1">
                                  <span
                                    aria-hidden="true"
                                    className="size-2.5 rounded-full bg-stone-300"
                                  />
                                  {t("seating.live.legendEmpty")}
                                </span>
                              </div>
                            </div>
                          )}
                        </div>
                      )}
                    </div>
                    <button
                      type="button"
                      aria-pressed={focusMode}
                      aria-label={
                        focusMode ? t("studio.exitFocusMode") : t("studio.enterFocusMode")
                      }
                      title={focusMode ? t("studio.exitFocusMode") : t("studio.enterFocusMode")}
                      onClick={() => setFocusMode((current) => !current)}
                      className={`inline-flex h-8 items-center gap-1.5 rounded-full border px-2.5 text-xs font-medium transition-colors focus-visible:outline-2 focus-visible:outline-primary ${
                        focusMode
                          ? "border-primary/40 bg-primary/10 text-primary hover:bg-primary/15"
                          : "border-border bg-background text-muted-foreground hover:bg-muted/60 hover:text-foreground"
                      }`}
                    >
                      {focusMode ? (
                        <>
                          <Minimize2 className="size-3.5" aria-hidden="true" />
                          <span>{t("studio.exitFocusMode")}</span>
                        </>
                      ) : (
                        <Maximize2 className="size-3.5" aria-hidden="true" />
                      )}
                    </button>
                  </div>
                </div>
              )}
              {!generationDraft && liveProgress && operationalAlerts && (
                <SeatingLiveAlertsModal
                  open={liveAlertsOpen}
                  onClose={() => setLiveAlertsOpen(false)}
                  alerts={operationalAlerts}
                  checkInHref={
                    receptionId
                      ? `/weddings/${encodeURIComponent(weddingId)}/receptions/${encodeURIComponent(receptionId)}/check-in`
                      : `/weddings/${encodeURIComponent(weddingId)}/check-in`
                  }
                  onLocateTable={(id) => locateInsightTable(id, false)}
                  onMergeTables={
                    editable && !generationDraft
                      ? (sourceId, targetId) => mergeTables(sourceId, targetId, true)
                      : undefined
                  }
                  merging={saving}
                />
              )}
              {swapSourceId && !generationDraft && (
                <div
                  role="status"
                  className="flex flex-wrap items-center gap-2 border-b border-sky-200 bg-sky-50 px-3 py-1.5 text-xs text-sky-950"
                >
                  <ArrowLeftRight className="size-4 shrink-0 text-sky-700" aria-hidden="true" />
                  <span className="font-medium">
                    {t("seating.swapBanner", {
                      name: placeName(swapSourceId),
                      table: swapSourceTable?.name ?? "",
                      seat: swapSourceAssignment?.seatNumber ?? "",
                    })}
                  </span>
                  {swapTargets.length > 0 && (
                    <select
                      aria-label={t("seating.swapQuickSelect")}
                      className="h-7 max-w-64 rounded-lg border border-sky-300 bg-white px-2 text-xs text-foreground"
                      defaultValue=""
                      disabled={saving}
                      onChange={(event) => {
                        if (event.target.value) swapPlaces(swapSourceId, event.target.value);
                      }}
                    >
                      <option value="">{t("seating.swapQuickSelectPlaceholder")}</option>
                      {swapTargets.map((item) => (
                        <option key={item.guestId} value={item.guestId}>
                          {item.tableName} · #{item.seatNumber} — {item.label}
                        </option>
                      ))}
                    </select>
                  )}
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    className="ml-auto h-7 bg-white px-2.5 text-xs"
                    onClick={() => setSwapSourceId(null)}
                  >
                    {t("layout.cancel")}
                  </Button>
                </div>
              )}
              <div className="relative flex min-h-0 flex-1 flex-col">
                {planLens !== "official" ? (
                  <SeatingComparisonView
                    mode={planLens}
                    officialPlan={plan}
                    baseline={baselineQuery.data}
                    comparison={comparisonQuery.data}
                    loading={
                      (planLens === "baseline" && baselineQuery.isLoading) ||
                      (planLens === "comparison" &&
                        (comparisonQuery.isLoading || baselineQuery.isLoading))
                    }
                    capturing={capturingBaseline}
                    canCapture={canCaptureBaseline}
                    onCaptureBaseline={(overwrite) =>
                      void handleCaptureBaseline(Boolean(overwrite))
                    }
                    onExportComparisonExcel={() => void handleExportComparisonExcel()}
                    onBackToOfficial={() => setPlanLens("official")}
                  />
                ) : (
                  <>
                    {!generationDraft && recentArrivals.length > 0 && (
                      <div className="pointer-events-none absolute inset-x-0 top-2.5 z-20 flex justify-center px-3">
                        <SeatingArrivalTicker
                          recentArrivals={recentArrivals}
                          onDismiss={() => setRecentArrivals([])}
                        />
                      </div>
                    )}
                    {view === "list" && (
                      <div
                        className="min-h-0 flex-1 overflow-y-auto bg-stone-100/80 p-4 sm:p-6"
                        aria-label={t("studio.listView")}
                      >
                        {!plan.tables.length && (
                          <p className="py-12 text-center text-sm text-muted-foreground">
                            {t("studio.noTables")}
                          </p>
                        )}
                        <div className="grid items-start gap-6 sm:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-4">
                          {plan.tables.map((table) => {
                            const members = assignmentsByTable.get(table.id) ?? [];
                            const tableArrivals = arrivalsByTable.get(table.id) ?? [];
                            const totalOccupied = members.length + tableArrivals.length;
                            const colors = tableSideColors(
                              table.side,
                              Boolean(table.isReserve),
                              Boolean(table.reserveOpenedAt),
                            );
                            const tableLive = liveProgress?.byTable.get(table.id);
                            const isSearchedTable = highlightedSeat?.tableId === table.id;
                            const liveCardRing = isSearchedTable
                              ? "ring-2 ring-sky-500 shadow-md"
                              : liveMode && tableLive && tableLive.assigned > 0
                                ? tableLive.status === "ready"
                                  ? "ring-2 ring-emerald-500/70"
                                  : tableLive.status === "filling"
                                    ? "ring-1 ring-amber-400/80"
                                    : ""
                                : "";
                            return (
                              <DropTarget
                                key={table.id}
                                id={`table:${table.id}`}
                                anchor={`table:${table.id}`}
                                target={{ tableId: table.id }}
                                disabled={!editable || saving}
                                highlighted={dragTarget?.tableId === table.id}
                                invalid={
                                  dragTarget?.tableId === table.id && dragFeedback?.valid === false
                                }
                                label={t("seating.dropZone", { table: table.name })}
                                className={`rounded-2xl border p-5 ${colors.card} ${!table.isReserve && !totalOccupied ? "border-dashed" : ""} ${liveCardRing}`}
                              >
                                <div
                                  id={`seating-table-${table.id}`}
                                  className="mb-3 flex scroll-mt-6 items-center gap-2"
                                >
                                  <h3 className="min-w-0 flex-1 truncate text-lg font-semibold">
                                    {table.name}
                                  </h3>
                                  {table.isReserve ? (
                                    <span className="inline-flex items-center gap-1 rounded-full bg-violet-700 px-2 py-0.5 text-[10px] font-semibold text-white">
                                      {t("layout.reserveBadge")}
                                      <span className="opacity-80">
                                        ·{" "}
                                        {t(
                                          table.reserveOpenedAt
                                            ? "layout.reserveOpen"
                                            : "layout.reserveClosed",
                                        )}
                                      </span>
                                    </span>
                                  ) : (
                                    <span className="text-xs text-stone-600">
                                      {t(`layout.${colors.label}`)}
                                    </span>
                                  )}
                                  <span className="text-xs text-muted-foreground">
                                    {totalOccupied}/{table.capacity}
                                  </span>
                                  <button
                                    type="button"
                                    className="rounded-md p-1 text-stone-600 hover:bg-stone-100"
                                    aria-label={t("studio.editTable", { name: table.name })}
                                    onClick={() => {
                                      setTableId(table.id);
                                      setSeat(null);
                                      setGuestId(null);
                                    }}
                                  >
                                    <Pencil className="size-4" />
                                  </button>
                                </div>
                                {liveMode && tableLive && tableLive.assigned > 0 && (
                                  <div className="mb-3 space-y-1.5">
                                    <div className="flex items-center justify-between gap-2 text-xs">
                                      <span className="font-medium text-muted-foreground tabular-nums">
                                        {t("seating.live.tableArrivedCount", {
                                          arrived: tableLive.arrived,
                                          assigned: tableLive.assigned,
                                        })}
                                      </span>
                                      {tableLive.status === "ready" && (
                                        <span className="rounded-full bg-emerald-100 px-2 py-0.5 text-[10px] font-semibold text-emerald-800">
                                          {t("seating.live.tableReadyBadge")}
                                        </span>
                                      )}
                                    </div>
                                    <div className="h-1.5 w-full overflow-hidden rounded-full bg-muted">
                                      <div
                                        className={`h-full rounded-full transition-all ${tableLive.status === "ready" ? "bg-emerald-500" : "bg-amber-400"}`}
                                        style={{ width: `${tableLive.rate}%` }}
                                      />
                                    </div>
                                  </div>
                                )}
                                <ol className="space-y-1">
                                  {Array.from({ length: table.capacity }, (_, index) => {
                                    const number = index + 1;
                                    const assignment = members.find((a) => a.seatNumber === number);
                                    const arrivalSeat = tableArrivals.find(
                                      (a) => a.seatNumber === number,
                                    );
                                    const id = assignment?.guestId;
                                    const isHighlighted =
                                      highlightedSeat?.tableId === table.id &&
                                      highlightedSeat.seatNumber === number;
                                    return (
                                      <li key={number}>
                                        <DropTarget
                                          id={`seat:${table.id}:${number}`}
                                          target={{ tableId: table.id, seatNumber: number }}
                                          disabled={!editable || saving}
                                          highlighted={
                                            dragTarget?.tableId === table.id &&
                                            dragFeedback?.valid === true &&
                                            dragFeedback.seats.includes(number)
                                          }
                                          invalid={
                                            dragTarget?.tableId === table.id &&
                                            dragTarget.seatNumber === number &&
                                            dragFeedback?.valid === false
                                          }
                                          className="rounded-md"
                                        >
                                          <DragSource
                                            id={`chair:${table.id}:${number}`}
                                            ids={id ? [id] : []}
                                            disabled={
                                              !id ||
                                              !editable ||
                                              saving ||
                                              (!generationDraft && status !== "connected")
                                            }
                                            label={t("seating.seatLabel", {
                                              table: table.name,
                                              seat: number,
                                              guest: arrivalSeat
                                                ? arrivalSeat.guestName
                                                : id
                                                  ? placeName(id)
                                                  : t("seating.emptySeat"),
                                            })}
                                            className={`flex min-h-10 w-full items-center gap-3 rounded-md px-2 py-2 text-left text-sm hover:bg-stone-100 focus-visible:outline-2 focus-visible:outline-primary ${
                                              isHighlighted
                                                ? "bg-sky-100 ring-2 ring-sky-500 animate-pulse"
                                                : id && swapSourceId === id
                                                  ? "bg-sky-50 ring-2 ring-sky-600"
                                                  : ""
                                            }`}
                                            onClick={() => {
                                              if (swapSourceId && editable && id) {
                                                swapPlaces(swapSourceId, id);
                                                return;
                                              }
                                              if (selection.length && editable) {
                                                move(selection, table.id, number);
                                                return;
                                              }
                                              setTableId(table.id);
                                              setSeat(number);
                                              setGuestId(id ?? null);
                                            }}
                                          >
                                            <span className="w-5 shrink-0 text-stone-700">
                                              {number}.
                                            </span>
                                            <span
                                              className={`min-w-0 flex-1 truncate ${arrivalSeat || id ? "text-stone-950" : "text-stone-400"}`}
                                            >
                                              {arrivalSeat
                                                ? arrivalSeat.guestName
                                                : id
                                                  ? placeName(id)
                                                  : t("studio.addGuest")}
                                            </span>
                                            {arrivalSeat && (
                                              <span className="shrink-0 rounded-full bg-violet-100 px-1.5 py-0.5 text-[10px] font-medium text-violet-800">
                                                {t("seating.legend.walkIn")}
                                              </span>
                                            )}
                                            {(arrivalSeat ||
                                              (id && placesById.get(id)?.isCheckedIn)) && (
                                              <SeatingArrivalMark />
                                            )}
                                          </DragSource>
                                        </DropTarget>
                                      </li>
                                    );
                                  })}
                                </ol>
                              </DropTarget>
                            );
                          })}
                        </div>
                      </div>
                    )}
                    <div className={view === "floor" ? "flex min-h-0 flex-1 flex-col" : "hidden"}>
                      <SeatingCanvas
                        key={generationDraft ? "draft" : "saved"}
                        plan={plan}
                        objects={roomObjects}
                        tablePositions={tablePositions}
                        tableShapes={tableShapes}
                        onPaletteDrop={editable && !saving ? addCanvasItem : undefined}
                        onCaptureLayout={(layout: CanvasLayout) => {
                          canvasDraft.current = layout;
                        }}
                        onEditTable={(table) => {
                          setTableId(table.id);
                          setGuestId(null);
                          setSeat(null);
                        }}
                        onDeleteTable={(table) => {
                          setFailure(false);
                          setPendingDelete({ id: table.id, name: table.name });
                        }}
                        onDuplicateTable={(table, point) => {
                          const shape =
                            tableShapes[table.id] ??
                            plan.canvasLayout?.tables[table.id]?.shape ??
                            "round";
                          void change(
                            {
                              action: "CREATE_TABLE",
                              name: t("layout.defaultTableName", {
                                number: nextSeatingTableNumber(plan.tables),
                              }),
                              capacity: table.capacity,
                              groupId: table.groupId ?? "OTHER",
                              ...(table.side ? { side: table.side } : {}),
                            },
                            undefined,
                            undefined,
                            (next) => {
                              const created = next.tables.find(
                                (item) => !plan.tables.some((existing) => existing.id === item.id),
                              );
                              if (!created) return;
                              setTableShapes((current) => ({ ...current, [created.id]: shape }));
                              setTablePositions((current) => ({
                                ...current,
                                [created.id]: { x: point.x + 32, y: point.y + 32 },
                              }));
                            },
                          );
                        }}
                        onSaveLayout={
                          generationDraft
                            ? undefined
                            : async (layout: CanvasLayout, version: number) => {
                                const saved = await change(
                                  { action: "UPDATE_CANVAS_LAYOUT", canvasLayout: layout },
                                  undefined,
                                  version,
                                );
                                if (saved) {
                                  setObjects(null);
                                  setTablePositions({});
                                  setTableShapes({});
                                }
                                return saved;
                              }
                        }
                        onRemoveObject={(id) =>
                          setObjects(roomObjects.filter((object) => object.id !== id))
                        }
                        hasUnsavedLayout={
                          objects !== null ||
                          Object.keys(tablePositions).length > 0 ||
                          Object.keys(tableShapes).length > 0
                        }
                        focusMode={focusMode}
                        onToggleFocusMode={() => setFocusMode((current) => !current)}
                        editable={
                          editable && isWeddingWide("SEATING_EDIT") && isWeddingWide("SEATING_VIEW")
                        }
                        saving={saving}
                        renderTable={(table) => {
                          if (view !== "floor") return null;
                          const shape =
                            tableShapes[table.id] ??
                            plan.canvasLayout?.tables[table.id]?.shape ??
                            "round";
                          const members = assignmentsByTable.get(table.id) ?? [];
                          const tableArrivals = arrivalsByTable.get(table.id) ?? [];
                          const totalOccupied = members.length + tableArrivals.length;
                          const colors = tableSideColors(
                            table.side,
                            Boolean(table.isReserve),
                            Boolean(table.reserveOpenedAt),
                          );
                          const remote = collaboration.leases.filter(
                            (lease) =>
                              lease.connectionId !== collaboration.connectionId &&
                              lease.tableId === table.id,
                          );
                          const ghostSeats = remote.flatMap((lease) => {
                            const feedback = seatingDropFeedback(plan, lease.guestIds, {
                              tableId: table.id,
                              ...(lease.seatNumber ? { seatNumber: lease.seatNumber } : {}),
                            });
                            return feedback?.valid ? feedback.seats : [];
                          });
                          const moving = dragIds.length ? dragIds : selection;
                          const occupied =
                            members.filter((a) => !moving.includes(a.guestId)).length +
                            tableArrivals.length;
                          const shortage = Math.max(0, moving.length - (table.capacity - occupied));
                          const tableLive = liveProgress?.byTable.get(table.id);
                          const isSearchedTable = highlightedSeat?.tableId === table.id;
                          const liveTableRing = isSearchedTable
                            ? "ring-4 ring-sky-500 shadow-lg"
                            : tableId === table.id
                              ? "ring-2 ring-primary"
                              : liveMode && tableLive && tableLive.assigned > 0
                                ? tableLive.status === "ready"
                                  ? "ring-2 ring-emerald-500 shadow-sm"
                                  : tableLive.status === "filling"
                                    ? "ring-2 ring-amber-400"
                                    : ""
                                : "";
                          return (
                            <DropTarget
                              key={table.id}
                              anchor={`table:${table.id}`}
                              id={`table:${table.id}`}
                              target={{ tableId: table.id }}
                              disabled={!editable || saving}
                              className={`relative h-full w-full max-w-full rounded-xl p-2 transition-colors border ${table.isReserve ? "border-dashed border-violet-300/90 bg-violet-50/30 hover:border-violet-400 hover:bg-violet-50/60" : "border-transparent hover:border-stone-200 hover:bg-white/60"} ${totalOccupied === table.capacity ? "opacity-60" : ""} ${moving.length ? (shortage ? "border-red-300" : "border-primary/60") : ""}`}
                              highlighted={dragTarget?.tableId === table.id || remote.length > 0}
                              invalid={
                                dragTarget?.tableId === table.id
                                  ? dragFeedback?.valid === false
                                  : shortage > 0
                              }
                              hint={
                                moving.length
                                  ? dragTarget?.tableId === table.id && dragFeedback
                                    ? t(dragFeedback.messageKey, dragFeedback.messageValues)
                                    : shortage
                                      ? t("seating.shortageCount", { count: shortage })
                                      : t("seating.enoughSpace", { count: moving.length })
                                  : undefined
                              }
                              label={t("seating.dropZone", { table: table.name })}
                            >
                              {remote.length > 0 && (
                                <p className="mb-1 truncate text-center text-xs text-muted-foreground">
                                  {t("seating.remoteSelecting", {
                                    names: remote.map((lease) => lease.displayName).join(", "),
                                  })}
                                </p>
                              )}
                              <div
                                id={`seating-table-${table.id}`}
                                className="relative aspect-square scroll-mt-6"
                              >
                                <button
                                  className={`absolute flex flex-col items-center justify-center text-center text-sm ${colors.surface} ${table.isReserve ? "" : "text-stone-950"} ${shape === "round" ? "left-[21%] top-[21%] size-[58%] rounded-full" : "left-[14%] top-[25%] h-[50%] w-[72%] rounded-xl"} ${liveTableRing}`}
                                  aria-pressed={tableId === table.id && seat === null}
                                  aria-label={t("seating.viewTableGuests", { table: table.name })}
                                  aria-haspopup="dialog"
                                  onClick={(event) => {
                                    if (selection.length && editable) {
                                      move(selection, table.id);
                                      return;
                                    }
                                    if (
                                      event.detail !== 0 &&
                                      !(
                                        event.nativeEvent instanceof PointerEvent &&
                                        event.nativeEvent.pointerType === "touch"
                                      )
                                    )
                                      return;
                                    setTableId(table.id);
                                    setGuestId(null);
                                    setSeat(null);
                                  }}
                                  onDoubleClick={() => {
                                    if (selection.length) return;
                                    setTableId(table.id);
                                    setGuestId(null);
                                    setSeat(null);
                                  }}
                                >
                                  {table.isReserve && (
                                    <span className="mb-0.5 rounded-full bg-violet-700 px-1.5 py-0.5 text-[9px] font-bold uppercase tracking-wider text-white leading-none">
                                      {t("layout.reserveBadge")}
                                    </span>
                                  )}
                                  <strong>{table.name}</strong>
                                  {table.isReserve ? (
                                    <span
                                      className={`mt-0.5 rounded-full px-1.5 py-0.5 text-[9px] font-semibold leading-none ${
                                        table.reserveOpenedAt
                                          ? "bg-emerald-600/15 text-emerald-900"
                                          : "bg-violet-200/90 text-violet-900"
                                      }`}
                                    >
                                      {t(
                                        table.reserveOpenedAt
                                          ? "layout.reserveOpen"
                                          : "layout.reserveClosed",
                                      )}
                                    </span>
                                  ) : (
                                    <span className="text-[10px] text-stone-700">
                                      {t(`layout.${colors.label}`)}
                                    </span>
                                  )}
                                  {!table.isReserve && table.groupId && (
                                    <span className="block max-w-24 truncate text-[10px] text-muted-foreground">
                                      {groupNames.get(table.groupId) ?? t("seating.groupScope")}
                                    </span>
                                  )}
                                  <span className="text-xs">
                                    {t("seating.placesCount", {
                                      count: totalOccupied,
                                      capacity: table.capacity,
                                    })}
                                  </span>
                                  {liveMode && tableLive && tableLive.assigned > 0 && (
                                    <span
                                      className={`mt-0.5 inline-flex items-center gap-1 rounded-full px-1.5 py-0.5 text-[9px] font-semibold leading-none ${
                                        tableLive.status === "ready"
                                          ? "bg-emerald-600 text-white"
                                          : tableLive.status === "filling"
                                            ? "bg-amber-100 text-amber-900"
                                            : "bg-stone-200/80 text-stone-700"
                                      }`}
                                    >
                                      {tableLive.status === "ready"
                                        ? `${t("seating.live.tableReadyBadge")} · ${tableLive.arrived}/${tableLive.assigned}`
                                        : t("seating.live.tableArrivedCount", {
                                            arrived: tableLive.arrived,
                                            assigned: tableLive.assigned,
                                          })}
                                    </span>
                                  )}
                                </button>
                                {Array.from({ length: table.capacity }, (_, i) => {
                                  const n = i + 1;
                                  const seatPoint = tableSeatPoint(shape, i, table.capacity);
                                  const a = members.find((x) => x.seatNumber === n),
                                    p = a ? placesById.get(a.guestId) : undefined,
                                    arrivalSeat = tableArrivals.find((x) => x.seatNumber === n);
                                  return (
                                    <DropTarget
                                      key={n}
                                      id={`seat:${table.id}:${n}`}
                                      target={{ tableId: table.id, seatNumber: n }}
                                      disabled={!editable || saving}
                                      invalid={
                                        moving.length > 0 &&
                                        (shortage > 0 ||
                                          Boolean(arrivalSeat) ||
                                          (!!a && !moving.includes(a.guestId)))
                                      }
                                      className={`absolute h-10 w-9 rounded-lg ${ghostSeats.includes(n) ? "border-2 border-dashed border-primary bg-primary/10" : ""} ${dragTarget?.tableId === table.id && dragFeedback?.valid && dragFeedback.seats.includes(n) ? "bg-primary/20 ring-2 ring-primary" : ""}`}
                                      label={
                                        dragTarget?.tableId === table.id &&
                                        dragFeedback?.valid &&
                                        dragFeedback.seats.includes(n)
                                          ? t("seating.seatDestination", {
                                              table: table.name,
                                              seat: n,
                                            })
                                          : undefined
                                      }
                                      style={{
                                        left: `calc(${seatPoint.x}% - 18px)`,
                                        top: `calc(${seatPoint.y}% - 20px)`,
                                      }}
                                    >
                                      <DragSource
                                        id={`chair:${table.id}:${n}`}
                                        ids={p ? [p.id] : []}
                                        disabled={
                                          !p ||
                                          !editable ||
                                          saving ||
                                          (!generationDraft && status !== "connected")
                                        }
                                        label={t("seating.seatLabel", {
                                          table: table.name,
                                          seat: n,
                                          guest: arrivalSeat
                                            ? arrivalSeat.guestName
                                            : p
                                              ? placeName(p.id)
                                              : t("seating.emptySeat"),
                                        })}
                                        onClick={() => {
                                          if (swapSourceId && editable && p) {
                                            swapPlaces(swapSourceId, p.id);
                                            return;
                                          }
                                          if (selection.length && editable) {
                                            move(selection, table.id, n);
                                            return;
                                          }
                                          setTableId(table.id);
                                          setSeat(n);
                                          setGuestId(p?.id ?? null);
                                        }}
                                        className={`relative size-full rounded focus-visible:outline-2 focus-visible:outline-primary ${
                                          highlightedSeat?.tableId === table.id &&
                                          highlightedSeat.seatNumber === n
                                            ? "ring-4 ring-sky-500 animate-pulse"
                                            : p && swapSourceId === p.id
                                              ? "ring-2 ring-sky-600"
                                              : p && attentionGuestIds.has(p.id)
                                                ? "ring-2 ring-amber-500"
                                                : ""
                                        }`}
                                      >
                                        <SeatingSeatBadge
                                          name={
                                            arrivalSeat
                                              ? arrivalSeat.guestName
                                              : p
                                                ? placeName(p.id)
                                                : undefined
                                          }
                                          status={
                                            arrivalSeat ? "WALK_IN" : p?.person?.attendanceStatus
                                          }
                                          checkedIn={Boolean(arrivalSeat || p?.isCheckedIn)}
                                        />
                                      </DragSource>
                                    </DropTarget>
                                  );
                                })}
                              </div>
                            </DropTarget>
                          );
                        }}
                      />
                    </div>
                  </>
                )}
              </div>
            </section>
            <dialog
              ref={detailsRef}
              onKeyDown={trapDialogFocus}
              onClose={(event) => {
                if (event.target === event.currentTarget) closeDetails();
              }}
              onClick={(event) => {
                if (event.target !== event.currentTarget) return;
                const rect = event.currentTarget.getBoundingClientRect();
                if (
                  event.clientX < rect.left ||
                  event.clientX > rect.right ||
                  event.clientY < rect.top ||
                  event.clientY > rect.bottom
                )
                  closeDetails();
              }}
              aria-labelledby="seating-details-title"
              className="seating-details-dialog fixed inset-x-0 bottom-0 top-auto m-0 h-[85dvh] max-h-[85dvh] w-full max-w-none overflow-hidden rounded-t-2xl border border-foreground/10 bg-white p-0 text-foreground shadow-2xl backdrop:bg-black/40 open:flex open:flex-col sm:inset-y-0 sm:left-auto sm:right-0 sm:h-dvh sm:max-h-none sm:max-w-lg sm:rounded-none"
            >
              {inspectedTable && seat === null && !inspectedPlace ? (
                <SeatingTableDrawer
                  draft={!!generationDraft}
                  key={inspectedTable.id + ":" + plan.version}
                  table={inspectedTable}
                  canLayout={isWeddingWide("SEATING_EDIT") && isWeddingWide("SEATING_VIEW")}
                  saveError={failure ? message : undefined}
                  plan={plan}
                  editable={editable}
                  saving={saving}
                  onClose={closeDetails}
                  onView={(id, number) => {
                    setGuestId(id);
                    setSeat(number);
                  }}
                  onMove={(id) => {
                    setSwapSourceId(null);
                    setSelection([id]);
                    closeDetails();
                  }}
                  onSwap={
                    editable && !generationDraft
                      ? (id) => {
                          setSelection([]);
                          setSwapSourceId(id);
                          closeDetails();
                        }
                      : undefined
                  }
                  onMergeInto={
                    editable && !generationDraft
                      ? (targetId) => void mergeTables(inspectedTable.id, targetId, false)
                      : undefined
                  }
                  canOpenReserve={
                    editable &&
                    !generationDraft &&
                    Boolean(
                      receptionQuery.data?.status === "ACTIVE" &&
                      receptionQuery.data.receptionStartedAt,
                    ) &&
                    isWeddingWide("SEATING_EDIT") &&
                    isWeddingWide("SEATING_VIEW")
                  }
                  onOpenReserve={
                    editable && !generationDraft
                      ? () => {
                          void change({
                            action: "OPEN_RESERVE_TABLE",
                            tableId: inspectedTable.id,
                          });
                        }
                      : undefined
                  }
                  onUnassign={(id) => move([id], null)}
                  onAssign={(number) => {
                    if (selection.length) move(selection, inspectedTable.id, number);
                    else {
                      closeDetails();
                      setFailure(false);
                      setMessage(
                        t("seating.waitingSeatHelp", { seat: number, table: inspectedTable.name }),
                      );
                    }
                  }}
                  onSave={(name, capacity, side) => {
                    const positions = canvasDraft.current?.tables;
                    if (positions)
                      setTablePositions(
                        Object.fromEntries(
                          Object.entries(positions).map(([id, { x, y }]) => [id, { x, y }]),
                        ),
                      );
                    void change({
                      action: "UPDATE_TABLE",
                      tableId: inspectedTable.id,
                      name,
                      capacity,
                      ...(side !== undefined ? { side } : {}),
                    });
                  }}
                  onDelete={() =>
                    void change({ action: "DELETE_TABLE", tableId: inspectedTable.id })
                  }
                />
              ) : (
                <div className="min-h-0 flex-1 space-y-4 overflow-y-auto p-5">
                  <div className="flex items-center justify-between gap-4">
                    <h2
                      id="seating-details-title"
                      data-drawer-heading
                      tabIndex={-1}
                      className="text-lg font-semibold outline-none"
                    >
                      {seat !== null || inspectedPlace
                        ? t("seating.placeDetails")
                        : t("seating.tableDetails")}
                    </h2>
                    <Button
                      variant="ghost"
                      size="icon"
                      className="size-11 outline-none hover:bg-foreground/5 focus-visible:ring-1 focus-visible:ring-offset-0"
                      aria-label={t("seating.closeDetails")}
                      onClick={closeDetails}
                    >
                      <X aria-hidden="true" />
                    </Button>
                  </div>
                  {!inspectedTable && !inspectedPlace && (
                    <p className="text-sm text-muted-foreground">{t("seating.interactionHelp")}</p>
                  )}
                  {inspectedTable && (
                    <>
                      <h3 className="text-lg">
                        {inspectedTable.name}
                        {seat ? ` · ${t("seating.seat", { number: seat })}` : ""}
                      </h3>
                      {seat && !inspectedPlace && (
                        <p className="text-sm">{t("seating.emptySeatStatus")}</p>
                      )}
                      {editable && seat && !inspectedPlace && selection.length > 0 && (
                        <Button
                          variant="outline"
                          disabled={saving || !selection.length}
                          onClick={() => move(selection, inspectedTable.id, seat)}
                        >
                          {t("seating.moveSelection")}
                        </Button>
                      )}
                    </>
                  )}
                  {inspectedPlace && inspectedGuest && (
                    <div className="space-y-2 text-sm">
                      <p className="font-medium">{placeName(inspectedPlace.id)}</p>
                      <p>
                        {t(
                          `seating.status.${inspectedPlace.person?.attendanceStatus ?? "PENDING"}`,
                          { defaultValue: t("seating.unknownSide") },
                        )}
                      </p>
                      <p>
                        {t("seating.invitation", {
                          guest: recipient(inspectedGuest),
                        })}
                      </p>
                      <p>
                        {t(`planning.sideValues.${inspectedGuest.side}`, {
                          defaultValue: sideLabels[inspectedGuest.side],
                        })}{" "}
                        · {inspectedGuest.group?.name ?? t("seating.unassignedGroup")}
                      </p>
                      <p>
                        {t("seating.contact", {
                          phone: inspectedGuest.phone ?? t("seating.noPhone"),
                        })}
                      </p>
                      <p>{inspectedGuest.note}</p>
                      {editable && (
                        <div className="flex flex-wrap gap-2">
                          <Button
                            size="sm"
                            variant="outline"
                            disabled={saving}
                            onClick={() => {
                              setSwapSourceId(null);
                              setSelection([inspectedPlace.id]);
                              closeDetails();
                            }}
                          >
                            {t("seating.selectToMove")}
                          </Button>
                          {!generationDraft && assignedPlaces.has(inspectedPlace.id) && (
                            <Button
                              size="sm"
                              variant="outline"
                              disabled={saving}
                              onClick={() => {
                                setSelection([]);
                                setSwapSourceId(inspectedPlace.id);
                                closeDetails();
                              }}
                            >
                              <ArrowLeftRight className="size-3.5" aria-hidden="true" />
                              {t("seating.swapWithAnother")}
                            </Button>
                          )}
                        </div>
                      )}
                    </div>
                  )}
                </div>
              )}
            </dialog>
          </div>
        </section>
        {activeMessage && !activeFailure && (
          <div
            role="status"
            className="fixed bottom-5 left-1/2 z-40 flex max-w-[calc(100vw-2rem)] -translate-x-1/2 items-center gap-3 rounded-xl border bg-card px-4 py-3 text-sm shadow-lg"
          >
            <span>{activeMessage}</span>
            {undoAction && editable && !saving && !generationDraft && (
              <Button
                type="button"
                size="sm"
                variant="outline"
                className="h-7 gap-1 px-2.5 text-xs"
                onClick={() => {
                  const actionToRun = undoAction;
                  setUndoAction(null);
                  void change(actionToRun);
                }}
              >
                <Undo2 className="size-3.5" aria-hidden="true" />
                {t("seating.undo")}
              </Button>
            )}
            {!saving && (
              <button
                aria-label={t("seating.hideNotice")}
                onClick={() => {
                  setMessage("");
                  setUndoAction(null);
                }}
                className="rounded p-1 focus-visible:outline-2 focus-visible:outline-primary"
              >
                <X className="size-4" aria-hidden="true" />
              </button>
            )}
          </div>
        )}
        <DragOverlay
          modifiers={[offsetDragPreview]}
          style={{ pointerEvents: "none", width: "max-content", maxWidth: "75vw" }}
          adjustScale={false}
        >
          {dragIds.length > 0 && (
            <SeatingDragPreview plan={plan} ids={dragIds} feedback={dragFeedback} />
          )}
        </DragOverlay>
      </DndContext>
      <GuestSeatingMapViewer
        open={guestPreviewOpen}
        onClose={() => setGuestPreviewOpen(false)}
        receptions={hostPreviewReceptions}
        headerExtra={
          <div className="flex flex-col gap-2 rounded-xl border border-amber-200 bg-amber-50/70 px-3 py-2 text-xs text-amber-950 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex flex-wrap items-center gap-2">
              <label htmlFor="host-seating-preview-guest" className="font-semibold text-amber-950">
                {tSeatingMap("hostPreviewGuestLabel")}
              </label>
              <select
                id="host-seating-preview-guest"
                value={selectedPreviewGuest?.id ?? ""}
                onChange={(event) => setPreviewReceptionInvitationId(event.target.value)}
                disabled={sortedPreviewGuests.length === 0}
                className="h-8 max-w-xs rounded-lg border border-amber-300 bg-white px-2.5 text-xs font-medium text-foreground"
              >
                {sortedPreviewGuests.map((guest) => (
                  <option key={guest.id} value={guest.id}>
                    {recipient(guest)}
                  </option>
                ))}
              </select>
            </div>
            <p className="text-[11px] leading-snug text-amber-900/90">
              {tSeatingMap("hostPreviewNotice")}
            </p>
          </div>
        }
      />
      <Modal
        open={confirmOverwriteBaseline}
        onClose={() => setConfirmOverwriteBaseline(false)}
        title="Xác nhận chụp lại mốc Sơ đồ dự kiến"
      >
        <div className="space-y-4 text-sm">
          <p className="text-muted-foreground">
            Buổi tiệc đã có khách check-in. Nếu chụp lại mốc <strong>Sơ đồ dự kiến</strong> lúc này,
            bản đối chiếu sẽ lấy bố cục hiện tại làm mốc ban đầu mới và không còn giữ bản dự kiến
            trước đó.
          </p>
          <div className="flex justify-end gap-2">
            <Button
              type="button"
              variant="outline"
              onClick={() => setConfirmOverwriteBaseline(false)}
            >
              Hủy
            </Button>
            <Button
              type="button"
              disabled={capturingBaseline}
              onClick={() => void handleCaptureBaseline(true)}
            >
              {capturingBaseline ? "Đang chụp lại..." : "Xác nhận ghi đè mốc"}
            </Button>
          </div>
        </div>
      </Modal>
    </SeatingDragPresenceContext.Provider>
  );
}
