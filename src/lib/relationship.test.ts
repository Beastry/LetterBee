import { expect, it } from "vitest";
import { DISPLAY_NAME_MAX_LENGTH } from "./profile";
import { canArchive, canBlock, canRestore, canSendLetter, canUnblock, contactDisplayName, CONTACT_NOTE_INVALID_ERROR, CONTACT_NOTE_TOO_LONG_ERROR, createConnectedRelationship, normalizePair, readViewerNote, sendLetterDeniedReason, UNBLOCK_INVITATION_REFUSAL_ERROR, UNBLOCK_NOT_BLOCKED_ERROR, UNBLOCK_UNPROVEN_ERROR, unblockDeniedReason, validateContactNote, writeViewerNote } from "./relationship";
it("双方顺序不会生成两个关系", () => {
  expect(normalizePair("b", "a")).toEqual(normalizePair("a", "b"));
  expect(() => normalizePair("a", "a")).toThrow();
  expect(createConnectedRelationship("b", "a", "invite")).toMatchObject({ userAId: "a", userBId: "b", status: "CONNECTED", createdFromInvitationId: "invite" });
});
it("仅已通邮关系可继续寄信", () => {
  expect(canSendLetter("CONNECTED")).toBe(true);
  for (const status of ["BLOCKED", "ARCHIVED", "PENDING_INVITE"] as const) expect(canSendLetter(status)).toBe(false);
  expect(sendLetterDeniedReason("ARCHIVED")).toBe("这位联系人已归档，恢复通邮后才能再寄信。");
  expect(sendLetterDeniedReason("BLOCKED")).toBe("你们之间已设置拒收，暂时不能寄信。");
  expect(sendLetterDeniedReason("PENDING_INVITE")).toBe("你们尚未建立通信关系，请先通过邀请信认领通邮。");
  expect(sendLetterDeniedReason(undefined)).toBe("你们尚未建立通信关系，请先通过邀请信认领通邮。");
});
it("只有正在通邮的关系可以归档，只有已归档的关系可以恢复", () => {
  expect(canArchive("CONNECTED")).toBe(true);
  expect(canRestore("ARCHIVED")).toBe(true);
  for (const status of ["BLOCKED", "ARCHIVED", "PENDING_INVITE"] as const) expect(canArchive(status)).toBe(false);
  for (const status of ["CONNECTED", "BLOCKED", "PENDING_INVITE"] as const) expect(canRestore(status)).toBe(false);
});
it("正在通邮或已归档的关系可以屏蔽，已屏蔽和未通邮的不能", () => {
  expect(canBlock("CONNECTED")).toBe(true);
  expect(canBlock("ARCHIVED")).toBe(true);
  for (const status of ["BLOCKED", "PENDING_INVITE"] as const) expect(canBlock(status)).toBe(false);
  expect(canSendLetter("BLOCKED")).toBe(false);
  expect(canArchive("BLOCKED")).toBe(false);
  expect(canRestore("BLOCKED")).toBe(false);
});
it("只有通信簿屏蔽且带来源标记的关系可以解除，缺标记不能当成曾经通邮", () => {
  expect(canUnblock("BLOCKED", "address_book")).toBe(true);
  expect(unblockDeniedReason("BLOCKED", "address_book")).toBe("");
  expect(canUnblock("BLOCKED", "invitation_refusal")).toBe(false);
  expect(unblockDeniedReason("BLOCKED", "invitation_refusal")).toBe(UNBLOCK_INVITATION_REFUSAL_ERROR);
  for (const source of [undefined, null, "", "legacy", "ADDRESS_BOOK", " address_book"]) {
    expect(canUnblock("BLOCKED", source)).toBe(false);
    expect(unblockDeniedReason("BLOCKED", source)).toBe(UNBLOCK_UNPROVEN_ERROR);
  }
  for (const status of ["CONNECTED", "ARCHIVED", "PENDING_INVITE"] as const) {
    expect(canUnblock(status, "address_book")).toBe(false);
    expect(unblockDeniedReason(status, "address_book")).toBe(UNBLOCK_NOT_BLOCKED_ERROR);
  }
  expect(canRestore("BLOCKED")).toBe(false);
  expect(canArchive("BLOCKED")).toBe(false);
  expect(canBlock("BLOCKED")).toBe(false);
  expect(canSendLetter("BLOCKED")).toBe(false);
});
it("本侧备注与登录昵称同样限长，留空表示没有备注", () => {
  expect(validateContactNote("  阿近  ")).toEqual({ ok: true, note: "阿近" });
  expect(validateContactNote("")).toEqual({ ok: true, note: "" });
  expect(validateContactNote("   ")).toEqual({ ok: true, note: "" });
  expect(validateContactNote(null)).toEqual({ ok: true, note: "" });
  expect(validateContactNote(undefined)).toEqual({ ok: true, note: "" });
  expect(validateContactNote("啊".repeat(DISPLAY_NAME_MAX_LENGTH))).toEqual({
    ok: true,
    note: "啊".repeat(DISPLAY_NAME_MAX_LENGTH),
  });
  expect(validateContactNote("啊".repeat(DISPLAY_NAME_MAX_LENGTH + 1))).toEqual({
    ok: false,
    error: CONTACT_NOTE_TOO_LONG_ERROR,
  });
  expect(CONTACT_NOTE_TOO_LONG_ERROR).toBe(`备注不能超过 ${DISPLAY_NAME_MAX_LENGTH} 个字。`);
  expect(validateContactNote(12)).toEqual({ ok: false, error: CONTACT_NOTE_INVALID_ERROR });
});
it("备注只影响查看者自己的称呼，清空后回退账号名", () => {
  const notes = writeViewerNote(undefined, "b", "阿近");
  expect(notes).toEqual({ b: "阿近" });
  expect(contactDisplayName("甲", notes, "b")).toBe("阿近");
  expect(contactDisplayName("乙", notes, "a")).toBe("乙");
  expect(readViewerNote(notes, "a")).toBe("");
  const both = writeViewerNote(notes, "a", "  小林 ");
  expect(both).toEqual({ b: "阿近", a: "小林" });
  expect(contactDisplayName("乙", both, "a")).toBe("小林");
  expect(contactDisplayName("甲", both, "b")).toBe("阿近");
  expect(writeViewerNote(both, "a", "   ")).toEqual({ b: "阿近" });
  expect(writeViewerNote({ b: "阿近" }, "b", "")).toBeUndefined();
  expect(contactDisplayName("甲", undefined, "b")).toBe("甲");
  expect(contactDisplayName("甲", { b: "  " }, "b")).toBe("甲");
  expect(readViewerNote(["阿近"] as unknown as Record<string, string>, "b")).toBe("");
});
