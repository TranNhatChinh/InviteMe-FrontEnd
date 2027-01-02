"use client";

import { useRef, useState, type FormEvent } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import {
  ArrowLeft,
  ArrowRight,
  AlertCircle,
  Calendar,
  CalendarCheck,
  CheckCircle2,
  Clock,
  Home,
  MapPin,
  PenLine,
  Plus,
  Send,
  Trash2,
  User,
  Users,
  Utensils,
  X,
} from "lucide-react";
import { z } from "zod";
import { ApiError } from "@/core/api/api-error";
import { useRuntime } from "@/core/config/runtime";
import { createI18nInstance } from "@/i18n/client";
import { getIntlLocale, type Language } from "@/i18n/config";
import { resources } from "@/i18n/resources";
import { Button } from "@/shared/ui/button";
import {
  RSVP_DIETARY_NOTE_MAX,
  RSVP_MAX_PARTY_SIZE,
  RSVP_NOTE_MAX,
  type GuestRsvpInput,
  type Rsvp,
  type RsvpDecision,
  type RsvpHub,
  rsvpHubReceptionSchema,
  createMyHubRsvp,
  createMyPartyMembers,
  createMyRsvp,
  replaceMyHubRsvp,
  replaceMyRsvp,
} from "../api/rsvp.api";

type RsvpHubReception = z.infer<typeof rsvpHubReceptionSchema>;
import {
  buildInitialWizardState,
  hasReceptionRsvpChanged,
  newIdentityId,
  matchingMemberIndexes,
  normalizedMemberName,
  receptionMemberIndexes,
  type MemberDecision,
  type WizardMember,
} from "../utils/rsvp-wizard-state";

const DECISIONS: readonly MemberDecision[] = ["ATTENDING", "MAYBE", "DECLINED"];
const FALLBACK_I18N = createI18nInstance("vi");

interface WizardProps {
  token: string;
  hub: RsvpHub | null;
  fallbackRsvp: Rsvp | null;
  refresh: () => void;
}

function formatReceptionMeta(rec: RsvpHubReception, language: Language): string[] {
  const parts: string[] = [];
  const locale = getIntlLocale(language);
  if (rec.startsAt) {
    const dt = new Date(rec.startsAt);
    if (!Number.isNaN(dt.getTime())) {
      const dateStr = dt.toLocaleDateString(locale, {
        weekday: "long",
        day: "2-digit",
        month: "2-digit",
        year: "numeric",
      });
      const timeStr = dt.toLocaleTimeString(locale, {
        hour: "2-digit",
        minute: "2-digit",
        hour12: false,
      });
      parts.push(dateStr, timeStr);
    }
  }
  if (rec.venueName) {
    parts.push(rec.venueName);
  }
  return parts;
}

export function defaultDecisionForNewCompanion(
  phase: string | undefined,
  openReceptionCount: number,
): MemberDecision {
  const isOpen = !phase || phase === "OPEN";
  if (!isOpen) return "NOT_REGISTERED";
  return openReceptionCount === 1 ? "ATTENDING" : "PENDING";
}

type RsvpWizardErrorKey = keyof typeof resources.vi.guests.rsvp.wizard.errors;

export function guestRsvpErrorKey(cause: unknown): RsvpWizardErrorKey {
  if (!(cause instanceof ApiError)) {
    return "generic";
  }
  switch (cause.backendCode) {
    case "RSVP_EXTRA_PEOPLE":
      return "extraPeople";
    case "RSVP_COMPANION_NAME_REQUIRED":
      return "companionNameRequired";
    case "RSVP_INVALID_PARTICIPANT":
      return "invalidParticipant";
    case "RSVP_UNAVAILABLE":
      return "unavailable";
    case "RSVP_ALREADY_CHECKED_IN":
      return "alreadyCheckedIn";
    case "RSVP_ALREADY_EXISTS":
    case "CONCURRENCY_CONFLICT":
      return "conflict";
    case "PARTY_SIZE_LIMIT":
      return "partySizeLimit";
    case "RSVP_REMOVE_FORBIDDEN":
      return "removeForbidden";
    case "RSVP_GUEST_HAS_GIFT":
      return "guestHasGift";
    case "CAPACITY_EXCEEDED":
    case "RECEPTION_CAPACITY_EXCEEDED":
    case "WEDDING_CAPACITY_EXCEEDED":
      return "capacityExceeded";
    case "SYSTEM_GUEST_LIMIT_REACHED":
    case "PLAN_LIMIT_REACHED":
      return "planLimitReached";
    default:
      if (cause.status === 409) return "changedConflict";
      if (cause.status === 422 || cause.status === 400) return "unprocessable";
      if (cause.status === 404 || cause.status === 410) return "notFound";
      return "serverRetry";
  }
}

export function friendlyGuestRsvpError(cause: unknown, language: Language = "vi"): string {
  const key = guestRsvpErrorKey(cause);
  return resources[language].guests.rsvp.wizard.errors[key];
}

