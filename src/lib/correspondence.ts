import {
  listMailboxLetters,
  type MailLetter,
  type MailLetterStatus,
} from "./mail-store";

const TIMELINE_STATUSES = new Set<MailLetterStatus>([
  "POSTED",
  "IN_TRANSIT",
  "DELIVERED",
  "OPENED",
]);

export type CorrespondenceEntry = {
  id: string;
  direction: "寄出" | "收到";
  status: "POSTED" | "IN_TRANSIT" | "DELIVERED" | "OPENED";
  /** Ordering timestamp: `sentAt`, or `createdAt` when the letter was never stamped sent. */
  at: string;
  /** Scheduled arrival. Only set while the letter is posted or in transit. */
  expectedArrival?: string;
  /** Document title once the letter is delivered or opened. Never the body. */
  title?: string;
  /** Delivered and opened letters can open `/app/letters/[id]`. */
  canOpen: boolean;
};

/**
 * Letters already sent between the signed-in user and one contact.
 *
 * Newest first by `sentAt`, falling back to `createdAt`. Ties break by
 * `createdAt`, then `id`. Pending invitations are not correspondence yet.
 * Posted and in-transit rows keep only status and expected arrival.
 * Delivered and opened rows can open the existing letter page.
 * Bodies are not copied onto the result.
 *
 * Visibility and arrival promotion come from `listMailboxLetters`.
 * A letter this user archived is omitted. The other person's timeline
 * still includes it, and the letter page can still open it.
 */
export function correspondenceTimeline(
  letters: readonly MailLetter[],
  userId: string,
  contactId: string,
): CorrespondenceEntry[] {
  return letters
    .filter(
      (letter) =>
        TIMELINE_STATUSES.has(letter.status) &&
        isBetween(letter, userId, contactId),
    )
    .slice()
    .sort(byNewestSentAt)
    .map((letter) => toEntry(letter, userId));
}

export async function listCorrespondenceWith(
  userId: string,
  contactId: string,
  now: Date = new Date(),
): Promise<CorrespondenceEntry[]> {
  const letters = await listMailboxLetters(userId, now);
  return correspondenceTimeline(letters, userId, contactId);
}

function isBetween(letter: MailLetter, userId: string, contactId: string) {
  return (
    (letter.senderId === userId && letter.recipientId === contactId) ||
    (letter.senderId === contactId && letter.recipientId === userId)
  );
}

function byNewestSentAt(a: MailLetter, b: MailLetter) {
  const bySent = (b.sentAt || b.createdAt).localeCompare(a.sentAt || a.createdAt);
  if (bySent) return bySent;
  const byCreated = b.createdAt.localeCompare(a.createdAt);
  if (byCreated) return byCreated;
  return a.id.localeCompare(b.id);
}

function toEntry(letter: MailLetter, userId: string): CorrespondenceEntry {
  const canOpen = letter.status === "DELIVERED" || letter.status === "OPENED";
  const entry: CorrespondenceEntry = {
    id: letter.id,
    direction: letter.senderId === userId ? "寄出" : "收到",
    status: letter.status as CorrespondenceEntry["status"],
    at: letter.sentAt || letter.createdAt,
    canOpen,
  };
  if (canOpen) {
    const title = letter.document?.title?.trim();
    if (title) entry.title = title;
    return entry;
  }
  if (letter.deliveredAt) entry.expectedArrival = letter.deliveredAt;
  return entry;
}
