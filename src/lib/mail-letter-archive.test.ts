import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { listCorrespondenceWith } from "./correspondence";
import { mapTransitRoutes } from "./mail-map";
import {
  archiveMailLetterForUser,
  archiveRelationshipForUser,
  blockRelationshipForUser,
  claimInvitation,
  createInvitationWithLetter,
  createMailDraft,
  getReadableMailLetter,
  getRelationshipBetween,
  LetterArchiveError,
  listArchivedMailboxLetters,
  listArchivedRelationshipsForUser,
  listBlockedRelationshipsForUser,
  listMailboxLetters,
  listMailboxLettersIncludingArchived,
  listRelationshipsForUser,
  listUnsentDrafts,
  loadMailStore,
  markMailLetterOpened,
  refreshArrivedLetters,
  registerMailUser,
  restoreMailLetterForUser,
  sendLetterToConnected,
  type MailUser,
} from "./mail-store";

let directory: string;
beforeEach(async () => {
  directory = await mkdtemp(path.join(tmpdir(), "zqc-letter-archive-"));
  vi.stubEnv("MAIL_DATA_DIR", directory);
});
afterEach(async () => {
  vi.unstubAllEnvs();
  await rm(directory, { recursive: true, force: true });
});

async function connect(sender: MailUser, recipient: MailUser, content: string, sentAt: Date) {
  const invitation = await createInvitationWithLetter(sender, {
    recipientHintName: recipient.name,
    content,
    expiresInDays: 7,
  });
  expect((await claimInvitation(invitation.token, recipient, "", "accept", sentAt)).ok).toBe(true);
  return invitation;
}

function ids(letters: { id: string }[]) {
  return letters.map((letter) => letter.id);
}

