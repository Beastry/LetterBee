import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { expect, it } from "vitest";
import { MailRoute } from "@/app/app/letters/[id]/mail-route";
import { findCityForPostOffice, findPostOffice } from "./cities";
import { describeLetterRoute, formatShanghaiTime, type LetterRouteInput } from "./mail-route";

const shenzhenChengdu = {
  senderPostOfficeId: "shenzhen-central",
  recipientPostOfficeId: "chengdu-central",
  deliveredAt: "2026-11-29T15:00:00.000Z",
} satisfies Omit<LetterRouteInput, "status">;

it("finds a post office together with its city", () => {
  expect(findCityForPostOffice("chengdu-central")).toMatchObject({
    city: { id: "chengdu", name: "成都" },
    office: { id: "chengdu-central", name: "成都中央邮政局", latitude: 30.5728, longitude: 104.0668 },
  });
  expect(findPostOffice("shenzhen-central")?.name).toBe("深圳中央邮政局");
  expect(findCityForPostOffice("missing")).toBeUndefined();
  expect(findCityForPostOffice()).toBeUndefined();
});

it("marks both Shenzhen and Chengdu offices while the letter is in transit", () => {
  const route = describeLetterRoute({ ...shenzhenChengdu, status: "IN_TRANSIT" });

  expect(route.origin).toMatchObject({
    cityName: "深圳",
    officeName: "深圳中央邮政局",
    latitude: 22.5431,
    longitude: 114.0579,
  });
  expect(route.destination).toMatchObject({
    cityName: "成都",
    officeName: "成都中央邮政局",
    latitude: 30.5728,
    longitude: 104.0668,
  });
  expect(route.plotted).toBe(true);
  expect(route.sameCityFallback).toBe(false);
  expect(route.pathComplete).toBe(false);
  expect(route.statusLabel).toBe("运输中");
  expect(route.etaLine).toBe(
    `预计到达：${formatShanghaiTime(shenzhenChengdu.deliveredAt)}（上海时区）`,
  );
  expect(route.etaLine).toContain("2026");
  expect(route.arrivedLine).toBeNull();
});

it("keeps the same path after delivery and after the letter is opened", () => {
  for (const status of ["DELIVERED", "OPENED"] as const) {
    const route = describeLetterRoute({ ...shenzhenChengdu, status });
    expect(route.origin.officeName).toBe("深圳中央邮政局");
    expect(route.destination.cityName).toBe("成都");
    expect(route.pathComplete).toBe(true);
    expect(route.progress).toBe("arrived");
    expect(route.statusLabel).toBe(status === "DELIVERED" ? "已到达" : "已拆阅");
    expect(route.etaLine).toBeNull();
    expect(route.arrivedLine).toContain("到达时间");
    expect(route.arrivedLine).toContain("上海时区");
  }
});

it("explains a same-city fallback when a locked post office has no coordinates", () => {
  const route = describeLetterRoute({
    status: "IN_TRANSIT",
    senderPostOfficeId: "shenzhen-central",
    recipientPostOfficeId: "not-a-real-office",
    deliveredAt: "not-a-date",
  });

  expect(route.plotted).toBe(false);
  expect(route.sameCityFallback).toBe(true);
  expect(route.origin.cityLabel).toBe("深圳");
  expect(route.origin.officeLabel).toBe("深圳中央邮政局");
  expect(route.destination.cityLabel).toBe("收件地不在名录中");
  expect(route.destination.officeLabel).toContain("not-a-real-office");
  expect(route.note).toContain("同城邮路");
  expect(route.note).toContain("寄件地");
  expect(route.note).toContain("收件地");
  expect(route.etaLine).toContain("时间无法辨认");
  expect(() => describeLetterRoute({
    status: "DELIVERED",
    deliveredAt: "2026-11-29T00:35:00.000Z",
  })).not.toThrow();
  const blank = describeLetterRoute({ status: "OPENED" });
  expect(blank.sameCityFallback).toBe(true);
  expect(blank.origin.cityLabel).toBe("寄件地未登记");
  expect(blank.destination.officeLabel).toBe("收件邮局未登记");
  expect(blank.note).toContain("同城邮路");
  expect(blank.statusLabel).toBe("已拆阅");
});

it("does not call an unsent invite a same-city trip", () => {
  const route = describeLetterRoute({
    status: "PENDING_INVITE",
    senderPostOfficeId: "beijing-central",
  });
  expect(route.sameCityFallback).toBe(false);
  expect(route.statusLabel).toBe("待认领");
  expect(route.note).toContain("北京");
  expect(route.note).toContain("认领");
  expect(route.etaLine).toBeNull();
});

it("renders the route without the letter body", () => {
  const inTransit = renderToStaticMarkup(
    createElement(MailRoute, {
      letter: {
        ...shenzhenChengdu,
        status: "IN_TRANSIT",
        content: "见字如面秘密",
      } as LetterRouteInput,
    }),
  );
  expect(inTransit).toContain("深圳");
  expect(inTransit).toContain("成都");
  expect(inTransit).toContain("深圳中央邮政局");
  expect(inTransit).toContain("成都中央邮政局");
  expect(inTransit).toContain("运输中");
  expect(inTransit).toContain("预计到达");
  expect(inTransit).not.toContain("见字如面秘密");

  const arrived = renderToStaticMarkup(
    createElement(MailRoute, {
      letter: { ...shenzhenChengdu, status: "DELIVERED" },
    }),
  );
  expect(arrived).toContain("已到达");
  expect(arrived).toContain("深圳中央邮政局");
  expect(arrived).toContain("成都中央邮政局");
  expect(arrived).not.toContain("预计到达");

  const opened = renderToStaticMarkup(
    createElement(MailRoute, {
      letter: { ...shenzhenChengdu, status: "OPENED" },
    }),
  );
  expect(opened).toContain("已拆阅");

  const fallback = renderToStaticMarkup(
    createElement(MailRoute, {
      letter: {
        status: "IN_TRANSIT",
        senderPostOfficeId: "office",
        deliveredAt: "2026-11-29T00:35:00.000Z",
      },
    }),
  );
  expect(fallback).toContain("同城邮路");
  expect(fallback).toContain("寄件地不在名录中");
  expect(fallback).toContain("收件地未登记");
  expect(fallback).toContain("预计到达");
});
