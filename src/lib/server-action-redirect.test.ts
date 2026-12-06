import { afterEach, expect, it, vi } from "vitest";

/**
 * Browser target for a JavaScript Server Action.
 * Next 16 puts the redirect() argument in x-action-redirect, then
 * assignLocation → addBasePath always prefixes a path that starts with /.
 * trailingSlash is off, so a trailing slash on the pathname is removed.
 */
function clientAddBasePath(path: string, basePath = "/letterbee") {
  if (!path.startsWith("/") || !basePath) return path;
  const hashIndex = path.indexOf("#");
  const queryIndex = path.indexOf("?");
  const hasQuery = queryIndex > -1 && (hashIndex < 0 || queryIndex < hashIndex);
  const pathname = path.slice(
    0,
    hasQuery ? queryIndex : hashIndex > -1 ? hashIndex : path.length,
  );
  const query = hasQuery
    ? path.slice(queryIndex, hashIndex > -1 ? hashIndex : undefined)
    : "";
  const hash = hashIndex > -1 ? path.slice(hashIndex) : "";
  const prefixedPathname = `${basePath}${pathname}`.replace(/\/$/, "") || "/";
  return `${prefixedPathname}${query}${hash}`;
}

const headerState = vi.hoisted(() => ({ current: new Headers() }));
const redirected = vi.hoisted(() => ({ path: "" }));
const session = vi.hoisted(() => ({
  user: null as { id?: string; name: string; publicId?: string } | null,
}));

vi.mock("next/navigation", () => ({
  redirect: (path: string) => {
    redirected.path = path;
    throw new Error(path);
  },
}));
vi.mock("next/headers", () => ({
  headers: async () => headerState.current,
  cookies: async () => ({ get: () => undefined, set: () => undefined }),
}));
vi.mock("@/lib/session", () => ({
  getCurrentUser: async () => session.user,
  setCurrentUser: async (user: { name: string }) => {
    session.user = { id: "user-1", publicId: "pub-1", ...user };
  },
  clearCurrentUser: async () => {
    session.user = null;
  },
  ensurePublicId: async (user: { name: string }) => ({
    id: "user-1",
    publicId: "pub-1",
    ...user,
  }),
}));
vi.mock("@/lib/mail-store", () => ({
  SendLetterError: class SendLetterError extends Error {},
  PublicIdChangeError: class PublicIdChangeError extends Error {},
  updateUserPublicId: async () => {
    throw new Error("not used");
  },
  createInvitationWithLetter: async () => {
    throw new Error("not used");
  },
  sendLetterToConnected: async () => {
    throw new Error("not used");
  },
  getInvitationByToken: async () => null,
  claimInvitation: async () => ({ ok: false as const, reason: "invalid" }),
}));

afterEach(() => {
  vi.unstubAllEnvs();
  vi.resetModules();
  headerState.current = new Headers();
  redirected.path = "";
  session.user = null;
});

function form(entries: Record<string, string>) {
  const data = new FormData();
  for (const [key, value] of Object.entries(entries)) data.set(key, value);
  return data;
}

async function login(entries: Record<string, string>) {
  const { loginAction } = await import("@/app/actions");
  await loginAction(form({ name: "新草", ...entries }));
}

it("登录 fetch 跳转只有一层 prefix，已带 prefix 的 next 不再叠", async () => {
  vi.stubEnv("NEXT_PUBLIC_BASE_PATH", "/letterbee");
  headerState.current = new Headers({ "next-action": "login" });

  await expect(login({})).rejects.toThrow(/^\/app\/settings$/);
  expect(clientAddBasePath(redirected.path)).toBe("/letterbee/app/settings");

  await expect(login({ next: "/app/map" })).rejects.toThrow(/^\/app\/map$/);
  expect(clientAddBasePath(redirected.path)).toBe("/letterbee/app/map");

  await expect(login({ next: "/letterbee/app/map" })).rejects.toThrow(/^\/app\/map$/);
  expect(clientAddBasePath(redirected.path)).toBe("/letterbee/app/map");

  await expect(login({ next: "/app/map?from=login" })).rejects.toThrow(
    /^\/app\/map\?from=login$/,
  );
  expect(clientAddBasePath(redirected.path)).toBe("/letterbee/app/map?from=login");

  for (const next of ["", "https://example.com", "//example.com", "/\\example.com"]) {
    await expect(login({ next })).rejects.toThrow(/^\/app\/settings$/);
    expect(clientAddBasePath(redirected.path)).toBe("/letterbee/app/settings");
  }
});

it("登录 303 Location 带一层 prefix，不会叠成 /letterbee/letterbee", async () => {
  vi.stubEnv("NEXT_PUBLIC_BASE_PATH", "/letterbee");

  await expect(login({})).rejects.toThrow(/^\/letterbee\/app\/settings$/);
  expect(redirected.path).toBe("/letterbee/app/settings");

  await expect(login({ next: "/app/map" })).rejects.toThrow(/^\/letterbee\/app\/map$/);
  await expect(login({ next: "/letterbee/app/map" })).rejects.toThrow(
    /^\/letterbee\/app\/map$/,
  );
  await expect(login({ next: "https://example.com" })).rejects.toThrow(
    /^\/letterbee\/app\/settings$/,
  );
});

