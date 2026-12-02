import { readFileSync } from "node:fs";
import path from "node:path";

import { createContractCheck } from "./contract";
import { createHandler, tabsForBooking } from "./handlers";
import { resolveNetworkPolicy } from "./network";
import { MOCK_CLIENT_ID, MOCK_REDIRECT_URIS } from "./seed";
import { MockStore } from "./store";

const BASE = "http://mock.test";
const REDIRECT_URI = MOCK_REDIRECT_URIS[0];
const START = Date.parse("2026-11-25T15:00:00.000Z");

const spec = JSON.parse(
  readFileSync(path.join(__dirname, "../../../docs/api-reference/v2/openapi.json"), "utf8")
);
const contract = createContractCheck(spec);

function setup(options = {}) {
  let now = START;
  const store = new MockStore({
    now: new Date(START),
    appUrl: BASE,
    clock: () => now,
    ...options,
  });
  const handle = createHandler(store);
  const call = async (method, pathname, { token, body, form, headers = {} } = {}) => {
    const init = { method, headers: { ...headers } };
    if (token) init.headers.Authorization = `Bearer ${token}`;
    if (form) {
      init.headers["Content-Type"] = "application/x-www-form-urlencoded";
      init.body = new URLSearchParams(form).toString();
    } else if (body !== undefined) {
      init.headers["Content-Type"] = "application/json";
      init.body = JSON.stringify(body);
    }
    const response = await handle(new Request(`${BASE}${pathname}`, init));
    const text = await response.text();
    let json = null;
    try {
      json = text ? JSON.parse(text) : null;
    } catch {
      json = null;
    }
    return { status: response.status, headers: response.headers, json, text };
  };
  const advance = (ms) => {
    now += ms;
  };
  return { store, handle, call, advance };
}

async function pkcePair() {
  const verifier = "mock-verifier-0123456789-abcdefghijklmnopqrstuvwxyz-ABCDEFG";
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(verifier));
  const challenge = Buffer.from(digest).toString("base64url");
  return { verifier, challenge };
}

async function authorize(call, challenge, overrides = {}) {
  const params = new URLSearchParams({
    client_id: MOCK_CLIENT_ID,
    response_type: "code",
    redirect_uri: REDIRECT_URI,
    state: "state-123",
    code_challenge: challenge,
    code_challenge_method: "S256",
    register: "false",
    ...overrides,
  });
  return call("GET", `/auth/oauth2/authorize?${params}`);
}

async function signIn(call) {
  const { verifier, challenge } = await pkcePair();
  const authorized = await authorize(call, challenge);
  const code = new URL(authorized.headers.get("location")).searchParams.get("code");
  const token = await call("POST", "/api/auth/oauth/token", {
    form: {
      grant_type: "authorization_code",
      client_id: MOCK_CLIENT_ID,
      code,
      redirect_uri: REDIRECT_URI,
      code_verifier: verifier,
    },
  });
  return token.json;
}

