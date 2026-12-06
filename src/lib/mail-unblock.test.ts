import { readFile, mkdtemp, rm, writeFile } from "node:fs/promises";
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
  RelationshipUnblockError,
  restoreRelationshipForUser,
  sendLetterToConnected,
  unblockRelationshipForUser,
  type MailUser,
} from "./mail-store";
import {
  UNBLOCK_INVITATION_REFUSAL_ERROR,
  UNBLOCK_NOT_BLOCKED_ERROR,
  UNBLOCK_UNPROVEN_ERROR,
  sendLetterDeniedReason,
} from "./relationship";

let directory: string;
beforeEach(async () => {
  directory = await mkdtemp(path.join(tmpdir(), "zqc-unblock-test-"));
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

it("通信簿屏蔽后任一方解除，双方回到通邮并可再寄，旧信仍在", async () => {
  const sentAt = new Date("2020-01-01T00:00:00.000Z");
  const openedAt = new Date("2020-01-03T00:00:00.000Z");
  const a = await registerMailUser({ name: "甲", postOfficeId: "shenzhen-central" });
  const b = await registerMailUser({ name: "乙", postOfficeId: "chengdu-central" });
  const invite = await connect(a, b, "旧信仍在", sentAt);
  await refreshArrivedLetters(openedAt);
  await markMailLetterOpened(b.id, invite.letterId, openedAt);
  const before = (await loadMailStore()).relationships.find((row) => row.createdFromInvitationId === invite.id);
  const blockedAt = new Date("2026-12-06T00:00:00.000Z");
  await blockRelationshipForUser(a.id, b.id, blockedAt);
  expect((await loadMailStore()).relationships.find((row) => row.id === before?.id)?.blockSource).toBe("address_book");

  const unblockedAt = new Date("2026-12-08T00:00:00.000Z");
  const restored = await unblockRelationshipForUser(b.id, a.id, unblockedAt);
  expect(restored).toMatchObject({
    id: before?.id,
    status: "CONNECTED",
    updatedAt: unblockedAt.toISOString(),
  });
  expect(restored.blockSource).toBeUndefined();

  const store = await loadMailStore();
  const pair = store.relationships.filter(
    (row) =>
      (row.userAId === a.id && row.userBId === b.id) ||
      (row.userAId === b.id && row.userBId === a.id),
  );
  expect(pair).toHaveLength(1);
  expect(store.relationships).toHaveLength(1);
  expect(pair[0]).toMatchObject({
    id: before?.id,
    status: "CONNECTED",
    createdFromInvitationId: invite.id,
    createdAt: before?.createdAt,
    updatedAt: unblockedAt.toISOString(),
  });
  expect(pair[0].blockSource).toBeUndefined();
  expect(store.letters.find((letter) => letter.id === invite.letterId)).toMatchObject({
    content: "旧信仍在",
    status: "OPENED",
    openedAt: openedAt.toISOString(),
  });
  expect((await listRelationshipsForUser(a.id)).map((row) => row.contact.id)).toEqual([b.id]);
  expect((await listRelationshipsForUser(b.id)).map((row) => row.contact.id)).toEqual([a.id]);
  expect(await listArchivedRelationshipsForUser(a.id)).toEqual([]);
  expect(await listArchivedRelationshipsForUser(b.id)).toEqual([]);
  expect(await listBlockedRelationshipsForUser(a.id)).toEqual([]);
  expect(await listBlockedRelationshipsForUser(b.id)).toEqual([]);
  expect((await getAddressBookRelationship(a.id, b.id))?.status).toBe("CONNECTED");
  expect((await getAddressBookRelationship(b.id, a.id))?.contact.id).toBe(a.id);
  expect((await listMailboxLetters(a.id, openedAt)).map((letter) => letter.id)).toContain(invite.letterId);
  expect((await listMailboxLetters(b.id, openedAt)).map((letter) => letter.id)).toContain(invite.letterId);
  expect((await listCorrespondenceWith(a.id, b.id, openedAt)).map((entry) => entry.id)).toContain(invite.letterId);
  const readable = await getReadableMailLetter(b.id, invite.letterId, "2020-01-03", openedAt);
  expect(readable?.inTransit).toBe(false);
  expect(readable?.letter.content).toBe("旧信仍在");
  expect(readable?.letter.status).toBe("OPENED");

  const fromA = await sendLetterToConnected(a, { recipientPublicId: b.publicId, content: "解除后再写" });
  const fromB = await sendLetterToConnected(b, { contactUserId: a.id, content: "也可以回信" });
  const letters = (await loadMailStore()).letters;
  expect(letters.find((letter) => letter.id === fromA)?.recipientId).toBe(b.id);
  expect(letters.find((letter) => letter.id === fromB)?.recipientId).toBe(a.id);
  expect(letters.find((letter) => letter.id === invite.letterId)?.content).toBe("旧信仍在");
  expect(letters).toHaveLength(3);
});

it("先归档再屏蔽，解除后是通邮而不是归档", async () => {
  const sentAt = new Date("2020-01-01T00:00:00.000Z");
  const a = await registerMailUser({ name: "甲", postOfficeId: "shenzhen-central" });
  const b = await registerMailUser({ name: "乙", postOfficeId: "chengdu-central" });
  const invite = await connect(a, b, "先归档再屏蔽", sentAt);
  await archiveRelationshipForUser(a.id, b.id, new Date("2026-12-06T00:00:00.000Z"));
  const blockedAt = new Date("2026-12-07T00:00:00.000Z");
  await blockRelationshipForUser(b.id, a.id, blockedAt);
  expect((await loadMailStore()).relationships.find((row) => row.createdFromInvitationId === invite.id)).toMatchObject({
    status: "BLOCKED",
    blockSource: "address_book",
  });
  await expect(restoreRelationshipForUser(a.id, b.id)).rejects.toThrow(RelationshipArchiveError);
  await expect(restoreRelationshipForUser(a.id, b.id)).rejects.toThrow("只有已归档的通信可以恢复通邮。");

  const unblockedAt = new Date("2026-12-09T00:00:00.000Z");
  await unblockRelationshipForUser(a.id, b.id, unblockedAt);

  const pair = (await loadMailStore()).relationships.find((row) => row.createdFromInvitationId === invite.id);
  expect(pair).toMatchObject({ status: "CONNECTED", updatedAt: unblockedAt.toISOString() });
  expect(pair?.blockSource).toBeUndefined();
  expect((await listRelationshipsForUser(a.id)).map((row) => row.contact.id)).toEqual([b.id]);
  expect((await listRelationshipsForUser(b.id)).map((row) => row.contact.id)).toEqual([a.id]);
  expect(await listArchivedRelationshipsForUser(a.id)).toEqual([]);
  expect(await listArchivedRelationshipsForUser(b.id)).toEqual([]);
  expect(await listBlockedRelationshipsForUser(a.id)).toEqual([]);
  expect(await listBlockedRelationshipsForUser(b.id)).toEqual([]);
  const sent = await sendLetterToConnected(b, { recipientPublicId: a.publicId, content: "不是留在归档" });
  expect((await loadMailStore()).letters.find((letter) => letter.id === sent)?.recipientId).toBe(a.id);
  expect((await loadMailStore()).letters.find((letter) => letter.id === invite.letterId)?.content).toBe("先归档再屏蔽");
});

it("邀请拒收且从未通邮的屏蔽不能解除，双方仍不能寄信", async () => {
  const a = await registerMailUser({ name: "甲", postOfficeId: "shenzhen-central" });
  const b = await registerMailUser({ name: "乙", postOfficeId: "chengdu-central" });
  const refused = await createInvitationWithLetter(a, {
    recipientHintName: "乙",
    content: "请拒收",
    expiresInDays: 7,
  });
  expect((await claimInvitation(refused.token, b, "", "block")).ok).toBe(true);
  const before = (await loadMailStore()).relationships.find((row) => row.createdFromInvitationId === refused.id);
  expect(before).toMatchObject({ status: "BLOCKED", blockSource: "invitation_refusal" });
  const letterCount = (await loadMailStore()).letters.length;

  await expect(unblockRelationshipForUser(a.id, b.id)).rejects.toBeInstanceOf(RelationshipUnblockError);
  await expect(unblockRelationshipForUser(a.id, b.id)).rejects.toThrow(UNBLOCK_INVITATION_REFUSAL_ERROR);
  await expect(unblockRelationshipForUser(b.id, a.id)).rejects.toThrow(UNBLOCK_INVITATION_REFUSAL_ERROR);
  await expect(restoreRelationshipForUser(a.id, b.id)).rejects.toThrow("只有已归档的通信可以恢复通邮。");

  const after = (await loadMailStore()).relationships.find((row) => row.id === before?.id);
  expect(after).toMatchObject({
    id: before?.id,
    status: "BLOCKED",
    blockSource: "invitation_refusal",
    createdAt: before?.createdAt,
  });
  expect((await loadMailStore()).relationships).toHaveLength(1);
  expect((await loadMailStore()).letters).toHaveLength(letterCount);
  expect((await listBlockedRelationshipsForUser(a.id)).map((row) => row.contact.id)).toEqual([b.id]);
  expect((await listBlockedRelationshipsForUser(b.id)).map((row) => row.contact.id)).toEqual([a.id]);
  expect(await listRelationshipsForUser(a.id)).toEqual([]);
  expect(await listRelationshipsForUser(b.id)).toEqual([]);
  expect((await getAddressBookRelationship(a.id, b.id))?.status).toBe("BLOCKED");
  for (const [sender, recipient] of [[a, b], [b, a]] as const) {
    await expect(
      sendLetterToConnected(sender, { recipientPublicId: recipient.publicId, content: "不该寄出" }),
    ).rejects.toThrow(blockedReason);
    await expect(
      sendLetterToConnected(sender, { contactUserId: recipient.id, content: "不该寄出" }),
    ).rejects.toThrow(blockedReason);
  }
  const later = await createInvitationWithLetter(a, {
    recipientHintName: "乙",
    content: "不能覆盖拒收",
    expiresInDays: 7,
  });
  expect(await claimInvitation(later.token, b, "", "accept")).toMatchObject({ ok: false, reason: "blocked" });
  expect((await loadMailStore()).relationships.find((row) => row.id === before?.id)).toMatchObject({
    status: "BLOCKED",
    blockSource: "invitation_refusal",
  });
  expect((await loadMailStore()).letters.find((letter) => letter.id === refused.letterId)?.recipientId).toBeUndefined();
});

it("缺少或无法识别来源标记的旧屏蔽行不能解除，即使往来信件还在", async () => {
  const sentAt = new Date("2020-01-01T00:00:00.000Z");
  const a = await registerMailUser({ name: "甲", postOfficeId: "shenzhen-central" });
  const b = await registerMailUser({ name: "乙", postOfficeId: "chengdu-central" });
  const outsider = await registerMailUser({ name: "丁" });
  const invite = await connect(a, b, "旧信不能当证明", sentAt);
  await blockRelationshipForUser(a.id, b.id, new Date("2026-12-06T00:00:00.000Z"));
  const file = path.join(directory, "mail.json");
  const raw = JSON.parse(await readFile(file, "utf8")) as {
    relationships: Array<{ createdFromInvitationId?: string; blockSource?: string; status?: string }>;
  };
  const row = raw.relationships.find((item) => item.createdFromInvitationId === invite.id);
  expect(row?.blockSource).toBe("address_book");
  delete row?.blockSource;
  await writeFile(file, JSON.stringify(raw));

  await expect(unblockRelationshipForUser(a.id, b.id)).rejects.toThrow(UNBLOCK_UNPROVEN_ERROR);
  await expect(unblockRelationshipForUser(b.id, a.id)).rejects.toThrow(UNBLOCK_UNPROVEN_ERROR);
  let stored = (await loadMailStore()).relationships.find((item) => item.createdFromInvitationId === invite.id);
  expect(stored).toMatchObject({ status: "BLOCKED" });
  expect(stored?.blockSource).toBeUndefined();
  expect((await loadMailStore()).letters.find((letter) => letter.id === invite.letterId)?.content).toBe("旧信不能当证明");
  await expect(
    sendLetterToConnected(a, { contactUserId: b.id, content: "不能因为旧信就通邮" }),
  ).rejects.toThrow(blockedReason);

  const unknown = JSON.parse(await readFile(file, "utf8")) as {
    relationships: Array<{ createdFromInvitationId?: string; blockSource?: string }>;
  };
  const marked = unknown.relationships.find((item) => item.createdFromInvitationId === invite.id);
  if (!marked) throw new Error("missing relationship");
  marked.blockSource = "legacy";
  await writeFile(file, JSON.stringify(unknown));
  await expect(unblockRelationshipForUser(a.id, b.id)).rejects.toThrow(UNBLOCK_UNPROVEN_ERROR);
  stored = (await loadMailStore()).relationships.find((item) => item.createdFromInvitationId === invite.id);
  expect(stored).toMatchObject({ status: "BLOCKED", blockSource: "legacy" });
  expect((await listBlockedRelationshipsForUser(a.id)).map((item) => item.contact.id)).toEqual([b.id]);
  expect(await listRelationshipsForUser(a.id)).toEqual([]);

  await expect(unblockRelationshipForUser(outsider.id, b.id)).rejects.toThrow("没有找到这段通信关系。");
  await expect(unblockRelationshipForUser(a.id, a.id)).rejects.toThrow("没有找到这段通信关系。");
  await expect(unblockRelationshipForUser(a.id, b.id)).rejects.toThrow(RelationshipUnblockError);
});

it("尚未屏蔽的关系不能解除；之后的邀请拒收会改写来源并继续拒绝解除", async () => {
  const sentAt = new Date("2020-01-01T00:00:00.000Z");
  const a = await registerMailUser({ name: "甲" });
  const b = await registerMailUser({ name: "乙" });
  const invite = await connect(a, b, "曾经通邮", sentAt);
  await expect(unblockRelationshipForUser(a.id, b.id)).rejects.toThrow(UNBLOCK_NOT_BLOCKED_ERROR);
  expect((await getAddressBookRelationship(a.id, b.id))?.status).toBe("CONNECTED");

  await blockRelationshipForUser(a.id, b.id);
  expect((await loadMailStore()).relationships.find((row) => row.createdFromInvitationId === invite.id)?.blockSource).toBe("address_book");
  const again = await createInvitationWithLetter(a, {
    recipientHintName: "乙",
    content: "之后拒收",
    expiresInDays: 7,
  });
  expect((await claimInvitation(again.token, b, "", "block")).ok).toBe(true);
  const pair = (await loadMailStore()).relationships.find((row) => row.createdFromInvitationId === invite.id);
  expect(pair).toMatchObject({ status: "BLOCKED", blockSource: "invitation_refusal" });
  await expect(unblockRelationshipForUser(b.id, a.id)).rejects.toThrow(UNBLOCK_INVITATION_REFUSAL_ERROR);
  expect((await loadMailStore()).relationships.find((row) => row.id === pair?.id)).toMatchObject({
    status: "BLOCKED",
    blockSource: "invitation_refusal",
  });
  expect((await loadMailStore()).letters.find((letter) => letter.id === invite.letterId)?.content).toBe("曾经通邮");
  const later = await createInvitationWithLetter(a, {
    recipientHintName: "乙",
    content: "不能改回通邮",
    expiresInDays: 7,
  });
  expect(await claimInvitation(later.token, b, "", "accept")).toMatchObject({ ok: false, reason: "blocked" });
  expect((await loadMailStore()).relationships).toHaveLength(1);
});
