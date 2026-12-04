/**
 * Getting into a Cal Video 2.0 booking call, the two steps the web page's embedded frame takes.
 *
 * 1. Admission, on the web app (`POST <app>/api/video/booking-admission/<uid>`): decides host or
 *    guest from the booking and returns a room ticket and slug. A guest's `cvbg` cookie
 *    (path-scoped to that route) keeps the same participant across retries.
 * 2. Ticket join, on the video origin (`POST <video>/api/rooms/<roomSlug>/ticket-join` with the
 *    ticket as `Bearer`): returns the same grant a standalone room join does, plus the slug
 *    of the booking's room for the control-token routes (leave, recording, captions).
 *
 * The room ticket also authorises Cal chat for the session.
 */
import { fetchWithTimeout } from "@/utils/network";
import {
  type BookingSpeechConsent,
  type CalVideoBookingCall,
  parseSpeechConsent,
} from "./booking-link";
import { joinGrantSchema } from "./join-grant-schema";
import type { JoinFailure } from "./room-screen";
import type { JoinGrant } from "./types";

const TIMEOUT_MS = 20_000;

export type BookingAdmission =
  | { kind: "admitted"; ticket: string; roomSlug: string }
  /** The event type asks guests for an email; ask for one and admit again. */
  | { kind: "email-required" }
  | { kind: "failure"; failure: JoinFailure };

export type BookingSessionJoin =
  | { kind: "admitted"; grant: JoinGrant; roomSlug: string }
  /** The call asks this guest to tick the speech-processing checkbox; ask, then join again. */
  | { kind: "consent-required" }
  /** The tick was refused: the wording changed since the page loaded, or it couldn't be saved. */
  | { kind: "consent-refused"; refusal: SpeechConsentRefusal }
  | { kind: "failure"; failure: JoinFailure };

/** The web pre-join's two answers to a refused tick: reload the page, or try joining again. */
export type SpeechConsentRefusal = "reload" | "retry";

/** A guest's tick on the speech-processing checkbox, with the wording version they were shown. */
export type GuestSpeechConsent = { agreed: true; version: string };

async function readJson(response: Response): Promise<Record<string, unknown>> {
  try {
    const body: unknown = await response.json();
    return body && typeof body === "object" ? (body as Record<string, unknown>) : {};
  } catch {
    return {};
  }
}

/** What an admission refusal means for the app. Outcomes the app cannot resolve go to the web. */
export function admissionFailure(status: number, outcome: unknown): BookingAdmission {
  if (status === 429 || outcome === "rate-limited")
    return { kind: "failure", failure: "rate-limited" };
  if (outcome === "email-required") return { kind: "email-required" };
  if (outcome === "meeting-full") return { kind: "failure", failure: "full" };
  if (status === 404 || status === 410 || outcome === "not-found" || outcome === "meeting-ended") {
    return { kind: "failure", failure: "not-found" };
  }
  // `host-must-sign-in`, `email-not-attendee`, `meeting-too-long`, `meeting-unavailable`: the web
  // page explains each one and can sign the host in.
  if (status === 403 || status === 409 || status === 503) {
    return { kind: "failure", failure: "needs-web" };
  }
  return { kind: "failure", failure: "error" };
}

export async function admitToBooking(input: {
  call: CalVideoBookingCall;
  displayName: string;
  email?: string | null;
  /** The signed-in user's Cal.com access token, so the booking's host joins as host. */
  accessToken?: string | null;
}): Promise<BookingAdmission> {
  const headers: Record<string, string> = {
    "Content-Type": "application/json",
    Accept: "application/json",
  };
  if (input.accessToken) headers.Authorization = `Bearer ${input.accessToken}`;
  const email = input.email?.trim();
  const response = await fetchWithTimeout(
    `${input.call.appOrigin}/api/video/booking-admission/${encodeURIComponent(input.call.bookingUid)}`,
    {
      method: "POST",
      credentials: "include",
      headers,
      // The body schema is strict: an empty email fails it, so it is left out instead.
      body: JSON.stringify(
        email ? { displayName: input.displayName, email } : { displayName: input.displayName }
      ),
    },
    TIMEOUT_MS
  );
  const body = await readJson(response);
  if (!response.ok) return admissionFailure(response.status, body.outcome);
  if (
    typeof body.ticket !== "string" ||
    !body.ticket ||
    typeof body.roomSlug !== "string" ||
    !body.roomSlug
  ) {
    return { kind: "failure", failure: "error" };
  }
  return { kind: "admitted", ticket: body.ticket, roomSlug: body.roomSlug };
}

