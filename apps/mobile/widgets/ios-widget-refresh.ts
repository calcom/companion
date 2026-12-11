import { getAuthGeneration, runAuthTransition } from "@/services/calcom/auth";
import { getBookingParticipation } from "@/services/calcom/bookings";
import { readIOSOAuthSession, refreshIOSOAuthSession } from "@/services/ios-oauth-session";
import { createCalComOAuthService } from "@/services/oauthService";
import type { GetBookingsResponse } from "@/services/types/bookings.types";
import { getBookingsNotEnded } from "@/utils/bookings-utils";
import { fetchWithTimeout } from "@/utils/network";
import { getCalApiUrl } from "@/utils/region";
import { writeIOSWidgetBookings } from "@/utils/widgetStorage.ios";

export async function refreshIOSWidgetBookings(): Promise<void> {
  const generation = getAuthGeneration();
  const session = await readIOSOAuthSession();
  if (!session || generation !== getAuthGeneration()) return;

  const service = createCalComOAuthService({}, session.region);
  let tokens = session.tokens;
  const renew = async () => {
    if (tokens.refreshToken) {
      tokens = await refreshIOSOAuthSession(service, tokens.refreshToken, generation);
    }
  };

  const baseUrl = `${getCalApiUrl(session.region)}/v2`;
  const request = (path: string, version: string) =>
    fetchWithTimeout(
      `${baseUrl}${path}`,
      {
        headers: { Authorization: `Bearer ${tokens.accessToken}`, "cal-api-version": version },
      },
      10_000
    );
  const fetchBookings = () =>
    request("/bookings?status=upcoming&sortStart=asc&take=50", "2024-08-13");
  const renewed = Boolean(tokens.refreshToken && service.isTokenExpired(tokens));
  if (renewed) await renew();
  let response = await fetchBookings();
  if (response.status === 401 && tokens.refreshToken && !renewed) {
    await renew();
    response = await fetchBookings();
  }
  if (!response.ok) throw new Error("Could not fetch widget bookings");
  const { data } = (await response.json()) as GetBookingsResponse;
  if (!Array.isArray(data)) throw new Error("Invalid widget bookings response");

  const profile = await request("/me", "2024-06-11");
  if (!profile.ok) throw new Error("Could not fetch widget booking owner");
  const { data: user } = (await profile.json()) as { data: { id: number; email: string } };
  const bookings = getBookingsNotEnded(
    data.filter((booking) => getBookingParticipation(booking, user.id, user.email).isParticipating)
  );

  await runAuthTransition(async () => {
    const current = await readIOSOAuthSession();
    if (
      generation === getAuthGeneration() &&
      current?.region === session.region &&
      current.tokens.accessToken === tokens.accessToken
    ) {
      writeIOSWidgetBookings(bookings);
    }
  });
}