export function RsvpForm({ token, hub, fallbackRsvp, refresh }: WizardProps) {
  const { t: rawT, i18n } = useTranslation("guests");
  const t = i18n.isInitialized ? rawT : FALLBACK_I18N.getFixedT("vi", "guests");
  const activeLanguage: Language =
    i18n.isInitialized && i18n.language?.startsWith("en") ? "en" : "vi";
  const intlLocale = getIntlLocale(activeLanguage);
  const { api } = useRuntime();
  const cache = useQueryClient();

  const receptionTitle = (type: string): string =>
    t(`rsvp.wizard.receptionType.${type}`, { defaultValue: type });
  const decisionLabel = (decision: MemberDecision): string =>
    t(`rsvp.wizard.decision.${decision}`, { defaultValue: decision });

  const receptions: RsvpHubReception[] =
    hub && hub.receptions.length > 0
      ? hub.receptions
      : fallbackRsvp
        ? [
            {
              receptionInvitationId: fallbackRsvp.guestId,
              receptionId: fallbackRsvp.guestId,
              receptionType: "JOINT",
              venueName: null,
              startsAt: null,
              rsvp: fallbackRsvp,
            },
          ]
        : [];

  const isLegacySingle = !(hub && hub.receptions.length > 0);

  const persistedIdentityIds = useRef(new Set<string>());
  const savedResponses = useRef(new Map<string, Rsvp>());
  const [savedByInvitation, setSavedByInvitation] = useState<Record<string, Rsvp>>({});
  const [createdCompanions, setCreatedCompanions] = useState<RsvpHub["knownCompanions"]>([]);

  const effectiveReceptions: RsvpHubReception[] = receptions.map((rec) => {
    const saved = savedByInvitation[rec.receptionInvitationId];
    if (!saved) return rec;
    const isNewer =
      saved.version > rec.rsvp.version ||
      (saved.version === rec.rsvp.version &&
        Date.parse(saved.responseReceivedAt ?? "") >
          (rec.rsvp.responseReceivedAt ? Date.parse(rec.rsvp.responseReceivedAt) : 0));
    return isNewer ? { ...rec, rsvp: saved } : rec;
  });

  const allResponded =
    effectiveReceptions.length > 0 &&
    effectiveReceptions.every((r) => Boolean(r.rsvp.rsvpId || r.rsvp.pendingRequest));

  const effectiveKnownCompanions = [
    ...(hub?.knownCompanions ?? []),
    ...createdCompanions.filter(
      (created) => !(hub?.knownCompanions ?? []).some((known) => known.guestId === created.guestId),
    ),
  ];

  const initial = buildInitialWizardState(effectiveReceptions, effectiveKnownCompanions);

  const [editing, setEditing] = useState(!allResponded);
  const [step, setStep] = useState<1 | 2>(1);
  const [memberPicker, setMemberPicker] = useState<string | null>(null);
  const [members, setMembers] = useState<WizardMember[]>(initial.members);
  const [removedByInvitation, setRemovedByInvitation] = useState<Record<string, string[]>>({});
  const [decisions, setDecisions] = useState<Record<string, MemberDecision[]>>(initial.decisions);
  const [dietary] = useState(initial.dietary);
  const [note, setNote] = useState(initial.note);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [step1Errors, setStep1Errors] = useState<Record<number, string>>({});

  if (receptions.length === 0) {
    return null;
  }

  function addCompanion() {
    if (members.length >= RSVP_MAX_PARTY_SIZE) return;
    const openCount = effectiveReceptions.filter(
      (rec) => !rec.rsvp.phase || rec.rsvp.phase === "OPEN",
    ).length;
    const nextMember: WizardMember = {
      guestId: newIdentityId(),
      fullName: "",
      isPersisted: false,
      namedGuestIdByInvitation: {},
    };
    setMembers((prev) => [...prev, nextMember]);
    setDecisions((prev) => {
      const next: Record<string, MemberDecision[]> = {};
      for (const rec of effectiveReceptions) {
        const arr = prev[rec.receptionInvitationId] ?? [];
        next[rec.receptionInvitationId] = [
          ...arr,
          defaultDecisionForNewCompanion(rec.rsvp.phase, openCount),
        ];
      }
      return next;
    });
  }

  function removeCompanion(index: number) {
    const target = members[index];
    if (index < 0 || !target || members.length <= 1) return;
    if (target.isPersisted && !target.canGuestRemove) return;
    if (target.isPersisted && target.canGuestRemove) {
      setRemovedByInvitation((prev) => {
        const next = { ...prev };
        for (const [invitationId, slotId] of Object.entries(target.namedGuestIdByInvitation)) {
          const removeId = slotId ?? target.guestId;
          if (!removeId) continue;
          const existing = next[invitationId] ?? [];
          if (!existing.includes(removeId)) next[invitationId] = [...existing, removeId];
        }
        return next;
      });
    }
    setMembers((prev) => prev.filter((_, i) => i !== index));
    setStep1Errors({});
    setDecisions((prev) => {
      const next: Record<string, MemberDecision[]> = {};
      for (const rec of receptions) {
        const arr = prev[rec.receptionInvitationId] ?? [];
        next[rec.receptionInvitationId] = arr.filter((_, i) => i !== index);
      }
      return next;
    });
  }

  function validateStep1AndNext() {
    const nextErrors: Record<number, string> = {};
    members.forEach((m, idx) => {
      if (m.isPersisted && !m.canGuestEditName) return;
      if (!m.fullName.trim()) {
        nextErrors[idx] = t("rsvp.wizard.validation.missingNameOrRemove");
      }
      if (
        !m.isPersisted &&
        matchingMemberIndexes(members, idx).length &&
        m.duplicateConfirmedName !== normalizedMemberName(m.fullName)
      )
        nextErrors[idx] = t("rsvp.wizard.validation.duplicateUnconfirmed");
    });
    if (Object.keys(nextErrors).length > 0) {
      setStep1Errors(nextErrors);
      setError(t("rsvp.wizard.validation.missingCompanionNames"));
      return;
    }
    setStep1Errors({});
    setError("");
    setStep(2);
  }
  function setMemberDecision(
    receptionInvitationId: string,
    index: number,
    decision: MemberDecision,
  ) {
    setDecisions((prev) => {
      const arr = [
        ...(prev[receptionInvitationId] ?? members.map(() => "NOT_REGISTERED" as MemberDecision)),
      ];
      arr[index] = decision;
      return { ...prev, [receptionInvitationId]: arr };
    });
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    setSaving(true);
    let submittingReception: string | null = null;
    try {
      const editable = effectiveReceptions.filter(
        (rec) => rec.rsvp.phase !== "NOT_OPEN" && rec.rsvp.phase !== "CLOSED",
      );
      if (!editable.length) {
        setError(t("rsvp.wizard.validation.noEditableReception"));
        return;
      }
      const hasOpenReception = editable.some((rec) => rec.rsvp.phase === "OPEN");
      const responding = editable.filter(
        (rec) =>
          rec.rsvp.phase === "OPEN" ||
          hasReceptionRsvpChanged(
            rec.receptionInvitationId,
            initial.members,
            initial.decisions[rec.receptionInvitationId],
            members,
            decisions[rec.receptionInvitationId],
            initial.note,
            note,
            initial.dietary,
            dietary,
            !hasOpenReception,
          ),
      );
      if (!responding.length) {
        if (!allResponded) {
          setError(t("rsvp.wizard.validation.selectAtLeastOneReception"));
          return;
        }
        setEditing(false);
        setStep(1);
        return;
      }
      if (responding.some((rec) => decisions[rec.receptionInvitationId]?.includes("PENDING"))) {
        setError(t("rsvp.wizard.validation.selectAllMembers"));
        return;
      }
      const knownIds = new Set(
        effectiveReceptions.flatMap((r) =>
          r.rsvp.participants.flatMap((p) => (p.guestId ? [p.guestId] : [])),
        ),
      );
      for (const person of effectiveKnownCompanions) knownIds.add(person.guestId);
      for (const id of persistedIdentityIds.current) knownIds.add(id);
      const identityIds = new Map<string, string>();
      const newMembers = members.filter(
        (m) => m.guestId && !knownIds.has(m.guestId) && m.fullName.trim(),
      );
      const submitNamesWithResponse = !isLegacySingle && effectiveReceptions.length === 1;
      const createdMembers =
        newMembers.length && !submitNamesWithResponse
          ? await createMyPartyMembers(
              api,
              token,
              newMembers.map((m) => ({
                requestId: m.guestId as string,
                fullName: m.fullName.trim(),
              })),
            )
          : [];
      for (const person of createdMembers) {
        identityIds.set(person.requestId, person.id);
        identityIds.set(person.id, person.id);
        persistedIdentityIds.current.add(person.id);
      }
      if (createdMembers.length) {
        setCreatedCompanions((prev) => [
          ...prev,
          ...createdMembers
            .filter((person) => !prev.some((existing) => existing.guestId === person.id))
            .map((person) => ({
              guestId: person.id,
              fullName: person.fullName,
              sourceReceptionType: "",
            })),
        ]);
      }
      for (const member of members)
        if (member.guestId && knownIds.has(member.guestId))
          identityIds.set(member.guestId, member.guestId);
      let workingMembers = members.map((member) => {
        const id = member.guestId ? identityIds.get(member.guestId) : null;
        return id ? { ...member, guestId: id, isPersisted: true } : member;
      });
      setMembers(workingMembers);
      for (const rec of responding) {
        submittingReception = receptionTitle(rec.receptionType);
        const recDecisions =
          decisions[rec.receptionInvitationId] ??
          members.map(() => "NOT_REGISTERED" as MemberDecision);

        const attendeesPayload = workingMembers.flatMap((member, idx) => {
          const decision = recDecisions[idx] ?? "NOT_REGISTERED";
          if (decision === "NOT_REGISTERED" || decision === "PENDING") return [];
          return [
            {
              namedGuestId: member.namedGuestIdByInvitation[rec.receptionInvitationId] ?? null,
              fullName:
                member.isPersisted && !member.canGuestEditName
                  ? null
                  : member.fullName.trim() || null,
              decision,
              guestId: member.guestId ? (identityIds.get(member.guestId) ?? null) : null,
              dietaryNote: decision === "DECLINED" ? "" : (member.dietaryNote ?? "").trim(),
            },
          ];
        });

        const attendingCount = attendeesPayload.filter((a) => a.decision === "ATTENDING").length;
        const maybeCount = attendeesPayload.filter((a) => a.decision === "MAYBE").length;
        const overallDecision: RsvpDecision =
          attendingCount > 0 ? "ATTENDING" : maybeCount > 0 ? "MAYBE" : "DECLINED";

        const saved = savedResponses.current.get(rec.receptionInvitationId);
        const currentRsvp = saved && saved.version > rec.rsvp.version ? saved : rec.rsvp;
        const recRemovedIds = removedByInvitation[rec.receptionInvitationId] ?? [];
        const input: GuestRsvpInput = {
          expectedVersion: currentRsvp.version,
          decision: overallDecision,
          partySize: attendingCount || maybeCount || null,
          attendees: attendeesPayload,
          ...(recRemovedIds.length > 0 ? { removeGuestIds: recRemovedIds } : {}),
          note: note.trim(),
          dietaryNote: dietary.trim(),
        };

        const result = isLegacySingle
          ? currentRsvp.rsvpId
            ? await replaceMyRsvp(api, token, input)
            : await createMyRsvp(api, token, input)
          : currentRsvp.rsvpId
            ? await replaceMyHubRsvp(api, token, rec.receptionInvitationId, input)
            : await createMyHubRsvp(api, token, rec.receptionInvitationId, input);

        savedResponses.current.set(rec.receptionInvitationId, result.rsvp);
        setSavedByInvitation((prev) => ({ ...prev, [rec.receptionInvitationId]: result.rsvp }));
        if (recRemovedIds.length > 0) {
          setRemovedByInvitation((prev) => {
            const copy = { ...prev };
            delete copy[rec.receptionInvitationId];
            return copy;
          });
        }
        const received = result.rsvp.response?.attendees ?? [];
        let responseIndex = 0;
        const updatedMembers = workingMembers.map((member, idx) => {
          const decision = recDecisions[idx] ?? "NOT_REGISTERED";
          const slotId = member.namedGuestIdByInvitation[rec.receptionInvitationId];
          const sent = decision !== "NOT_REGISTERED" && decision !== "PENDING";
          const byPosition = sent ? received[responseIndex++] : undefined;
          const receivedPerson =
            received.find((person) =>
              person.guestId
                ? person.guestId === member.guestId
                : slotId && person.namedGuestId === slotId,
            ) ??
            (submitNamesWithResponse &&
            !member.isPersisted &&
            byPosition?.guestId &&
            byPosition.fullName?.trim() === member.fullName.trim()
              ? byPosition
              : undefined);
          const personId =
            receivedPerson?.guestId ?? (member.guestId ? identityIds.get(member.guestId) : null);
          return {
            ...member,
            guestId: personId ?? member.guestId,
            isPersisted: member.isPersisted || Boolean(personId),
            namedGuestIdByInvitation: {
              ...member.namedGuestIdByInvitation,
              [rec.receptionInvitationId]:
                decision === "NOT_REGISTERED"
                  ? null
                  : (receivedPerson?.namedGuestId ??
                    member.namedGuestIdByInvitation[rec.receptionInvitationId] ??
                    null),
            },
          };
        });
        workingMembers = updatedMembers;
        setMembers(updatedMembers);
        if (isLegacySingle) {
          cache.setQueryData(["guest-rsvp", token], result.rsvp);
        }
      }

      void cache.invalidateQueries({ queryKey: ["guest-rsvp-hub", token] });
      void cache.invalidateQueries({ queryKey: ["guest-seats", token] });
      setEditing(false);
      setStep(1);
      refresh();
    } catch (cause) {
      setError(
        `${submittingReception ? `${submittingReception}: ` : ""}${friendlyGuestRsvpError(cause, activeLanguage)}`,
      );
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="rounded-3xl border border-rose-100 bg-white/95 p-5 shadow-[0_12px_40px_-16px_rgba(166,43,76,0.18)] sm:p-7">
      {!editing &&
        (() => {
          const thankYouMessages = effectiveReceptions
            .map((rec) => ({
              type: rec.receptionType,
              text: rec.rsvp.thankYouMessage?.trim() ?? "",
            }))
            .filter((item) => item.text.length > 0);
          const uniqueThankYous = [...new Set(thankYouMessages.map((item) => item.text))];
          const hasExtraPending = effectiveReceptions.some(
            (rec) => rec.rsvp.pendingRequest?.reason === "EXTRA_PEOPLE",
          );

          return (
            <div
              role="status"
              className="mb-5 flex items-start gap-3 rounded-2xl border border-emerald-200 bg-emerald-50/90 px-4 py-3.5 text-sm text-emerald-950"
            >
              <CheckCircle2
                className="mt-0.5 size-4 shrink-0 text-emerald-600"
                aria-hidden="true"
              />
              <div className="space-y-1">
                {uniqueThankYous.length === 1 ? (
                  <p className="font-medium leading-relaxed">{uniqueThankYous[0]}</p>
                ) : thankYouMessages.length > 1 ? (
                  thankYouMessages.map((item, idx) => (
                    <p key={`${item.type}-${idx}`} className="leading-relaxed">
                      <span className="font-semibold">{receptionTitle(item.type)}: </span>
                      {item.text}
                    </p>
                  ))
                ) : (
                  <p className="font-medium">{t("rsvp.wizard.receivedDefault")}</p>
                )}
                {hasExtraPending && (
                  <p className="text-xs text-emerald-900/80">
                    {t("rsvp.wizard.extraPendingSummary")}
                  </p>
                )}
              </div>
            </div>
          );
        })()}
      {effectiveReceptions
        .filter((rec) => rec.rsvp.changeRejected && rec.rsvp.receiptNotice)
        .map((rec) => (
          <div
            key={rec.receptionInvitationId}
            role="status"
            className="mb-5 flex items-start gap-2.5 rounded-2xl border border-amber-200 bg-amber-50/90 px-4 py-3 text-sm text-amber-900"
          >
            <AlertCircle className="mt-0.5 size-4 shrink-0 text-amber-600" aria-hidden="true" />
            <span>
              {(effectiveReceptions.length > 1 ? `${receptionTitle(rec.receptionType)}: ` : "") +
                rec.rsvp.receiptNotice}
            </span>
          </div>
        ))}

      {!editing ? (
        <div className="space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <p className="text-xs text-[#8d616d]">{t("rsvp.wizard.editHint")}</p>
            </div>
            <button
              type="button"
              onClick={() => {
                setMembers(initial.members);
                setDecisions(initial.decisions);
                setStep(1);
                setEditing(true);
              }}
              className="inline-flex items-center gap-1.5 rounded-full border border-rose-200 bg-rose-50 px-4 py-2 text-xs font-medium text-[#a62b4c] transition hover:bg-rose-100"
            >
              <PenLine className="size-3.5" aria-hidden="true" />
              {t("rsvp.wizard.editButton")}
            </button>
          </div>

          <div className="space-y-3">
            {effectiveReceptions.map((rec) => {
              const meta = formatReceptionMeta(rec, activeLanguage);
              const pending = rec.rsvp.pendingRequest;
              const pendingReception =
                pending?.reason === "LOCKED" || pending?.reason === "DEADLINE_PASSED";
              const pendingAttendees =
                pending?.reason === "EXTRA_PEOPLE" ? pending.extraAttendees : undefined;
              const memberIndexes = receptionMemberIndexes(
                initial.members,
                initial.decisions[rec.receptionInvitationId],
              );
              const pendingWithoutRosterEntry = pendingAttendees?.filter((attendee) => {
                // Names without an identity are already in the list above.
                if (!attendee.guestId && !attendee.namedGuestId) return false;
                const index = memberIndexes.find((memberIndex) => {
                  const member = initial.members[memberIndex];
                  if (!member) return false;
                  return attendee.guestId
                    ? attendee.guestId === member.guestId
                    : attendee.namedGuestId &&
                        attendee.namedGuestId ===
                          member.namedGuestIdByInvitation[rec.receptionInvitationId];
                });
                return index === undefined;
              });
              const badgeColor =
                rec.rsvp.status === "ATTENDING"
                  ? "bg-emerald-100 text-emerald-800"
                  : rec.rsvp.status === "MAYBE"
                    ? "bg-amber-100 text-amber-800"
                    : "bg-stone-100 text-stone-700";
              const pendingExtraCount = pendingAttendees?.length ?? 0;
              const statusText =
                rec.rsvp.response?.attendees?.length === 0 && rec.rsvp.rsvpId
                  ? t("rsvp.wizard.statusNoMembers")
                  : rec.rsvp.status === "ATTENDING"
                    ? pendingExtraCount > 0
                      ? t("rsvp.wizard.statusAttendingWithExtra", {
                          count: rec.rsvp.partySize,
                          extra: pendingExtraCount,
                        })
                      : t("rsvp.wizard.statusAttending", { count: rec.rsvp.partySize })
                    : rec.rsvp.status === "MAYBE"
                      ? pendingExtraCount > 0
                        ? t("rsvp.wizard.statusMaybeWithExtra", {
                            count: rec.rsvp.partySize,
                            extra: pendingExtraCount,
                          })
                        : t("rsvp.wizard.statusMaybe", { count: rec.rsvp.partySize })
                      : rec.rsvp.status === "DECLINED"
                        ? t("rsvp.wizard.statusDeclined")
                        : t("rsvp.wizard.statusPending");
              return (
                <div
                  key={rec.receptionInvitationId}
                  className="rounded-2xl border border-rose-100 bg-rose-50/30 p-4"
                >
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div>
                      <div className="flex items-center gap-2">
                        <Home className="size-4 text-[#d86c86]" />
                        <span className="font-semibold text-[#5e2333]">
                          {receptionTitle(rec.receptionType)}
                        </span>
                      </div>
                      {meta.length > 0 && (
                        <p className="mt-1 text-xs text-[#8d616d]">{meta.join(" · ")}</p>
                      )}
                    </div>
                    <span className={`rounded-full px-3 py-1 text-xs font-medium ${badgeColor}`}>
                      {statusText}
                    </span>
                  </div>
                  {memberIndexes.length === 0 && !pendingWithoutRosterEntry?.length && (
                    <p className="mt-3 text-xs text-[#8d616d]">
                      {t("rsvp.wizard.noMembersForReception")}
                    </p>
                  )}
                  <ul className="mt-3 divide-y divide-rose-100/70 border-t border-rose-100/70 pt-2 text-sm">
                    {memberIndexes.map((index) => {
                      const member = initial.members[index];
                      if (!member) return null;
                      return (
                        <li
                          key={member.guestId ?? index}
                          className="flex items-center justify-between gap-3 py-1.5 text-[#5e2333]"
                        >
                          <span>{member.fullName || t("rsvp.wizard.unnamedSlot")}</span>
                          <span className="text-xs text-[#8d616d]">
                            {decisionLabel(
                              initial.decisions[rec.receptionInvitationId]?.[index] ??
                                "NOT_REGISTERED",
                            )}
                          </span>
                        </li>
                      );
                    })}
                    {pendingWithoutRosterEntry?.map((attendee, index) => (
                      <li
                        key={attendee.guestId ?? attendee.namedGuestId ?? `pending-${index}`}
                        className="flex items-center justify-between gap-3 py-1.5 text-[#5e2333]"
                      >
                        <span>{attendee.fullName || t("rsvp.wizard.unnamedSlot")}</span>
                        <span className="text-xs text-[#8d616d]">
                          {decisionLabel(attendee.decision)}
                        </span>
                      </li>
                    ))}
                  </ul>
                  {(pendingReception || (pendingAttendees && pendingAttendees.length > 0)) && (
                    <div
                      role="status"
                      className="mt-3 flex items-start gap-2 rounded-xl border border-amber-200/80 bg-amber-50/80 px-3.5 py-2.5 text-xs leading-relaxed text-amber-950"
                    >
                      <Clock
                        className="mt-0.5 size-3.5 shrink-0 text-amber-700"
                        aria-hidden="true"
                      />
                      <span>
                        {pending?.reason === "EXTRA_PEOPLE"
                          ? rec.rsvp.receiptNotice?.trim() || t("rsvp.wizard.extraPendingFallback")
                          : rec.rsvp.receiptNotice?.trim() ||
                            t("rsvp.wizard.pendingUpdateFallback")}
                      </span>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      ) : (
        <form onSubmit={handleSubmit} className="space-y-6">
          {/* Stepper indicator */}
          <div className="flex items-center gap-3">
            <span className="shrink-0 rounded-full bg-rose-100/90 px-3 py-1 text-xs font-semibold text-[#b44864]">
              {t("rsvp.wizard.stepIndicator", { step })}
            </span>
            <div className="flex flex-1 items-center">
              <span
                className={`size-3 rounded-full transition ${
                  step >= 1 ? "bg-[#d86c86]" : "bg-rose-200"
                }`}
              />
              <div
                className={`h-0.5 flex-1 transition ${step === 2 ? "bg-[#d86c86]" : "bg-rose-200"}`}
              />
              <span
                className={`size-3 rounded-full border-2 transition ${
                  step === 2 ? "border-[#d86c86] bg-[#d86c86]" : "border-[#d86c86] bg-white"
                }`}
              />
            </div>
          </div>

          {step === 1 ? (
            <div className="space-y-5">
              <div className="space-y-1.5">
                <div className="flex items-center gap-2 text-[#5e2333]">
                  <Users className="size-5 text-[#c8647c]" aria-hidden="true" />
                  <h2 className="text-lg font-semibold">{t("rsvp.wizard.step1Title")}</h2>
                </div>
                <p className="text-xs leading-relaxed text-[#8d616d]">
                  {t("rsvp.wizard.step1Hint")}
                </p>
                {(() => {
                  const invitedCapacity = effectiveReceptions.reduce(
                    (max, rec) => Math.max(max, rec.rsvp.maxAllowedGuests || 0),
                    0,
                  );
                  if (invitedCapacity <= 0) return null;
                  return (
                    <div className="mt-2 rounded-xl border border-rose-200/80 bg-rose-50/70 px-3.5 py-2 text-xs leading-relaxed text-[#6e3a48]">
                      Thiệp này trân trọng dành cho{" "}
                      <strong className="font-semibold text-[#5e2333]">
                        {invitedCapacity} khách
                      </strong>
                      . Nếu gia đình cần thêm người đi cùng, anh/chị có thể điền thêm để cô dâu chú
                      rể sắp xếp bàn nhé.
                    </div>
                  );
                })()}
              </div>

              <div className="space-y-3">
                {members.map((member, idx) => {
                  const fieldError = step1Errors[idx];
                  const duplicates = matchingMemberIndexes(members, idx);
                  return (
                    <div key={member.guestId ?? idx} className="space-y-1.5">
                      <div className="flex items-center justify-between">
                        <label
                          htmlFor={`companion-${idx}`}
                          className="block text-xs font-medium text-[#5e2333]"
                        >
                          {t("rsvp.wizard.memberLabel", { number: idx + 1 })}
                        </label>
                        {(!member.isPersisted || member.canGuestRemove) && members.length > 1 && (
                          <button
                            type="button"
                            onClick={() => removeCompanion(idx)}
                            className="inline-flex items-center gap-1 text-[11px] text-[#a97d87] hover:text-[#a62b4c]"
                            aria-label={t("rsvp.wizard.removeMemberAria", { number: idx + 1 })}
                          >
                            <Trash2 className="size-3" aria-hidden="true" />
                            {t("rsvp.wizard.remove")}
                          </button>
                        )}
                      </div>
                      <div
                        className={`flex h-11 items-center gap-2.5 rounded-xl border bg-[#fffbfc] px-3.5 text-sm text-[#5e2333] focus-within:ring-2 ${
                          fieldError
                            ? "border-red-400 focus-within:border-red-500 focus-within:ring-red-100"
                            : "border-rose-200/80 focus-within:border-[#d86c86] focus-within:ring-rose-100"
                        }`}
                      >
                        <User className="size-4 shrink-0 text-[#b78a95]" aria-hidden="true" />
                        <input
                          id={`companion-${idx}`}
                          type="text"
                          value={member.fullName}
                          readOnly={member.isPersisted && !member.canGuestEditName}
                          maxLength={150}
                          placeholder={t("rsvp.wizard.fullNamePlaceholder")}
                          aria-invalid={Boolean(fieldError)}
                          onChange={(e) => {
                            const val = e.target.value;
                            setMembers((prev) =>
                              prev.map((m, i) =>
                                i === idx
                                  ? { ...m, fullName: val, duplicateConfirmedName: undefined }
                                  : m,
                              ),
                            );
                            if (val.trim() && fieldError) {
                              setStep1Errors((prev) => {
                                const copy = { ...prev };
                                delete copy[idx];
                                return copy;
                              });
                              setError("");
                            }
                          }}
                          className="w-full bg-transparent outline-none placeholder:text-[#bfa3aa]"
                        />
                      </div>
                      {member.isPersisted && member.canGuestEditName && (
                        <p className="text-xs text-[#8d616d]">
                          {t("rsvp.wizard.plusOneEditableBadge")}
                        </p>
                      )}
                      {member.isPersisted &&
                        member.origin === "GUEST_PLUS_ONE" &&
                        !member.canGuestRemove &&
                        member.guestRemoveBlockedReason && (
                          <p className="text-xs text-amber-800">
                            {member.guestRemoveBlockedReason === "CHECKED_IN"
                              ? t("rsvp.wizard.plusOneRemoveBlockedCheckedIn")
                              : t("rsvp.wizard.plusOneRemoveBlockedGift")}
                          </p>
                        )}
                      {member.isPersisted && !member.canGuestEditName && (
                        <p className="text-xs text-[#8d616d]">{t("rsvp.wizard.savedNameBadge")}</p>
                      )}
                      {duplicates.length > 0 &&
                        member.duplicateConfirmedName !== normalizedMemberName(member.fullName) && (
                          <div className="space-y-2 rounded-xl border border-amber-200 bg-amber-50 p-3 text-xs text-amber-950">
                            <p>{t("rsvp.wizard.duplicatePrompt")}</p>
                            <div className="flex flex-wrap gap-2">
                              {duplicates.map((matchIndex) => (
                                <button
                                  key={matchIndex}
                                  type="button"
                                  onClick={() => removeCompanion(idx)}
                                  className="rounded-lg border border-amber-300 bg-white px-3 py-2"
                                >
                                  {t("rsvp.wizard.useExistingPerson", {
                                    name: members[matchIndex]?.fullName ?? "",
                                  })}
                                </button>
                              ))}
                              <button
                                type="button"
                                onClick={() => {
                                  setMembers((prev) =>
                                    prev.map((m, i) =>
                                      i === idx
                                        ? {
                                            ...m,
                                            duplicateConfirmedName: normalizedMemberName(
                                              m.fullName,
                                            ),
                                          }
                                        : m,
                                    ),
                                  );
                                  setStep1Errors((prev) => {
                                    const next = { ...prev };
                                    delete next[idx];
                                    return next;
                                  });
                                }}
                                className="rounded-lg border border-amber-300 bg-white px-3 py-2"
                              >
                                {t("rsvp.wizard.confirmDifferentPerson")}
                              </button>
                            </div>
                            <p>{t("rsvp.wizard.duplicateKeepNote")}</p>
                          </div>
                        )}
                      {fieldError && <p className="text-xs text-red-600">{fieldError}</p>}
                    </div>
                  );
                })}
              </div>

              {error && (
                <p
                  role="alert"
                  className="rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-900"
                >
                  {error}
                </p>
              )}

              {/* Add companion button & extra-slot guidance */}
              {(() => {
                const newlyAddedCount = members.filter((m) => !m.isPersisted).length;
                const openReceptions = effectiveReceptions.filter(
                  (rec) => !rec.rsvp.phase || rec.rsvp.phase === "OPEN",
                );
                const extraRequestsDisabled =
                  openReceptions.length > 0 &&
                  openReceptions.every((rec) => rec.rsvp.allowAdditionalGuestRequests === false);
                const baseRemaining = openReceptions.length
                  ? Math.min(
                      ...openReceptions.map((rec) => rec.rsvp.remainingAdditionalGuestCount ?? 0),
                    )
                  : 0;
                const minRemoved = openReceptions.length
                  ? Math.min(
                      ...openReceptions.map(
                        (rec) => (removedByInvitation[rec.receptionInvitationId] ?? []).length,
                      ),
                    )
                  : 0;
                const persistedCount = members.length - newlyAddedCount;
                const effectiveRemaining = Math.min(
                  Math.max(0, RSVP_MAX_PARTY_SIZE - persistedCount),
                  baseRemaining + minRemoved,
                );
                const atPartyCap = members.length >= RSVP_MAX_PARTY_SIZE;
                const hideAddButton = extraRequestsDisabled && newlyAddedCount >= effectiveRemaining;
                const canAddMore = !atPartyCap && !hideAddButton;
                const nextRequiresApproval =
                  !extraRequestsDisabled && newlyAddedCount >= effectiveRemaining;
                const exceedsAutoApprove =
                  newlyAddedCount > effectiveRemaining || members.length > RSVP_MAX_PARTY_SIZE;

                return (
                  <>
                    {!hideAddButton && (
                      <button
                        type="button"
                        disabled={!canAddMore}
                        onClick={addCompanion}
                        className="flex h-11 w-full items-center justify-center gap-2 rounded-xl border border-dashed border-rose-200 bg-rose-50/30 text-sm font-medium text-[#7d4955] transition hover:border-[#d86c86] hover:bg-rose-50/70 disabled:cursor-not-allowed disabled:opacity-50"
                      >
                        <Plus className="size-4" aria-hidden="true" />
                        {nextRequiresApproval
                          ? t("rsvp.wizard.requestExtraCompanion")
                          : t("rsvp.wizard.addCompanion")}
                      </button>
                    )}

                    <div className="space-y-2.5">
                      <div className="flex justify-center">
                        <div className="inline-flex items-center gap-2 rounded-full border border-rose-100 bg-[#fdf7f8] px-5 py-2 text-sm font-medium text-[#6e3a48]">
                          <Users className="size-4 text-[#c8647c]" aria-hidden="true" />
                          <span>{t("rsvp.wizard.totalPeople", { count: members.length })}</span>
                        </div>
                      </div>

                      {atPartyCap && (
                        <p
                          role="status"
                          className="rounded-xl border border-rose-200/80 bg-rose-50/70 px-3.5 py-2 text-center text-xs text-[#6e3a48]"
                        >
                          {t("rsvp.wizard.partyCapReached", { max: RSVP_MAX_PARTY_SIZE })}
                        </p>
                      )}

                      {extraRequestsDisabled && newlyAddedCount >= effectiveRemaining && (
                        <div
                          role="status"
                          className="rounded-xl border border-rose-200/80 bg-rose-50/70 px-3.5 py-2.5 text-xs leading-relaxed text-[#6e3a48]"
                        >
                          {effectiveRemaining > 0
                            ? t("rsvp.wizard.extraDisabledWithRemaining", {
                                limit: effectiveRemaining,
                              })
                            : t("rsvp.wizard.extraDisabledZero")}
                        </div>
                      )}

                      {newlyAddedCount > 0 &&
                        (extraRequestsDisabled && exceedsAutoApprove ? (
                          <div
                            role="alert"
                            className="rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs leading-relaxed text-red-900"
                          >
                            {t("rsvp.wizard.extraDisabledOverLimitAlert")}
                          </div>
                        ) : exceedsAutoApprove ? (
                          <div
                            role="status"
                            className="rounded-xl border border-amber-200/80 bg-amber-50/80 px-3.5 py-2.5 text-xs leading-relaxed text-amber-950"
                          >
                            {t("rsvp.wizard.extraApprovalNotice")}
                          </div>
                        ) : (
                          <p
                            role="status"
                            className="rounded-xl border border-emerald-200/80 bg-emerald-50/70 px-3.5 py-2 text-center text-xs text-emerald-900"
                          >
                            {t("rsvp.wizard.autoApproveNotice", { limit: effectiveRemaining })}
                          </p>
                        ))}
                    </div>
                  </>
                );
              })()}

              <button
                type="button"
                onClick={validateStep1AndNext}
                className="flex h-12 w-full items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-[#df768e] to-[#d2607b] text-sm font-semibold text-white shadow-sm transition hover:brightness-105"
              >
                <span>{t("rsvp.wizard.nextStep")}</span>
                <ArrowRight className="size-4" aria-hidden="true" />
              </button>
            </div>
          ) : (
            <div className="space-y-5">
              <div className="space-y-1.5">
                <div className="flex items-center gap-2 text-[#5e2333]">
                  <CalendarCheck className="size-5 text-[#c8647c]" aria-hidden="true" />
                  <h2 className="text-lg font-semibold">{t("rsvp.wizard.step2Title")}</h2>
                </div>
                <p className="text-xs text-[#8d616d]">{t("rsvp.wizard.step2Hint")}</p>
              </div>

              {/* Per-reception cards */}
              <div className="space-y-4">
                {effectiveReceptions.map((rec) => {
                  const recDecisions = decisions[rec.receptionInvitationId] ?? [];
                  const selectedIndexes = receptionMemberIndexes(members, recDecisions);
                  const availableIndexes = receptionMemberIndexes(
                    members,
                    recDecisions,
                    false,
                  ).filter(
                    (index) =>
                      members[index]?.fullName.trim() ||
                      members[index]?.namedGuestIdByInvitation[rec.receptionInvitationId],
                  );
                  const readOnly =
                    saving || rec.rsvp.phase === "NOT_OPEN" || rec.rsvp.phase === "CLOSED";
                  const dateLabel = rec.startsAt
                    ? new Date(rec.startsAt).toLocaleDateString(intlLocale, {
                        weekday: "long",
                        day: "2-digit",
                        month: "2-digit",
                        year: "numeric",
                      })
                    : null;
                  const timeLabel = rec.startsAt
                    ? new Date(rec.startsAt).toLocaleTimeString(intlLocale, {
                        hour: "2-digit",
                        minute: "2-digit",
                        hour12: false,
                      })
                    : null;

                  return (
                    <div
                      key={rec.receptionInvitationId}
                      className="rounded-2xl border border-rose-100 bg-[#fffafb] p-4 shadow-xs"
                    >
                      <div className="flex items-start gap-3 border-b border-rose-100/80 pb-3">
                        <span className="flex size-9 shrink-0 items-center justify-center rounded-xl border border-rose-100 bg-rose-50 text-[#d86c86]">
                          <Home className="size-4" aria-hidden="true" />
                        </span>
                        <div className="min-w-0 flex-1">
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <h3 className="font-semibold text-[#5e2333]">
                              {receptionTitle(rec.receptionType)}
                            </h3>
                          </div>
                          {(dateLabel || timeLabel || rec.venueName) && (
                            <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-[#8d616d]">
                              {dateLabel && (
                                <span className="inline-flex items-center gap-1">
                                  <Calendar className="size-3 text-[#c8647c]" aria-hidden="true" />
                                  {dateLabel}
                                </span>
                              )}
                              {timeLabel && (
                                <span className="inline-flex items-center gap-1">
                                  <Clock className="size-3 text-[#c8647c]" aria-hidden="true" />
                                  {timeLabel}
                                </span>
                              )}
                              {rec.venueName && (
                                <span className="inline-flex items-center gap-1">
                                  <MapPin className="size-3 text-[#c8647c]" aria-hidden="true" />
                                  {rec.venueName}
                                </span>
                              )}
                            </div>
                          )}
                        </div>
                      </div>

                      {rec.rsvp.phase && rec.rsvp.phase !== "OPEN" && (
                        <p className="mt-3 rounded-xl bg-amber-50 p-3 text-xs text-amber-900">
                          {t(`rsvp.wizard.phaseLabels.${rec.rsvp.phase}`, {
                            defaultValue: rec.rsvp.phase,
                          })}
                          .{" "}
                          {rec.rsvp.phase === "NOT_OPEN"
                            ? t("rsvp.wizard.phaseNotOpen")
                            : rec.rsvp.phase === "CLOSED"
                              ? t("rsvp.wizard.phaseClosed")
                              : t("rsvp.wizard.phaseLocked")}
                        </p>
                      )}
                      <p className="mt-3 text-xs text-[#7d5862]">{t("rsvp.wizard.declinedTip")}</p>
                      <div className="mt-3 divide-y divide-rose-100/60">
                        {selectedIndexes.length === 0 && (
                          <p className="py-4 text-sm text-[#8d616d]">
                            {t("rsvp.wizard.noMembersForReception")}
                          </p>
                        )}
                        {selectedIndexes.map((idx) => {
                          const member = members[idx];
                          if (!member) return null;
                          const label =
                            member.fullName.trim() ||
                            t("rsvp.wizard.memberLabel", { number: idx + 1 });
                          const currentDecision = recDecisions[idx] ?? "NOT_REGISTERED";
                          return (
                            <div key={member.guestId ?? idx} className="flex flex-col gap-2 py-3">
                              <div className="flex items-center justify-between gap-2 sm:flex-1">
                                <span className="text-sm font-medium text-[#5e2333]">
                                  {label}
                                  {currentDecision === "PENDING" && (
                                    <span className="ml-2 inline-block text-xs font-normal text-amber-700">
                                      {decisionLabel("PENDING")}
                                    </span>
                                  )}
                                </span>
                                {(receptions.length > 1 ||
                                  !member.namedGuestIdByInvitation[rec.receptionInvitationId]) && (
                                  <button
                                    type="button"
                                    disabled={readOnly}
                                    onClick={() =>
                                      setMemberDecision(
                                        rec.receptionInvitationId,
                                        idx,
                                        "NOT_REGISTERED",
                                      )
                                    }
                                    aria-label={t("rsvp.wizard.removeFromReceptionAria", {
                                      name: label,
                                      reception: receptionTitle(rec.receptionType),
                                    })}
                                    className="inline-flex size-8 shrink-0 items-center justify-center rounded-full text-[#8d616d] transition hover:bg-rose-100 hover:text-[#9c324e] disabled:opacity-40"
                                  >
                                    <X className="size-4" aria-hidden="true" />
                                  </button>
                                )}
                              </div>
                              <div className="flex flex-wrap gap-1.5">
                                {DECISIONS.map((dec) => {
                                  const checked = currentDecision === dec;
                                  return (
                                    <label
                                      key={dec}
                                      className={`inline-flex cursor-pointer items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs font-medium transition ${
                                        checked
                                          ? "border-[#d86c86] bg-rose-100/80 text-[#9c324e]"
                                          : "border-rose-100 bg-white text-[#7d5862] hover:border-rose-200"
                                      }`}
                                    >
                                      <input
                                        type="radio"
                                        disabled={readOnly}
                                        name={`dec-${rec.receptionInvitationId}-${idx}`}
                                        checked={checked}
                                        onChange={() =>
                                          setMemberDecision(rec.receptionInvitationId, idx, dec)
                                        }
                                        className="accent-[#d86c86]"
                                      />
                                      <span>{decisionLabel(dec)}</span>
                                    </label>
                                  );
                                })}
                              </div>
                              {(currentDecision === "ATTENDING" || currentDecision === "MAYBE") && (
                                <label className="mt-1 flex items-center gap-2 text-xs text-[#7d5862]">
                                  <Utensils
                                    className="size-3.5 shrink-0 text-[#c8647c]"
                                    aria-hidden="true"
                                  />
                                  <input
                                    type="text"
                                    disabled={readOnly}
                                    value={member.dietaryNote ?? ""}
                                    maxLength={RSVP_DIETARY_NOTE_MAX}
                                    onChange={(e) => {
                                      const val = e.target.value;
                                      setMembers((prev) =>
                                        prev.map((m, i) =>
                                          i === idx ? { ...m, dietaryNote: val } : m,
                                        ),
                                      );
                                    }}
                                    placeholder="Ăn chay / dị ứng riêng của khách này (nếu có)"
                                    className="h-9 w-full rounded-lg border border-rose-200/80 bg-[#fffbfc] px-3 text-xs text-[#5e2333] outline-none placeholder:text-[#bfa3aa] focus:border-[#d86c86] focus:ring-2 focus:ring-rose-100 disabled:opacity-50"
                                  />
                                </label>
                              )}
                            </div>
                          );
                        })}
                      </div>
                      <button
                        type="button"
                        disabled={readOnly}
                        aria-expanded={memberPicker === rec.receptionInvitationId}
                        aria-controls={`member-picker-${rec.receptionInvitationId}`}
                        onClick={() =>
                          availableIndexes.length === 0
                            ? setStep(1)
                            : setMemberPicker((current) =>
                                current === rec.receptionInvitationId
                                  ? null
                                  : rec.receptionInvitationId,
                              )
                        }
                        className="mt-3 flex min-h-11 w-full items-center justify-center gap-2 rounded-xl border border-rose-200 bg-white px-3 py-2 text-sm font-medium text-[#9c324e] transition hover:bg-rose-50 disabled:opacity-40"
                      >
                        <Plus className="size-4" aria-hidden="true" />
                        {availableIndexes.length
                          ? t("rsvp.wizard.chooseMembers")
                          : t("rsvp.wizard.addCompanion")}
                      </button>
                      {memberPicker === rec.receptionInvitationId && (
                        <div
                          id={`member-picker-${rec.receptionInvitationId}`}
                          className="mt-3 space-y-2 border-t border-rose-100 pt-3"
                        >
                          <p className="text-xs font-medium text-[#7d5862]">
                            {t("rsvp.wizard.chooseFromSharedList")}
                          </p>
                          {availableIndexes.length === 0 && (
                            <p className="text-xs text-[#8d616d]">
                              {t("rsvp.wizard.noRemainingMembers")}
                            </p>
                          )}
                          {availableIndexes.map((idx) => {
                            const member = members[idx];
                            if (!member) return null;
                            const label = member.fullName.trim() || t("rsvp.wizard.unnamedSlot");
                            return (
                              <button
                                type="button"
                                key={member.guestId ?? idx}
                                disabled={readOnly}
                                onClick={() => {
                                  setMemberDecision(rec.receptionInvitationId, idx, "PENDING");
                                  setMemberPicker(null);
                                }}
                                className="flex min-h-11 w-full items-center justify-between gap-2 rounded-xl border border-rose-100 bg-white px-3 py-2 text-left text-sm text-[#5e2333] transition hover:bg-rose-50 disabled:opacity-40"
                              >
                                <span>{label}</span>
                                <Plus
                                  className="size-4 shrink-0 text-[#c8647c]"
                                  aria-hidden="true"
                                />
                              </button>
                            );
                          })}
                          <Button
                            type="button"
                            variant="outline"
                            size="sm"
                            disabled={saving}
                            onClick={() => {
                              setMemberPicker(null);
                              setStep(1);
                            }}
                          >
                            {t("rsvp.wizard.addMemberShort")}
                          </Button>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>

              {/* Dietary & Note (branch: hide dietary when nobody attends or maybe) */}
              {(() => {
                const hasAttendingOrMaybe = effectiveReceptions.some((rec) => {
                  const list = decisions[rec.receptionInvitationId] ?? [];
                  return list.some((d) => d === "ATTENDING" || d === "MAYBE");
                });
                const answeredPeople = members.filter((_, idx) =>
                  effectiveReceptions.some((rec) => {
                    const d = (decisions[rec.receptionInvitationId] ?? [])[idx];
                    return d === "ATTENDING" || d === "MAYBE" || d === "DECLINED";
                  }),
                ).length;

                return (
                  <div className="space-y-3 pt-1">
                    <div className="flex items-center justify-between text-xs text-[#8d616d]">
                      <span>Tiến độ phản hồi nhóm</span>
                      <span className="rounded-full bg-rose-100/80 px-2.5 py-0.5 font-semibold text-[#a62b4c] tabular-nums">
                        Đã trả lời {answeredPeople} / {members.length} người
                      </span>
                    </div>
                    <div className="space-y-1.5">
                      <label
                        htmlFor="rsvp-note"
                        className="flex items-center gap-1.5 text-xs font-medium text-[#5e2333]"
                      >
                        <PenLine className="size-3.5 text-[#c8647c]" aria-hidden="true" />
                        <span>
                          {hasAttendingOrMaybe
                            ? t("rsvp.noteLabel")
                            : "Lời chúc gửi cô dâu chú rể (không bắt buộc)"}
                        </span>
                      </label>
                      <textarea
                        id="rsvp-note"
                        value={note}
                        maxLength={RSVP_NOTE_MAX}
                        onChange={(e) => setNote(e.target.value)}
                        rows={3}
                        placeholder={
                          hasAttendingOrMaybe
                            ? t("rsvp.notePlaceholder")
                            : "Tiếc quá khi chưa thể chung vui! Anh/chị gửi lời chúc tới cô dâu chú rể nhé..."
                        }
                        className="w-full rounded-xl border border-rose-200/80 bg-[#fffbfc] p-3.5 text-sm text-[#5e2333] outline-none placeholder:text-[#bfa3aa] focus:border-[#d86c86] focus:ring-2 focus:ring-rose-100"
                      />
                    </div>
                  </div>
                );
              })()}

              {error && (
                <div
                  role="alert"
                  className="space-y-1.5 rounded-xl border border-red-200 bg-red-50 p-3 text-xs text-red-900"
                >
                  <p>{error}</p>
                  <button type="button" onClick={refresh} className="font-medium underline">
                    {t("rsvp.reloadLatest")}
                  </button>
                </div>
              )}

              <div className="flex gap-3 pt-1">
                <button
                  type="button"
                  disabled={saving}
                  onClick={() => setStep(1)}
                  className="flex h-12 flex-1 items-center justify-center gap-2 rounded-xl border border-rose-200 bg-white text-sm font-medium text-[#6e3a48] transition hover:bg-rose-50 disabled:opacity-50"
                >
                  <ArrowLeft className="size-4" aria-hidden="true" />
                  <span>{t("rsvp.wizard.back")}</span>
                </button>
                <button
                  type="submit"
                  disabled={
                    saving ||
                    receptions.every(
                      (rec) => rec.rsvp.phase === "NOT_OPEN" || rec.rsvp.phase === "CLOSED",
                    )
                  }
                  className="flex h-12 flex-[1.4] items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-[#df768e] to-[#d2607b] text-sm font-semibold text-white shadow-sm transition hover:brightness-105 disabled:opacity-50"
                >
                  <Send className="size-4" aria-hidden="true" />
                  <span>{saving ? t("rsvp.sending") : t("rsvp.ux.sendResponse")}</span>
                </button>
              </div>
            </div>
          )}
        </form>
      )}
    </div>
  );
}
