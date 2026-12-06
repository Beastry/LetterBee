import { randomUUID } from "node:crypto";
export type RelationshipStatus = "PENDING_INVITE" | "CONNECTED" | "BLOCKED" | "ARCHIVED";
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
/** Reason a letter cannot be sent. Call only when `canSendLetter` is false. */
export function sendLetterDeniedReason(status?: RelationshipStatus) {
  if (status === "BLOCKED") return "你们之间已设置拒收，暂时不能寄信。";
  if (status === "ARCHIVED") return "这位联系人已归档，恢复通邮后才能再寄信。";
  return "你们尚未建立通信关系，请先通过邀请信认领通邮。";
}
export function createConnectedRelationship(userAId: string, userBId: string, invitationId: string, now = new Date()) {
  return {
    id: randomUUID(), ...normalizePair(userAId, userBId), status: "CONNECTED" as RelationshipStatus,
    createdFromInvitationId: invitationId, createdAt: now.toISOString(), updatedAt: now.toISOString()
  };
}
