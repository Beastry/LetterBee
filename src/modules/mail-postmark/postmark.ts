import { cityOptions } from "@/lib/cities";
import { formatISODate } from "@/modules/letter-kit/today";

/** Product visual only. Not a postal authenticity mark. */
export const POSTMARK_TIME_ZONE = "Asia/Shanghai";

export type PostmarkPlaceSource = {
  name: string;
  postOffices: Array<{ id: string; name: string }>;
};

export type ArrivedPostmarkMark = {
  origin: string | null;
  destination: string | null;
  sentOn: string | null;
  deliveredOn: string | null;
  summary: string;
};

const ARRIVED = new Set(["DELIVERED", "OPENED"]);

function placeName(
  postOfficeId: string | undefined,
  places: readonly PostmarkPlaceSource[],
): string | null {
  const id = postOfficeId?.trim();
  if (!id) return null;
  for (const city of places) {
    const office = city.postOffices.find((item) => item.id === id);
    if (!office) continue;
    const cityName = city.name.trim();
    if (cityName) return cityName;
    const officeName = office.name.trim();
    return officeName || null;
  }
  return null;
}

function shanghaiDate(value: string | undefined): string | null {
  if (!value?.trim()) return null;
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return null;
  try {
    return formatISODate(date, POSTMARK_TIME_ZONE);
  } catch {
    return null;
  }
}

function summaryOf(mark: Omit<ArrivedPostmarkMark, "summary">): string {
  const parts: string[] = [];
  if (mark.origin) parts.push(`寄${mark.origin}`);
  if (mark.destination) parts.push(`收${mark.destination}`);
  if (mark.sentOn) parts.push(`寄出 ${mark.sentOn}`);
  if (mark.deliveredOn) parts.push(`到达 ${mark.deliveredOn}`);
  return parts.join(" · ") || "已送达";
}

/** Arrival stamp for a letter that has already reached the recipient. In-transit letters get none. */
export function buildArrivedPostmark(
  letter: {
    status: string;
    senderPostOfficeId?: string;
    recipientPostOfficeId?: string;
    sentAt?: string;
    deliveredAt?: string;
  },
  places: readonly PostmarkPlaceSource[] = cityOptions,
): ArrivedPostmarkMark | null {
  if (!ARRIVED.has(letter.status)) return null;
  const mark = {
    origin: placeName(letter.senderPostOfficeId, places),
    destination: placeName(letter.recipientPostOfficeId, places),
    sentOn: shanghaiDate(letter.sentAt),
    deliveredOn: shanghaiDate(letter.deliveredAt),
  };
  return { ...mark, summary: summaryOf(mark) };
}
