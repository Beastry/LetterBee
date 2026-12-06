import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { DISPLAY_NAME_MAX_LENGTH } from "./profile";
import { CONTACT_NOTE_TOO_LONG_ERROR } from "./relationship";
import {
  archiveRelationshipForUser,
  blockRelationshipForUser,
  claimInvitation,
  ContactNoteError,
  createInvitationWithLetter,
  getAddressBookRelationship,
  getInvitationByToken,
  listArchivedRelationshipsForUser,
  listBlockedRelationshipsForUser,
  listRelationshipsForUser,
  loadMailStore,
  registerMailUser,
  restoreRelationshipForUser,
  sendLetterToConnected,
  unblockRelationshipForUser,
  updateContactNoteForUser,
} from "./mail-store";

let directory: string;
beforeEach(async () => {
  directory = await mkdtemp(path.join(tmpdir(), "zqc-note-test-"));
  vi.stubEnv("MAIL_DATA_DIR", directory);
});
afterEach(async () => {
  vi.unstubAllEnvs();
  await rm(directory, { recursive: true, force: true });
});

async function pair() {
  const a = await registerMailUser({
    name: "寄信甲",
    publicId: "MailA0001",
    postOfficeId: "shenzhen-central",
  });
  const b = await registerMailUser({
    name: "收信乙",
    publicId: "MailB0001",
    postOfficeId: "chengdu-central",
  });
  const invite = await createInvitationWithLetter(a, {
    recipientHintName: "乙",
    content: "见字如面",
    expiresInDays: 7,
  });
  return { a, b, invite };
}

it("认领时写下的备注只改认领者看到的称呼", async () => {
  const { a, b, invite } = await pair();
  expect((await claimInvitation(invite.token, b, "", "accept", new Date(), "  阿近  ")).ok).toBe(true);

  const bSide = (await listRelationshipsForUser(b.id))[0];
  const aSide = (await listRelationshipsForUser(a.id))[0];
  expect(bSide.displayName).toBe("阿近");
  expect(bSide.contact).toMatchObject({ id: a.id, name: "寄信甲", publicId: "MailA0001" });
  expect(aSide.displayName).toBe("收信乙");
  expect(aSide.contact).toMatchObject({ id: b.id, name: "收信乙", publicId: "MailB0001" });
  expect(bSide.viewerNotes).toEqual({ [b.id]: "阿近" });
  expect(aSide.viewerNotes).toEqual({ [b.id]: "阿近" });
  expect((await getAddressBookRelationship(b.id, a.id))?.displayName).toBe("阿近");
  expect((await getAddressBookRelationship(a.id, b.id))?.displayName).toBe("收信乙");

  const stored = await loadMailStore();
  expect(stored.users[a.id]).toMatchObject({ name: "寄信甲", publicId: "MailA0001" });
  expect(stored.users[b.id]).toMatchObject({ name: "收信乙", publicId: "MailB0001" });
  expect(stored.relationships[0]).toMatchObject({
    status: "CONNECTED",
    viewerNotes: { [b.id]: "阿近" },
  });
  expect(await sendLetterToConnected(a, { contactUserId: b.id, content: "备注不挡寄信" })).toBeTruthy();
});

it("认领时备注留空仍完成，双方显示账号名", async () => {
  const { a, b, invite } = await pair();
  expect((await claimInvitation(invite.token, b, "", "accept", new Date(), "   ")).ok).toBe(true);
  expect((await listRelationshipsForUser(b.id))[0].displayName).toBe("寄信甲");
  expect((await listRelationshipsForUser(a.id))[0].displayName).toBe("收信乙");
  expect((await loadMailStore()).relationships[0].viewerNotes).toBeUndefined();
  expect((await loadMailStore()).relationships[0].status).toBe("CONNECTED");
});