it("归档一封已拆阅的信只从操作者的默认列表和时间线消失，正文仍可读", async () => {
  const sentAt = new Date("2020-01-01T00:00:00.000Z");
  const arrivedAt = new Date("2020-01-03T00:00:00.000Z");
  const a = await registerMailUser({ name: "甲", cityId: "shenzhen", postOfficeId: "shenzhen-central" });
  const b = await registerMailUser({ name: "乙", cityId: "chengdu", postOfficeId: "chengdu-central" });
  const first = await connect(a, b, "第一封已拆", sentAt);
  const secondId = await sendLetterToConnected(a, {
    contactUserId: b.id,
    content: "第二封已拆",
    now: sentAt,
  });
  await refreshArrivedLetters(arrivedAt);
  await markMailLetterOpened(b.id, first.letterId, arrivedAt);
  await markMailLetterOpened(b.id, secondId, arrivedAt);
  const draft = await createMailDraft(a);
  const before = await loadMailStore();
  const beforeLetters = structuredClone(before.letters);
  const beforeRelationships = structuredClone(before.relationships);
  expect(ids(await listMailboxLetters(a.id, arrivedAt))).toEqual(
    expect.arrayContaining([first.letterId, secondId]),
  );
  expect(ids(await listMailboxLetters(a.id, arrivedAt))).toHaveLength(2);

  const archivedAt = new Date("2026-12-06T08:00:00.000Z");
  await archiveMailLetterForUser(a.id, first.letterId, archivedAt);

  const store = await loadMailStore();
  expect(store.letters).toEqual(beforeLetters);
  expect(store.relationships).toEqual(beforeRelationships);
  expect(store.letterArchives).toEqual([
    { userId: a.id, letterId: first.letterId, archivedAt: archivedAt.toISOString() },
  ]);
  expect(store.letters.find((letter) => letter.id === first.letterId)).toMatchObject({
    content: "第一封已拆",
    status: "OPENED",
    openedAt: arrivedAt.toISOString(),
  });
  expect((await getRelationshipBetween(a.id, b.id))?.status).toBe("CONNECTED");
  expect(store.users[a.id]?.publicId).toBe(a.publicId);
  expect(store.users[b.id]?.cityId).toBe("chengdu");
  expect((await listUnsentDrafts(a.id)).map((item) => item.id)).toEqual([draft.id]);

  expect(ids(await listMailboxLetters(a.id, arrivedAt))).toEqual([secondId]);
  expect(ids(await listArchivedMailboxLetters(a.id, arrivedAt))).toEqual([first.letterId]);
  expect(ids(await listMailboxLetters(b.id, arrivedAt)).sort()).toEqual(
    [first.letterId, secondId].sort(),
  );
  expect(await listArchivedMailboxLetters(b.id, arrivedAt)).toEqual([]);
  expect(ids(await listMailboxLettersIncludingArchived(a.id, arrivedAt)).sort()).toEqual(
    [first.letterId, secondId].sort(),
  );

  const readableForA = await getReadableMailLetter(a.id, first.letterId, "2020-01-03", arrivedAt);
  expect(readableForA?.letter.content).toBe("第一封已拆");
  expect(readableForA?.letter.status).toBe("OPENED");
  const readableForB = await getReadableMailLetter(b.id, first.letterId, "2020-01-03", arrivedAt);
  expect(readableForB?.letter.content).toBe("第一封已拆");
  expect(readableForB?.letter.status).toBe("OPENED");

  expect(ids(await listCorrespondenceWith(a.id, b.id, arrivedAt))).toEqual([secondId]);
  expect(ids(await listCorrespondenceWith(b.id, a.id, arrivedAt)).sort()).toEqual(
    [first.letterId, secondId].sort(),
  );

  await archiveMailLetterForUser(b.id, secondId, archivedAt);
  expect(ids(await listMailboxLetters(a.id, arrivedAt))).toEqual([secondId]);
  expect(ids(await listArchivedMailboxLetters(a.id, arrivedAt))).toEqual([first.letterId]);
  expect(ids(await listMailboxLetters(b.id, arrivedAt))).toEqual([first.letterId]);
  expect(ids(await listArchivedMailboxLetters(b.id, arrivedAt))).toEqual([secondId]);
  expect(ids(await listCorrespondenceWith(b.id, a.id, arrivedAt))).toEqual([first.letterId]);
  expect((await loadMailStore()).letters).toEqual(beforeLetters);

  await restoreMailLetterForUser(a.id, first.letterId);
  expect(ids(await listMailboxLetters(a.id, arrivedAt)).sort()).toEqual(
    [first.letterId, secondId].sort(),
  );
  expect(await listArchivedMailboxLetters(a.id, arrivedAt)).toEqual([]);
  expect(ids(await listMailboxLetters(b.id, arrivedAt))).toEqual([first.letterId]);
  expect(ids(await listArchivedMailboxLetters(b.id, arrivedAt))).toEqual([secondId]);
  expect(ids(await listCorrespondenceWith(a.id, b.id, arrivedAt)).sort()).toEqual(
    [first.letterId, secondId].sort(),
  );
  expect((await loadMailStore()).letters.find((letter) => letter.id === first.letterId)?.status).toBe("OPENED");
  expect((await getRelationshipBetween(a.id, b.id))?.status).toBe("CONNECTED");

  await restoreMailLetterForUser(b.id, secondId);
  expect(ids(await listMailboxLetters(b.id, arrivedAt)).sort()).toEqual(
    [first.letterId, secondId].sort(),
  );
  expect(await listArchivedMailboxLetters(b.id, arrivedAt)).toEqual([]);
  expect((await loadMailStore()).letterArchives).toEqual([]);
});

