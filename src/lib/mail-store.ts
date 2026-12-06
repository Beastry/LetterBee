import {
  blankDocument,
  bodyText,
  documentMedia,
  parseRichDocument,
  RichLetterError,
  visibleDocument,
  type RichDocument,
} from "@/modules/letter-kit/rich/model";
import {
  parseDraftAddress,
  type MailDraftAddress,
} from "./draft-address";
import { mailSnapshotStorage } from "./persistence";
import { randomUUID } from "node:crypto";
import {
  allocatePublicId,
  PUBLIC_ID_MISSING_USER_ERROR,
  PUBLIC_ID_TAKEN_ERROR,
  validateCustomPublicId,
} from "./public-id";
import {
  claimInviteState,
  DEFAULT_INVITE_TTL_MS,
  generateInviteToken,
  hashPassphrase,
  type InviteState,
} from "./invite";
import {
  ADDRESS_BOOK_BLOCK_SOURCE,
  canArchive,
  canBlock,
  canRestore,
  canSendLetter,
  canUnblock,
  contactDisplayName,
  createConnectedRelationship,
  INVITATION_REFUSAL_BLOCK_SOURCE,
  sendLetterDeniedReason,
  unblockDeniedReason,
  validateContactNote,
  writeViewerNote,
  type RelationshipRecord,
  type RelationshipStatus,
} from "./relationship";
import { findPostOffice } from "./cities";
import { scheduleDelivery, type GeoPoint } from "./delivery";

export type MailUser = {
  id: string;
  name: string;
  publicId: string;
  cityId?: string;
  postOfficeId?: string;
  createdAt: string;
};
export type Invitation = InviteState & {
  id: string;
  token: string;
  inviterId: string;
  letterId: string;
  createdAt: string;
  claimedAt?: string;
  claimedByUserId?: string;
};
export type MailLetterStatus =
  | "PENDING_INVITE"
  | "POSTED"
  | "IN_TRANSIT"
  | "DELIVERED"
  | "OPENED";

export type MailLetter = {
  id: string;
  senderId: string;
  recipientId?: string;
  invitationId?: string;
  recipientHintName: string;
  content: string;
  document?: RichDocument;
  status: MailLetterStatus;
  wordCount: number;
  senderPostOfficeId?: string;
  recipientPostOfficeId?: string;
  createdAt: string;
  sentAt?: string;
  deliveredAt?: string;
  openedAt?: string;
};

/**
 * Per-user visibility mark for one letter.
 * Kept off `MailLetter` so archiving cannot change delivery status.
 */
export type LetterArchiveMark = {
  userId: string;
  letterId: string;
  archivedAt: string;
};

function pointForPostOffice(postOfficeId?: string): GeoPoint | undefined {
  const office = findPostOffice(postOfficeId);
  return office
    ? { latitude: office.latitude, longitude: office.longitude }
    : undefined;
}

/** Preview mail-store goes straight to IN_TRANSIT at send/claim time (no separate POSTED hop). */
function beginTransit(
  letter: MailLetter,
  now: Date,
  senderPostOfficeId?: string,
  recipientPostOfficeId?: string,
) {
  const scheduled = scheduleDelivery({
    from: pointForPostOffice(senderPostOfficeId),
    to: pointForPostOffice(recipientPostOfficeId),
    sentAt: now,
  });
  letter.status = "IN_TRANSIT";
  letter.senderPostOfficeId = senderPostOfficeId;
  letter.recipientPostOfficeId = recipientPostOfficeId;
  letter.sentAt = now.toISOString();
  letter.deliveredAt = scheduled.deliveredAt.toISOString();
}

function hasArrived(letter: MailLetter, now: Date): boolean {
  if (letter.status === "DELIVERED" || letter.status === "OPENED") return true;
  if (
    (letter.status === "IN_TRANSIT" || letter.status === "POSTED") &&
    letter.deliveredAt
  ) {
    return now.getTime() >= Date.parse(letter.deliveredAt);
  }
  return false;
}

function promoteArrivedLetters(store: Store, now: Date) {
  for (const letter of store.letters) {
    if (
      (letter.status === "IN_TRANSIT" || letter.status === "POSTED") &&
      hasArrived(letter, now)
    ) {
      letter.status = "DELIVERED";
    }
  }
}

