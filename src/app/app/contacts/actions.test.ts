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
  directory = await mkdtemp(path.join(tmpdir(), "zqc-block-action-"));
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

it("未登录的屏蔽跳转只有一层 prefix", async () => {
  headerState.current = new Headers({ "next-action": "block" });
  const { actions } = await subject();
  await expect(
    actions.blockContactAction(form({ contactId: "c0123456789abcdef", next: "/app/contacts" })),
  ).rejects.toThrow(/^\/login\?next=/);
  expect(clientAddBasePath(redirected.path)).toBe(
    `/letterbee/login?next=${encodeURIComponent("/app/contacts")}`,
  );
  expect(redirected.path.includes("/letterbee/letterbee")).toBe(false);

  headerState.current = new Headers();
  await expect(
    actions.blockContactAction(form({ next: "/app/contacts/blocked" })),
  ).rejects.toThrow(/^\/letterbee\/login\?next=/);
  expect(redirected.path).toBe(
    `/letterbee/login?next=${encodeURIComponent("/app/contacts/blocked")}`,
  );
  expect(redirected.path.includes("/letterbee/letterbee")).toBe(false);
});

it("屏蔽成功后回到已屏蔽列表，且不会把 basePath 叠进站内路径", async () => {
  const { mail, actions } = await subject();
  const a = await mail.registerMailUser({ name: "甲", postOfficeId: "shenzhen-central" });
  const b = await mail.registerMailUser({ name: "乙", postOfficeId: "chengdu-central" });
  const c = await mail.registerMailUser({ name: "丙", postOfficeId: "shenzhen-central" });
  const inviteB = await mail.createInvitationWithLetter(a, {
    recipientHintName: "乙",
    content: "给乙",
    expiresInDays: 7,
  });
  const inviteC = await mail.createInvitationWithLetter(a, {
    recipientHintName: "丙",
    content: "给丙",
    expiresInDays: 7,
  });
  expect((await mail.claimInvitation(inviteB.token, b, "", "accept")).ok).toBe(true);
  expect((await mail.claimInvitation(inviteC.token, c, "", "accept")).ok).toBe(true);
  session.user = { id: a.id, name: a.name, publicId: a.publicId };
  headerState.current = new Headers({ "next-action": "block" });

  await expect(
    actions.blockContactAction(
      form({
        contactId: b.id,
        next: "/app/contacts",
        success: "/app/contacts/blocked",
      }),
    ),
  ).rejects.toThrow(/^\/app\/contacts\/blocked$/);
  expect(clientAddBasePath(redirected.path)).toBe("/letterbee/app/contacts/blocked");
  expect(redirected.path.includes("/letterbee/letterbee")).toBe(false);
  expect((await mail.listRelationshipsForUser(a.id)).map((row) => row.contact.id)).toEqual([c.id]);
  expect(await mail.listArchivedRelationshipsForUser(a.id)).toEqual([]);
  expect((await mail.listBlockedRelationshipsForUser(a.id)).map((row) => row.contact.id)).toEqual([b.id]);
  expect((await mail.listBlockedRelationshipsForUser(b.id)).map((row) => row.contact.id)).toEqual([a.id]);

  headerState.current = new Headers();
  await expect(
    actions.blockContactAction(
      form({
        contactId: c.id,
        next: `/app/contacts/${c.id}`,
        success: "https://example.com",
      }),
    ),
  ).rejects.toThrow(/^\/letterbee\/app\/contacts\/blocked$/);
  expect(redirected.path).toBe("/letterbee/app/contacts/blocked");
  expect((await mail.getRelationshipBetween(a.id, c.id))?.status).toBe("BLOCKED");
});

it("屏蔽失败留在通信簿，并使用中文错误", async () => {
  const { mail, actions } = await subject();
  const a = await mail.registerMailUser({ name: "甲" });
  const b = await mail.registerMailUser({ name: "乙" });
  session.user = { id: a.id, name: a.name, publicId: a.publicId };
  headerState.current = new Headers({ "next-action": "block" });

  await expect(
    actions.blockContactAction(form({ next: "/app/contacts/archived", success: "/app/contacts/blocked" })),
  ).rejects.toThrow(/^\/app\/contacts\/archived\?error=/);
  expect(decodeURIComponent(redirected.path)).toContain("请选择要屏蔽的联系人。");
  expect(clientAddBasePath(redirected.path)).not.toContain("/letterbee/letterbee");

  await expect(
    actions.blockContactAction(
      form({
        contactId: b.id,
        next: "https://example.com/phish",
        success: "/app/contacts/blocked",
      }),
    ),
  ).rejects.toThrow(/^\/app\/contacts\?error=/);
  expect(decodeURIComponent(redirected.path)).toContain("没有找到这段通信关系。");

  const invite = await mail.createInvitationWithLetter(a, {
    recipientHintName: "乙",
    content: "拒收",
    expiresInDays: 7,
  });
  expect((await mail.claimInvitation(invite.token, b, "", "block")).ok).toBe(true);
  await expect(
    actions.blockContactAction(
      form({
        contactId: b.id,
        next: "/app/contacts/blocked",
        success: "/app/contacts",
      }),
    ),
  ).rejects.toThrow(/^\/app\/contacts\/blocked\?error=/);
  expect(decodeURIComponent(redirected.path)).toContain("这段通信已经屏蔽。");
  expect((await mail.getRelationshipBetween(a.id, b.id))?.status).toBe("BLOCKED");
  expect(await mail.listRelationshipsForUser(a.id)).toEqual([]);
});

