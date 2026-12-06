import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import {
  archiveRelationshipForUser,
  claimInvitation,
  createInvitationWithLetter,
  getAddressBookRelationship,
  getReadableMailLetter,
  listArchivedRelationshipsForUser,
  listBlockedRelationshipsForUser,
  listMailboxLetters,
  listRelationshipsForUser,
  loadMailStore,
  markMailLetterOpened,
  refreshArrivedLetters,
  registerMailUser,
  RelationshipArchiveError,
  restoreRelationshipForUser,
  sendLetterToConnected,
  type MailUser,
} from "./mail-store";

let directory: string;
beforeEach(async () => {
  directory = await mkdtemp(path.join(tmpdir(), "zqc-archive-test-"));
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

it("归档共享关系后双方默认通信簿都收起，旧信仍在且不能再寄", async () => {
  const sentAt = new Date("2020-01-01T00:00:00.000Z");
  const openedAt = new Date("2020-01-03T00:00:00.000Z");
  const a = await registerMailUser({ name: "甲", postOfficeId: "shenzhen-central" });
  const b = await registerMailUser({ name: "乙", postOfficeId: "chengdu-central" });
  const c = await registerMailUser({ name: "丙", postOfficeId: "shenzhen-central" });
  const outsider = await registerMailUser({ name: "丁" });
  const invite = await connect(a, b, "旧信仍在", sentAt);
  await connect(a, c, "另一段通信", sentAt);
  await refreshArrivedLetters(openedAt);
  await markMailLetterOpened(b.id, invite.letterId, openedAt);
  const before = (await loadMailStore()).relationships.find((row) => row.createdFromInvitationId === invite.id);
  expect(before?.status).toBe("CONNECTED");

  const archivedAt = new Date("2026-12-06T00:00:00.000Z");
  await archiveRelationshipForUser(a.id, b.id, archivedAt);

  const store = await loadMailStore();
  const pair = store.relationships.filter(
    (row) =>
      (row.userAId === a.id && row.userBId === b.id) ||
      (row.userAId === b.id && row.userBId === a.id),
  );
  expect(pair).toHaveLength(1);
  expect(pair[0]).toMatchObject({
    id: before?.id,
    status: "ARCHIVED",
    createdFromInvitationId: invite.id,
    createdAt: before?.createdAt,
    updatedAt: archivedAt.toISOString(),
  });
  expect(store.letters.find((letter) => letter.id === invite.letterId)).toMatchObject({
    content: "旧信仍在",
    status: "OPENED",
    openedAt: openedAt.toISOString(),
  });
  expect((await listRelationshipsForUser(a.id)).map((row) => row.contact.id)).toEqual([c.id]);
  expect(await listRelationshipsForUser(b.id)).toEqual([]);
  expect((await listArchivedRelationshipsForUser(a.id)).map((row) => row.contact.id)).toEqual([b.id]);
  expect((await listArchivedRelationshipsForUser(b.id)).map((row) => row.contact.id)).toEqual([a.id]);
  expect(await listArchivedRelationshipsForUser(c.id)).toEqual([]);
  expect((await listRelationshipsForUser(c.id)).map((row) => row.contact.id)).toEqual([a.id]);
  expect((await getAddressBookRelationship(a.id, b.id))?.status).toBe("ARCHIVED");
  expect((await getAddressBookRelationship(b.id, a.id))?.contact.id).toBe(a.id);
  expect(await getAddressBookRelationship(a.id, outsider.id)).toBeNull();

  const mailboxIds = (await listMailboxLetters(a.id, openedAt)).map((letter) => letter.id);
  expect(mailboxIds).toContain(invite.letterId);
  expect((await listMailboxLetters(b.id, openedAt)).map((letter) => letter.id)).toContain(invite.letterId);
  const readable = await getReadableMailLetter(b.id, invite.letterId, "2020-01-03", openedAt);
  expect(readable?.inTransit).toBe(false);
  expect(readable?.letter.content).toBe("旧信仍在");
  expect(readable?.letter.status).toBe("OPENED");

  const letterCount = (await loadMailStore()).letters.length;
  for (const [sender, recipient] of [[a, b], [b, a]] as const) {
    await expect(
      sendLetterToConnected(sender, { recipientPublicId: recipient.publicId, content: "还想写信" }),
    ).rejects.toThrow("这位联系人已归档，恢复通邮后才能再寄信。");
    await expect(
      sendLetterToConnected(sender, { contactUserId: recipient.id, content: "还想写信" }),
    ).rejects.toThrow("这位联系人已归档，恢复通邮后才能再寄信。");
  }
  expect((await loadMailStore()).letters).toHaveLength(letterCount);
  const stillToC = await sendLetterToConnected(a, { contactUserId: c.id, content: "丙仍可收信" });
  expect((await loadMailStore()).letters.find((letter) => letter.id === stillToC)?.recipientId).toBe(c.id);

  await expect(archiveRelationshipForUser(outsider.id, b.id)).rejects.toThrow(RelationshipArchiveError);
  await expect(archiveRelationshipForUser(outsider.id, b.id)).rejects.toThrow("没有找到这段通信关系。");
  await expect(archiveRelationshipForUser(a.id, b.id)).rejects.toThrow("这段通信已经归档。");
  expect((await loadMailStore()).relationships.find((row) => row.id === before?.id)?.status).toBe("ARCHIVED");
});

it("另一方恢复后双方回到默认通信簿，并可以再寄信", async () => {
  const sentAt = new Date("2020-01-01T00:00:00.000Z");
  const a = await registerMailUser({ name: "甲", postOfficeId: "shenzhen-central" });
  const b = await registerMailUser({ name: "乙", postOfficeId: "chengdu-central" });
  const invite = await connect(a, b, "先归档再恢复", sentAt);
  await archiveRelationshipForUser(a.id, b.id, new Date("2026-12-06T00:00:00.000Z"));
  const restoredAt = new Date("2026-12-07T00:00:00.000Z");
  await restoreRelationshipForUser(b.id, a.id, restoredAt);

  const pair = (await loadMailStore()).relationships.find((row) => row.createdFromInvitationId === invite.id);
  expect(pair).toMatchObject({ status: "CONNECTED", updatedAt: restoredAt.toISOString() });
  expect((await listRelationshipsForUser(a.id)).map((row) => row.contact.id)).toEqual([b.id]);
  expect((await listRelationshipsForUser(b.id)).map((row) => row.contact.id)).toEqual([a.id]);
  expect(await listArchivedRelationshipsForUser(a.id)).toEqual([]);
  expect(await listArchivedRelationshipsForUser(b.id)).toEqual([]);
  expect((await getAddressBookRelationship(a.id, b.id))?.status).toBe("CONNECTED");

  const reply = await sendLetterToConnected(a, { recipientPublicId: b.publicId, content: "恢复后再写" });
  const store = await loadMailStore();
  expect(store.letters.find((letter) => letter.id === invite.letterId)?.content).toBe("先归档再恢复");
  expect(store.letters.find((letter) => letter.id === reply)).toMatchObject({
    senderId: a.id,
    recipientId: b.id,
    content: "恢复后再写",
  });
  expect((await listMailboxLetters(b.id)).map((letter) => letter.id)).toEqual(
    expect.arrayContaining([invite.letterId, reply]),
  );
});

it("拒收关系不能借归档或恢复改写，旁人也不能改别人的关系", async () => {
  const a = await registerMailUser({ name: "甲" });
  const b = await registerMailUser({ name: "乙" });
  const outsider = await registerMailUser({ name: "丁" });
  const invite = await createInvitationWithLetter(a, {
    recipientHintName: "乙",
    content: "请拒收",
    expiresInDays: 7,
  });
  expect((await claimInvitation(invite.token, b, "", "block")).ok).toBe(true);
  await expect(archiveRelationshipForUser(a.id, b.id)).rejects.toThrow("已拒收的关系不能归档。");
  await expect(archiveRelationshipForUser(b.id, a.id)).rejects.toThrow("已拒收的关系不能归档。");
  await expect(restoreRelationshipForUser(a.id, b.id)).rejects.toThrow("只有已归档的通信可以恢复通邮。");
  await expect(archiveRelationshipForUser(a.id, a.id)).rejects.toThrow("没有找到这段通信关系。");
  await expect(restoreRelationshipForUser(outsider.id, a.id)).rejects.toThrow("没有找到这段通信关系。");
  expect((await loadMailStore()).relationships.find((row) => row.createdFromInvitationId === invite.id)).toMatchObject({
    status: "BLOCKED",
    blockSource: "invitation_refusal",
  });
  expect(await listRelationshipsForUser(a.id)).toEqual([]);
  expect(await listArchivedRelationshipsForUser(a.id)).toEqual([]);
  expect((await listBlockedRelationshipsForUser(a.id)).map((row) => row.contact.id)).toEqual([b.id]);
  expect((await getAddressBookRelationship(a.id, b.id))?.status).toBe("BLOCKED");
  expect((await getAddressBookRelationship(b.id, a.id))?.contact.id).toBe(a.id);
  expect((await loadMailStore()).letters).toHaveLength(1);
});