describe("mock Cal.com OAuth", () => {
  it("runs the authorization code + PKCE flow the app uses", async () => {
    const { call } = setup();
    const { verifier, challenge } = await pkcePair();

    const authorized = await authorize(call, challenge);
    expect(authorized.status).toBe(302);
    const callback = new URL(authorized.headers.get("location"));
    expect(`${callback.protocol}//${callback.host}${callback.pathname}`).toBe(REDIRECT_URI);
    expect(callback.searchParams.get("state")).toBe("state-123");
    const code = callback.searchParams.get("code");
    expect(code).toBeTruthy();

    const token = await call("POST", "/api/auth/oauth/token", {
      form: {
        grant_type: "authorization_code",
        client_id: MOCK_CLIENT_ID,
        code,
        redirect_uri: REDIRECT_URI,
        code_verifier: verifier,
      },
    });
    expect(token.status).toBe(200);
    expect(token.json).toEqual({
      access_token: expect.stringMatching(/^mock_at_/),
      token_type: "bearer",
      refresh_token: expect.stringMatching(/^mock_rt_/),
      expires_in: 1800,
      scope: "",
    });
    expect(token.headers.get("cache-control")).toBe("no-store");

    const me = await call("GET", "/v2/me", { token: token.json.access_token });
    expect(me.status).toBe(200);
    expect(me.json.data.email).toBe("avery.chen@example.com");

    // A code works once.
    const replay = await call("POST", "/api/auth/oauth/token", {
      form: {
        grant_type: "authorization_code",
        client_id: MOCK_CLIENT_ID,
        code,
        redirect_uri: REDIRECT_URI,
        code_verifier: verifier,
      },
    });
    expect(replay.status).toBe(400);
    expect(replay.json).toEqual({
      error: "invalid_grant",
      error_description: "code_invalid_or_expired",
    });
  });

  it("refuses a wrong code verifier, client or redirect URI like production", async () => {
    const { call } = setup();
    const { challenge } = await pkcePair();

    const authorized = await authorize(call, challenge);
    const code = new URL(authorized.headers.get("location")).searchParams.get("code");
    const wrongVerifier = await call("POST", "/api/auth/oauth/token", {
      form: {
        grant_type: "authorization_code",
        client_id: MOCK_CLIENT_ID,
        code,
        redirect_uri: REDIRECT_URI,
        code_verifier: "not-the-verifier",
      },
    });
    expect(wrongVerifier.status).toBe(400);
    expect(wrongVerifier.json.error).toBe("invalid_grant");

    expect((await authorize(call, challenge, { client_id: "nope" })).status).toBe(400);
    expect(
      (await authorize(call, challenge, { redirect_uri: "https://evil.example.com/cb" })).status
    ).toBe(400);

    const plainPkce = await authorize(call, challenge, { code_challenge_method: "plain" });
    expect(new URL(plainPkce.headers.get("location")).searchParams.get("error_description")).toBe(
      "invalid_code_challenge_method"
    );

    const missingFields = await call("POST", "/api/auth/oauth/token", {
      form: { grant_type: "authorization_code" },
    });
    expect(missingFields.json).toEqual({ error: "invalid_request" });
  });

  it("expires access tokens after 30 minutes and rotates refresh tokens", async () => {
    const { call, advance } = setup();
    const tokens = await signIn(call);

    advance(31 * 60 * 1000);
    const expired = await call("GET", "/v2/me", { token: tokens.access_token });
    expect(expired.status).toBe(401);
    expect(expired.json).toMatchObject({
      status: "error",
      error: { code: "UnauthorizedException" },
    });

    const refreshed = await call("POST", "/api/auth/oauth/refreshToken", {
      form: {
        grant_type: "refresh_token",
        client_id: MOCK_CLIENT_ID,
        refresh_token: tokens.refresh_token,
      },
    });
    expect(refreshed.status).toBe(200);
    expect(refreshed.json.refresh_token).not.toBe(tokens.refresh_token);
    expect((await call("GET", "/v2/me", { token: refreshed.json.access_token })).status).toBe(200);

    const reused = await call("POST", "/api/auth/oauth/refreshToken", {
      form: {
        grant_type: "refresh_token",
        client_id: MOCK_CLIENT_ID,
        refresh_token: tokens.refresh_token,
      },
    });
    expect(reused.status).toBe(400);
    expect(reused.json.error).toBe("invalid_grant");
  });

  it("asks for consent first when started with --consent", async () => {
    const store = new MockStore({ now: new Date(START), appUrl: BASE });
    const handle = createHandler(store, { requireConsent: true });
    const { challenge } = await pkcePair();
    const params = new URLSearchParams({
      client_id: MOCK_CLIENT_ID,
      response_type: "code",
      redirect_uri: REDIRECT_URI,
      state: "s",
      code_challenge: challenge,
      code_challenge_method: "S256",
    });
    const consent = await handle(new Request(`${BASE}/auth/oauth2/authorize?${params}`));
    expect(consent.status).toBe(200);
    expect(await consent.text()).toContain("Allow");
    const denied = await handle(
      new Request(`${BASE}/auth/oauth2/authorize?${params}&decision=deny`)
    );
    expect(new URL(denied.headers.get("location")).searchParams.get("error")).toBe("access_denied");
  });
});

