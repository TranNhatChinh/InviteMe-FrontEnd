"use client";

import { planErrorMessage } from "@/shared/lib/plan-error";
import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
  type ReactNode,
} from "react";
import {
  AlertTriangle,
  ArrowLeft,
  CalendarClock,
  CalendarDays,
  CheckCircle2,
  Circle,
  Gift,
  Church,
  Heart,
  Image as ImageIcon,
  Layers,
  LayoutTemplate,
  Mail,
  MapPin,
  MessageSquareText,
  Megaphone,
  Minus,
  Moon,
  Paintbrush,
  QrCode,
  Redo2,
  Shapes,
  Square,
  Type,
  Undo2,
  UserRound,
  Users,
} from "lucide-react";
import Link from "next/link";
import { useTranslation } from "react-i18next";
import { useStudioUnsaved } from "@/shared/hooks/use-studio-unsaved";
import {
  createCalendar,
  createItemId,
  findFreeSpot,
  panelWithBleed,
  arrangements,
  type Arrangement,
} from "@/shared/print-card/default-layout";
import {
  captionHeight,
  cardImages,
  guestLabel,
  isGuestItem,
  updateSide,
  type PrintCard,
  type PrintFacts,
  type PrintField,
  type PrintGift,
  type PrintGuest,
  type PrintItem,
  type PrintSide,
} from "@/shared/print-card/document";
import {
  BLEED_MM,
  DEFAULT_QR_MM,
  SAFE_MM,
  cardFormats,
  cardTypes,
  findFormat,
  type CardFormat,
  type CardSideName,
  type CardType,
} from "@/shared/print-card/geometry";
import {
  loadPrintFonts,
  loadPrintImages,
  overflowingItems,
  type PrintImages,
} from "@/shared/print-card/render";
import { validateCard } from "@/shared/print-card/validate";
import { Button } from "@/shared/ui/button";
import { isWhiteArtwork, paperArtwork } from "@/shared/print-card/artwork";
import type { FamilyTexts } from "@/shared/print-card/family";
import styles from "../editor/studio.module.css";
import { CardStage } from "./card-stage";
import { ItemInspector } from "./item-inspector";
import { useCardHistory } from "./use-card-history";

type StudioImage = { src: string; name: string };
export type PrintStudioGuest = PrintGuest & { id: string };
export type PrintStudioProps = {
  initialCard: PrintCard;
  /** False when the card was just generated and has never been saved. */
  saved: boolean;
  /** The couple came from the template catalogue, so the templates are what they look for first. */
  startOnTemplates?: boolean;
  status: { finalized: boolean; outdated: boolean; unfinalized: boolean };
  facts: PrintFacts;
  guests: PrintStudioGuest[];
  gifts: PrintGift[];
  giftNotice?: string | undefined;
  checkInSvg: string;
  onlinePublished: boolean;
  title: string;
  backHref: string;
  exportHref: string;
  modeTabs: ReactNode;
  copySources: { id: string; name: string }[];
  onCopy: (receptionId: string) => Promise<void>;
  onFormat: (cardType: CardType, size: string) => void;
  onSave: (card: PrintCard) => Promise<void>;
  onFinalize: (card: PrintCard) => Promise<void>;
  onUploadImage: (file: File) => Promise<StudioImage>;
  loadImages: () => Promise<StudioImage[]>;
  /** Words and pictures of the online invitation, ready to be placed on paper. */
  onlineTexts: { text: string; color?: string | undefined }[];
  onlineImages: string[];
  family: FamilyTexts;
  /** Cards made for paper, then the one that matches the online invitation. */
  paperTemplates: PaperTemplate[];
  onlineTemplate?: PaperTemplate | undefined;
  /** Set when an administrator edits a template of the catalogue instead of a couple's card. */
  catalogue?:
    | { name: string; onName: (name: string) => void; layouts: string[]; statusText: string }
    | undefined;
};
type PaperTemplate = {
  id: string;
  name: string;
  thumbnail: ReactNode;
  /** `current` is the open card: what the couple already typed on it is kept. */
  create: (format: CardFormat, arrangement: Arrangement, current: PrintCard) => PrintCard;
};

type SectionId =
  "format" | "text" | "image" | "shapes" | "background" | "utilities" | "templates" | "layers";
const cm = (size: string) =>
  size
    .split("x")
    .map((mm) => Number(mm) / 10)
    .join(" × ");
const selectClass = "h-9 rounded-md border bg-background px-2 text-sm";
const SAMPLE = "sample";
const LONGEST = "longest";