it("运输中和已送达的信也可以归档，归档本身不改配送状态", async () => {
  const sentAt = new Date("2026-11-29T00:00:00.000Z");
  const a = await registerMailUser({ name: "甲", postOfficeId: "shenzhen-central" });
  const b = await registerMailUser({ name: "乙", postOfficeId: "chengdu-central" });
  const invitation = await connect(a, b, "还在路上", sentAt);
  const stored = (await loadMailStore()).letters.find((letter) => letter.id === invitation.letterId);
  expect(stored?.status).toBe("IN_TRANSIT");

  await archiveMailLetterForUser(a.id, invitation.letterId, sentAt);
  expect((await loadMailStore()).letters.find((letter) => letter.id === invitation.letterId)?.status).toBe(
    "IN_TRANSIT",
  );
  expect(ids(await listMailboxLetters(a.id, sentAt))).not.toContain(invitation.letterId);
  expect(ids(await listMailboxLetters(b.id, sentAt))).toContain(invitation.letterId);
  const routes = mapTransitRoutes(
    await listMailboxLettersIncludingArchived(a.id, sentAt),
    a.id,
    sentAt,
  );
  expect(routes.map((route) => route.letterId)).toContain(invitation.letterId);
  expect(
    mapTransitRoutes(await listMailboxLetters(a.id, sentAt), a.id, sentAt).map((route) => route.letterId),
  ).not.toContain(invitation.letterId);

  const arrivedAt = new Date(Date.parse(stored!.deliveredAt!) + 1000);
  expect(
    (await listArchivedMailboxLetters(a.id, arrivedAt)).find((letter) => letter.id === invitation.letterId)?.status,
  ).toBe("DELIVERED");
  expect((await loadMailStore()).letters.find((letter) => letter.id === invitation.letterId)?.status).toBe(
    "DELIVERED",
  );
  expect(ids(await listMailboxLetters(b.id, arrivedAt))).toContain(invitation.letterId);

  await restoreMailLetterForUser(a.id, invitation.letterId);
  const deliveredId = await sendLetterToConnected(b, {
    contactUserId: a.id,
    content: "已送达未拆",
    now: sentAt,
  });
  await refreshArrivedLetters(arrivedAt);
  expect((await loadMailStore()).letters.find((letter) => letter.id === deliveredId)?.status).toBe("DELIVERED");
  await archiveMailLetterForUser(a.id, deliveredId, arrivedAt);
  expect((await loadMailStore()).letters.find((letter) => letter.id === deliveredId)?.status).toBe("DELIVERED");
  expect(ids(await listMailboxLetters(b.id, arrivedAt))).toContain(deliveredId);
  await markMailLetterOpened(a.id, deliveredId, arrivedAt);
  expect((await loadMailStore()).letters.find((letter) => letter.id === deliveredId)?.status).toBe("OPENED");
  expect(ids(await listArchivedMailboxLetters(a.id, arrivedAt))).toEqual([deliveredId]);
  expect(
    (await getReadableMailLetter(a.id, deliveredId, "2026-11-29", arrivedAt))?.letter.content,
  ).toBe("已送达未拆");
});

it("寄件人可以把待认领的信归档，旁人不能归档别人的信", async () => {
  const a = await registerMailUser({ name: "甲", postOfficeId: "shenzhen-central" });
  const b = await registerMailUser({ name: "乙", postOfficeId: "chengdu-central" });
  const pending = await createInvitationWithLetter(a, {
    recipientHintName: "尚未认领",
    content: "待认领",
    expiresInDays: 7,
  });
  await archiveMailLetterForUser(a.id, pending.letterId);
  expect((await loadMailStore()).letters.find((letter) => letter.id === pending.letterId)?.status).toBe(
    "PENDING_INVITE",
  );
  expect(ids(await listMailboxLetters(a.id))).not.toContain(pending.letterId);
  expect(ids(await listArchivedMailboxLetters(a.id))).toEqual([pending.letterId]);
  await expect(archiveMailLetterForUser(b.id, pending.letterId)).rejects.toThrow(LetterArchiveError);
  await expect(archiveMailLetterForUser(b.id, pending.letterId)).rejects.toThrow("这封信不在你的来往列表里。");
  await expect(archiveMailLetterForUser(a.id, pending.letterId)).rejects.toThrow("这封信已经归档。");
  await expect(restoreMailLetterForUser(b.id, pending.letterId)).rejects.toThrow("这封信不在你的已归档信件里。");
  expect((await loadMailStore()).letterArchives).toEqual([
    expect.objectContaining({ userId: a.id, letterId: pending.letterId }),
  ]);
  await expect(archiveMailLetterForUser(a.id, "missing-letter")).rejects.toThrow("这封信不在你的来往列表里。");
  await expect(restoreMailLetterForUser(a.id, "missing-letter")).rejects.toThrow("这封信不在你的已归档信件里。");
});

