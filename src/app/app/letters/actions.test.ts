import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

/**
 * Browser target for a JavaScript Server Action.
 * Next 16 puts the redirect() argument in x-action-redirect, then
 * assignLocation → addBasePath always prefixes a path that starts with /.
 */
function clientAddBasePath(target: string, basePath = "/letterbee") {
  if (!target.startsWith("/") || !basePath) return target;
  const hashIndex = target.indexOf("#");
  const queryIndex = target.indexOf("?");
  const hasQuery = queryIndex > -1 && (hashIndex < 0 || queryIndex < hashIndex);
  const pathname = target.slice(
    0,
    hasQuery ? queryIndex : hashIndex > -1 ? hashIndex : target.length,
  );
  const query = hasQuery
    ? target.slice(queryIndex, hashIndex > -1 ? hashIndex : undefined)
    : "";
  const hash = hashIndex > -1 ? target.slice(hashIndex) : "";
  const prefixedPathname = `${basePath}${pathname}`.replace(/\/$/, "") || "/";
  return `${prefixedPathname}${query}${hash}`;
}

const headerState = vi.hoisted(() => ({ current: new Headers() }));
const redirected = vi.hoisted(() => ({ path: "" }));
const session = vi.hoisted(() => ({
  user: null as { id: string; name: string; publicId: string } | null,
}));

vi.mock("next/navigation", () => ({
  redirect: (target: string) => {
    redirected.path = target;
    throw new Error(target);
  },
}));
vi.mock("next/headers", () => ({
  headers: async () => headerState.current,
}));
vi.mock("@/lib/session", () => ({
  getCurrentUser: async () => session.user,
  ensurePublicId: async (user: { id: string; name: string; publicId: string }) => user,
}));

let directory: string;

beforeEach(async () => {
  directory = await mkdtemp(path.join(tmpdir(), "zqc-letter-action-"));
  vi.stubEnv("MAIL_DATA_DIR", directory);
  vi.stubEnv("NEXT_PUBLIC_BASE_PATH", "/letterbee");
  vi.resetModules();
  headerState.current = new Headers();
  redirected.path = "";
  session.user = null;
});

afterEach(async () => {
  vi.unstubAllEnvs();
  await rm(directory, { recursive: true, force: true });
});

function form(entries: Record<string, string>) {
  const data = new FormData();
  for (const [key, value] of Object.entries(entries)) data.set(key, value);
  return data;
}

async function subject() {
  const mail = await import("@/lib/mail-store");
  const actions = await import("./actions");
  return { mail, actions };
}

it("未登录的信件归档跳转只有一层 prefix", async () => {
  headerState.current = new Headers({ "next-action": "archive-letter" });
  const { actions } = await subject();
  await expect(
    actions.archiveMailLetterAction(form({ letterId: "11111111-2222-4333-8444-555555555555", next: "/app" })),
  ).rejects.toThrow(/^\/login\?next=/);
  expect(clientAddBasePath(redirected.path)).toBe(
    `/letterbee/login?next=${encodeURIComponent("/app")}`,
  );
  expect(redirected.path.includes("/letterbee/letterbee")).toBe(false);

  headerState.current = new Headers();
  await expect(
    actions.restoreMailLetterAction(form({ next: "/app/letters/archived" })),
  ).rejects.toThrow(/^\/letterbee\/login\?next=/);
  expect(redirected.path).toBe(
    `/letterbee/login?next=${encodeURIComponent("/app/letters/archived")}`,
  );
  expect(redirected.path.includes("/letterbee/letterbee")).toBe(false);
});

