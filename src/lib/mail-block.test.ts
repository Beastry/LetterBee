import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { listCorrespondenceWith } from "./correspondence";
import {
  archiveRelationshipForUser,
  blockRelationshipForUser,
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
  RelationshipBlockError,
  restoreRelationshipForUser,
  sendLetterToConnected,
  type MailUser,
} from "./mail-store";
import { sendLetterDeniedReason } from "./relationship";

let directory: string;
beforeEach(async () => {
  directory = await mkdtemp(path.join(tmpdir(), "zqc-block-test-"));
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

const blockedReason = sendLetterDeniedReason("BLOCKED");

it("屏蔽共享关系后双方默认通信簿和已归档都不再列出，旧信仍在且不能再寄", async () => {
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
  const relationshipCount = (await loadMailStore()).relationships.length;

  const blockedAt = new Date("2026-12-06T00:00:00.000Z");
  await blockRelationshipForUser(a.id, b.id, blockedAt);

  const store = await loadMailStore();
  const pair = store.relationships.filter(
    (row) =>
      (row.userAId === a.id && row.userBId === b.id) ||
      (row.userAId === b.id && row.userBId === a.id),
  );
  expect(pair).toHaveLength(1);
  expect(store.relationships).toHaveLength(relationshipCount);
  expect(pair[0]).toMatchObject({
    id: before?.id,
    status: "BLOCKED",
    blockSource: "address_book",
    createdFromInvitationId: invite.id,
    createdAt: before?.createdAt,
    updatedAt: blockedAt.toISOString(),
  });
  expect(store.letters.find((letter) => letter.id === invite.letterId)).toMatchObject({
    content: "旧信仍在",
    status: "OPENED",
    openedAt: openedAt.toISOString(),
  });
  expect((await listRelationshipsForUser(a.id)).map((row) => row.contact.id)).toEqual([c.id]);
  expect(await listRelationshipsForUser(b.id)).toEqual([]);
  expect(await listArchivedRelationshipsForUser(a.id)).toEqual([]);
  expect(await listArchivedRelationshipsForUser(b.id)).toEqual([]);
  expect((await listBlockedRelationshipsForUser(a.id)).map((row) => row.contact.id)).toEqual([b.id]);
  expect((await listBlockedRelationshipsForUser(b.id)).map((row) => row.contact.id)).toEqual([a.id]);
  expect(await listBlockedRelationshipsForUser(c.id)).toEqual([]);
  expect((await listRelationshipsForUser(c.id)).map((row) => row.contact.id)).toEqual([a.id]);
  expect((await getAddressBookRelationship(a.id, b.id))?.status).toBe("BLOCKED");
  expect((await getAddressBookRelationship(b.id, a.id))?.contact.id).toBe(a.id);
  expect(await getAddressBookRelationship(a.id, outsider.id)).toBeNull();

  const mailboxIds = (await listMailboxLetters(a.id, openedAt)).map((letter) => letter.id);
  expect(mailboxIds).toContain(invite.letterId);
  expect((await listMailboxLetters(b.id, openedAt)).map((letter) => letter.id)).toContain(invite.letterId);
  expect((await listCorrespondenceWith(a.id, b.id, openedAt)).map((entry) => entry.id)).toContain(invite.letterId);
  const readable = await getReadableMailLetter(b.id, invite.letterId, "2020-01-03", openedAt);
  expect(readable?.inTransit).toBe(false);
  expect(readable?.letter.content).toBe("旧信仍在");
  expect(readable?.letter.status).toBe("OPENED");

  const letterCount = (await loadMailStore()).letters.length;
  for (const [sender, recipient] of [[a, b], [b, a]] as const) {
    await expect(
      sendLetterToConnected(sender, { recipientPublicId: recipient.publicId, content: "还想写信" }),
    ).rejects.toThrow(blockedReason);
    await expect(
      sendLetterToConnected(sender, { contactUserId: recipient.id, content: "还想写信" }),
    ).rejects.toThrow(blockedReason);
  }
  expect(blockedReason).toBe("你们之间已设置拒收，暂时不能寄信。");
  expect((await loadMailStore()).letters).toHaveLength(letterCount);
  const stillToC = await sendLetterToConnected(a, { contactUserId: c.id, content: "丙仍可收信" });
  expect((await loadMailStore()).letters.find((letter) => letter.id === stillToC)?.recipientId).toBe(c.id);

  await expect(blockRelationshipForUser(outsider.id, b.id)).rejects.toThrow(RelationshipBlockError);
  await expect(blockRelationshipForUser(outsider.id, b.id)).rejects.toThrow("没有找到这段通信关系。");
  await expect(blockRelationshipForUser(a.id, a.id)).rejects.toThrow("没有找到这段通信关系。");
  await expect(blockRelationshipForUser(a.id, b.id)).rejects.toThrow("这段通信已经屏蔽。");
  await expect(archiveRelationshipForUser(a.id, b.id)).rejects.toThrow(RelationshipArchiveError);
  await expect(archiveRelationshipForUser(a.id, b.id)).rejects.toThrow("已拒收的关系不能归档。");
  await expect(restoreRelationshipForUser(b.id, a.id)).rejects.toThrow("只有已归档的通信可以恢复通邮。");
  expect((await loadMailStore()).relationships.find((row) => row.id === before?.id)?.status).toBe("BLOCKED");

  const again = await createInvitationWithLetter(a, {
    recipientHintName: b.name,
    content: "再邀一次",
    expiresInDays: 7,
  });
  expect(await claimInvitation(again.token, b, "", "accept")).toMatchObject({ ok: false, reason: "blocked" });
  expect((await loadMailStore()).relationships.find((row) => row.id === before?.id)).toMatchObject({
    status: "BLOCKED",
    blockSource: "address_book",
  });
  expect((await loadMailStore()).letters.find((letter) => letter.id === invite.letterId)?.content).toBe("旧信仍在");
});

it("已归档的联系人可以改成屏蔽，之后不能再当归档恢复", async () => {
  const sentAt = new Date("2020-01-01T00:00:00.000Z");
  const a = await registerMailUser({ name: "甲", postOfficeId: "shenzhen-central" });
  const b = await registerMailUser({ name: "乙", postOfficeId: "chengdu-central" });
  const invite = await connect(a, b, "先归档再屏蔽", sentAt);
  await archiveRelationshipForUser(a.id, b.id, new Date("2026-12-06T00:00:00.000Z"));
  expect((await listArchivedRelationshipsForUser(a.id)).map((row) => row.contact.id)).toEqual([b.id]);

  const blockedAt = new Date("2026-12-07T00:00:00.000Z");
  await blockRelationshipForUser(b.id, a.id, blockedAt);

  const pair = (await loadMailStore()).relationships.find((row) => row.createdFromInvitationId === invite.id);
  expect(pair).toMatchObject({ status: "BLOCKED", blockSource: "address_book", updatedAt: blockedAt.toISOString() });
  expect(await listRelationshipsForUser(a.id)).toEqual([]);
  expect(await listArchivedRelationshipsForUser(a.id)).toEqual([]);
  expect(await listArchivedRelationshipsForUser(b.id)).toEqual([]);
  expect((await listBlockedRelationshipsForUser(a.id)).map((row) => row.contact.id)).toEqual([b.id]);
  expect((await listBlockedRelationshipsForUser(b.id)).map((row) => row.contact.id)).toEqual([a.id]);
  expect((await getAddressBookRelationship(a.id, b.id))?.status).toBe("BLOCKED");
  await expect(restoreRelationshipForUser(a.id, b.id)).rejects.toThrow("只有已归档的通信可以恢复通邮。");
  await expect(
    sendLetterToConnected(a, { recipientPublicId: b.publicId, content: "归档之后再写" }),
  ).rejects.toThrow(blockedReason);
  expect((await loadMailStore()).letters.find((letter) => letter.id === invite.letterId)?.content).toBe("先归档再屏蔽");
});

it("邀请拒收产生的屏蔽联系人仍出现在已屏蔽列表，且不能被改回通邮", async () => {
  const a = await registerMailUser({ name: "甲", postOfficeId: "shenzhen-central" });
  const b = await registerMailUser({ name: "乙", postOfficeId: "chengdu-central" });
  const c = await registerMailUser({ name: "丙", postOfficeId: "shenzhen-central" });
  const refused = await createInvitationWithLetter(a, {
    recipientHintName: "乙",
    content: "请拒收",
    expiresInDays: 7,
  });
  expect((await claimInvitation(refused.token, b, "", "block")).ok).toBe(true);
  const connected = await connect(a, c, "仍在通邮", new Date("2020-02-01T00:00:00.000Z"));
  await blockRelationshipForUser(a.id, c.id, new Date("2026-12-06T00:00:00.000Z"));

  expect((await listBlockedRelationshipsForUser(a.id)).map((row) => row.contact.id)).toEqual([b.id, c.id]);
  expect((await listBlockedRelationshipsForUser(b.id)).map((row) => row.contact.id)).toEqual([a.id]);
  expect(await listRelationshipsForUser(a.id)).toEqual([]);
  expect(await listArchivedRelationshipsForUser(a.id)).toEqual([]);
  expect((await getAddressBookRelationship(a.id, b.id))?.status).toBe("BLOCKED");
  expect((await getAddressBookRelationship(b.id, a.id))?.contact.name).toBe("甲");
  await expect(blockRelationshipForUser(a.id, b.id)).rejects.toThrow("这段通信已经屏蔽。");
  await expect(restoreRelationshipForUser(a.id, b.id)).rejects.toThrow("只有已归档的通信可以恢复通邮。");
  const later = await createInvitationWithLetter(a, {
    recipientHintName: "乙",
    content: "不能覆盖拒收",
    expiresInDays: 7,
  });
  expect(await claimInvitation(later.token, b, "", "accept")).toMatchObject({ ok: false, reason: "blocked" });
  expect((await loadMailStore()).relationships.find((row) => row.createdFromInvitationId === refused.id)).toMatchObject({
    status: "BLOCKED",
    blockSource: "invitation_refusal",
  });
  expect((await loadMailStore()).relationships.find((row) => row.createdFromInvitationId === connected.id)).toMatchObject({
    status: "BLOCKED",
    blockSource: "address_book",
  });
  expect((await loadMailStore()).letters.find((letter) => letter.id === connected.letterId)?.content).toBe("仍在通邮");
  expect((await loadMailStore()).relationships).toHaveLength(2);
});