it("过长的认领备注被拒绝，邀请和账号名都不变", async () => {
  const { a, b, invite } = await pair();
  const tooLong = "啊".repeat(DISPLAY_NAME_MAX_LENGTH + 1);
  expect(await claimInvitation(invite.token, b, "", "accept", new Date(), tooLong)).toMatchObject({
    ok: false,
    reason: "note",
  });
  expect((await getInvitationByToken(invite.token))?.invitation.status).toBe("PENDING");
  expect(await listRelationshipsForUser(a.id)).toEqual([]);
  expect((await loadMailStore()).users[a.id].name).toBe("寄信甲");
  expect((await loadMailStore()).users[b.id].name).toBe("收信乙");
});

it("拒收不保存备注，也不改关系状态机", async () => {
  const { a, b, invite } = await pair();
  expect((await claimInvitation(invite.token, b, "", "block", new Date(), "阿近")).ok).toBe(true);
  const row = (await loadMailStore()).relationships[0];
  expect(row).toMatchObject({ status: "BLOCKED", blockSource: "invitation_refusal" });
  expect(row.viewerNotes).toBeUndefined();
  expect((await listBlockedRelationshipsForUser(b.id))[0].displayName).toBe("寄信甲");
  expect((await loadMailStore()).users[a.id].name).toBe("寄信甲");
});

it("通邮后改备注只影响本侧，清空后回退账号名", async () => {
  const { a, b, invite } = await pair();
  expect((await claimInvitation(invite.token, b, "", "accept", new Date(), "阿近")).ok).toBe(true);
  await updateContactNoteForUser(a.id, b.id, "  小林  ");

  expect((await listRelationshipsForUser(a.id))[0].displayName).toBe("小林");
  expect((await listRelationshipsForUser(b.id))[0].displayName).toBe("阿近");
  expect((await getAddressBookRelationship(a.id, b.id))?.displayName).toBe("小林");
  expect((await loadMailStore()).relationships[0].viewerNotes).toEqual({
    [b.id]: "阿近",
    [a.id]: "小林",
  });
  expect((await loadMailStore()).users[b.id]).toMatchObject({
    name: "收信乙",
    publicId: "MailB0001",
  });
  expect((await loadMailStore()).relationships[0].status).toBe("CONNECTED");

  await updateContactNoteForUser(a.id, b.id, "   ");
  expect((await listRelationshipsForUser(a.id))[0].displayName).toBe("收信乙");
  expect((await listRelationshipsForUser(b.id))[0].displayName).toBe("阿近");
  expect((await loadMailStore()).relationships[0].viewerNotes).toEqual({ [b.id]: "阿近" });
});

it("再次认领时留空不覆盖已有备注，填写则只改认领者", async () => {
  const { a, b, invite } = await pair();
  expect((await claimInvitation(invite.token, b, "", "accept", new Date(), "阿近")).ok).toBe(true);
  await updateContactNoteForUser(a.id, b.id, "小林");
  const again = await createInvitationWithLetter(a, {
    recipientHintName: "乙",
    content: "再一封",
    expiresInDays: 7,
  });
  expect((await claimInvitation(again.token, b, "", "accept", new Date(), "")).ok).toBe(true);
  expect((await loadMailStore()).relationships).toHaveLength(1);
  expect((await loadMailStore()).relationships[0].viewerNotes).toEqual({
    [b.id]: "阿近",
    [a.id]: "小林",
  });
  const third = await createInvitationWithLetter(a, {
    recipientHintName: "乙",
    content: "第三封",
    expiresInDays: 7,
  });
  expect((await claimInvitation(third.token, b, "", "accept", new Date(), "阿远")).ok).toBe(true);
  expect((await loadMailStore()).relationships[0].viewerNotes).toEqual({
    [b.id]: "阿远",
    [a.id]: "小林",
  });
  expect((await listRelationshipsForUser(a.id))[0].displayName).toBe("小林");
  expect((await listRelationshipsForUser(b.id))[0].displayName).toBe("阿远");
});