describe("mock Cal.com API v2", () => {
  it("answers 401 without a token, in API v2's error envelope", async () => {
    const { call } = setup();
    const response = await call("GET", "/v2/bookings");
    expect(response.status).toBe(401);
    expect(response.json).toEqual({
      status: "error",
      timestamp: expect.any(String),
      path: "/v2/bookings",
      error: expect.objectContaining({ code: "UnauthorizedException" }),
    });
  });

  it("returns production-shaped responses for every endpoint in the API v2 contract", async () => {
    const { call, store } = setup();
    const { access_token: token } = await signIn(call);
    const pastBooking = store.data.bookings.find((b) => store.data.recordings[b.uid]);
    const pending = store.data.bookings.find((b) => b.status === "pending");
    const upcoming = store.data.bookings.find(
      (b) => b.status === "accepted" && !b.recurringBookingUid && Date.parse(b.start) > START
    );

    const requests = [
      ["GET", "/v2/me"],
      ["PATCH", "/v2/me", { bio: "Updated bio" }],
      ["GET", "/v2/teams"],
      ["GET", "/v2/conferencing"],
      ["GET", "/v2/bookings?status=upcoming&limit=50"],
      ["GET", "/v2/bookings?status=recurring"],
      ["GET", "/v2/bookings?status=past"],
      ["GET", "/v2/bookings?status=cancelled"],
      ["GET", "/v2/bookings?status=unconfirmed"],
      ["GET", `/v2/bookings/${upcoming.uid}`],
      ["GET", `/v2/bookings/${pastBooking.uid}/recordings`],
      ["GET", `/v2/bookings/${pastBooking.uid}/transcripts`],
      ["GET", `/v2/bookings/${pastBooking.uid}/conferencing-sessions`],
      [
        "POST",
        `/v2/bookings/${pastBooking.uid}/mark-absent`,
        { attendees: [{ email: pastBooking.attendees[0].email, absent: true }] },
      ],
      [
        "POST",
        `/v2/bookings/${upcoming.uid}/guests`,
        { guests: [{ email: "new.guest@example.com", name: "New Guest" }] },
      ],
      [
        "PATCH",
        `/v2/bookings/${upcoming.uid}/location`,
        { location: { type: "address", address: "1 Main St" } },
      ],
      ["POST", `/v2/bookings/${pending.uid}/confirm`],
      [
        "POST",
        `/v2/bookings/${upcoming.uid}/reschedule`,
        { start: new Date(START + 9 * 86400000).toISOString(), reschedulingReason: "Moved" },
      ],
      ["GET", "/v2/event-types?sortCreatedAt=desc"],
      ["GET", "/v2/event-types/5001"],
      ["POST", "/v2/event-types", { title: "New Link", slug: "new-link", lengthInMinutes: 25 }],
      ["PATCH", "/v2/event-types/5001", { title: "15 Min Hello", hidden: true }],
      ["GET", "/v2/event-types/5009/private-links"],
      ["POST", "/v2/event-types/5009/private-links", { maxUsageCount: 3 }],
      ["GET", "/v2/event-types/5004/webhooks"],
      [
        "POST",
        "/v2/event-types/5004/webhooks",
        { subscriberUrl: "https://hooks.example.com/x", triggers: ["BOOKING_CREATED"] },
      ],
      ["GET", "/v2/schedules"],
      ["GET", "/v2/schedules/2001"],
      [
        "POST",
        "/v2/schedules",
        {
          name: "Mornings",
          timeZone: "America/New_York",
          isDefault: false,
          availability: [{ days: ["Monday"], startTime: "07:00", endTime: "10:00" }],
        },
      ],
      ["PATCH", "/v2/schedules/2002", { name: "Evenings" }],
      ["DELETE", "/v2/schedules/2003"],
      ["GET", "/v2/webhooks"],
      [
        "POST",
        "/v2/webhooks",
        {
          subscriberUrl: "https://hooks.example.com/y",
          triggers: ["BOOKING_CANCELLED"],
          active: true,
        },
      ],
      ["DELETE", "/v2/event-types/5008"],
    ];

    const failures = [];
    let checked = 0;
    for (const [method, url, body] of requests) {
      const response = await call(method, url, { token, body });
      if (response.status >= 400) {
        failures.push(`${method} ${url} -> ${response.status} ${response.text.slice(0, 200)}`);
        continue;
      }
      const errors = contract.validate(
        new URL(`${BASE}${url}`).pathname,
        method,
        response.status,
        response.json
      );
      if (errors === null) continue;
      checked += 1;
      if (errors.length) failures.push(`${method} ${url}:\n  ${errors.slice(0, 6).join("\n  ")}`);
    }
    expect(failures).toEqual([]);
    expect(checked).toBeGreaterThanOrEqual(30);
  });

  it("files bookings into production's tabs and pages them like production", async () => {
    const { call, store } = setup();
    const { access_token: token } = await signIn(call);
    const tabs = ["upcoming", "recurring", "past", "cancelled", "unconfirmed"];
    for (const tab of tabs) {
      const response = await call("GET", `/v2/bookings?status=${tab}`, { token });
      expect(response.json.data.length).toBeGreaterThan(0);
      for (const booking of response.json.data) {
        expect(tabsForBooking(booking, START)).toContain(tab);
      }
    }
    // A recurring series in "upcoming" shows only accepted occurrences; pending ones only in "unconfirmed".
    const unconfirmed = await call("GET", "/v2/bookings?status=unconfirmed", { token });
    expect(unconfirmed.json.data.every((b) => b.status === "pending")).toBe(true);

    const page = await call("GET", "/v2/bookings?take=5&skip=5&sortStart=asc", { token });
    expect(page.json.data).toHaveLength(5);
    expect(page.json.pagination).toMatchObject({
      returnedItems: 5,
      itemsPerPage: 5,
      currentPage: 2,
      totalItems: store.data.bookings.length,
      hasPreviousPage: true,
    });
    expect((await call("GET", "/v2/bookings?take=251", { token })).status).toBe(400);
    expect((await call("GET", "/v2/bookings?status=everything", { token })).status).toBe(400);
  });

  it("changes state on mutations and refuses impossible ones", async () => {
    const { call, store } = setup();
    const { access_token: token } = await signIn(call);
    const pending = store.data.bookings.find((b) => b.status === "pending");

    const declined = await call("POST", `/v2/bookings/${pending.uid}/decline`, {
      token,
      body: { reason: "Busy" },
    });
    expect(declined.json.data.status).toBe("rejected");
    expect((await call("POST", `/v2/bookings/${pending.uid}/confirm`, { token })).status).toBe(400);

    const upcoming = (await call("GET", "/v2/bookings?status=upcoming", { token })).json.data[0];
    const cancelled = await call("POST", `/v2/bookings/${upcoming.uid}/cancel`, {
      token,
      body: { cancellationReason: "Can't make it" },
    });
    expect(cancelled.json.data).toMatchObject({
      status: "cancelled",
      cancellationReason: "Can't make it",
    });
    expect(
      (await call("POST", `/v2/bookings/${upcoming.uid}/cancel`, { token, body: {} })).status
    ).toBe(400);
    const cancelledTab = (await call("GET", "/v2/bookings?status=cancelled", { token })).json.data;
    expect(cancelledTab.map((b) => b.uid)).toContain(upcoming.uid);

    expect((await call("GET", "/v2/bookings/does-not-exist", { token })).json.error.code).toBe(
      "NotFoundException"
    );
    expect((await call("DELETE", "/v2/schedules/2001", { token })).status).toBe(400);
  });

  it("serves Cal Events in the shapes the app reads", async () => {
    const { call } = setup();
    const { access_token: token } = await signIn(call);

    const upcoming = await call("GET", "/v2/events?status=upcoming&limit=25", {
      token,
      headers: { "cal-api-version": "2026-05-01" },
    });
    expect(upcoming.json.data.map((e) => e.uuid)).toEqual(
      expect.arrayContaining(["evt-design-meetup", "evt-paid-workshop", "evt-cancelled-picnic"])
    );
    expect(upcoming.json.pagination).toEqual({ nextCursor: null, hasMore: false });
    expect(
      (await call("GET", "/v2/events?status=draft", { token })).json.data.map((e) => e.uuid)
    ).toEqual(["evt-draft-retreat"]);

    const firstPage = await call(
      "GET",
      "/v2/events/evt-design-meetup/bookings?limit=5&status=CONFIRMED,PENDING_APPROVAL",
      { token }
    );
    expect(firstPage.json.data).toHaveLength(5);
    expect(firstPage.json.pagination.hasMore).toBe(true);
    const secondPage = await call(
      "GET",
      `/v2/events/evt-design-meetup/bookings?limit=5&status=CONFIRMED,PENDING_APPROVAL&cursor=${firstPage.json.pagination.nextCursor}`,
      { token }
    );
    expect(secondPage.json.data).toHaveLength(5);

    const counts = await call("GET", "/v2/events/evt-design-meetup/registrations/counts", {
      token,
    });
    expect(counts.json.data).toMatchObject({
      confirmed: 7,
      pendingApproval: 3,
      waitlisted: 1,
      declined: 1,
    });

    const approved = await call(
      "POST",
      "/v2/events/evt-design-meetup/registrations/evt-design-meetup-reg-07/approve",
      { token }
    );
    expect(approved.json.data.kind).toBe("approved");

    const checkIn = await call("POST", "/v2/events/evt-design-meetup/check-ins", {
      token,
      body: { checkInToken: "ticket:evt-design-meetup-reg-00" },
    });
    expect(checkIn.json.data.kind).toBe("checked_in");
    const again = await call(
      "POST",
      "/v2/events/evt-design-meetup/registrations/evt-design-meetup-reg-00/check-in",
      { token }
    );
    expect(again.json.data.kind).toBe("already_checked_in");

    const created = await call("POST", "/v2/events", {
      token,
      body: {
        title: "Lunch & Learn",
        startTime: new Date(START + 3 * 86400000).toISOString(),
        endTime: new Date(START + 3 * 86400000 + 3600000).toISOString(),
        timeZone: "America/New_York",
        visibility: "PUBLIC",
        requiresApproval: false,
      },
    });
    expect(created.status).toBe(201);
    expect(created.json.data.publishedAt).toBeNull();
    expect(
      (await call("POST", `/v2/events/${created.json.data.uuid}/publish`, { token })).status
    ).toBe(400);
  });

  it("records requests to routes it doesn't implement", async () => {
    const { call, store } = setup();
    const { access_token: token } = await signIn(call);
    const response = await call("GET", "/v2/organizations/1/teams", { token });
    expect(response.status).toBe(404);
    expect(store.unhandled).toEqual([
      expect.objectContaining({ method: "GET", path: "/v2/organizations/1/teams" }),
    ]);
  });
});