it("归档一封信后留在来往列表，且只影响操作者", async () => {
  const { mail, actions } = await subject();
  const sentAt = new Date("2020-01-01T00:00:00.000Z");
  const a = await mail.registerMailUser({ name: "甲", postOfficeId: "shenzhen-central" });
  const b = await mail.registerMailUser({ name: "乙", postOfficeId: "chengdu-central" });
  const first = await mail.createInvitationWithLetter(a, {
    recipientHintName: "乙",
    content: "第一封",
    expiresInDays: 7,
  });
  const second = await mail.createInvitationWithLetter(a, {
    recipientHintName: "乙",
    content: "第二封",
    expiresInDays: 7,
  });
  expect((await mail.claimInvitation(first.token, b, "", "accept", sentAt)).ok).toBe(true);
  expect((await mail.claimInvitation(second.token, b, "", "accept", sentAt)).ok).toBe(true);
  const arrivedAt = new Date("2020-01-03T00:00:00.000Z");
  await mail.refreshArrivedLetters(arrivedAt);
  await mail.markMailLetterOpened(b.id, first.letterId, arrivedAt);
  await mail.markMailLetterOpened(b.id, second.letterId, arrivedAt);
  session.user = { id: a.id, name: a.name, publicId: a.publicId };
  headerState.current = new Headers({ "next-action": "archive-letter" });

  await expect(
    actions.archiveMailLetterAction(
      form({
        letterId: first.letterId,
        next: "/app",
        success: "/app",
      }),
    ),
  ).rejects.toThrow(/^\/app$/);
  expect(clientAddBasePath(redirected.path)).toBe("/letterbee/app");
  expect(redirected.path.includes("/letterbee/letterbee")).toBe(false);
  expect((await mail.listMailboxLetters(a.id, arrivedAt)).map((letter) => letter.id)).toEqual([
    second.letterId,
  ]);
  expect((await mail.listArchivedMailboxLetters(a.id, arrivedAt)).map((letter) => letter.id)).toEqual([
    first.letterId,
  ]);
  expect((await mail.listMailboxLetters(b.id, arrivedAt)).map((letter) => letter.id).sort()).toEqual(
    [first.letterId, second.letterId].sort(),
  );
  expect((await mail.getReadableMailLetter(a.id, first.letterId, "2020-01-03", arrivedAt))?.letter.content).toBe(
    "第一封",
  );
  expect((await mail.loadMailStore()).letters.find((letter) => letter.id === first.letterId)?.status).toBe(
    "OPENED",
  );
  expect((await mail.getRelationshipBetween(a.id, b.id))?.status).toBe("CONNECTED");

  headerState.current = new Headers();
  await expect(
    actions.archiveMailLetterAction(
      form({
        letterId: second.letterId,
        next: `/app/letters/${second.letterId}`,
        success: "https://example.com",
      }),
    ),
  ).rejects.toThrow(/^\/letterbee\/app\/letters\/archived$/);
  expect(redirected.path).toBe("/letterbee/app/letters/archived");
  expect((await mail.listMailboxLetters(a.id, arrivedAt)).map((letter) => letter.id)).toEqual([]);
  expect((await mail.listMailboxLetters(b.id, arrivedAt)).map((letter) => letter.id).sort()).toEqual(
    [first.letterId, second.letterId].sort(),
  );
});

it("恢复后回到来往列表，失败时留在安全路径", async () => {
  const { mail, actions } = await subject();
  const a = await mail.registerMailUser({ name: "甲", postOfficeId: "shenzhen-central" });
  const b = await mail.registerMailUser({ name: "乙", postOfficeId: "chengdu-central" });
  const invitation = await mail.createInvitationWithLetter(a, {
    recipientHintName: "乙",
    content: "可恢复",
    expiresInDays: 7,
  });
  expect((await mail.claimInvitation(invitation.token, b, "", "accept")).ok).toBe(true);
  await mail.archiveMailLetterForUser(a.id, invitation.letterId);
  session.user = { id: a.id, name: a.name, publicId: a.publicId };
  headerState.current = new Headers({ "next-action": "restore-letter" });

  await expect(
    actions.restoreMailLetterAction(
      form({
        letterId: invitation.letterId,
        next: "/app/letters/archived",
        success: "/app",
      }),
    ),
  ).rejects.toThrow(/^\/app$/);
  expect(clientAddBasePath(redirected.path)).toBe("/letterbee/app");
  expect(redirected.path.includes("/letterbee/letterbee")).toBe(false);
  expect((await mail.listMailboxLetters(a.id)).map((letter) => letter.id)).toContain(invitation.letterId);
  expect(await mail.listArchivedMailboxLetters(a.id)).toEqual([]);
  expect((await mail.listMailboxLetters(b.id)).map((letter) => letter.id)).toContain(invitation.letterId);

  headerState.current = new Headers();
  await expect(
    actions.restoreMailLetterAction(
      form({
        next: "/app/letters/archived",
        success: "/app",
      }),
    ),
  ).rejects.toThrow(/^\/letterbee\/app\/letters\/archived\?error=/);
  expect(decodeURIComponent(redirected.path)).toContain("请选择要恢复的信。");
  expect(redirected.path.includes("/letterbee/letterbee")).toBe(false);

  headerState.current = new Headers({ "next-action": "archive-letter" });
  await expect(
    actions.archiveMailLetterAction(
      form({
        letterId: "11111111-2222-4333-8444-555555555555",
        next: "https://example.com/phish",
        success: "/app",
      }),
    ),
  ).rejects.toThrow(/^\/app\?error=/);
  expect(decodeURIComponent(redirected.path)).toContain("这封信不在你的来往列表里。");
  await mail.archiveMailLetterForUser(a.id, invitation.letterId);
  await expect(
    actions.archiveMailLetterAction(
      form({
        letterId: invitation.letterId,
        next: "/app",
        success: "/app/letters/archived",
      }),
    ),
  ).rejects.toThrow(/^\/app\?error=/);
  expect(decodeURIComponent(redirected.path)).toContain("这封信已经归档。");
  await mail.archiveMailLetterForUser(b.id, invitation.letterId);
  expect((await mail.listArchivedMailboxLetters(a.id)).map((letter) => letter.id)).toEqual([
    invitation.letterId,
  ]);
  expect((await mail.listArchivedMailboxLetters(b.id)).map((letter) => letter.id)).toEqual([
    invitation.letterId,
  ]);
  expect((await mail.listMailboxLetters(a.id)).map((letter) => letter.id)).not.toContain(
    invitation.letterId,
  );
  expect((await mail.getRelationshipBetween(a.id, b.id))?.status).toBe("CONNECTED");
});
