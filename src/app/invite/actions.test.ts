import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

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
  cookies: async () => ({ get: () => undefined, set: () => undefined }),
}));
vi.mock("@/lib/session", () => ({
  getCurrentUser: async () => session.user,
  ensurePublicId: async (user: { id: string; name: string; publicId: string }) => user,
}));

let directory: string;

beforeEach(async () => {
  directory = await mkdtemp(path.join(tmpdir(), "zqc-claim-note-"));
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

it("接受认领时保存本侧备注，跳转不会叠 basePath", async () => {
  const { mail, actions } = await subject();
  const a = await mail.registerMailUser({ name: "寄信甲", publicId: "MailA0001" });
  const b = await mail.registerMailUser({ name: "收信乙", publicId: "MailB0001" });
  const invite = await mail.createInvitationWithLetter(a, {
    recipientHintName: "乙",
    content: "见字如面",
    expiresInDays: 7,
  });
  session.user = { id: b.id, name: b.name, publicId: b.publicId };
  headerState.current = new Headers({ "next-action": "claim" });

  await expect(
    actions.claimInviteAction(
      form({ token: invite.token, choice: "accept", note: "阿近", passphrase: "" }),
    ),
  ).rejects.toThrow(/^\/app\/letters\//);
  expect(clientAddBasePath(redirected.path)).toMatch(/^\/letterbee\/app\/letters\//);
  expect(redirected.path.includes("/letterbee/letterbee")).toBe(false);
  expect((await mail.listRelationshipsForUser(b.id))[0].displayName).toBe("阿近");
  expect((await mail.listRelationshipsForUser(a.id))[0].displayName).toBe("收信乙");
  expect((await mail.loadMailStore()).users[a.id].name).toBe("寄信甲");
});

it("备注留空仍能认领，双方显示账号名", async () => {
  const { mail, actions } = await subject();
  const a = await mail.registerMailUser({ name: "寄信甲" });
  const b = await mail.registerMailUser({ name: "收信乙" });
  const invite = await mail.createInvitationWithLetter(a, {
    recipientHintName: "乙",
    content: "见字如面",
    expiresInDays: 7,
  });
  session.user = { id: b.id, name: b.name, publicId: b.publicId };
  headerState.current = new Headers();

  await expect(
    actions.claimInviteAction(form({ token: invite.token, choice: "accept", note: "" })),
  ).rejects.toThrow(/^\/letterbee\/app\/letters\//);
  expect(redirected.path.includes("/letterbee/letterbee")).toBe(false);
  expect((await mail.listRelationshipsForUser(b.id))[0].displayName).toBe("寄信甲");
  expect((await mail.listRelationshipsForUser(a.id))[0].displayName).toBe("收信乙");
  expect((await mail.loadMailStore()).relationships[0].viewerNotes).toBeUndefined();
});

it("过长备注拒绝认领，拒收则忽略备注字段", async () => {
  const { mail, actions } = await subject();
  const a = await mail.registerMailUser({ name: "寄信甲" });
  const b = await mail.registerMailUser({ name: "收信乙" });
  const invite = await mail.createInvitationWithLetter(a, {
    recipientHintName: "乙",
    content: "见字如面",
    expiresInDays: 7,
  });
  session.user = { id: b.id, name: b.name, publicId: b.publicId };
  headerState.current = new Headers({ "next-action": "claim" });

  await expect(
    actions.claimInviteAction(
      form({ token: invite.token, choice: "accept", note: "啊".repeat(25) }),
    ),
  ).rejects.toThrow(new RegExp(`^/invite/${invite.token}\\?error=note$`));
  expect(clientAddBasePath(redirected.path)).toBe(
    `/letterbee/invite/${invite.token}?error=note`,
  );
  expect(redirected.path.includes("/letterbee/letterbee")).toBe(false);
  expect((await mail.getInvitationByToken(invite.token))?.invitation.status).toBe("PENDING");
  expect(await mail.listRelationshipsForUser(a.id)).toEqual([]);

  await expect(
    actions.claimInviteAction(
      form({ token: invite.token, choice: "block", note: "啊".repeat(25) }),
    ),
  ).rejects.toThrow(new RegExp(`^/invite/${invite.token}$`));
  expect((await mail.loadMailStore()).relationships[0]).toMatchObject({
    status: "BLOCKED",
    blockSource: "invitation_refusal",
  });
  expect((await mail.loadMailStore()).relationships[0].viewerNotes).toBeUndefined();
  expect((await mail.loadMailStore()).users[a.id].name).toBe("寄信甲");
});