function recipientMayReadBody(letter: MailLetter): boolean {
  return letter.status === "DELIVERED" || letter.status === "OPENED";
}

function isVisibleInMailbox(letter: MailLetter, userId: string): boolean {
  if (letter.senderId === userId) return true;
  if (letter.recipientId !== userId) return false;
  return (
    letter.status === "IN_TRANSIT" ||
    letter.status === "DELIVERED" ||
    letter.status === "OPENED" ||
    letter.status === "POSTED"
  );
}

export function refreshArrivedLetters(now: Date = new Date()) {
  return update((store) => {
    promoteArrivedLetters(store, now);
  });
}

type MailboxArchiveScope = "default" | "archived" | "including-archived";

function letterArchiveMarks(store: Store): LetterArchiveMark[] {
  if (!Array.isArray(store.letterArchives)) store.letterArchives = [];
  return store.letterArchives;
}

function isLetterArchivedForUser(
  store: Store,
  userId: string,
  letterId: string,
): boolean {
  return letterArchiveMarks(store).some(
    (mark) => mark.userId === userId && mark.letterId === letterId,
  );
}

function mailboxLetters(
  store: Store,
  userId: string,
  now: Date,
  scope: MailboxArchiveScope,
) {
  promoteArrivedLetters(store, now);
  return store.letters
    .filter((letter) => {
      if (!isVisibleInMailbox(letter, userId)) return false;
      const archived = isLetterArchivedForUser(store, userId, letter.id);
      if (scope === "archived") return archived;
      if (scope === "default") return !archived;
      return true;
    })
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}

/**
 * Letters in this user's default mailbox.
 * A per-user archive mark hides the letter here and from the correspondence
 * timeline. It does not hide the letter from the other person.
 */
export function listMailboxLetters(userId: string, now: Date = new Date()) {
  return update((store) => mailboxLetters(store, userId, now, "default"));
}

/** Letters this user has archived. Same visibility rules, opposite mark. */
export function listArchivedMailboxLetters(
  userId: string,
  now: Date = new Date(),
) {
  return update((store) => mailboxLetters(store, userId, now, "archived"));
}

/**
 * Default-list letters plus ones this user archived.
 * The postal map uses this so archive stays a list-visibility flag.
 */
export function listMailboxLettersIncludingArchived(
  userId: string,
  now: Date = new Date(),
) {
  return update((store) =>
    mailboxLetters(store, userId, now, "including-archived"),
  );
}

export async function isMailLetterArchivedForUser(
  userId: string,
  letterId: string,
) {
  const store = await loadMailStore();
  return isLetterArchivedForUser(store, userId, letterId);
}

export class LetterArchiveError extends Error {}

/**
 * Hide one letter from this user's default mailbox list.
 *
 * Any letter currently in that list may be archived, including IN_TRANSIT,
 * DELIVERED, OPENED, POSTED, and a sender's PENDING_INVITE. The mark is
 * stored apart from the letter. This write does not promote arrival or
 * change status, the relationship, or the other person's mailbox.
 */
export function archiveMailLetterForUser(
  userId: string,
  letterId: string,
  now: Date = new Date(),
) {
  return update((store) => {
    const letter = store.letters.find((item) => item.id === letterId);
    if (letter && isLetterArchivedForUser(store, userId, letterId)) {
      throw new LetterArchiveError("这封信已经归档。");
    }
    if (!letter || !isVisibleInMailbox(letter, userId)) {
      throw new LetterArchiveError("这封信不在你的来往列表里。");
    }
    letterArchiveMarks(store).push({
      userId,
      letterId,
      archivedAt: now.toISOString(),
    });
    return letterId;
  });
}

/** Put one archived letter back on this user's default mailbox list. */
export function restoreMailLetterForUser(userId: string, letterId: string) {
  return update((store) => {
    const marks = letterArchiveMarks(store);
    const index = marks.findIndex(
      (mark) => mark.userId === userId && mark.letterId === letterId,
    );
    if (index === -1) {
      throw new LetterArchiveError("这封信不在你的已归档信件里。");
    }
    if (!store.letters.some((letter) => letter.id === letterId)) {
      throw new LetterArchiveError("没有找到这封信。");
    }
    marks.splice(index, 1);
    return letterId;
  });
}