it("保存邮局与退出的 fetch / 303 目标都只有一层 prefix", async () => {
  vi.stubEnv("NEXT_PUBLIC_BASE_PATH", "/letterbee");
  const { saveProfileAction, logoutAction } = await import("@/app/actions");
  session.user = { id: "user-1", name: "新草", publicId: "pub-1" };
  headerState.current = new Headers({ "next-action": "save" });

  await expect(
    saveProfileAction(form({ name: "新草", cityId: "shenzhen", postOfficeId: "shenzhen-central" })),
  ).rejects.toThrow(/^\/app$/);
  expect(clientAddBasePath(redirected.path)).toBe("/letterbee/app");

  await expect(logoutAction()).rejects.toThrow(/^\/$/);
  expect(clientAddBasePath(redirected.path)).toBe("/letterbee");

  headerState.current = new Headers();
  session.user = { id: "user-1", name: "新草", publicId: "pub-1" };
  await expect(
    saveProfileAction(form({ name: " 青禾 ", cityId: "shenzhen", postOfficeId: "shenzhen-central" })),
  ).rejects.toThrow(/^\/letterbee\/app$/);
  expect(session.user).toMatchObject({
    id: "user-1",
    publicId: "pub-1",
    name: "青禾",
    cityId: "shenzhen",
    postOfficeId: "shenzhen-central",
  });
  await expect(logoutAction()).rejects.toThrow(/^\/letterbee\/$/);

  session.user = null;
  headerState.current = new Headers({ "next-action": "save" });
  await expect(saveProfileAction(form({}))).rejects.toThrow(/^\/login$/);
  expect(clientAddBasePath(redirected.path)).toBe("/letterbee/login");

  session.user = { id: "user-1", name: "新草", publicId: "pub-1" };
  for (const [name, message] of [
    ["   ", "昵称不能为空。"],
    ["草".repeat(25), "昵称不能超过 24 个字。"],
  ] as const) {
    await expect(
      saveProfileAction(form({ name, cityId: "chengdu", postOfficeId: "chengdu-central" })),
    ).rejects.toThrow(/^\/app\/settings\?error=/);
    expect(clientAddBasePath(redirected.path)).toBe(
      `/letterbee/app/settings?error=${encodeURIComponent(message)}`,
    );
    expect(decodeURIComponent(redirected.path)).not.toContain("/letterbee/letterbee");
    expect(session.user).toMatchObject({ name: "新草", publicId: "pub-1" });
  }
});

it("缺昵称的登录回跳也不会叠 prefix", async () => {
  vi.stubEnv("NEXT_PUBLIC_BASE_PATH", "/letterbee");
  headerState.current = new Headers({ "next-action": "login" });
  const { loginAction } = await import("@/app/actions");
  await expect(loginAction(form({ name: "  ", next: "/app/map" }))).rejects.toThrow(
    /^\/login\?error=missing-name&next=/,
  );
  expect(clientAddBasePath(redirected.path)).toBe(
    `/letterbee/login?error=missing-name&next=${encodeURIComponent("/app/map")}`,
  );
  expect(redirected.path.includes("/letterbee/letterbee")).toBe(false);
});

it("写信与邀请 action 走同一套不叠 prefix 的跳转", async () => {
  vi.stubEnv("NEXT_PUBLIC_BASE_PATH", "/letterbee");
  headerState.current = new Headers({ "next-action": "write" });
  const { createInviteLetterAction } = await import("@/app/app/write/actions");
  await expect(createInviteLetterAction(new FormData())).rejects.toThrow(
    /^\/login\?next=\/app\/write$/,
  );
  expect(clientAddBasePath(redirected.path)).toBe("/letterbee/login?next=/app/write");

  const token = "a".repeat(43);
  const { claimInviteAction } = await import("@/app/invite/actions");
  await expect(claimInviteAction(form({ token: "bad" }))).rejects.toThrow(
    /^\/invite\/invalid$/,
  );
  expect(clientAddBasePath(redirected.path)).toBe("/letterbee/invite/invalid");

  headerState.current = new Headers();
  await expect(claimInviteAction(form({ token }))).rejects.toThrow(
    /^\/letterbee\/login\?next=/,
  );
  expect(redirected.path).toBe(
    `/letterbee/login?next=${encodeURIComponent(`/invite/${token}`)}`,
  );
  expect(redirected.path.includes("/letterbee/letterbee")).toBe(false);
});

it("根路径挂载时登录跳转保持站内路径", async () => {
  vi.stubEnv("NEXT_PUBLIC_BASE_PATH", "");
  headerState.current = new Headers({ "next-action": "login" });
  await expect(login({ next: "/app/map" })).rejects.toThrow(/^\/app\/map$/);
  expect(clientAddBasePath(redirected.path, "")).toBe("/app/map");
});
