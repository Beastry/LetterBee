const CONTACTS_HOME = "/app/contacts";
const CONTACTS_ARCHIVED = "/app/contacts/archived";

/** Archive and restore forms may only return to the address book, not an open redirect. */
export function safeContactsReturnPath(value: string, fallback = CONTACTS_HOME) {
  if (value === CONTACTS_HOME || value === CONTACTS_ARCHIVED) return value;
  const match = /^\/app\/contacts\/([A-Za-z0-9_-]{8,80})$/.exec(value);
  if (!match || match[1] === "archived") return fallback;
  return `${CONTACTS_HOME}/${match[1]}`;
}

export function safeNextPath(value: string) {
  if (!value.startsWith("/") || value.startsWith("//") || /[\\\u0000-\u0020]/.test(value)) return "/app/settings";
  try {
    const pathname = decodeURIComponent(value.split(/[?#]/, 1)[0]);
    if (/[\\\u0000-\u0020]/.test(pathname) || pathname.startsWith("//") || pathname.split("/").some(segment => segment === "." || segment === "..")) return "/app/settings";
  } catch { return "/app/settings"; }
  return value;
}