it("关系归档和屏蔽不会变成信件归档，信件归档也不改关系", async () => {
  const sentAt = new Date("2020-01-01T00:00:00.000Z");
  const a = await registerMailUser({ name: "甲", postOfficeId: "shenzhen-central" });
  const b = await registerMailUser({ name: "乙", postOfficeId: "chengdu-central" });
  const invitation = await connect(a, b, "关系还在", sentAt);
  await archiveRelationshipForUser(a.id, b.id, new Date("2026-12-06T00:00:00.000Z"));
  expect(await listArchivedMailboxLetters(a.id, sentAt)).toEqual([]);
  expect(await listArchivedMailboxLetters(b.id, sentAt)).toEqual([]);
  expect(ids(await listMailboxLetters(a.id, sentAt))).toContain(invitation.letterId);
  expect(ids(await listMailboxLetters(b.id, sentAt))).toContain(invitation.letterId);
  expect((await listArchivedRelationshipsForUser(a.id)).map((row) => row.contact.id)).toEqual([b.id]);

  await archiveMailLetterForUser(a.id, invitation.letterId);
  expect((await getRelationshipBetween(a.id, b.id))?.status).toBe("ARCHIVED");
  expect(ids(await listMailboxLetters(b.id, sentAt))).toContain(invitation.letterId);
  expect((await loadMailStore()).letters).toHaveLength(1);

  await restoreMailLetterForUser(a.id, invitation.letterId);
  await blockRelationshipForUser(a.id, b.id);
  expect(await listArchivedMailboxLetters(a.id)).toEqual([]);
  expect(ids(await listMailboxLetters(a.id, sentAt))).toContain(invitation.letterId);
  await archiveMailLetterForUser(b.id, invitation.letterId);
  expect((await getRelationshipBetween(a.id, b.id))?.status).toBe("BLOCKED");
  expect((await listBlockedRelationshipsForUser(a.id)).map((row) => row.contact.id)).toEqual([b.id]);
  expect(await listRelationshipsForUser(a.id)).toEqual([]);
  expect(ids(await listMailboxLetters(a.id, sentAt))).toContain(invitation.letterId);
  expect(ids(await listArchivedMailboxLetters(b.id, sentAt))).toEqual([invitation.letterId]);
});

it("旧快照没有信件归档字段时，默认列表仍列出全部可见信", async () => {
  const a = await registerMailUser({ name: "甲", postOfficeId: "shenzhen-central" });
  const pending = await createInvitationWithLetter(a, {
    recipientHintName: "旧信",
    content: "旧快照",
    expiresInDays: 7,
  });
  const file = path.join(directory, "mail.json");
  const raw = JSON.parse(await readFile(file, "utf8")) as { letterArchives?: unknown };
  delete raw.letterArchives;
  await writeFile(file, JSON.stringify(raw));
  expect(ids(await listMailboxLetters(a.id))).toContain(pending.letterId);
  await archiveMailLetterForUser(a.id, pending.letterId);
  const again = JSON.parse(await readFile(file, "utf8")) as {
    letterArchives: { userId: string; letterId: string }[];
    letters: { id: string; status: string }[];
  };
  expect(again.letterArchives).toEqual([
    expect.objectContaining({ userId: a.id, letterId: pending.letterId }),
  ]);
  expect(again.letters.find((letter) => letter.id === pending.letterId)?.status).toBe("PENDING_INVITE");
});