export function markMailLetterOpened(
  userId: string,
  id: string,
  now: Date = new Date(),
) {
  return update((store) => {
    promoteArrivedLetters(store, now);
    const letter = store.letters.find((item) => item.id === id);
    if (
      letter &&
      letter.recipientId === userId &&
      letter.status === "DELIVERED"
    ) {
      letter.status = "OPENED";
      letter.openedAt = now.toISOString();
    }
    return letter ?? null;
  });
}
export type MailDraft = {
  id: string;
  ownerId: string;
  revision: number;
  document: RichDocument;
  createdAt: string;
  updatedAt: string;
  letterId?: string;
  address?: MailDraftAddress;
};
export type MailMedia = {
  id: string;
  draftId: string;
  ownerId: string;
  mime: string;
  size: number;
  createdAt: string;
};
type Store = {
  drafts: Record<string, MailDraft>;
  media: Record<string, MailMedia>;
  users: Record<string, MailUser>;
  invitations: Invitation[];
  letters: MailLetter[];
  relationships: RelationshipRecord[];
  letterArchives: LetterArchiveMark[];
};
const emptyStore = (): Store => ({
  drafts: {},
  media: {},
  users: {},
  invitations: [],
  letters: [],
  relationships: [],
  letterArchives: [],
});
// Local atomic file snapshot; KV snapshot is eventually consistent (preview only).
export async function loadMailStore(): Promise<Store> {
  const raw = await (await mailSnapshotStorage()).read();
  if (raw === null) return emptyStore();
  const store: Store = { ...emptyStore(), ...JSON.parse(raw) };
  if (!Array.isArray(store.letterArchives)) store.letterArchives = [];
  return store;
}
let queue: Promise<unknown> = Promise.resolve();
function update<T>(fn: (store: Store) => T | Promise<T>): Promise<T> {
  const task = queue.then(async () => {
    const store = await loadMailStore();
    const before = JSON.stringify(store);
    const result = await fn(store);
    // Reading a profile must not consume a KV write or hit its per-key write limit.
    if (JSON.stringify(store) !== before)
      await (await mailSnapshotStorage()).write(JSON.stringify(store, null, 2));
    return result;
  });
  queue = task.catch(() => {});
  return task;
}
export function registerMailUser(user: {
  id?: string;
  name: string;
  publicId?: string;
  cityId?: string;
  postOfficeId?: string;
}) {
  return update(async (store) => {
    let id = user.id;
    if (!id) {
      // Nickname login drops the cookie on logout; the same name resumes that mailbox.
      const sameName = Object.values(store.users)
        .filter((item) => item.name === user.name)
        .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
      id = sameName[0]?.id || `c${randomUUID().replaceAll("-", "")}`;
    }
    const previous = store.users[id];
    let publicId = previous?.publicId || user.publicId;
    if (
      !publicId ||
      Object.values(store.users).some(
        (u) => u.publicId === publicId && u.id !== id,
      )
    ) {
      publicId = await allocatePublicId((candidate) =>
        Object.values(store.users).some((u) => u.publicId === candidate),
      );
    }
    const registered: MailUser = {
      ...(!user.id && previous ? previous : {}),
      ...user,
      id,
      publicId,
      createdAt: previous?.createdAt || new Date().toISOString(),
    };
    store.users[id] = registered;
    return registered;
  });
}
export async function getInvitationByToken(token: string) {
  const store = await loadMailStore();
  const invitation = store.invitations.find((i) => i.token === token);
  return invitation
    ? {
        invitation,
        letter: store.letters.find((l) => l.id === invitation.letterId)!,
        inviter: store.users[invitation.inviterId],
      }
    : null;
}
export function createInvitationWithLetter(
  user: MailUser,
  input: {
    recipientHintName: string;
    content: string;
    passphrase?: string;
    expiresInDays: number;
    draft?: DraftVersion;
  },
) {
  return update((store) => {
    const rich = input.draft
      ? freezeDraft(store, user.id, input.draft)
      : undefined;
    const now = new Date();
    const invitation: Invitation = {
      id: randomUUID(),
      token: generateInviteToken(),
      inviterId: user.id,
      letterId: randomUUID(),
      recipientHintName: input.recipientHintName,
      status: "PENDING",
      createdAt: now.toISOString(),
      expiresAt: new Date(
        now.getTime() + (input.expiresInDays * DEFAULT_INVITE_TTL_MS) / 7,
      ).toISOString(),
      passphraseHash: input.passphrase
        ? hashPassphrase(input.passphrase)
        : null,
    };
    store.invitations.push(invitation);
    store.letters.push({
      id: invitation.letterId,
      senderId: user.id,
      invitationId: invitation.id,
      recipientHintName: input.recipientHintName,
      content: rich
        ? `图文信：${rich.document.title}（认领后展开完整信纸）`
        : input.content,
      document: rich?.document,
      status: "PENDING_INVITE",
      wordCount: rich
        ? Array.from(bodyText(rich.document)).length
        : Array.from(input.content).length,
      senderPostOfficeId: user.postOfficeId,
      createdAt: now.toISOString(),
    });
    if (rich) rich.letterId = invitation.letterId;
    return invitation;
  });
}
export function claimInvitation(
  token: string,
  user: MailUser,
  passphrase: string,
  choice: "accept" | "block",
  now: Date = new Date(),
  /**
   * Optional note the claimer sets for the inviter. Used only when `choice`
   * is `accept`. Blank leaves any existing note for this viewer unchanged.
   * A too-long note rejects the claim before the invitation or relationship
   * is written. Never applied on `block`, and never written to `User.name`.
   */
  viewerNote?: string,
) {
  return update((store) => {
    const invitation = store.invitations.find((i) => i.token === token);
    if (!invitation) return { ok: false as const, reason: "missing" };
    if (invitation.inviterId === user.id)
      return { ok: false as const, reason: "self" };
    const result = claimInviteState(invitation, now, passphrase, choice);
    if (!result.ok) return result;
    const relationship = createConnectedRelationship(
      invitation.inviterId,
      user.id,
      invitation.id,
      now,
    );
    const existing = store.relationships.find(
      (r) =>
        r.userAId === relationship.userAId &&
        r.userBId === relationship.userBId,
    );
    if (choice === "accept" && existing?.status === "BLOCKED")
      return { ok: false as const, reason: "blocked" };
    let acceptedNote = "";
    if (choice === "accept") {
      const parsed = validateContactNote(viewerNote ?? "");
      if (!parsed.ok) return { ok: false as const, reason: "note" as const };
      acceptedNote = parsed.note;
    }
    invitation.status = result.status;
    invitation.claimedByUserId = user.id;
    invitation.claimedAt = now.toISOString();
    relationship.status = choice === "block" ? "BLOCKED" : "CONNECTED";
    // Refusal always records invitation_refusal, including when that replaces an older address_book marker.
    // Accept still cannot turn an existing BLOCKED row into CONNECTED.
    if (choice === "block") relationship.blockSource = INVITATION_REFUSAL_BLOCK_SOURCE;
    const row = existing ?? relationship;
    if (existing) {
      existing.status = relationship.status;
      existing.updatedAt = now.toISOString();
      if (choice === "block") existing.blockSource = INVITATION_REFUSAL_BLOCK_SOURCE;
    } else store.relationships.push(relationship);
    // A blank accept note does not clear a note this viewer already saved.
    if (choice === "accept" && acceptedNote) {
      const notes = writeViewerNote(row.viewerNotes, user.id, acceptedNote);
      if (notes) row.viewerNotes = notes;
      else delete row.viewerNotes;
    }
    if (choice === "accept") {
      const letter = store.letters.find((l) => l.id === invitation.letterId)!;
      letter.recipientId = user.id;
      beginTransit(
        letter,
        now,
        letter.senderPostOfficeId,
        user.postOfficeId,
      );
    }
    return { ok: true as const, letterId: invitation.letterId };
  });
}
function presentRelationship(
  store: Store,
  relationship: RelationshipRecord,
  userId: string,
) {
  const contact =
    store.users[
      relationship.userAId === userId
        ? relationship.userBId
        : relationship.userAId
    ];
  if (!contact) return null;
  return {
    ...relationship,
    contact,
    displayName: contactDisplayName(contact.name, relationship.viewerNotes, userId),
  };
}