export function PrintStudio(props: PrintStudioProps) {
  const { t, i18n } = useTranslation("printCard");
  const { facts, gifts, guests, catalogue } = props;
  const { card, change, undo, redo, canUndo, canRedo } = useCardHistory(props.initialCard);
  const format = findFormat(card.cardType, card.size) as CardFormat;
  const [savedJson, setSavedJson] = useState(props.saved ? JSON.stringify(props.initialCard) : "");
  const [side, setSide] = useState<CardSideName>("shared");
  const [arrangement, setArrangement] = useState<Arrangement>("PARTY");
  const [templateId, setTemplateId] = useState<string | null>(null);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [previewId, setPreviewId] = useState(SAMPLE);
  const [showGuides, setShowGuides] = useState(true);
  const [zoom, setZoom] = useState(1);
  const [stageSize, setStageSize] = useState({ width: 800, height: 600 });
  const [images, setImages] = useState<PrintImages>(new Map());
  const [failedImages, setFailedImages] = useState<string[]>([]);
  const [fontsReady, setFontsReady] = useState(false);
  const [overflowing, setOverflowing] = useState<ReadonlySet<string>>(new Set());
  const [busy, setBusy] = useState<"save" | "finalize" | "copy" | null>(null);
  const [message, setMessage] = useState<{ tone: "ok" | "error"; text: string } | null>(null);
  const [section, setSection] = useState<SectionId>(
    (props.saved && !props.startOnTemplates) || catalogue ? "utilities" : "templates",
  );
  const [library, setLibrary] = useState<StudioImage[] | null>(null);
  const stage = useRef<HTMLDivElement>(null);

  const dirty = JSON.stringify(card) !== savedJson;
  // A generated card that nobody touched can be left without a warning.
  const [savedName, setSavedName] = useState(catalogue?.name);
  const renamed = catalogue !== undefined && catalogue.name.trim() !== savedName;
  const unsaved = (dirty && (props.saved || canUndo)) || renamed;
  useStudioUnsaved(unsaved);

  const longest = useMemo(
    () =>
      guests.reduce<PrintStudioGuest | null>(
        (a, b) => (a && a.name.length >= b.name.length ? a : b),
        null,
      ),
    [guests],
  );
  const guest = useMemo<PrintGuest>(() => {
    if (previewId === LONGEST && longest) return longest;
    return (
      guests.find((value) => value.id === previewId) ?? {
        name: guestLabel("Bác", "Nguyễn Văn An"),
        wording: t("sampleWording"),
      }
    );
  }, [guests, longest, previewId, t]);

  useEffect(() => {
    const element = stage.current;
    if (!element) return;
    const observer = new ResizeObserver(() =>
      setStageSize({
        width: element.clientWidth,
        // On small screens the page scrolls, so only the width limits the card.
        height: window.matchMedia("(min-width: 1024px)").matches
          ? element.clientHeight
          : Number.POSITIVE_INFINITY,
      }),
    );
    observer.observe(element);
    return () => observer.disconnect();
  }, []);

  const sources = useMemo(
    () => [
      ...cardImages(card),
      ...gifts.map((gift) => gift.imageUrl).filter((src): src is string => Boolean(src)),
    ],
    [card, gifts],
  );
  const sourceKey = [...new Set(sources)].sort().join("\n");
  useEffect(() => {
    let current = true;
    void loadPrintImages(sourceKey.split("\n").filter(Boolean)).then((result) => {
      if (!current) return;
      setImages(result.images);
      setFailedImages(result.failed);
    });
    return () => {
      current = false;
    };
  }, [sourceKey]);

  const { loadImages } = props;
  const needsLibrary = library === null && (section === "image" || section === "background");
  useEffect(() => {
    if (!needsLibrary) return;
    let current = true;
    loadImages().then(
      (value) => current && setLibrary(value),
      () => current && setLibrary([]),
    );
    return () => {
      current = false;
    };
    // The parent passes a new function on every render; the list is loaded once.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [needsLibrary]);

  const fontKey = JSON.stringify(
    [...card.sides.shared.items, ...card.sides.personal.items].map((i) => [
      i.font,
      i.bold,
      i.italic,
    ]),
  );
  useEffect(() => {
    let current = true;
    void loadPrintFonts(card).finally(() => {
      if (current) setFontsReady(true);
    });
    return () => {
      current = false;
    };
    // Only the set of fonts matters here, not every move of a block.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [fontKey]);

  // Every guest's text is measured, so a name that does not fit is found before printing.
  useEffect(() => {
    if (!fontsReady) return;
    const timer = setTimeout(
      () => setOverflowing(overflowingItems(card, facts, [guest, ...guests])),
      250,
    );
    return () => clearTimeout(timer);
  }, [card, facts, fontsReady, guest, guests]);

  const issues = useMemo(
    () =>
      validateCard(card, {
        overflowing,
        imageSizes: new Map(
          [...images].map(([src, image]) => [
            src,
            { width: image.naturalWidth, height: image.naturalHeight },
          ]),
        ),
      }).filter((issue) => !catalogue || issue.code !== "PLACEHOLDER_TEXT"),
    [card, catalogue, images, overflowing],
  );
  const blocking = issues.filter((issue) => issue.blocking).length;
  const issueIds = useMemo(
    () => new Set(issues.map((issue) => issue.itemId).filter((id): id is string => Boolean(id))),
    [issues],
  );
  const selected = card.sides[side].items.find((item) => item.id === selectedId) ?? null;

  const updateItem = useCallback(
    (id: string, patch: Partial<PrintItem>) =>
      change((current) =>
        updateSide(current, side, (value) => ({
          ...value,
          items: value.items.map((item) => (item.id === id ? { ...item, ...patch } : item)),
        })),
      ),
    [change, side],
  );
  const remove = useCallback(
    (id: string) => {
      change((current) =>
        updateSide(current, side, (value) => ({
          ...value,
          items: value.items.filter((item) => item.id !== id),
        })),
      );
      setSelectedId(null);
    },
    [change, side, setSelectedId],
  );

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      const element = event.target;
      if (
        element instanceof HTMLElement &&
        element.closest("input, textarea, select, dialog, [contenteditable]")
      )
        return;
      const key = event.key.toLowerCase();
      if ((event.ctrlKey || event.metaKey) && key === "z") {
        event.preventDefault();
        if (event.shiftKey) redo();
        else undo();
      } else if ((event.ctrlKey || event.metaKey) && key === "y") {
        event.preventDefault();
        redo();
      } else if (selected && (key === "delete" || key === "backspace")) {
        event.preventDefault();
        remove(selected.id);
      } else if (selected && key.startsWith("arrow")) {
        event.preventDefault();
        const step = event.shiftKey ? 5 : 0.5;
        updateItem(selected.id, {
          x: selected.x + (key === "arrowleft" ? -step : key === "arrowright" ? step : 0),
          y: selected.y + (key === "arrowup" ? -step : key === "arrowdown" ? step : 0),
        });
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [redo, remove, selected, undo, updateItem]);

  function add(value: Partial<PrintItem> & Pick<PrintItem, "type">) {
    const panel = format.panels[side].at(-1);
    if (!panel) return;
    const width = value.width ?? panel.width - 2 * SAFE_MM - 10;
    const height = value.height ?? 12;
    const item: PrintItem = {
      ...findFreeSpot(format, side, card.sides[side].items, { width, height }),
      rotation: 0,
      ...value,
      width,
      height,
      id: createItemId(),
    };
    change((current) =>
      updateSide(current, side, (current) => ({ ...current, items: [...current.items, item] })),
    );
    setSelectedId(item.id);
  }
  const addText = (value: Partial<PrintItem> & Pick<PrintItem, "type">) =>
    add({
      font: "EB Garamond",
      fontSize: 14,
      align: "center",
      // Matches the words already on this side.
      color: card.sides[side].items.find((item) => item.color)?.color ?? "#3b2a2a",
      ...value,
    });
  const addField = (field: PrintField) => addText({ type: "field", field });
  const addQr = (type: "checkInQr" | "giftQr", role?: "BRIDE" | "GROOM") =>
    add({
      type,
      width: DEFAULT_QR_MM,
      height: DEFAULT_QR_MM + captionHeight(type),
      ...(role ? { role } : {}),
    });
  function addCalendar() {
    const current = card.sides[side].items;
    const width = 70;
    // Title plus a weekday row and up to six weeks.
    const spot = findFreeSpot(format, side, current, { width, height: 50 });
    const words = current.find(
      // Small numbers are unreadable in the script face.
      (item) => item.color && item.font && item.font !== "Great Vibes",
    );
    const items = createCalendar(
      facts,
      { ...spot, width },
      { color: words?.color ?? "#3b2a2a", font: words?.font ?? "EB Garamond" },
    );
    change((current) =>
      updateSide(current, side, (value) => ({ ...value, items: [...value.items, ...items] })),
    );
  }
  function addFamilies() {
    const size = { width: 106, height: 24 };
    const spot = findFreeSpot(format, side, card.sides[side].items, size);
    const color = card.sides[side].items.find((item) => item.color)?.color ?? "#3b2a2a";
    const items = [props.family.groom, props.family.bride].map((text, index): PrintItem => ({
      id: createItemId(),
      type: "text",
      text,
      x: spot.x + index * 54,
      y: spot.y,
      width: 52,
      height: Math.max(size.height, text.split("\n").length * 5),
      rotation: 0,
      font: "EB Garamond",
      fontSize: 10,
      lineHeight: 1.35,
      align: "center",
      color,
    }));
    change((current) =>
      updateSide(current, side, (value) => ({ ...value, items: [...value.items, ...items] })),
    );
  }
  const has = (type: PrintItem["type"]) =>
    card.sides.personal.items.some((item) => item.type === type);
  const usedRoles = new Set(
    card.sides.personal.items.filter((item) => item.type === "giftQr").map((item) => item.role),
  );
  const nextGift = gifts.find((gift) => !usedRoles.has(gift.role));

  async function run(
    action: "save" | "finalize" | "copy",
    work: () => Promise<void>,
    done: string,
  ) {
    setBusy(action);
    setMessage(null);
    try {
      await work();
      setMessage({ tone: "ok", text: done });
    } catch (error) {
      setMessage({
        tone: "error",
        text: error instanceof Error ? error.message : t("errors.generic"),
      });
    } finally {
      setBusy(null);
    }
  }
  const save = () =>
    run(
      "save",
      async () => {
        await props.onSave(card);
        setSavedJson(JSON.stringify(card));
        setSavedName(catalogue?.name.trim());
      },
      t("savedMessage"),
    );
  const finalize = () =>
    run(
      "finalize",
      async () => {
        await props.onFinalize(card);
        setSavedJson(JSON.stringify(card));
        setSavedName(catalogue?.name.trim());
      },
      t(catalogue ? "catalogue.publishedMessage" : "finalizedMessage"),
    );

  const background = card.sides[side].background;
  const setBackground = (patch: Partial<PrintSide["background"]>) =>
    change((current) =>
      updateSide(current, side, (value) => ({
        ...value,
        background: { ...value.background, ...patch },
      })),
    );
  function applyImage(src: string) {
    if (section === "background") setBackground({ src, opacity: background.opacity ?? 1 });
    else if (selected?.type === "image") updateItem(selected.id, { src });
    else add({ type: "image", src, fit: "cover", width: 60, height: 60 });
  }
  function switchFormat(cardType: CardType, size: string) {
    if (!unsaved || window.confirm(t("confirmLeave"))) props.onFormat(cardType, size);
  }
  function fillPanel() {
    if (selected?.type !== "image") return;
    const centre = selected.x + selected.width / 2;
    const panel =
      format.panels[side].find((value) => centre >= value.x && centre <= value.x + value.width) ??
      format.panels[side][0];
    if (panel)
      updateItem(selected.id, { ...panelWithBleed(format, panel), rotation: 0, fit: "cover" });
  }

  const fit = Math.min(
    (stageSize.width - 32) / (format.width + 2 * BLEED_MM),
    (stageSize.height - 90) / (format.height + 2 * BLEED_MM),
  );
  const scale = Math.max(0.5, fit * zoom);
  const finalizeBlocked =
    blocking > 0 ||
    failedImages.length > 0 ||
    !props.onlinePublished ||
    !facts.startsAt ||
    !facts.venueName ||
    catalogue?.name.trim() === "";

  const sections: { id: SectionId; icon: typeof Type }[] = [
    { id: "format", icon: Mail },
    { id: "text", icon: Type },
    { id: "image", icon: ImageIcon },
    { id: "shapes", icon: Shapes },
    { id: "background", icon: Paintbrush },
    { id: "utilities", icon: CalendarDays },
    ...(catalogue ? [] : [{ id: "templates" as const, icon: LayoutTemplate }]),
    { id: "layers", icon: Layers },
  ];
  // Codes stay inside, so nobody can scan them on a closed card.
  const codesBlocked = side === "shared";
  const online = props.onlineTemplate;
  function applyTemplate(id: string, next: Arrangement) {
    const template = [...props.paperTemplates, ...(online ? [online] : [])].find(
      (value) => value.id === id,
    );
    if (!template || (unsaved && !window.confirm(t("confirmTemplate")))) return false;
    change((current) => template.create(format, next, current));
    setSelectedId(null);
    setTemplateId(template.id);
    return true;
  }
  const utilities: { key: string; icon: typeof Type; disabled?: boolean; onClick: () => void }[] = [
    { key: "couple", icon: Heart, onClick: () => addField("couple") },
    { key: "families", icon: Users, onClick: addFamilies },
    {
      key: "announcement",
      icon: Megaphone,
      onClick: () =>
        addText({
          type: "text",
          text: "TRÂN TRỌNG BÁO TIN\nLỄ THÀNH HÔN CỦA CON CHÚNG TÔI",
          height: 14,
          fontSize: 11,
        }),
    },
    {
      key: "ceremony",
      icon: Church,
      onClick: () =>
        addText({ type: "text", text: props.family.ceremony, height: 14, fontSize: 11 }),
    },
    { key: "lunarDate", icon: Moon, onClick: () => addField("lunarDate") },
    { key: "calendar", icon: CalendarDays, disabled: !facts.startsAt, onClick: addCalendar },
    { key: "dateTime", icon: CalendarClock, onClick: () => addField("dateTime") },
    { key: "venueName", icon: MapPin, onClick: () => addField("venueName") },
    { key: "venueAddress", icon: MapPin, onClick: () => addField("venueAddress") },
    {
      key: "guestName",
      icon: UserRound,
      onClick: () => addText({ type: "guestName", fontSize: 20, bold: true }),
    },
    {
      key: "wording",
      icon: MessageSquareText,
      onClick: () => addText({ type: "wording", height: 30, fontSize: 11 }),
    },
    {
      key: "checkInQr",
      icon: QrCode,
      disabled: codesBlocked || has("checkInQr"),
      onClick: () => addQr("checkInQr"),
    },
    {
      key: "giftQr",
      icon: Gift,
      disabled: codesBlocked || !nextGift,
      onClick: () => nextGift && addQr("giftQr", nextGift.role),
    },
  ];
  const imageGrid = (sources: string[]) => (
    <div className={styles.uploadGrid}>
      {sources.map((src) => (
        <button key={src} type="button" onClick={() => applyImage(src)}>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src={src}
            alt={t("library.use")}
            style={{
              objectFit: paperArtwork.includes(src) ? "contain" : undefined,
              background: isWhiteArtwork(src) ? "#b98a94" : undefined,
            }}
          />
        </button>
      ))}
    </div>
  );
  const upload = (
    <label className={styles.uploadBox}>
      <ImageIcon size={36} aria-hidden="true" />
      <strong>{t("library.upload")}</strong>
      <small>{t("library.description")}</small>
      <input
        type="file"
        aria-label={t("library.upload")}
        accept="image/png,image/jpeg,image/webp"
        onChange={(event) => {
          const file = event.target.files?.[0];
          event.target.value = "";
          if (!file) return;
          props
            .onUploadImage(file)
            .then((image) => {
              setLibrary((current) => [image, ...(current ?? [])]);
              applyImage(image.src);
            })
            .catch((error: unknown) =>
              setMessage({
                tone: "error",
                text:
                  planErrorMessage(error, i18n.language.startsWith("vi") ? "vi" : "en") ??
                  t("errors.upload"),
              }),
            );
        }}
      />
    </label>
  );
  const uploads = [...new Set((library ?? []).map((image) => image.src))];

  return (
    <main
      id="main-content"
      data-invitation-studio
      className={styles.studio}
      style={{ "--photo-dock-height": "0px" } as CSSProperties}
    >
      <header className={`${styles.header} ${styles.studioToolbar}`}>
        <div className={styles.studioIdentity}>
          <Link href={props.backHref} className={styles.backButton}>
            <ArrowLeft size={15} aria-hidden="true" />
            <span>{t("back")}</span>
          </Link>
          <span className={styles.identityDivider} aria-hidden="true" />
          <div className={styles.identityTitleGroup}>
            <h1 className={styles.identityTitle}>
              {t(catalogue ? "catalogue.studioTitle" : "title")}
            </h1>
            <p className={styles.identitySubtitle}>{props.title}</p>
          </div>
          {props.modeTabs}
          {catalogue && (
            <input
              className="h-9 w-52 rounded-md border bg-white px-3 text-sm"
              aria-label={t("catalogue.name")}
              aria-invalid={!catalogue.name.trim()}
              maxLength={150}
              value={catalogue.name}
              onChange={(event) => catalogue.onName(event.target.value)}
            />
          )}
        </div>
        <div className="flex min-w-0 flex-wrap items-center gap-2 text-xs" role="status">
          {message && (
            <span className={message.tone === "ok" ? "text-emerald-800" : "text-red-800"}>
              {message.text}
            </span>
          )}
          {catalogue ? (
            !message && <span className="text-muted-foreground">{catalogue.statusText}</span>
          ) : props.status.outdated ? (
            <span className="text-amber-800">{t("outdated")}</span>
          ) : (
            props.status.finalized &&
            (dirty || props.status.unfinalized) && (
              <span className="text-amber-800">{t("unfinalized")}</span>
            )
          )}
        </div>
        <div className={styles.buttons}>
          <button
            type="button"
            className={styles.historyButton}
            onClick={undo}
            disabled={!canUndo}
            aria-label={t("undo")}
          >
            <Undo2 size={16} aria-hidden="true" />
          </button>
          <button
            type="button"
            className={styles.historyButton}
            onClick={redo}
            disabled={!canRedo}
            aria-label={t("redo")}
          >
            <Redo2 size={16} aria-hidden="true" />
          </button>
          <button
            type="button"
            disabled={busy !== null || (!dirty && !renamed) || catalogue?.name.trim() === ""}
            onClick={() => void save()}
          >
            {busy === "save" ? t("saving") : t("save")}
          </button>
          <button
            type="button"
            className={styles.saveButton}
            disabled={busy !== null || finalizeBlocked}
            onClick={() => void finalize()}
          >
            {catalogue
              ? t(busy === "finalize" ? "catalogue.publishing" : "catalogue.publish")
              : t(busy === "finalize" ? "finalizing" : "finalize")}
          </button>
          {!catalogue && props.status.finalized && !props.status.outdated && (
            <Link href={props.exportHref} className={styles.backButton}>
              {t("goExport")}
            </Link>
          )}
        </div>
      </header>

      <div className={styles.layout}>
        <aside className={styles.library} aria-label={t("blocks.title")}>
          <nav className={styles.rail} aria-label={t("blocks.title")}>
            {sections.map(({ id, icon: Icon }) => (
              <button
                key={id}
                type="button"
                aria-pressed={section === id}
                onClick={() => setSection(id)}
              >
                <Icon size={22} aria-hidden="true" />
                <span>{id === "format" ? t("type") : t(`templateStudio:categories.${id}`)}</span>
              </button>
            ))}
          </nav>
          <div className={styles.libraryContent}>
            <h2>{section === "format" ? t("type") : t(`templateStudio:categories.${section}`)}</h2>
            {section === "format" && (
              <>
                <p>{t(catalogue ? "catalogue.formatHelp" : "formatHelp")}</p>
                {cardTypes.map((type) => (
                  <fieldset key={type} className="mb-4">
                    <legend className="mb-2 text-sm font-medium">{t(`types.${type}`)}</legend>
                    <div className="grid gap-2">
                      {cardFormats
                        .filter((value) => value.cardType === type)
                        .map((value) => (
                          <button
                            key={value.size}
                            type="button"
                            className={styles.layer}
                            style={{ margin: 0 }}
                            aria-pressed={value === format}
                            onClick={() => value !== format && switchFormat(type, value.size)}
                          >
                            {cm(value.size)} cm
                            {catalogue &&
                              !catalogue.layouts.includes(`${value.cardType}:${value.size}`) &&
                              `, ${t("catalogue.noLayout")}`}
                          </button>
                        ))}
                    </div>
                  </fieldset>
                ))}
                {props.copySources.length > 0 && (
                  <>
                    <h2>{t("copyFrom")}</h2>
                    {props.copySources.map((value) => (
                      <button
                        key={value.id}
                        type="button"
                        className={styles.layer}
                        disabled={busy !== null}
                        onClick={() => {
                          if (!unsaved || window.confirm(t("confirmReplace")))
                            void run("copy", () => props.onCopy(value.id), t("copiedMessage"));
                        }}
                      >
                        {value.name}
                      </button>
                    ))}
                  </>
                )}
              </>
            )}
            {section === "text" && (
              <>
                <button
                  type="button"
                  className={styles.addCard}
                  onClick={() => addText({ type: "text", text: t("blocks.newText") })}
                >
                  <Type size={30} aria-hidden="true" />
                  {t("blocks.text")}
                </button>
                {props.onlineTexts.length > 0 && (
                  <>
                    <h2 className="mt-5">{t("fromOnline")}</h2>
                    <p>{t("fromOnlineText")}</p>
                    {props.onlineTexts.map((value) => (
                      <button
                        key={value.text}
                        type="button"
                        className={styles.layer}
                        style={{ whiteSpace: "pre-line" }}
                        onClick={() =>
                          addText({
                            type: "text",
                            text: value.text,
                            height: Math.min(60, 8 * Math.ceil(value.text.length / 32) + 4),
                            ...(value.color ? { color: value.color } : {}),
                          })
                        }
                      >
                        {value.text}
                      </button>
                    ))}
                  </>
                )}
              </>
            )}
            {section === "image" && (
              <>
                {upload}
                <p className="mt-3">
                  {selected?.type === "image" ? t("library.replaces") : t("library.adds")}
                </p>
                {props.onlineImages.length > 0 && (
                  <>
                    <h2>{t("fromOnline")}</h2>
                    {imageGrid(props.onlineImages)}
                  </>
                )}
                <h2 className="mt-4">{t("library.artwork")}</h2>
                {imageGrid(paperArtwork)}
                <h2 className="mt-4">{t("library.uploads")}</h2>
                {library === null ? <p>{t("library.loading")}</p> : imageGrid(uploads)}
              </>
            )}
            {section === "shapes" && (
              <div className={styles.utilityGrid}>
                <button
                  type="button"
                  onClick={() =>
                    add({
                      type: "shape",
                      shape: "line",
                      width: 40,
                      height: 1,
                      stroke: "#3b2a2a",
                      strokeWidth: 0.3,
                    })
                  }
                >
                  <Minus size={32} aria-hidden="true" />
                  <span>{t("blocks.line")}</span>
                </button>
                {(["rect", "ellipse"] as const).map((shape) => (
                  <button
                    key={shape}
                    type="button"
                    onClick={() =>
                      add({
                        type: "shape",
                        shape,
                        width: 60,
                        height: 40,
                        fill: "transparent",
                        stroke: "#3b2a2a",
                        strokeWidth: 0.4,
                      })
                    }
                  >
                    {shape === "rect" ? (
                      <Square size={32} aria-hidden="true" />
                    ) : (
                      <Circle size={32} aria-hidden="true" />
                    )}
                    <span>{t(shape === "rect" ? "blocks.frame" : "blocks.ellipse")}</span>
                  </button>
                ))}
              </div>
            )}
            {section === "background" && (
              <>
                <p>{t("background.help")}</p>
                <label className="mb-4 grid gap-1 text-xs">
                  {t("background.color")}
                  <input
                    type="color"
                    className="h-10 w-full rounded-md border bg-white p-1"
                    value={background.color}
                    onChange={(event) => setBackground({ color: event.target.value })}
                  />
                </label>
                {background.src && (
                  <>
                    <label className="mb-3 grid gap-1 text-xs">
                      {t("item.opacity")}
                      <input
                        type="range"
                        min={0.05}
                        max={1}
                        step={0.05}
                        value={background.opacity ?? 1}
                        onChange={(event) => setBackground({ opacity: event.target.valueAsNumber })}
                      />
                    </label>
                    <button
                      type="button"
                      className="mb-4 w-full"
                      onClick={() => setBackground({ src: undefined, opacity: undefined })}
                    >
                      {t("background.remove")}
                    </button>
                  </>
                )}
                <h2>{t("background.image")}</h2>
                {upload}
                <div className="mt-3">
                  {imageGrid([...new Set([...props.onlineImages, ...uploads])])}
                </div>
              </>
            )}
            {section === "utilities" && (
              <>
                <p>{codesBlocked ? t("blocks.guestHint") : t("blocks.autoHelp")}</p>
                <div className={styles.utilityGrid}>
                  {utilities.map(({ key, icon: Icon, disabled, onClick }) => (
                    <button key={key} type="button" disabled={disabled} onClick={onClick}>
                      <Icon size={32} aria-hidden="true" />
                      <span>{t(`blocks.${key}`)}</span>
                    </button>
                  ))}
                </div>
                {props.giftNotice && <p className="mt-4">{props.giftNotice}</p>}
              </>
            )}
            {section === "templates" && (
              <>
                <h2>{t("paperTemplates.title")}</h2>
                <p>{t("paperTemplates.help")}</p>
                {props.paperTemplates.length === 0 && <p>{t("paperTemplates.empty")}</p>}
                {props.paperTemplates.map((template) => (
                  <TemplateChoice
                    key={template.id}
                    template={template}
                    used={template.id === templateId}
                    onUse={() => applyTemplate(template.id, arrangement)}
                  />
                ))}
                {online && (
                  <>
                    <h2 className="mt-6">{t("onlineTemplate.title")}</h2>
                    <p>{t("onlineTemplate.help")}</p>
                    <TemplateChoice
                      template={online}
                      used={online.id === templateId}
                      onUse={() => applyTemplate(online.id, arrangement)}
                    />
                    <fieldset>
                      <legend className="mb-2 font-semibold">{t("arrangement.title")}</legend>
                      {arrangements.map((value) => (
                        <button
                          key={value}
                          type="button"
                          className={styles.layer}
                          aria-pressed={templateId === online.id && arrangement === value}
                          onClick={() => {
                            if (!applyTemplate(online.id, value)) return;
                            setArrangement(value);
                            // The difference is on the inside.
                            setSide("personal");
                          }}
                        >
                          <strong className="block">{t(`arrangement.${value}.title`)}</strong>
                          <span>{t(`arrangement.${value}.hint`)}</span>
                        </button>
                      ))}
                    </fieldset>
                  </>
                )}
              </>
            )}
            {section === "layers" && (
              <>
                <p>{t("layersHelp")}</p>
                {[...card.sides[side].items].reverse().map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    className={styles.layer}
                    aria-pressed={item.id === selectedId}
                    onClick={() => setSelectedId(item.id)}
                  >
                    {t(`itemTypes.${item.type}`)}
                    {item.type === "text" && item.text ? `: ${item.text.slice(0, 28)}` : ""}
                  </button>
                ))}
              </>
            )}
          </div>
        </aside>

        <section className="flex min-h-0 min-w-0 flex-col bg-[#f1ebe7]">
          <div className="flex flex-wrap items-center justify-center gap-2 border-b bg-white p-2 text-xs">
            <div className="flex gap-1" role="group" aria-label={t("side")}>
              {(["shared", "personal"] as const).map((value) => (
                <button
                  key={value}
                  type="button"
                  aria-pressed={side === value}
                  style={side === value ? { background: "#cf7892", color: "white" } : undefined}
                  onClick={() => {
                    setSide(value);
                    setSelectedId(null);
                  }}
                >
                  {t(`sides.${card.cardType === "FLAT" ? "flat" : "folded"}.${value}`)}
                </button>
              ))}
            </div>
            <label className="flex items-center gap-2">
              {t("previewAs")}
              <select
                className={`${selectClass} max-w-48`}
                value={previewId}
                onChange={(event) => setPreviewId(event.target.value)}
              >
                <option value={SAMPLE}>{t("sampleGuest")}</option>
                {longest && <option value={LONGEST}>{t("longestGuest")}</option>}
                {guests.map((value) => (
                  <option key={value.id} value={value.id}>
                    {value.name}
                  </option>
                ))}
              </select>
            </label>
            <label className="flex items-center gap-2">
              <input
                type="checkbox"
                checked={showGuides}
                onChange={(event) => setShowGuides(event.target.checked)}
              />
              {t("guides")}
            </label>
            <label className="flex items-center gap-2">
              {t("zoom")}
              <input
                type="range"
                min={0.5}
                max={3}
                step={0.1}
                value={zoom}
                onChange={(event) => setZoom(event.target.valueAsNumber)}
              />
            </label>
          </div>
          <div ref={stage} className="min-h-0 flex-1 overflow-auto p-4">
            <div
              className="mx-auto flex pb-2 text-center text-xs text-muted-foreground"
              style={{ width: format.width * scale }}
            >
              {format.panels[side].map((panel) => (
                <span key={panel.role} style={{ width: panel.width * scale }}>
                  {t(`panels.${panel.role}`)}
                </span>
              ))}
            </div>
            <CardStage
              card={card}
              format={format}
              side={side}
              scale={scale}
              selectedId={selectedId}
              issues={issueIds}
              facts={facts}
              guest={guest}
              gifts={gifts}
              images={images}
              checkInSvg={props.checkInSvg}
              ready={fontsReady}
              showGuides={showGuides}
              label={t("stage")}
              itemLabel={(item) => t(`itemTypes.${item.type}`)}
              onSelect={setSelectedId}
              onChange={updateItem}
            />
            {showGuides && (
              <p className="pt-3 text-center text-xs text-muted-foreground">{t("guideLegend")}</p>
            )}
          </div>
        </section>

        <aside className={styles.panel}>
          <section aria-label={t("checks.title")} className="space-y-2">
            <h2 className="flex items-center gap-2 text-sm font-semibold">
              {blocking ? (
                <AlertTriangle className="size-4 text-red-700" aria-hidden="true" />
              ) : (
                <CheckCircle2 className="size-4 text-emerald-700" aria-hidden="true" />
              )}
              {blocking ? t("checks.blocking", { count: blocking }) : t("checks.ok")}
            </h2>
            <ul className="space-y-1 text-xs">
              {!props.onlinePublished && (
                <li className="text-red-800">{t("checks.notPublished")}</li>
              )}
              {(!facts.startsAt || !facts.venueName) && (
                <li className="text-red-800">{t("checks.missingDetails")}</li>
              )}
              {failedImages.length > 0 && (
                <li className="text-red-800">
                  {t("checks.failedImages", { count: failedImages.length })}
                </li>
              )}
              {issues.map((issue, index) => (
                <li key={`${issue.code}-${issue.itemId ?? index}`}>
                  <button
                    type="button"
                    className={`text-left underline-offset-2 hover:underline ${issue.blocking ? "text-red-800" : "text-amber-800"}`}
                    onClick={() => {
                      if (issue.side) setSide(issue.side);
                      if (issue.itemId) setSelectedId(issue.itemId);
                    }}
                  >
                    {t(`issues.${issue.code}`)}
                  </button>
                </li>
              ))}
            </ul>
          </section>
          {selected ? (
            <section aria-label={t("item.title")} className="space-y-3 border-t pt-3">
              <h2 className="text-sm font-semibold">{t(`itemTypes.${selected.type}`)}</h2>
              <ItemInspector
                key={selected.id}
                item={selected}
                gifts={gifts.filter(
                  (gift) => gift.role === selected.role || !usedRoles.has(gift.role),
                )}
                onChange={(patch) => updateItem(selected.id, patch)}
                onDelete={() => remove(selected.id)}
                onReplaceImage={() => setSection("image")}
                onDuplicate={() => add({ ...selected, x: selected.x + 5, y: selected.y + 5 })}
                onLayer={(direction) =>
                  change((current) =>
                    updateSide(current, side, (value) => {
                      const items = [...value.items];
                      const from = items.findIndex((item) => item.id === selected.id);
                      const to = from + direction;
                      if (from < 0 || to < 0 || to >= items.length) return value;
                      items.splice(to, 0, ...items.splice(from, 1));
                      return { ...value, items };
                    }),
                  )
                }
              />
              {selected.type === "image" && (
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  className="w-full"
                  onClick={fillPanel}
                >
                  {t("item.fillPanel")}
                </Button>
              )}
              {isGuestItem(selected) && (
                <p className="text-xs text-muted-foreground">{t("item.guestOnTop")}</p>
              )}
            </section>
          ) : (
            <p className="mt-5">{t("selectHint")}</p>
          )}
        </aside>
      </div>
    </main>
  );
}

function TemplateChoice({
  template,
  used,
  onUse,
}: {
  template: PaperTemplate;
  used: boolean;
  onUse: () => void;
}) {
  const { t } = useTranslation("printCard");
  return (
    <div className={styles.templateCard}>
      {template.thumbnail}
      <h3>{template.name}</h3>
      <button type="button" aria-pressed={used} onClick={onUse}>
        {t(used ? "paperTemplates.used" : "useTemplate")}
      </button>
    </div>
  );
}
