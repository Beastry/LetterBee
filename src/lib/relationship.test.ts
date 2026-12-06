import { expect, it } from "vitest";
import { canArchive, canBlock, canRestore, canSendLetter, canUnblock, createConnectedRelationship, normalizePair, sendLetterDeniedReason, UNBLOCK_INVITATION_REFUSAL_ERROR, UNBLOCK_NOT_BLOCKED_ERROR, UNBLOCK_UNPROVEN_ERROR, unblockDeniedReason } from "./relationship";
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
