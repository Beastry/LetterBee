import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import {
  correspondenceTimeline,
  listCorrespondenceWith,
  type CorrespondenceEntry,
} from "./correspondence";
import {
  claimInvitation,
  createInvitationWithLetter,
  getReadableMailLetter,
  listMailboxLetters,
  loadMailStore,
  markMailLetterOpened,
  refreshArrivedLetters,
  registerMailUser,
  sendLetterToConnected,
  type MailLetter,
} from "./mail-store";

function letter(
  partial: Partial<MailLetter> &
    Pick<MailLetter, "id" | "senderId" | "status" | "createdAt">,
): MailLetter {
  return {
    recipientHintName: "对方",
    content: "不该出现在时间线上的正文",
    wordCount: 1,
    ...partial,
  };
}

function keysOf(entry: CorrespondenceEntry) {
  return Object.keys(entry).sort();
}

it("按寄出时间从新到旧，只保留双方已寄出的信，运输中不带正文或标题", () => {
  const letters = [
    letter({
      id: "old-opened",
      senderId: "me",
      recipientId: "yi",
      status: "OPENED",
      content: "给乙的旧正文",
      createdAt: "2026-01-01T00:00:00.000Z",
      sentAt: "2026-01-01T00:00:00.000Z",
      document: { title: "  旧信标题  " } as MailLetter["document"],
    }),
    letter({
      id: "mid-created",
      senderId: "yi",
      recipientId: "me",
      status: "DELIVERED",
      content: "乙寄来的正文",
      createdAt: "2026-02-01T00:00:00.000Z",
    }),
    letter({
      id: "new-transit",
      senderId: "me",
      recipientId: "yi",
      status: "IN_TRANSIT",
      content: "运输中专属正文乙",
      createdAt: "2026-03-02T00:00:00.000Z",
      sentAt: "2026-03-02T00:00:00.000Z",
      deliveredAt: "2026-03-03T00:00:00.000Z",
      document: { title: "运输中的标题" } as MailLetter["document"],
    }),
    letter({
      id: "same-sent-later",
      senderId: "yi",
      recipientId: "me",
      status: "OPENED",
      content: "同一寄出时间里较新的正文",
      createdAt: "2026-03-02T01:00:00.000Z",
      sentAt: "2026-03-02T00:00:00.000Z",
    }),
    letter({
      id: "posted",
      senderId: "me",
      recipientId: "yi",
      status: "POSTED",
      content: "已投递但未拆的正文",
      createdAt: "2026-03-01T00:00:00.000Z",
      sentAt: "2026-03-01T00:00:00.000Z",
      deliveredAt: "2026-03-01T06:00:00.000Z",
    }),
    letter({
      id: "bing",
      senderId: "me",
      recipientId: "bing",
      status: "OPENED",
      content: "只给丙的正文",
      createdAt: "2026-04-01T00:00:00.000Z",
      sentAt: "2026-04-01T00:00:00.000Z",
      document: { title: "丙的标题" } as MailLetter["document"],
    }),
    letter({
      id: "pending",
      senderId: "me",
      recipientId: "yi",
      status: "PENDING_INVITE",
      content: "待认领正文",
      createdAt: "2026-05-01T00:00:00.000Z",
    }),
    letter({
      id: "blank-title",
      senderId: "yi",
      recipientId: "me",
      status: "DELIVERED",
      content: "无标题正文",
      createdAt: "2025-12-01T00:00:00.000Z",
      sentAt: "2025-12-01T00:00:00.000Z",
      document: { title: "   " } as MailLetter["document"],
    }),
  ];

  const timeline = correspondenceTimeline(letters, "me", "yi");

  expect(timeline.map((entry) => entry.id)).toEqual([
    "same-sent-later",
    "new-transit",
    "posted",
    "mid-created",
    "old-opened",
    "blank-title",
  ]);
  expect(timeline.map((entry) => entry.direction)).toEqual([
    "收到",
    "寄出",
    "寄出",
    "收到",
    "寄出",
    "收到",
  ]);

  const transit = timeline.find((entry) => entry.id === "new-transit");
  expect(transit).toMatchObject({
    status: "IN_TRANSIT",
    canOpen: false,
    expectedArrival: "2026-03-03T00:00:00.000Z",
    direction: "寄出",
  });
  expect(transit).not.toHaveProperty("title");
  expect(transit).not.toHaveProperty("content");
  expect(transit).not.toHaveProperty("document");

  const posted = timeline.find((entry) => entry.id === "posted");
  expect(posted).toMatchObject({
    status: "POSTED",
    canOpen: false,
    expectedArrival: "2026-03-01T06:00:00.000Z",
  });

  const opened = timeline.find((entry) => entry.id === "old-opened");
  expect(opened).toMatchObject({
    status: "OPENED",
    canOpen: true,
    title: "旧信标题",
    direction: "寄出",
  });
  expect(opened).not.toHaveProperty("expectedArrival");
  expect(opened).not.toHaveProperty("content");

  const blank = timeline.find((entry) => entry.id === "blank-title");
  expect(blank?.canOpen).toBe(true);
  expect(blank).not.toHaveProperty("title");

  expect(JSON.stringify(timeline)).not.toContain("只给丙的正文");
  expect(JSON.stringify(timeline)).not.toContain("丙的标题");
  expect(JSON.stringify(timeline)).not.toContain("待认领正文");
  expect(JSON.stringify(timeline)).not.toContain("运输中专属正文乙");
  expect(JSON.stringify(timeline)).not.toContain("运输中的标题");
  expect(JSON.stringify(timeline)).not.toContain("给乙的旧正文");
  expect(JSON.stringify(timeline)).not.toContain("不该出现在时间线上的正文");

  for (const entry of timeline) {
    expect(keysOf(entry).every((key) =>
      [
        "at",
        "canOpen",
        "direction",
        "expectedArrival",
        "id",
        "status",
        "title",
      ].includes(key),
    )).toBe(true);
  }

  expect(correspondenceTimeline(letters, "me", "bing").map((entry) => entry.id)).toEqual([
    "bing",
  ]);
  expect(correspondenceTimeline([], "me", "yi")).toEqual([]);
});

