import { findCityForPostOffice } from "./cities";
import type { MailLetterStatus } from "./mail-store";

export type LetterRouteInput = {
  status: MailLetterStatus;
  senderPostOfficeId?: string;
  recipientPostOfficeId?: string;
  deliveredAt?: string;
};

export type RouteStop = {
  postOfficeId?: string;
  cityName: string | null;
  officeName: string | null;
  latitude: number | null;
  longitude: number | null;
  cityLabel: string;
  officeLabel: string;
};

export type LetterRouteProgress = "pending" | "traveling" | "arrived";

export type LetterRoute = {
  origin: RouteStop;
  destination: RouteStop;
  plotted: boolean;
  sameCityFallback: boolean;
  status: MailLetterStatus;
  statusLabel: string;
  progress: LetterRouteProgress;
  pathComplete: boolean;
  deliveredAt: string | null;
  etaLine: string | null;
  arrivedLine: string | null;
  note: string | null;
};

const missingCopy = {
  sender: { city: "寄件地未登记", office: "寄件邮局未登记" },
  recipient: { city: "收件地未登记", office: "收件邮局未登记" },
} as const;

function coordinate(value: number): number | null {
  return Number.isFinite(value) ? value : null;
}

function stop(
  postOfficeId: string | undefined,
  role: "sender" | "recipient",
): RouteStop {
  const found = findCityForPostOffice(postOfficeId);
  if (found) {
    return {
      postOfficeId,
      cityName: found.city.name,
      officeName: found.office.name,
      latitude: coordinate(found.office.latitude),
      longitude: coordinate(found.office.longitude),
      cityLabel: found.city.name,
      officeLabel: found.office.name,
    };
  }
  if (!postOfficeId) {
    return {
      postOfficeId,
      cityName: null,
      officeName: null,
      latitude: null,
      longitude: null,
      cityLabel: missingCopy[role].city,
      officeLabel: missingCopy[role].office,
    };
  }
  return {
    postOfficeId,
    cityName: null,
    officeName: null,
    latitude: null,
    longitude: null,
    cityLabel: role === "sender" ? "寄件地不在名录中" : "收件地不在名录中",
    officeLabel:
      role === "sender"
        ? `寄件邮局不在名录中（${postOfficeId}）`
        : `收件邮局不在名录中（${postOfficeId}）`,
  };
}

function place(stopInfo: RouteStop): string {
  if (stopInfo.cityName && stopInfo.officeName) {
    return `${stopInfo.cityName} · ${stopInfo.officeName}`;
  }
  return `${stopInfo.cityLabel} · ${stopInfo.officeLabel}`;
}

function statusMeta(status: MailLetterStatus): {
  statusLabel: string;
  progress: LetterRouteProgress;
  pathComplete: boolean;
} {
  switch (status) {
    case "IN_TRANSIT":
    case "POSTED":
      return { statusLabel: "运输中", progress: "traveling", pathComplete: false };
    case "DELIVERED":
      return { statusLabel: "已到达", progress: "arrived", pathComplete: true };
    case "OPENED":
      return { statusLabel: "已拆阅", progress: "arrived", pathComplete: true };
    case "PENDING_INVITE":
      return { statusLabel: "待认领", progress: "pending", pathComplete: false };
    default:
      return { statusLabel: "邮路状态未知", progress: "pending", pathComplete: false };
  }
}

export function formatShanghaiTime(value: string): string {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "时间无法辨认";
  return date.toLocaleString("zh-CN", { timeZone: "Asia/Shanghai" });
}

/** Describe the locked post-office route. Does not reschedule delivery. */
export function describeLetterRoute(letter: LetterRouteInput): LetterRoute {
  const origin = stop(letter.senderPostOfficeId, "sender");
  const destination = stop(letter.recipientPostOfficeId, "recipient");
  const meta = statusMeta(letter.status);
  const plotted = origin.latitude != null && destination.latitude != null;
  const sameCityFallback = meta.progress !== "pending" && !plotted;
  const deliveredAt = letter.deliveredAt ?? null;
  let note: string | null = null;
  if (meta.progress === "pending") {
    note = letter.recipientPostOfficeId
      ? `邮路尚未开始。寄件地：${place(origin)}。收件地：${place(destination)}。`
      : `邮路尚未开始。寄件地：${place(origin)}。收件地要等对方认领后锁定。`;
  } else if (sameCityFallback) {
    note = `缺少邮局坐标，送达时间按同城邮路估算。寄件地：${place(origin)}。收件地：${place(destination)}。`;
  } else if (plotted) {
    note = "示意邮路：已按锁定的邮局坐标标出寄件地与收件地。";
  }
  const etaLine =
    meta.progress === "traveling"
      ? deliveredAt
        ? `预计到达：${formatShanghaiTime(deliveredAt)}（上海时区）`
        : "预计到达：正在计算"
      : null;
  const arrivedLine =
    meta.progress === "arrived" && deliveredAt
      ? `到达时间：${formatShanghaiTime(deliveredAt)}（上海时区）`
      : null;

  return {
    origin,
    destination,
    plotted,
    sameCityFallback,
    status: letter.status,
    statusLabel: meta.statusLabel,
    progress: meta.progress,
    pathComplete: meta.pathComplete,
    deliveredAt,
    etaLine,
    arrivedLine,
    note,
  };
}