it("非法备注被拒绝且不改已保存的称呼", async () => {
  const { a, b, invite } = await pair();
  expect((await claimInvitation(invite.token, b, "", "accept")).ok).toBe(true);
  await updateContactNoteForUser(a.id, b.id, "小林");
  await expect(
    updateContactNoteForUser(a.id, b.id, "啊".repeat(DISPLAY_NAME_MAX_LENGTH + 1)),
  ).rejects.toThrow(CONTACT_NOTE_TOO_LONG_ERROR);
  await expect(updateContactNoteForUser(a.id, b.id, 12 as unknown as string)).rejects.toThrow(
    ContactNoteError,
  );
  expect((await listRelationshipsForUser(a.id))[0].displayName).toBe("小林");
  expect((await loadMailStore()).users[b.id].name).toBe("收信乙");
  await expect(updateContactNoteForUser(a.id, "missing-user", "小林")).rejects.toThrow(
    "没有找到这段通信关系。",
  );
  const outsider = await registerMailUser({ name: "旁人" });
  await expect(updateContactNoteForUser(outsider.id, b.id, "小林")).rejects.toThrow(
    "没有找到这段通信关系。",
  );
});

it("已屏蔽后再认领仍是 blocked，备注过长不会改掉这个结果", async () => {
  const { a, b, invite } = await pair();
  expect((await claimInvitation(invite.token, b, "", "block")).ok).toBe(true);
  const again = await createInvitationWithLetter(a, {
    recipientHintName: "乙",
    content: "再邀",
    expiresInDays: 7,
  });
  expect(
    await claimInvitation(again.token, b, "", "accept", new Date(), "啊".repeat(DISPLAY_NAME_MAX_LENGTH + 1)),
  ).toMatchObject({ ok: false, reason: "blocked" });
  expect((await loadMailStore()).relationships[0]).toMatchObject({
    status: "BLOCKED",
    blockSource: "invitation_refusal",
  });
  expect((await loadMailStore()).relationships[0].viewerNotes).toBeUndefined();
  expect((await loadMailStore()).users[a.id].name).toBe("寄信甲");
});

it("已归档和已屏蔽列表仍显示本侧备注，但只有通邮中可以修改", async () => {
  const { a, b, invite } = await pair();
  expect((await claimInvitation(invite.token, b, "", "accept", new Date(), "阿近")).ok).toBe(true);
  await updateContactNoteForUser(a.id, b.id, "小林");
  await archiveRelationshipForUser(a.id, b.id);
  expect((await listArchivedRelationshipsForUser(a.id))[0].displayName).toBe("小林");
  expect((await listArchivedRelationshipsForUser(b.id))[0].displayName).toBe("阿近");
  expect((await getAddressBookRelationship(a.id, b.id))?.displayName).toBe("小林");
  await expect(updateContactNoteForUser(a.id, b.id, "新备注")).rejects.toThrow(
    "只有正在通邮的联系人可以修改备注。",
  );
  await restoreRelationshipForUser(a.id, b.id);
  expect((await listRelationshipsForUser(a.id))[0].displayName).toBe("小林");

  await blockRelationshipForUser(a.id, b.id);
  expect((await listBlockedRelationshipsForUser(a.id))[0].displayName).toBe("小林");
  expect((await listBlockedRelationshipsForUser(b.id))[0].displayName).toBe("阿近");
  expect((await loadMailStore()).relationships[0]).toMatchObject({
    status: "BLOCKED",
    blockSource: "address_book",
    viewerNotes: { [b.id]: "阿近", [a.id]: "小林" },
  });
  await expect(updateContactNoteForUser(b.id, a.id, "改不了")).rejects.toThrow(
    "只有正在通邮的联系人可以修改备注。",
  );
  await unblockRelationshipForUser(a.id, b.id);
  expect((await loadMailStore()).relationships[0].status).toBe("CONNECTED");
  expect((await listRelationshipsForUser(b.id))[0].displayName).toBe("阿近");
  expect((await listRelationshipsForUser(a.id))[0].displayName).toBe("小林");
  expect((await loadMailStore()).users[a.id].publicId).toBe("MailA0001");
  expect((await loadMailStore()).users[b.id].publicId).toBe("MailB0001");
});