describe("mock server review regressions", () => {
  it("does not partially mutate a booking when guests or absence updates are invalid", async () => {
    const { call, store } = setup();
    const { access_token: token } = await signIn(call);
    const booking = store.data.bookings[0];
    const original = JSON.stringify(booking);
    const base = `/v2/bookings/${booking.uid}`;
    for (const guests of [
      [{ email: "new@example.com" }, { email: "invalid" }],
      [{ email: "new@example.com" }, { email: "NEW@example.com" }],
    ]) {
      expect((await call("POST", `${base}/guests`, { token, body: { guests } })).status).toBe(400);
      expect(JSON.stringify(booking)).toBe(original);
    }
    expect((await call("POST", `${base}/mark-absent`, {
      token,
      body: { host: true, attendees: [{ email: booking.attendees[0].email, absent: true }, { email: "unknown@example.com", absent: true }] },
    })).status).toBe(400);
    expect(JSON.stringify(booking)).toBe(original);
  });

  it("accepts only one overlapping reschedule and does not reject an accepted booking", async () => {
    const { call, store } = setup();
    const { access_token: token } = await signIn(call);
    const booking = store.data.bookings.find((item) => item.status === "pending");
    const base = `/v2/bookings/${booking.uid}`;
    const decisions = await Promise.all([
      call("POST", `${base}/confirm`, { token }),
      call("POST", `${base}/decline`, { token, body: {} }),
    ]);
    expect(decisions.map((result) => result.status).sort()).toEqual([200, 400]);
    expect(booking.status).toBe("accepted");
    const body = { start: new Date(START + 86400000).toISOString() };
    const attempts = await Promise.all([
      call("POST", `${base}/reschedule`, { token, body }),
      call("POST", `${base}/reschedule`, { token, body }),
    ]);
    expect(attempts.map((result) => result.status).sort()).toEqual([201, 400]);
    expect(store.data.bookings.filter((item) => item.rescheduledFromUid === booking.uid)).toHaveLength(1);
  });

  it("creates event types after all seed types are deleted without reusing IDs", async () => {
    const { call, store } = setup();
    const { access_token: token } = await signIn(call);
    const ids = store.data.eventTypes.map((item) => item.id);
    for (const id of ids) expect((await call("DELETE", `/v2/event-types/${id}`, { token })).status).toBe(200);
    const created = await call("POST", "/v2/event-types", {
      token, body: { title: "New", slug: "new", lengthInMinutes: 30 },
    });
    expect(created.status).toBe(201);
    expect(created.json.data.id).toBeGreaterThan(Math.max(...ids));
    expect(store.data.privateLinks).toHaveLength(0);
  });

  it("rejects bad cursors, dates and profile edits without changing data", async () => {
    const { call, store } = setup();
    const { access_token: token } = await signIn(call);
    expect((await call("GET", "/v2/events?limit=1.5", { token })).status).toBe(400);
    expect((await call("GET", "/v2/events?cursor=%25%25%25", { token })).status).toBe(400);
    const link = store.data.privateLinks[0];
    const linkPath = `/v2/event-types/${link.eventTypeId}/private-links`;
    expect((await call("POST", linkPath, { token, body: { expiresAt: "invalid" } })).status).toBe(400);
    const oldLink = JSON.stringify(link);
    expect((await call("PATCH", `${linkPath}/${link.linkId}`, { token, body: { expiresAt: "invalid" } })).status).toBe(400);
    expect(JSON.stringify(link)).toBe(oldLink);
    const oldProfile = JSON.stringify(store.data.me);
    expect((await call("PATCH", "/v2/me", { token, body: { name: "Changed", defaultScheduleId: 99999 } })).status).toBe(404);
    expect(JSON.stringify(store.data.me)).toBe(oldProfile);
  });

  it("keeps roster counts authoritative and preserves event milliseconds", async () => {
    const { call, store } = setup();
    const { access_token: token } = await signIn(call);
    const base = "/v2/events/evt-design-meetup";
    const patch = await call("PATCH", base, { token, body: { capacity: 7, confirmedCount: 0 } });
    expect(patch.json.data.confirmedCount).toBe(7);
    const result = await call("POST", `${base}/registrations/evt-design-meetup-reg-07/approve`, { token });
    expect(result.json.data.kind).toBe("full");
    const created = await call("POST", "/v2/events", {
      token, body: { title: "Short", startTime: "2026-11-29T12:00:00.100Z", endTime: "2026-11-29T12:00:00.900Z" },
    });
    expect(created.status).toBe(201);
    expect(created.json.data.startTime).toBe("2026-11-29T12:00:00.100Z");
    expect(created.json.data.endTime).toBe("2026-11-29T12:00:00.900Z");
    const event = store.data.calEvents.find((item) => item.uuid === "evt-design-meetup");
    event.paymentsEnabled = true;
    event.capacity = null;
    const paid = await call("POST", `${base}/registrations/approve-all`, { token });
    expect(paid.json.data).toEqual({ kind: "started", total: 3 });
    expect(store.data.calEventRegistrations[event.uuid].filter((item) => item.status === "PENDING_PAYMENT")).toHaveLength(3);
  });

  it("returns OAuth errors for malformed JSON and renders mock media", async () => {
    const { handle, call } = setup();
    for (const endpoint of ["token", "refreshToken", "revoke"]) {
      const response = await handle(new Request(`${BASE}/api/auth/oauth/${endpoint}`, {
        method: "POST", headers: { "Content-Type": "application/json" }, body: "{",
      }));
      expect(response.status).toBe(400);
      expect((await response.json()).error).toBe("invalid_request");
    }
    const { access_token: token } = await signIn(call);
    const upload = await call("POST", "/v2/events/evt-design-meetup/cover-image", { token });
    const image = await handle(new Request(upload.json.data.coverImageUrl));
    expect(image.headers.get("content-type")).toBe("image/png");
    expect(Array.from(new Uint8Array(await image.arrayBuffer()).slice(0, 8))).toEqual([137, 80, 78, 71, 13, 10, 26, 10]);
  });

  it("preserves concurrent webhook edits and never edits a deleted webhook", async () => {
    const { call, store } = setup();
    const { access_token: token } = await signIn(call);
    for (const hooks of [store.data.webhooks, store.data.eventTypeWebhooks]) {
      const hook = hooks[0];
      const base = hook.eventTypeId
        ? `/v2/event-types/${hook.eventTypeId}/webhooks/${hook.id}`
        : `/v2/webhooks/${hook.id}`;
      const updates = await Promise.all([
        call("PATCH", base, { token, body: { active: false } }),
        call("PATCH", base, { token, body: { payloadTemplate: "updated" } }),
      ]);
      expect(updates.map((response) => response.status)).toEqual([200, 200]);
      const updated = hooks.find((item) => item.id === hook.id);
      expect(updated).toMatchObject({ active: false, payloadTemplate: "updated" });
      const outcomes = await Promise.all([
        call("PATCH", base, { token, body: { active: true } }),
        call("DELETE", base, { token }),
      ]);
      expect(outcomes.map((response) => response.status)).toEqual([404, 200]);
    }
  });


  it("requires the network sign-in key even with an allow decision", async () => {
    const store = new MockStore({ now: new Date(START) });
    const handle = createHandler(store, { networkKey: "network-test", operatorKey: "operator-test" });
    const { verifier, challenge } = await pkcePair();
    const params = new URLSearchParams({
      client_id: MOCK_CLIENT_ID, response_type: "code", redirect_uri: REDIRECT_URI,
      state: "test", code_challenge: challenge, code_challenge_method: "S256", decision: "allow",
    });
    const url = `${BASE}/auth/oauth2/authorize?${params}`;
    expect((await handle(new Request(url))).status).toBe(200);
    expect(store.codes.size).toBe(0);
    for (const networkKey of ["wrong", "operator-test"]) {
      const response = await handle(new Request(url, {
        method: "POST", body: new URLSearchParams({ networkKey }),
      }));
      expect(response.status).toBe(403);
    }
    expect(store.codes.size).toBe(0);
    const accepted = await handle(new Request(url, {
      method: "POST", body: new URLSearchParams({ networkKey: "network-test" }),
    }));
    expect(accepted.status).toBe(302);
    const code = new URL(accepted.headers.get("location")).searchParams.get("code");
    const tokenResponse = await handle(new Request(`${BASE}/api/auth/oauth/token`, {
      method: "POST", body: new URLSearchParams({
        grant_type: "authorization_code", client_id: MOCK_CLIENT_ID, code,
        redirect_uri: REDIRECT_URI, code_verifier: verifier,
      }),
    }));
    expect(tokenResponse.status).toBe(200);
    const tokens = await tokenResponse.json();
    expect((await handle(new Request(`${BASE}/v2/me`, {
      headers: { Authorization: `Bearer ${tokens.access_token}` },
    }))).status).toBe(200);
    expect((await handle(new Request(`${BASE}/__mock/state`))).status).toBe(403);
    expect((await handle(new Request(`${BASE}/__mock/state`, {
      headers: { "X-Mock-Operator-Key": "operator-test" },
    }))).status).toBe(200);
  });

  it.each(["reset", "expire-tokens"])("rejects a mutation begun before %s", async (operation) => {
    const store = new MockStore({ now: new Date(START) });
    const handle = createHandler(store, { operatorKey: "operator-test" });
    const { access } = store.issueTokens(MOCK_CLIENT_ID, Number(store.data.me.id));
    const original = store.data.me.name;
    const generation = store.generation;
    const barrier = await handle(new Request(`${BASE}/__mock/${operation}`, {
      method: "POST", headers: { "X-Mock-Operator-Key": "operator-test" },
    }));
    expect(barrier.status).toBe(200);
    const late = await handle(new Request(`${BASE}/v2/me`, {
      method: "PATCH",
      headers: { Authorization: `Bearer ${access.token}`, "Content-Type": "application/json" },
      body: JSON.stringify({ name: "stale write" }),
    }), generation);
    expect(late.status).toBe(409);
    expect(store.data.me.name).toBe(original);
    const next = await handle(new Request(`${BASE}/v2/me`, {
      headers: { Authorization: `Bearer ${access.token}` },
    }));
    expect(next.status).toBe(operation === "reset" ? 200 : 401);
  });



  it.each([
    ["POST", "/api/auth/oauth/unknown"],
    ["PATCH", "/api/auth/oauth/token"],
    ["PUT", "/api/auth/oauth/refreshToken"],
    ["POST", "/auth/oauth2/authorize"],
  ])("rejects unsupported OAuth operation %s %s before decoding", async (method, pathname) => {
    const { handle } = setup();
    const request = new Request(`${BASE}${pathname}`, {
      method, headers: { "Content-Type": "application/json" }, body: "{",
    });
    request.text = jest.fn(async () => { throw new Error("Body should not be read"); });
    const response = await handle(request);
    expect(response.status).toBe(404);
    expect((await response.json()).error).toBe("invalid_request");
    expect(request.text).not.toHaveBeenCalled();
    expect(response.headers.get("location")).toBeNull();
  });

  it.each(["reset", "expire-tokens"])("completes a valid one-time code exchange across %s", async (operation) => {
    const store = new MockStore({ now: new Date(START), appUrl: BASE });
    const handle = createHandler(store, { operatorKey: "operator-test" });
    const { verifier, challenge } = await pkcePair();
    const query = new URLSearchParams({
      client_id: MOCK_CLIENT_ID, response_type: "code", redirect_uri: REDIRECT_URI,
      state: "test", code_challenge: challenge, code_challenge_method: "S256",
    });
    const authorization = await handle(new Request(`${BASE}/auth/oauth2/authorize?${query}`));
    expect(authorization.status).toBe(302);
    const code = new URL(authorization.headers.get("location")).searchParams.get("code");
    const exchange = () => new Request(`${BASE}/api/auth/oauth/token`, {
      method: "POST", body: new URLSearchParams({
        grant_type: "authorization_code", client_id: MOCK_CLIENT_ID,
        redirect_uri: REDIRECT_URI, code_verifier: verifier, code,
      }),
    });
    const request = exchange();
    const read = request.text.bind(request);
    request.text = async () => {
      const body = await read();
      const barrier = await handle(new Request(`${BASE}/__mock/${operation}`, {
        method: "POST", headers: { "X-Mock-Operator-Key": "operator-test" },
      }));
      expect(barrier.status).toBe(200);
      return body;
    };
    const exchanged = await handle(request);
    expect(exchanged.status).toBe(200);
    const tokens = await exchanged.json();
    expect(store.userForAccessToken(tokens.access_token)).toBe(Number(store.data.me.id));
    expect(store.codes.has(code)).toBe(false);
    const replay = await handle(exchange());
    expect(replay.status).toBe(400);
    expect((await replay.json()).error).toBe("invalid_grant");
  });

  it.each(["reset", "expire-tokens"])("keeps refresh and revocation valid across %s", async (operation) => {
    const store = new MockStore({ now: new Date(START) });
    const handle = createHandler(store, { operatorKey: "operator-test" });
    const userId = Number(store.data.me.id);
    const { refresh } = store.issueTokens(MOCK_CLIENT_ID, userId);
    const toRevoke = store.issueTokens(MOCK_CLIENT_ID, userId);
    const generation = store.generation;
    expect((await handle(new Request(`${BASE}/__mock/${operation}`, {
      method: "POST", headers: { "X-Mock-Operator-Key": "operator-test" },
    }))).status).toBe(200);

    const refreshRequest = () => new Request(`${BASE}/api/auth/oauth/refreshToken`, {
      method: "POST",
      body: new URLSearchParams({
        grant_type: "refresh_token", client_id: MOCK_CLIENT_ID, refresh_token: refresh.token,
      }),
    });
    const renewed = await handle(refreshRequest(), generation);
    expect(renewed.status).toBe(200);
    const tokens = await renewed.json();
    expect(store.userForAccessToken(tokens.access_token)).toBe(userId);
    expect(store.refreshTokens.has(refresh.token)).toBe(false);
    expect((await handle(refreshRequest(), generation)).status).toBe(400);

    for (const token of [toRevoke.access.token, toRevoke.refresh.token]) {
      const revoked = await handle(new Request(`${BASE}/api/auth/oauth/revoke`, {
        method: "POST", body: new URLSearchParams({ token }),
      }), generation);
      expect(revoked.status).toBe(200);
    }
    expect(store.accessTokens.has(toRevoke.access.token)).toBe(false);
    expect(store.refreshTokens.has(toRevoke.refresh.token)).toBe(false);
  });

  it.each([
    ["/v2/me", undefined, 401],
    ["/v2/me", "invalid-token", 401],
    ["/v2/not-implemented", "invalid-token", 404],
  ])("rejects %s before decoding an invalid body", async (pathname, token, status) => {
    const { handle } = setup();
    const request = new Request(`${BASE}${pathname}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json", ...(token ? { Authorization: `Bearer ${token}` } : {}) },
      body: "{",
    });
    request.text = jest.fn(async () => { throw new Error("Body should not be read"); });
    expect((await handle(request)).status).toBe(status);
    expect(request.text).not.toHaveBeenCalled();
  });

  it("rechecks credentials revoked while a valid body is being parsed", async () => {
    const { handle, store } = setup();
    const { access } = store.issueTokens(MOCK_CLIENT_ID, Number(store.data.me.id));
    const original = store.data.me.name;
    const request = new Request(`${BASE}/v2/me`, {
      method: "PATCH",
      headers: { Authorization: `Bearer ${access.token}`, "Content-Type": "application/json" },
      body: JSON.stringify({ name: "revoked write" }),
    });
    const read = request.text.bind(request);
    request.text = async () => {
      const result = await read();
      const revoked = await handle(new Request(`${BASE}/api/auth/oauth/revoke`, {
        method: "POST", body: new URLSearchParams({ token: access.token }),
      }));
      expect(revoked.status).toBe(200);
      return result;
    };
    expect((await handle(request)).status).toBe(401);
    expect(store.data.me.name).toBe(original);
  });

  it("requires explicit plaintext opt-in and protects HTTPS tunnel sign-in", () => {
    expect(resolveNetworkPolicy("127.0.0.1", "http://127.0.0.1:4010", false))
      .toEqual({ requireNetworkKey: false, plaintext: false });
    expect(resolveNetworkPolicy("::1", "http://[::1]:4010", false))
      .toEqual({ requireNetworkKey: false, plaintext: false });
    expect(() => resolveNetworkPolicy("0.0.0.0", "http://10.0.2.2:4010", false))
      .toThrow("--allow-insecure-lan");
    expect(() => resolveNetworkPolicy("0.0.0.0", "https://mock.example.test", false))
      .toThrow("--allow-insecure-lan");
    expect(resolveNetworkPolicy("0.0.0.0", "http://10.0.2.2:4010", true))
      .toEqual({ requireNetworkKey: true, plaintext: true });
    expect(() => resolveNetworkPolicy("127.0.0.1", "http://mock.example.test", false))
      .toThrow("--allow-insecure-lan");
    expect(resolveNetworkPolicy("127.0.0.1", "https://mock.example.test", false))
      .toEqual({ requireNetworkKey: true, plaintext: false });
  });

  it("checks bearer expiry after body parsing", async () => {
    let now = START;
    const store = new MockStore({ clock: () => now, accessTokenTtlSeconds: 1 });
    const handle = createHandler(store);
    const { access } = store.issueTokens(MOCK_CLIENT_ID, Number(store.data.me.id));
    const request = new Request(`${BASE}/v2/me`, {
      method: "PATCH",
      headers: { Authorization: `Bearer ${access.token}`, "Content-Type": "application/json" },
      body: JSON.stringify({ name: "expired write" }),
    });
    const original = store.data.me.name;
    const read = request.text.bind(request);
    request.text = async () => {
      const result = await read();
      now += 2000;
      return result;
    };
    expect((await handle(request)).status).toBe(401);
    expect(store.data.me.name).toBe(original);
  });

  it("requires a distinct operator key and redacts webhook secrets", async () => {
    const store = new MockStore({ clock: () => START, timeZone: "Asia/Tokyo" });
    const handle = createHandler(store, { operatorKey: "operator-test" });
    expect(store.data.meta.now).toBe(new Date(START).toISOString());
    expect(store.data.schedules[0].overrides[1].date).toBe("2026-12-12");
    expect(() => new MockStore({ accessTokenTtlSeconds: 0 })).toThrow();
    store.data.webhooks[0].secret = "private-value";
    for (const endpoint of ["seed", "reset", "expire-tokens"]) {
      const response = await handle(new Request(`${BASE}/__mock/${endpoint}`, {
        method: endpoint === "seed" ? "GET" : "POST", headers: { Authorization: "Bearer normal-token" },
      }));
      expect(response.status).toBe(403);
    }
    const seed = await handle(new Request(`${BASE}/__mock/seed`, { headers: { "X-Mock-Operator-Key": "operator-test" } }));
    expect(seed.status).toBe(200);
    expect(await seed.text()).not.toContain("private-value");
  });
});

describe("the app's API client against the mock", () => {
  let mock;

  beforeAll(async () => {
    mock = setup();
    const tokens = await signIn(mock.call);
    jest.resetModules();
    jest.doMock("@/utils/region", () => ({
      ...jest.requireActual("@/utils/region"),
      getCalApiUrl: () => BASE,
      getCalAppUrl: () => BASE,
    }));
    global.fetch = (input, init) => mock.handle(new Request(input, init));
    const { CalComAPIService } = require("@/services/calcom");
    CalComAPIService.setAccessToken(tokens.access_token, tokens.refresh_token);
    mock.api = CalComAPIService;
  });

  afterAll(() => {
    delete global.fetch;
    jest.dontMock("@/utils/region");
  });

  it("loads every tab's data", async () => {
    const { api } = mock;
    const profile = await api.getUserProfile();
    expect(profile.username).toBe("avery");

    const upcoming = await api.getBookings({ status: ["upcoming"], limit: 50 });
    expect(upcoming.length).toBeGreaterThan(10);
    const unconfirmed = await api.getBookings({ status: ["unconfirmed"], limit: 50 });
    expect(unconfirmed.every((b) => b.status === "pending")).toBe(true);
    const between = await api.getBookingsBetween({
      afterStart: new Date(START - 7 * 86400000).toISOString(),
      beforeEnd: new Date(START + 14 * 86400000).toISOString(),
    });
    expect(between.length).toBeGreaterThan(upcoming.length / 2);

    const eventTypes = await api.getEventTypes();
    expect(eventTypes[0].id).toBe(5009); // sortCreatedAt=desc
    expect((await api.getSchedules()).length).toBe(3);
    expect((await api.getTeams()).length).toBe(2);

    const events = await api.getCalEvents(null, "upcoming");
    expect(events.events.find((e) => e.uuid === "evt-cancelled-picnic").status).toBe("cancelled");
    const roster = await api.getCalEventRoster("evt-design-meetup");
    expect(roster).toHaveLength(12);
  });

  it("refreshes an expired token through the app's own refresh path", async () => {
    const { api, store, call } = mock;
    api.setRefreshTokenFunction(async (refreshToken) => {
      const refreshed = await call("POST", "/api/auth/oauth/refreshToken", {
        form: {
          grant_type: "refresh_token",
          client_id: MOCK_CLIENT_ID,
          refresh_token: refreshToken,
        },
      });
      return {
        accessToken: refreshed.json.access_token,
        refreshToken: refreshed.json.refresh_token,
        expiresAt: Date.now() + refreshed.json.expires_in * 1000,
      };
    });
    const persisted = [];
    api.setTokenRefreshCallback(async (accessToken) => {
      persisted.push(accessToken);
    });
    store.expireAccessTokens();
    const schedules = await api.getSchedules();
    expect(persisted).toEqual([expect.stringMatching(/^mock_at_/)]);
    expect(schedules.length).toBe(3);
  });
});
