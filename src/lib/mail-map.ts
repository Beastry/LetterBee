import { cityOptions, type CityOption } from "./cities";
import type { MailLetterStatus } from "./mail-store";

export type MapPostOffice = {
  id: string;
  name: string;
  cityId: string;
  cityName: string;
  latitude: number;
  longitude: number;
};

export type MapTransitPhase = "on_the_way" | "arrived";

export type MapTransitRoute = {
  letterId: string;
  phase: MapTransitPhase;
  phaseLabel: "还在路上" | "已到达";
  direction: "outbound" | "inbound";
  directionLabel: "寄出" | "来信";
  senderPostOfficeId: string;
  recipientPostOfficeId: string;
  senderPostOfficeName: string;
  recipientPostOfficeName: string;
  senderCityName: string;
  recipientCityName: string;
  deliveredAt?: string;
};

export type MapTransitLetter = {
  id: string;
  senderId: string;
  recipientId?: string;
  status: MailLetterStatus;
  senderPostOfficeId?: string;
  recipientPostOfficeId?: string;
  deliveredAt?: string;
};

export type ProjectedPostOffice = MapPostOffice & {
  x: number;
  y: number;
};

const PHASE_LABEL = {
  on_the_way: "还在路上",
  arrived: "已到达",
} as const;

export function listMapPostOffices(
  cities: readonly CityOption[] = cityOptions,
): MapPostOffice[] {
  return cities.flatMap((city) =>
    city.postOffices.map((office) => ({
      id: office.id,
      name: office.name,
      cityId: city.id,
      cityName: city.name,
      latitude: office.latitude,
      longitude: office.longitude,
    })),
  );
}

function locatePostOffice(postOfficeId: string, cities: readonly CityOption[]) {
  for (const city of cities) {
    const office = city.postOffices.find((item) => item.id === postOfficeId);
    if (office) return { city, office };
  }
  return undefined;
}

function phaseFor(
  letter: MapTransitLetter,
  now: Date,
): MapTransitPhase | undefined {
  const arrivedByClock =
    letter.deliveredAt !== undefined &&
    Number.isFinite(Date.parse(letter.deliveredAt)) &&
    now.getTime() >= Date.parse(letter.deliveredAt);

  if (letter.status === "IN_TRANSIT" || letter.status === "POSTED") {
    return arrivedByClock ? "arrived" : "on_the_way";
  }
  if (letter.status === "DELIVERED") return "arrived";
  return undefined;
}

/**
 * Routes the signed-in user may see on the map.
 * Callers should pass mailbox letters after the existing arrival promotion.
 * The result has no letter body, rich document, or media.
 * Opened letters leave the transit list. Pending invites have no route.
 */
export function mapTransitRoutes(
  letters: readonly MapTransitLetter[],
  userId: string,
  now: Date = new Date(),
  cities: readonly CityOption[] = cityOptions,
): MapTransitRoute[] {
  const routes: MapTransitRoute[] = [];

  for (const letter of letters) {
    const outbound = letter.senderId === userId;
    const inbound = letter.recipientId === userId && !outbound;
    if (!outbound && !inbound) continue;

    const phase = phaseFor(letter, now);
    if (!phase) continue;
    if (!letter.senderPostOfficeId || !letter.recipientPostOfficeId) continue;

    const from = locatePostOffice(letter.senderPostOfficeId, cities);
    const to = locatePostOffice(letter.recipientPostOfficeId, cities);
    if (!from || !to) continue;

    routes.push({
      letterId: letter.id,
      phase,
      phaseLabel: PHASE_LABEL[phase],
      direction: outbound ? "outbound" : "inbound",
      directionLabel: outbound ? "寄出" : "来信",
      senderPostOfficeId: from.office.id,
      recipientPostOfficeId: to.office.id,
      senderPostOfficeName: from.office.name,
      recipientPostOfficeName: to.office.name,
      senderCityName: from.city.name,
      recipientCityName: to.city.name,
      deliveredAt: letter.deliveredAt,
    });
  }

  routes.sort((a, b) => {
    const byArrival = (a.deliveredAt ?? "").localeCompare(b.deliveredAt ?? "");
    if (byArrival !== 0) return byArrival;
    return a.letterId.localeCompare(b.letterId);
  });

  return routes;
}

export function findMapPostOffice(
  offices: readonly MapPostOffice[],
  postOfficeId: string,
): MapPostOffice | undefined {
  return offices.find((office) => office.id === postOfficeId);
}

export const SCHEMATIC_WIDTH = 800;
export const SCHEMATIC_HEIGHT = 520;

/** Equirectangular layout of the fixed post-office coordinates. North is up. */
export function projectPostOffices(
  offices: readonly MapPostOffice[],
  width = SCHEMATIC_WIDTH,
  height = SCHEMATIC_HEIGHT,
  padding = 72,
): ProjectedPostOffice[] {
  if (offices.length === 0) return [];

  const latitudes = offices.map((office) => office.latitude);
  const longitudes = offices.map((office) => office.longitude);
  const minLat = Math.min(...latitudes);
  const maxLat = Math.max(...latitudes);
  const minLng = Math.min(...longitudes);
  const maxLng = Math.max(...longitudes);
  const latSpan = maxLat - minLat;
  const lngSpan = maxLng - minLng;
  const innerWidth = Math.max(width - padding * 2, 1);
  const innerHeight = Math.max(height - padding * 2, 1);

  return offices.map((office) => ({
    ...office,
    x:
      lngSpan === 0
        ? width / 2
        : padding + ((office.longitude - minLng) / lngSpan) * innerWidth,
    y:
      latSpan === 0
        ? height / 2
        : padding + ((maxLat - office.latitude) / latSpan) * innerHeight,
  }));
}