it("解除屏蔽成功后回到通信簿，且不会把 basePath 叠进站内路径", async () => {
  const { readFile, writeFile } = await import("node:fs/promises");
  const { mail, actions } = await subject();
  const a = await mail.registerMailUser({ name: "甲", postOfficeId: "shenzhen-central" });
  const b = await mail.registerMailUser({ name: "乙", postOfficeId: "chengdu-central" });
  const invite = await mail.createInvitationWithLetter(a, {
    recipientHintName: "乙",
    content: "给乙",
    expiresInDays: 7,
  });
  expect((await mail.claimInvitation(invite.token, b, "", "accept")).ok).toBe(true);
  await mail.blockRelationshipForUser(a.id, b.id);
  session.user = { id: b.id, name: b.name, publicId: b.publicId };
  headerState.current = new Headers({ "next-action": "unblock" });

  await expect(
    actions.unblockContactAction(
      form({
        contactId: a.id,
        next: "/app/contacts/blocked",
        success: "/app/contacts",
      }),
    ),
  ).rejects.toThrow(/^\/app\/contacts$/);
  expect(clientAddBasePath(redirected.path)).toBe("/letterbee/app/contacts");
  expect(redirected.path.includes("/letterbee/letterbee")).toBe(false);
  expect((await mail.getRelationshipBetween(a.id, b.id))?.status).toBe("CONNECTED");
  expect((await mail.listRelationshipsForUser(a.id)).map((row) => row.contact.id)).toEqual([b.id]);
  expect((await mail.listRelationshipsForUser(b.id)).map((row) => row.contact.id)).toEqual([a.id]);
  expect(await mail.listBlockedRelationshipsForUser(a.id)).toEqual([]);
  expect(await mail.listArchivedRelationshipsForUser(a.id)).toEqual([]);

  await mail.blockRelationshipForUser(a.id, b.id);
  headerState.current = new Headers();
  await expect(
    actions.unblockContactAction(
      form({
        contactId: a.id,
        next: `/app/contacts/${a.id}`,
        success: `/app/contacts/${a.id}`,
      }),
    ),
  ).rejects.toThrow(new RegExp(`^/letterbee/app/contacts/${a.id}$`));
  expect(redirected.path).toBe(`/letterbee/app/contacts/${a.id}`);
  expect((await mail.getRelationshipBetween(a.id, b.id))?.status).toBe("CONNECTED");

  await mail.archiveRelationshipForUser(a.id, b.id);
  await mail.blockRelationshipForUser(a.id, b.id);
  headerState.current = new Headers({ "next-action": "unblock" });
  await expect(
    actions.unblockContactAction(
      form({
        contactId: a.id,
        next: "/app/contacts/blocked",
        success: "https://example.com",
      }),
    ),
  ).rejects.toThrow(/^\/app\/contacts$/);
  expect((await mail.getRelationshipBetween(a.id, b.id))?.status).toBe("CONNECTED");
  expect(await mail.listArchivedRelationshipsForUser(a.id)).toEqual([]);

  const file = path.join(directory, "mail.json");
  await mail.blockRelationshipForUser(a.id, b.id);
  const raw = JSON.parse(await readFile(file, "utf8")) as {
    relationships: Array<{ blockSource?: string }>;
  };
  delete raw.relationships[0]?.blockSource;
  await writeFile(file, JSON.stringify(raw));
  await expect(
    actions.unblockContactAction(
      form({
        contactId: a.id,
        next: "/app/contacts/blocked",
        success: "/app/contacts",
      }),
    ),
  ).rejects.toThrow(/^\/app\/contacts\/blocked\?error=/);
  expect(decodeURIComponent(redirected.path)).toContain("无法确认这段通信曾经通邮，不能解除屏蔽。");
  expect(clientAddBasePath(redirected.path)).not.toContain("/letterbee/letterbee");
  expect((await mail.getRelationshipBetween(a.id, b.id))?.status).toBe("BLOCKED");
});