function listRelationshipsByStatus(
  store: Store,
  userId: string,
  status: RelationshipStatus,
) {
  return store.relationships.flatMap((relationship) => {
    if (
      relationship.status !== status ||
      (relationship.userAId !== userId && relationship.userBId !== userId)
    ) {
      return [];
    }
    const presented = presentRelationship(store, relationship, userId);
    return presented ? [presented] : [];
  });
}

export async function listRelationshipsForUser(userId: string) {
  const store = await loadMailStore();
  return listRelationshipsByStatus(store, userId, "CONNECTED");
}

export async function listArchivedRelationshipsForUser(userId: string) {
  const store = await loadMailStore();
  return listRelationshipsByStatus(store, userId, "ARCHIVED");
}

export async function listBlockedRelationshipsForUser(userId: string) {
  const store = await loadMailStore();
  return listRelationshipsByStatus(store, userId, "BLOCKED");
}

/** Connected, archived, or blocked pair, so the correspondence page stays reachable. */
export async function getAddressBookRelationship(
  userId: string,
  contactId: string,
) {
  const store = await loadMailStore();
  const relationship = findParticipantRelationship(store, userId, contactId);
  const contact = store.users[contactId];
  if (
    !relationship ||
    !contact ||
    (relationship.status !== "CONNECTED" &&
      relationship.status !== "ARCHIVED" &&
      relationship.status !== "BLOCKED")
  ) {
    return null;
  }
  return presentRelationship(store, relationship, userId)!;
}

