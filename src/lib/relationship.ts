import { randomUUID } from "node:crypto";
import { DISPLAY_NAME_MAX_LENGTH } from "./profile";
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
  /**
   * Directional nickname notes on this shared `normalizePair` row.
   * The key is the viewer's user id. The value is that viewer's note for the
   * other person. `viewerNotes[A]` is shown only in A's UI. It is not copied
   * to `viewerNotes[B]` and it is never written to either user's `User.name`.
   * A missing key, a non-string, or a blank value means no note: display falls
   * back to the other person's account name. Legacy rows omit this field.
   * Archive, block, and unblock leave the map in place.
   */
  viewerNotes?: Record<string, string>;
};

/** Same length rule as login and settings. Blank is allowed and means "no note". */
export const CONTACT_NOTE_TOO_LONG_ERROR = `备注不能超过 ${DISPLAY_NAME_MAX_LENGTH} 个字。`;
export const CONTACT_NOTE_INVALID_ERROR = "备注无效。";

export type ContactNoteResult =
  | { ok: true; note: string }
  | { ok: false; error: string };

/**
 * Trim, allow empty (clear / leave unset), reject anything longer than the
 * display-nickname limit. Does not require a value, unlike `validateDisplayName`.
 */
export function validateContactNote(raw: unknown): ContactNoteResult {
  if (raw == null) return { ok: true, note: "" };
  if (typeof raw !== "string") return { ok: false, error: CONTACT_NOTE_INVALID_ERROR };
  const note = raw.trim();
  if (note.length > DISPLAY_NAME_MAX_LENGTH) {
    return { ok: false, error: CONTACT_NOTE_TOO_LONG_ERROR };
  }
  return { ok: true, note };
}

/** The viewer's stored note, or "" when there is nothing to show. */
export function readViewerNote(
  notes: Record<string, string> | undefined,
  viewerId: string,
): string {
  if (!notes || typeof notes !== "object" || Array.isArray(notes)) return "";
  const value = notes[viewerId];
  return typeof value === "string" ? value.trim() : "";
}

/** Prefer the viewer's note. An empty note falls back to the account name. */
export function contactDisplayName(
  accountName: string,
  notes: Record<string, string> | undefined,
  viewerId: string,
): string {
  return readViewerNote(notes, viewerId) || accountName;
}

/**
 * Return the next note map after one viewer sets or clears their own note.
 * Other viewers' keys are copied through. An empty note deletes only that key.
 * Returns undefined when the map would be empty, so the field can be omitted.
 */
export function writeViewerNote(
  notes: Record<string, string> | undefined,
  viewerId: string,
  note: string,
): Record<string, string> | undefined {
  const next: Record<string, string> = {};
  if (notes && typeof notes === "object" && !Array.isArray(notes)) {
    for (const [key, value] of Object.entries(notes)) {
      if (key !== viewerId && typeof value === "string" && value.trim()) {
        next[key] = value.trim();
      }
    }
  }
  const trimmed = note.trim();
  if (trimmed) next[viewerId] = trimmed;
  return Object.keys(next).length ? next : undefined;
}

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
