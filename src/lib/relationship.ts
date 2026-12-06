import { randomUUID } from "node:crypto";
export type RelationshipStatus = "PENDING_INVITE" | "CONNECTED" | "BLOCKED" | "ARCHIVED";

/** Written when a CONNECTED or ARCHIVED contact is blocked from the address book. */
export const ADDRESS_BOOK_BLOCK_SOURCE = "address_book" as const;
/** Written by `claimInvitation(..., "block")`, including a pair that never connected. */
export const INVITATION_REFUSAL_BLOCK_SOURCE = "invitation_refusal" as const;
export type BlockSource =
  | typeof ADDRESS_BOOK_BLOCK_SOURCE
  | typeof INVITATION_REFUSAL_BLOCK_SOURCE;

export type RelationshipRecord = {
  id: string;
  userAId: string;
  userBId: string;
  status: RelationshipStatus;
  createdFromInvitationId: string;
  createdAt: string;
  updatedAt: string;
  /**
   * Present only while `status` is BLOCKED.
   * Missing on legacy rows. A missing marker is not proof of a prior connection.
   */
  blockSource?: BlockSource;
};

export function normalizePair(userAId: string, userBId: string) {
  if (userAId === userBId) throw new Error("不能与自己建立通信关系");
  const [a, b] = [userAId, userBId].sort();
  return { userAId: a, userBId: b };
}
export function canSendLetter(status: RelationshipStatus) { return status === "CONNECTED"; }
export function canArchive(status: RelationshipStatus) { return status === "CONNECTED"; }
export function canRestore(status: RelationshipStatus) { return status === "ARCHIVED"; }
/** Connected contacts can be blocked. Archived contacts can be blocked too; that replaces ARCHIVED with BLOCKED on the same shared row. */
export function canBlock(status: RelationshipStatus) { return status === "CONNECTED" || status === "ARCHIVED"; }
/**
 * Unblock only an address-book block. Invitation refusal, and a missing or
 * unknown marker, stay BLOCKED. Never treat a missing marker as CONNECTED.
 */
export function canUnblock(status: RelationshipStatus, blockSource?: string | null) {
  return status === "BLOCKED" && blockSource === ADDRESS_BOOK_BLOCK_SOURCE;
}
export const UNBLOCK_NOT_BLOCKED_ERROR = "只有已屏蔽的通信可以解除屏蔽。";
export const UNBLOCK_INVITATION_REFUSAL_ERROR = "邀请认领时拒收产生的屏蔽不能解除。请通过新的邀请认领并同意通邮。";
export const UNBLOCK_UNPROVEN_ERROR = "无法确认这段通信曾经通邮，不能解除屏蔽。";
/** Reason unblock must be refused. Empty when `canUnblock` is true. */
export function unblockDeniedReason(status: RelationshipStatus, blockSource?: string | null) {
  if (canUnblock(status, blockSource)) return "";
  if (status !== "BLOCKED") return UNBLOCK_NOT_BLOCKED_ERROR;
  if (blockSource === INVITATION_REFUSAL_BLOCK_SOURCE) return UNBLOCK_INVITATION_REFUSAL_ERROR;
  return UNBLOCK_UNPROVEN_ERROR;
}
/** Reason a letter cannot be sent. Call only when `canSendLetter` is false. */
export function sendLetterDeniedReason(status?: RelationshipStatus) {
  if (status === "BLOCKED") return "你们之间已设置拒收，暂时不能寄信。";
  if (status === "ARCHIVED") return "这位联系人已归档，恢复通邮后才能再寄信。";
  return "你们尚未建立通信关系，请先通过邀请信认领通邮。";
}
export function createConnectedRelationship(userAId: string, userBId: string, invitationId: string, now = new Date()): RelationshipRecord {
  return {
    id: randomUUID(), ...normalizePair(userAId, userBId), status: "CONNECTED" as RelationshipStatus,
    createdFromInvitationId: invitationId, createdAt: now.toISOString(), updatedAt: now.toISOString()
  };
}