export async function findUserByPublicId(publicId: string) {
  return Object.values((await loadMailStore()).users).find(
    (user) => user.publicId === publicId,
  );
}

export class PublicIdChangeError extends Error {}

/**
 * Replace this user's current public mailing id.
 * Lookup is exact and latest-only: the previous id is dropped and does not forward.
 * Letters and relationships are left untouched.
 */
export function updateUserPublicId(userId: string, publicId: string) {
  return update((store) => {
    const user = store.users[userId];
    if (!user) throw new PublicIdChangeError(PUBLIC_ID_MISSING_USER_ERROR);
    const validation = validateCustomPublicId(publicId);
    if (!validation.ok) throw new PublicIdChangeError(validation.error);
    const taken = Object.values(store.users).some(
      (other) =>
        other.publicId === validation.publicId && other.id !== userId,
    );
    if (taken) throw new PublicIdChangeError(PUBLIC_ID_TAKEN_ERROR);
    user.publicId = validation.publicId;
    return { ...user };
  });
}
export async function getRelationshipBetween(userAId: string, userBId: string) {
  return (await loadMailStore()).relationships.find(
    (r) =>
      (r.userAId === userAId && r.userBId === userBId) ||
      (r.userAId === userBId && r.userBId === userAId),
  );
}

function findParticipantRelationship(
  store: Store,
  userId: string,
  contactUserId: string,
) {
  if (!userId || !contactUserId || userId === contactUserId) return undefined;
  return store.relationships.find(
    (relationship) =>
      (relationship.userAId === userId &&
        relationship.userBId === contactUserId) ||
      (relationship.userBId === userId &&
        relationship.userAId === contactUserId),
  );
}

export class RelationshipArchiveError extends Error {}

/**
 * One normalized relationship row is shared by both people.
 * Archiving or restoring changes that single status for both address books.
 */
export function archiveRelationshipForUser(
  userId: string,
  contactUserId: string,
  now: Date = new Date(),
) {
  return update((store) => {
    const relationship = findParticipantRelationship(
      store,
      userId,
      contactUserId,
    );
    if (!relationship) {
      throw new RelationshipArchiveError("没有找到这段通信关系。");
    }
    if (relationship.status === "ARCHIVED") {
      throw new RelationshipArchiveError("这段通信已经归档。");
    }
    if (!canArchive(relationship.status)) {
      throw new RelationshipArchiveError(
        relationship.status === "BLOCKED"
          ? "已拒收的关系不能归档。"
          : "只有正在通邮的联系人可以归档。",
      );
    }
    relationship.status = "ARCHIVED";
    relationship.updatedAt = now.toISOString();
    return { ...relationship };
  });
}

export function restoreRelationshipForUser(
  userId: string,
  contactUserId: string,
  now: Date = new Date(),
) {
  return update((store) => {
    const relationship = findParticipantRelationship(
      store,
      userId,
      contactUserId,
    );
    if (!relationship) {
      throw new RelationshipArchiveError("没有找到这段通信关系。");
    }
    if (!canRestore(relationship.status)) {
      throw new RelationshipArchiveError("只有已归档的通信可以恢复通邮。");
    }
    relationship.status = "CONNECTED";
    relationship.updatedAt = now.toISOString();
    return { ...relationship };
  });
}