/**
 * The checkbox the booking's pre-join shows this signed-in person, as the web page would show it
 * to them (`GET <app>/api/video/booking-admission/<uid>/speech-consent`). It identifies the caller
 * as admission does, so a member of the booking's account gets null. Any answer that isn't one
 * reads as null too: the session join still asks, so the box then shows after the first Join.
 */
export async function fetchBookingSpeechConsent(input: {
  call: CalVideoBookingCall;
  accessToken: string;
}): Promise<BookingSpeechConsent | null> {
  const response = await fetchWithTimeout(
    `${input.call.appOrigin}/api/video/booking-admission/${encodeURIComponent(input.call.bookingUid)}/speech-consent`,
    {
      method: "GET",
      // As admission: the same caller, so the same answer about who must tick.
      credentials: "include",
      headers: { Accept: "application/json", Authorization: `Bearer ${input.accessToken}` },
    },
    TIMEOUT_MS
  );
  if (!response.ok) return null;
  return parseSpeechConsent((await readJson(response)).speechConsent);
}

/** What a session join refusal means for the app. */
export function sessionJoinFailure(status: number, body: Record<string, unknown>): JoinFailure {
  const { outcome } = body;
  if (status === 429 || outcome === "rate-limited") return "rate-limited";
  if (status === 404 || status === 410 || outcome === "not-found" || outcome === "meeting-ended") {
    return "not-found";
  }
  if (outcome === "meeting-full") return "full";
  if (outcome === "meeting-too-long" || outcome === "meeting-unavailable") return "needs-web";
  return "error";
}

/** As the web's `speechConsentRefusalFor`: a missing or outdated tick means reload, an unsaved one retry. */
export function speechConsentRefusalFor(reason: unknown): SpeechConsentRefusal | null {
  if (reason === "speech_consent_required" || reason === "speech_consent_stale") return "reload";
  if (reason === "speech_consent_unsaved") return "retry";
  return null;
}

export async function joinBookingSession(input: {
  call: CalVideoBookingCall;
  roomSlug: string;
  ticket: string;
  /** Only a ticked box is sent; the server decides whether this person needed one. */
  speechConsent?: GuestSpeechConsent | null;
}): Promise<BookingSessionJoin> {
  const response = await fetchWithTimeout(
    `${input.call.videoOrigin}/api/rooms/${encodeURIComponent(input.roomSlug)}/ticket-join`,
    {
      method: "POST",
      // The ticket is the whole identity here; a room's `cvi` cookie must not mix in.
      credentials: "omit",
      headers: {
        "Content-Type": "application/json",
        Accept: "application/json",
        Authorization: `Bearer ${input.ticket}`,
      },
      body: JSON.stringify(input.speechConsent ? { speechConsent: input.speechConsent } : {}),
    },
    TIMEOUT_MS
  );
  const body = await readJson(response);
  if (!response.ok) {
    // Asked for a tick and none was sent: show the page's checkbox. If the app couldn't read one,
    // reopening reads the same page, so the call goes to the web pre-join, which has it. Anything
    // else about the tick gets the web's message, so a refusal never loops.
    if (body.reason === "speech_consent_required" && !input.speechConsent) {
      return input.call.speechConsent
        ? { kind: "consent-required" }
        : { kind: "failure", failure: "needs-web" };
    }
    const refusal = speechConsentRefusalFor(body.reason);
    if (refusal) return { kind: "consent-refused", refusal };
    return { kind: "failure", failure: sessionJoinFailure(response.status, body) };
  }
  const parsed = joinGrantSchema.safeParse(body.grant);
  if (!parsed.success || typeof body.roomSlug !== "string" || !body.roomSlug) {
    return { kind: "failure", failure: "error" };
  }
  return { kind: "admitted", grant: parsed.data, roomSlug: body.roomSlug };
}
