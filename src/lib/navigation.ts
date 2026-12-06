const CONTACTS_HOME = "/app/contacts";
const CONTACTS_ARCHIVED = "/app/contacts/archived";
const CONTACTS_BLOCKED = "/app/contacts/blocked";
const CONTACT_LIST_PATHS = new Set([CONTACTS_HOME, CONTACTS_ARCHIVED, CONTACTS_BLOCKED]);
const RESERVED_CONTACT_SEGMENTS = new Set(["archived", "blocked"]);
const LETTERS_HOME = "/app";
const LETTERS_ARCHIVED = "/app/letters/archived";
const LETTER_LIST_PATHS = new Set([LETTERS_HOME, LETTERS_ARCHIVED]);

/** Archive, restore, and block forms may only return to the address book, not an open redirect. */
export function safeContactsReturnPath(value: string, fallback = CONTACTS_HOME) {
  if (CONTACT_LIST_PATHS.has(value)) return value;
  const match = /^\/app\/contacts\/([A-Za-z0-9_-]{8,80})$/.exec(value);
  if (!match || RESERVED_CONTACT_SEGMENTS.has(match[1])) return fallback;
  return `${CONTACTS_HOME}/${match[1]}`;
}

/** Letter archive forms may only return to the mailbox, the archived-letter list, or one letter. */
export function safeLettersReturnPath(value: string, fallback = LETTERS_HOME) {
  if (LETTER_LIST_PATHS.has(value)) return value;
  const match = /^\/app\/letters\/([A-Za-z0-9_-]{8,80})$/.exec(value);
  if (!match || match[1] === "archived") return fallback;
  return `/app/letters/${match[1]}`;
}

export function safeNextPath(value: string) {
  if (!value.startsWith("/") || value.startsWith("//") || /[\\\u0000-\u0020]/.test(value)) return "/app/settings";
  try {
    const pathname = decodeURIComponent(value.split(/[?#]/, 1)[0]);
    if (/[\\\u0000-\u0020]/.test(pathname) || pathname.startsWith("//") || pathname.split("/").some(segment => segment === "." || segment === "..")) return "/app/settings";
  } catch { return "/app/settings"; }
  return value;
}