export class RelationshipBlockError extends Error {}

/**
 * One normalized relationship row is shared by both people.
 * Blocking changes that single status for both address books.
 * Connected and archived contacts can be blocked. An archived row becomes
 * BLOCKED rather than staying archived, and is marked `address_book`.
 * Invite-refused BLOCKED rows are left as they are. Letters and the
 * relationship row are not deleted.
 */
export function blockRelationshipForUser(
  userId: string,
  contactUserId: string,
  now: Date = new Date(),
) {
  return update((store) => {
    const relationship = findParticipantRelationship(
      store,
      userId,
      contactUserId,
    );
    if (!relationship) {
      throw new RelationshipBlockError("没有找到这段通信关系。");
    }
    if (relationship.status === "BLOCKED") {
      throw new RelationshipBlockError("这段通信已经屏蔽。");
    }
    if (!canBlock(relationship.status)) {
      throw new RelationshipBlockError("只有正在通邮或已归档的联系人可以屏蔽。");
    }
    relationship.status = "BLOCKED";
    relationship.blockSource = ADDRESS_BOOK_BLOCK_SOURCE;
    relationship.updatedAt = now.toISOString();
    return { ...relationship };
  });
}

export class ContactNoteError extends Error {}

/**
 * Set or clear the signed-in viewer's note for one contact.
 * Only a CONNECTED row can be edited. The note is stored on `viewerNotes[userId]`
 * of the shared row. Clearing removes that key only. `User.name` is not written.
 */
export function updateContactNoteForUser(
  userId: string,
  contactUserId: string,
  rawNote: string,
  now: Date = new Date(),
) {
  return update((store) => {
    const relationship = findParticipantRelationship(
      store,
      userId,
      contactUserId,
    );
    if (!relationship) {
      throw new ContactNoteError("没有找到这段通信关系。");
    }
    if (relationship.status !== "CONNECTED") {
      throw new ContactNoteError("只有正在通邮的联系人可以修改备注。");
    }
    const parsed = validateContactNote(rawNote);
    if (!parsed.ok) throw new ContactNoteError(parsed.error);
    const notes = writeViewerNote(relationship.viewerNotes, userId, parsed.note);
    if (notes) relationship.viewerNotes = notes;
    else delete relationship.viewerNotes;
    relationship.updatedAt = now.toISOString();
    const contact = store.users[contactUserId];
    return {
      ...relationship,
      displayName: contact
        ? contactDisplayName(contact.name, relationship.viewerNotes, userId)
        : parsed.note,
    };
  });
}

export class RelationshipUnblockError extends Error {}

/**
 * One normalized relationship row is shared by both people.
 * Unblock is allowed only when `blockSource` is `address_book` (a prior
 * connection, including archive-then-block). The row becomes CONNECTED,
 * not ARCHIVED. Invitation-refusal rows and legacy BLOCKED rows with no
 * marker stay BLOCKED. Letters and the relationship row are not deleted.
 */
export function unblockRelationshipForUser(
  userId: string,
  contactUserId: string,
  now: Date = new Date(),
) {
  return update((store) => {
    const relationship = findParticipantRelationship(
      store,
      userId,
      contactUserId,
    );
    if (!relationship) {
      throw new RelationshipUnblockError("没有找到这段通信关系。");
    }
    if (!canUnblock(relationship.status, relationship.blockSource)) {
      throw new RelationshipUnblockError(
        unblockDeniedReason(relationship.status, relationship.blockSource),
      );
    }
    relationship.status = "CONNECTED";
    delete relationship.blockSource;
    relationship.updatedAt = now.toISOString();
    return { ...relationship };
  });
}