it("邀请拒收的解除被拒绝，并留在已屏蔽列表", async () => {
  const { mail, actions } = await subject();
  const a = await mail.registerMailUser({ name: "甲" });
  const b = await mail.registerMailUser({ name: "乙" });
  const invite = await mail.createInvitationWithLetter(a, {
    recipientHintName: "乙",
    content: "拒收",
    expiresInDays: 7,
  });
  expect((await mail.claimInvitation(invite.token, b, "", "block")).ok).toBe(true);
  session.user = { id: a.id, name: a.name, publicId: a.publicId };
  headerState.current = new Headers({ "next-action": "unblock" });

  await expect(
    actions.unblockContactAction(form({ next: "/app/contacts/blocked", success: "/app/contacts" })),
  ).rejects.toThrow(/^\/app\/contacts\/blocked\?error=/);
  expect(decodeURIComponent(redirected.path)).toContain("请选择要解除屏蔽的联系人。");

  await expect(
    actions.unblockContactAction(
      form({
        contactId: b.id,
        next: "https://example.com/phish",
        success: "/app/contacts",
      }),
    ),
  ).rejects.toThrow(/^\/app\/contacts\/blocked\?error=/);
  expect(decodeURIComponent(redirected.path)).toContain("邀请认领时拒收产生的屏蔽不能解除。");
  expect((await mail.getRelationshipBetween(a.id, b.id))?.status).toBe("BLOCKED");
  expect((await mail.getRelationshipBetween(a.id, b.id))?.blockSource).toBe("invitation_refusal");
  expect(await mail.listRelationshipsForUser(a.id)).toEqual([]);
  expect((await mail.listBlockedRelationshipsForUser(a.id)).map((row) => row.contact.id)).toEqual([b.id]);

  headerState.current = new Headers();
  session.user = null;
  await expect(
    actions.unblockContactAction(
      form({ contactId: b.id, next: "/app/contacts/blocked" }),
    ),
  ).rejects.toThrow(/^\/letterbee\/login\?next=/);
  expect(redirected.path).toBe(
    `/letterbee/login?next=${encodeURIComponent("/app/contacts/blocked")}`,
  );
  expect(redirected.path.includes("/letterbee/letterbee")).toBe(false);
});

it("保存本侧备注后留在往来页，过长备注用中文拒绝且不改对方账号名", async () => {
  const { mail, actions } = await subject();
  const a = await mail.registerMailUser({ name: "寄信甲", publicId: "MailA0001" });
  const b = await mail.registerMailUser({ name: "收信乙", publicId: "MailB0001" });
  const invite = await mail.createInvitationWithLetter(a, {
    recipientHintName: "乙",
    content: "见字如面",
    expiresInDays: 7,
  });
  expect((await mail.claimInvitation(invite.token, b, "", "accept", new Date(), "阿近")).ok).toBe(true);
  session.user = { id: a.id, name: a.name, publicId: a.publicId };
  headerState.current = new Headers({ "next-action": "note" });

  await expect(
    actions.saveContactNoteAction(
      form({
        contactId: b.id,
        note: "小林",
        next: `/app/contacts/${b.id}`,
      }),
    ),
  ).rejects.toThrow(new RegExp(`^/app/contacts/${b.id}$`));
  expect(clientAddBasePath(redirected.path)).toBe(`/letterbee/app/contacts/${b.id}`);
  expect(redirected.path.includes("/letterbee/letterbee")).toBe(false);
  expect((await mail.listRelationshipsForUser(a.id))[0].displayName).toBe("小林");
  expect((await mail.listRelationshipsForUser(b.id))[0].displayName).toBe("阿近");
  expect((await mail.loadMailStore()).users[b.id].name).toBe("收信乙");
  expect((await mail.getRelationshipBetween(a.id, b.id))?.status).toBe("CONNECTED");

  headerState.current = new Headers();
  await expect(
    actions.saveContactNoteAction(
      form({
        contactId: b.id,
        note: "啊".repeat(25),
        next: "/app/contacts",
      }),
    ),
  ).rejects.toThrow(/^\/letterbee\/app\/contacts\?error=/);
  expect(decodeURIComponent(redirected.path)).toContain("备注不能超过 24 个字。");
  expect(redirected.path.includes("/letterbee/letterbee")).toBe(false);
  expect((await mail.listRelationshipsForUser(a.id))[0].displayName).toBe("小林");

  headerState.current = new Headers({ "next-action": "note" });
  await expect(
    actions.saveContactNoteAction(
      form({
        contactId: b.id,
        note: "   ",
        next: "https://example.com/phish",
      }),
    ),
  ).rejects.toThrow(/^\/app\/contacts$/);
  expect((await mail.listRelationshipsForUser(a.id))[0].displayName).toBe("收信乙");
  expect((await mail.listRelationshipsForUser(b.id))[0].displayName).toBe("阿近");
  expect((await mail.loadMailStore()).users[a.id].publicId).toBe("MailA0001");
  expect((await mail.loadMailStore()).users[b.id].publicId).toBe("MailB0001");
});