let directory: string;

beforeEach(async () => {
  directory = await mkdtemp(path.join(tmpdir(), "zqc-correspondence-"));
  vi.stubEnv("MAIL_DATA_DIR", directory);
});

afterEach(async () => {
  vi.unstubAllEnvs();
  await rm(directory, { recursive: true, force: true });
});

it("邮箱仍是混合列表；时间线只含这一位联系人，运输中不可读、已拆阅可打开", async () => {
  const sentAt = new Date("2026-11-29T00:00:00.000Z");
  const me = await registerMailUser({
    name: "甲",
    cityId: "shenzhen",
    postOfficeId: "shenzhen-central",
  });
  const yi = await registerMailUser({
    name: "乙",
    cityId: "chengdu",
    postOfficeId: "chengdu-central",
  });
  const bing = await registerMailUser({
    name: "丙",
    cityId: "beijing",
    postOfficeId: "beijing-central",
  });

  const inviteYi = await createInvitationWithLetter(me, {
    recipientHintName: "乙",
    content: "给乙的已拆正文",
    expiresInDays: 7,
  });
  await claimInvitation(inviteYi.token, yi, "", "accept", sentAt);
  const claimed = (await loadMailStore()).letters.find(
    (item) => item.id === inviteYi.letterId,
  )!;
  const arrivedAt = new Date(Date.parse(claimed.deliveredAt!) + 1000);
  await refreshArrivedLetters(arrivedAt);
  await markMailLetterOpened(yi.id, inviteYi.letterId, arrivedAt);

  const inviteBing = await createInvitationWithLetter(me, {
    recipientHintName: "丙",
    content: "只给丙的正文",
    expiresInDays: 7,
  });
  await claimInvitation(inviteBing.token, bing, "", "accept", sentAt);

  const transitAt = new Date(arrivedAt.getTime() + 60_000);
  const transitId = await sendLetterToConnected(me, {
    contactUserId: yi.id,
    content: "运输中专属正文乙",
    now: transitAt,
  });
  const replyId = await sendLetterToConnected(yi, {
    contactUserId: me.id,
    content: "乙寄来的已送达正文",
    now: new Date(sentAt.getTime() + 1000),
  });
  const pending = await createInvitationWithLetter(me, {
    recipientHintName: "尚未认领",
    content: "待认领不应进时间线",
    expiresInDays: 7,
  });

  const yiTimeline = await listCorrespondenceWith(me.id, yi.id, transitAt);
  expect(yiTimeline.map((entry) => entry.id)).toEqual([
    transitId,
    replyId,
    inviteYi.letterId,
  ]);
  expect(yiTimeline.map((entry) => entry.direction)).toEqual([
    "寄出",
    "收到",
    "寄出",
  ]);

  const transit = yiTimeline[0];
  expect(transit).toMatchObject({
    id: transitId,
    status: "IN_TRANSIT",
    canOpen: false,
    direction: "寄出",
  });
  expect(transit.expectedArrival).toBeTruthy();
  expect(transit).not.toHaveProperty("title");

  const reply = yiTimeline[1];
  expect(reply).toMatchObject({
    id: replyId,
    status: "DELIVERED",
    canOpen: true,
    direction: "收到",
  });
  expect(yiTimeline[2]).toMatchObject({
    id: inviteYi.letterId,
    status: "OPENED",
    canOpen: true,
    direction: "寄出",
  });

  const yiJson = JSON.stringify(yiTimeline);
  expect(yiJson).not.toContain("运输中专属正文乙");
  expect(yiJson).not.toContain("只给丙的正文");
  expect(yiJson).not.toContain("给乙的已拆正文");
  expect(yiJson).not.toContain("乙寄来的已送达正文");
  expect(yiJson).not.toContain("待认领不应进时间线");
  expect(yiTimeline.map((entry) => entry.id)).not.toContain(inviteBing.letterId);
  expect(yiTimeline.map((entry) => entry.id)).not.toContain(pending.letterId);

  const bingTimeline = await listCorrespondenceWith(me.id, bing.id, transitAt);
  expect(bingTimeline.map((entry) => entry.id)).toEqual([inviteBing.letterId]);
  expect(JSON.stringify(bingTimeline)).not.toContain("运输中专属正文乙");
  expect(JSON.stringify(bingTimeline)).not.toContain("给乙的已拆正文");
  expect(JSON.stringify(bingTimeline)).not.toContain("乙寄来的已送达正文");
  expect(JSON.stringify(bingTimeline)).not.toContain("只给丙的正文");

  expect(await listCorrespondenceWith(me.id, "nobody", transitAt)).toEqual([]);

  const mailbox = await listMailboxLetters(me.id, transitAt);
  expect(mailbox.map((item) => item.id)).toEqual(
    expect.arrayContaining([
      transitId,
      replyId,
      inviteYi.letterId,
      inviteBing.letterId,
      pending.letterId,
    ]),
  );
  expect(mailbox.find((item) => item.id === transitId)?.content).toBe(
    "运输中专属正文乙",
  );
  expect(mailbox.find((item) => item.id === pending.letterId)?.content).toBe(
    "待认领不应进时间线",
  );
  expect(mailbox.find((item) => item.id === inviteBing.letterId)?.content).toBe(
    "只给丙的正文",
  );

  expect(
    (await getReadableMailLetter(me.id, transitId, "2026-11-29", transitAt))
      ?.letter.content,
  ).toBe("运输中专属正文乙");
  const hidden = await getReadableMailLetter(
    yi.id,
    transitId,
    "2026-11-29",
    transitAt,
  );
  expect(hidden?.inTransit).toBe(true);
  expect(hidden?.letter.content).toBe("");
  expect(hidden?.letter.document).toBeUndefined();
  expect(
    (await getReadableMailLetter(yi.id, inviteYi.letterId, "2026-11-29", transitAt))
      ?.letter.content,
  ).toBe("给乙的已拆正文");
});