export class SendLetterError extends Error {}
export function sendLetterToConnected(
  sender: MailUser,
  input: {
    recipientPublicId?: string;
    contactUserId?: string;
    content: string;
    draft?: DraftVersion;
    now?: Date;
  },
) {
  return update((store) => {
    const rich = input.draft
      ? freezeDraft(store, sender.id, input.draft)
      : undefined;
    const hasPublicId = Boolean(input.recipientPublicId?.trim());
    const hasContact = Boolean(input.contactUserId?.trim());
    if (hasPublicId === hasContact)
      throw new SendLetterError(
        "请从通信簿选一位收信人，或填写完整的公开邮寄号。",
      );
    const content = rich
      ? `图文信：${rich.document.title}`
      : input.content.trim();
    if (!content || Array.from(content).length > 800)
      throw new SendLetterError("请写下正文，最多 800 字。");
    const recipientPublicId = input.recipientPublicId?.trim();
    const recipient = input.contactUserId
      ? store.users[input.contactUserId]
      : Object.values(store.users).find(
          (user) => user.publicId === recipientPublicId,
        );
    if (!recipient)
      throw new SendLetterError(
        "没有找到这位收信人，请核对完整的公开邮寄号（区分大小写）。",
      );
    const relationship = store.relationships.find(
      (r) =>
        (r.userAId === sender.id && r.userBId === recipient.id) ||
        (r.userBId === sender.id && r.userAId === recipient.id),
    );
    if (!relationship || !canSendLetter(relationship.status))
      throw new SendLetterError(sendLetterDeniedReason(relationship?.status));
    const now = input.now ?? new Date();
    const createdAt = now.toISOString();
    const id = randomUUID();
    const letter: MailLetter = {
      id,
      senderId: sender.id,
      recipientId: recipient.id,
      recipientHintName: recipient.name,
      content,
      document: rich?.document,
      status: "IN_TRANSIT",
      wordCount: rich
        ? Array.from(bodyText(rich.document)).length
        : Array.from(content).length,
      senderPostOfficeId: sender.postOfficeId,
      recipientPostOfficeId: recipient.postOfficeId,
      createdAt,
    };
    beginTransit(
      letter,
      now,
      sender.postOfficeId,
      recipient.postOfficeId,
    );
    store.letters.push(letter);
    if (rich) rich.letterId = id;
    return id;
  });
}

