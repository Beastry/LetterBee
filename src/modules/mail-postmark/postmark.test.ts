import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { ArrivedPostmark } from "./Postmark";
import { buildArrivedPostmark, type PostmarkPlaceSource } from "./postmark";

const places: PostmarkPlaceSource[] = [
  {
    name: "深圳",
    postOffices: [{ id: "shenzhen-central", name: "深圳中央邮政局" }],
  },
  {
    name: "成都",
    postOffices: [{ id: "chengdu-central", name: "成都中央邮政局" }],
  },
  {
    name: "  ",
    postOffices: [{ id: "blank-city", name: "江边邮局" }],
  },
  {
    name: "",
    postOffices: [{ id: "blank-both", name: "   " }],
  },
];

const arrived = {
  status: "DELIVERED",
  senderPostOfficeId: "shenzhen-central",
  recipientPostOfficeId: "chengdu-central",
  sentAt: "2026-10-29T02:00:00.000Z",
  deliveredAt: "2026-10-29T16:30:00.000Z",
};

describe("buildArrivedPostmark", () => {
  it("已送达信件展示寄件地、收件地，以及上海时区的寄出日和到达日", () => {
    const mark = buildArrivedPostmark(arrived, places);
    expect(mark).toMatchObject({
      origin: "深圳",
      destination: "成都",
      sentOn: "2026-10-29",
      deliveredOn: "2026-10-30",
    });
    expect(mark?.summary).toBe(
      "寄深圳 · 收成都 · 寄出 2026-10-29 · 到达 2026-10-30",
    );
  });

  it("内置邮局目录能解析寄件城市和收件城市", () => {
    const mark = buildArrivedPostmark({
      status: "OPENED",
      senderPostOfficeId: "beijing-central",
      recipientPostOfficeId: "shanghai-central",
      sentAt: "2026-11-29T00:00:00.000Z",
      deliveredAt: "2026-11-29T04:00:00.000Z",
    });
    expect(mark).toMatchObject({
      origin: "北京",
      destination: "上海",
      sentOn: "2026-11-29",
      deliveredOn: "2026-11-29",
    });
  });

  it("已拆阅信件同样盖到达邮戳", () => {
    expect(
      buildArrivedPostmark({ ...arrived, status: "OPENED" }, places)?.origin,
    ).toBe("深圳");
  });

  it("运输中、待认领和已投递未到达都不出现已到达邮戳", () => {
    for (const status of ["IN_TRANSIT", "POSTED", "PENDING_INVITE", "DRAFT"]) {
      expect(buildArrivedPostmark({ ...arrived, status }, places)).toBeNull();
    }
  });

  it("缺少城市名时回退到邮局名，再不行就只留日期，且不抛错", () => {
    expect(
      buildArrivedPostmark(
        { ...arrived, senderPostOfficeId: "blank-city" },
        places,
      )?.origin,
    ).toBe("江边邮局");

    const datesOnly = buildArrivedPostmark(
      {
        ...arrived,
        senderPostOfficeId: "missing-office",
        recipientPostOfficeId: undefined,
      },
      places,
    );
    expect(datesOnly).toMatchObject({
      origin: null,
      destination: null,
      sentOn: "2026-10-29",
      deliveredOn: "2026-10-30",
      summary: "寄出 2026-10-29 · 到达 2026-10-30",
    });

    const unnamed = buildArrivedPostmark(
      {
        status: "OPENED",
        senderPostOfficeId: "blank-both",
        recipientPostOfficeId: " ",
        sentAt: "not-a-date",
        deliveredAt: "",
      },
      places,
    );
    expect(unnamed).toEqual({
      origin: null,
      destination: null,
      sentOn: null,
      deliveredOn: null,
      summary: "已送达",
    });
  });
});

describe("ArrivedPostmark", () => {
  it("把寄件地、收件地和日期画进邮戳", () => {
    const mark = buildArrivedPostmark(arrived, places);
    expect(mark).not.toBeNull();
    const html = renderToStaticMarkup(
      createElement(ArrivedPostmark, { mark: mark! }),
    );
    expect(html).toContain('data-testid="arrived-postmark"');
    expect(html).toContain("寄 深圳");
    expect(html).toContain("收 成都");
    expect(html).toContain("寄出 2026-10-29");
    expect(html).toContain("到达 2026-10-30");
    expect(html).toContain(
      'aria-label="寄深圳 · 收成都 · 寄出 2026-10-29 · 到达 2026-10-30"',
    );
  });

  it("没有地名时仍渲染可读的日期回退", () => {
    const html = renderToStaticMarkup(
      createElement(ArrivedPostmark, {
        mark: {
          origin: null,
          destination: null,
          sentOn: null,
          deliveredOn: "2026-11-30",
          summary: "到达 2026-11-30",
        },
      }),
    );
    expect(html).toContain("到达 2026-11-30");
    expect(html).not.toContain("寄 ");
  });
});