export type DraftVersion = { id: string; revision: number };
function ownedDraft(
  store: Store,
  userId: string,
  draftId: string,
  editable = true,
): MailDraft {
  const draft = store.drafts[draftId];
  if (!draft || draft.ownerId !== userId)
    throw new RichLetterError("找不到这份草稿", 404);
  if (editable && draft.letterId)
    throw new RichLetterError("信已寄出，不能修改", 409);
  return draft;
}
function assertMedia(store: Store, draft: MailDraft, document: RichDocument) {
  for (const id of documentMedia(document))
    if (
      store.media[id]?.ownerId !== draft.ownerId ||
      store.media[id]?.draftId !== draft.id
    )
      throw new RichLetterError("媒体不属于这份草稿");
  for (const item of document.items) {
    const src = item.src.split("/").pop()!,
      mime = store.media[src]?.mime || "";
    if (
      ((item.t === "photo" ||
        ((item.t === "sticker" || item.t === "ending") && item.src)) &&
        !mime.startsWith("image/")) ||
      (item.t === "voice" && !mime.startsWith("audio/")) ||
      (item.t === "video" && !mime.startsWith("video/"))
    )
      throw new RichLetterError("媒体类型不匹配");
    if (
      item.poster &&
      !store.media[item.poster.split("/").pop()!]?.mime.startsWith("image/")
    )
      throw new RichLetterError("封面必须是图片");
  }
  const sealImage = document.style?.seal?.image;
  if (
    sealImage &&
    !store.media[sealImage.split("/").pop()!]?.mime.startsWith("image/")
  )
    throw new RichLetterError("印面必须是图片");
  for (const track of document.music.tracks)
    if (!store.media[track.src.split("/").pop()!]?.mime.startsWith("audio/"))
      throw new RichLetterError("背景音乐必须是音频");
}
function freezeDraft(
  store: Store,
  userId: string,
  version: DraftVersion,
): MailDraft {
  const draft = ownedDraft(store, userId, version.id);
  if (draft.revision !== version.revision)
    throw new RichLetterError("草稿已更新，请刷新再寄出", 409);
  const document = parseRichDocument(draft.document),
    count = Array.from(bodyText(document).trim()).length;
  if (!count || count > 800)
    throw new RichLetterError("请写下正文，正文及物件文字合计最多800字");
  assertMedia(store, draft, document);
  draft.document = structuredClone(document);
  return draft;
}
export function createMailDraft(user: MailUser) {
  return update((store) => {
    if (
      Object.values(store.drafts).filter(
        (d) => d.ownerId === user.id && !d.letterId,
      ).length >= 30
    )
      throw new RichLetterError("预览版最多保存30份草稿");
    const now = new Date().toISOString();
    const draft: MailDraft = {
      id: randomUUID(),
      ownerId: user.id,
      revision: 0,
      document: blankDocument(user.name),
      createdAt: now,
      updatedAt: now,
    };
    store.drafts[draft.id] = draft;
    return draft;
  });
}
export async function getMailDraft(userId: string, id: string) {
  return ownedDraft(await loadMailStore(), userId, id, false);
}
export async function listUnsentDrafts(userId: string) {
  const store = await loadMailStore();
  return Object.values(store.drafts)
    .filter((draft) => draft.ownerId === userId && !draft.letterId)
    .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
}
export function saveMailDraft(
  userId: string,
  id: string,
  revision: number,
  value: unknown,
  address?: unknown,
) {
  return update((store) => {
    const draft = ownedDraft(store, userId, id);
    if (draft.revision !== revision)
      throw new RichLetterError("另一处已保存，请刷新避免覆盖", 409);
    const document = parseRichDocument(value);
    assertMedia(store, draft, document);
    if (address !== undefined) draft.address = parseDraftAddress(address);
    Object.assign(draft, {
      document,
      revision: revision + 1,
      updatedAt: new Date().toISOString(),
    });
    return draft;
  });
}
/** Storage is injected: tests never access actual files or cloud resources. Writes stay serialized with send locally. */
export function attachDraftMedia(
  userId: string,
  draftId: string,
  media: Pick<MailMedia, "id" | "mime" | "size">,
  write: () => Promise<void>,
) {
  return update(async (store) => {
    const draft = ownedDraft(store, userId, draftId);
    const all = Object.values(store.media).filter((m) => m.draftId === draftId);
    if (
      all.length >= 40 ||
      all.reduce((n, m) => n + m.size, 0) + media.size > 32 * 1024 * 1024
    )
      throw new RichLetterError("每封信最多40个文件、总计32MB", 413);
    await write();
    const item: MailMedia = {
      ...media,
      draftId: draft.id,
      ownerId: userId,
      createdAt: new Date().toISOString(),
    };
    store.media[item.id] = item;
    return item;
  });
}
export async function readableDraftMedia(
  userId: string,
  mediaId: string,
  today: string,
  now: Date = new Date(),
) {
  return update((store) => {
    promoteArrivedLetters(store, now);
    const media = store.media[mediaId];
    if (!media) return null;
    const draft = store.drafts[media.draftId];
    if (draft?.ownerId === userId && !draft.letterId) return media;
    const letter = store.letters.find((l) => l.id === draft?.letterId);
    if (
      !letter?.document ||
      !(
        letter.senderId === userId ||
        (letter.recipientId === userId && recipientMayReadBody(letter))
      )
    )
      return null;
    return documentMedia(visibleDocument(letter.document, today)).includes(
      mediaId,
    )
      ? media
      : null;
  });
}

export type ReadableMailLetter = {
  letter: MailLetter;
  sender: MailUser;
  inTransit: boolean;
};

/**
 * Same authorization/filtering boundary used by the actual received/sent page.
 * A per-user archive mark does not block reading. Archived letters stay openable.
 */
export async function getReadableMailLetter(
  userId: string,
  id: string,
  today: string,
  now: Date = new Date(),
): Promise<ReadableMailLetter | null> {
  return update((store) => {
    promoteArrivedLetters(store, now);
    const original = store.letters.find((letter) => letter.id === id);
    if (!original) return null;
    if (original.senderId === userId) {
      return {
        letter: {
          ...original,
          document: original.document
            ? visibleDocument(original.document, today)
            : undefined,
        },
        sender: store.users[original.senderId],
        inTransit: false,
      };
    }
    if (original.recipientId !== userId) return null;
    if (original.status === "IN_TRANSIT" || original.status === "POSTED") {
      return {
        letter: {
          ...original,
          content: "",
          document: undefined,
        },
        sender: store.users[original.senderId],
        inTransit: true,
      };
    }
    if (!recipientMayReadBody(original)) return null;
    return {
      letter: {
        ...original,
        document: original.document
          ? visibleDocument(original.document, today)
          : undefined,
      },
      sender: store.users[original.senderId],
      inTransit: false,
    };
  });
}
