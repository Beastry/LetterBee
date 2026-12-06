import { mkdtemp, rm } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

const jar = vi.hoisted(() => new Map<string, string>());
const redirected = vi.hoisted(() => ({ path: "" }));

vi.mock("next/headers", () => ({
  headers: async () => new Headers(),
  cookies: async () => ({
    get: (name: string) => (jar.has(name) ? { value: jar.get(name)! } : undefined),
    set: (name: string, value: string) => {
      jar.set(name, value);
    },
  }),
}));
vi.mock("next/navigation", () => ({
  redirect: (path: string) => {
    redirected.path = path;
    throw new Error(path);
  },
}));

import { decodeSession } from "./session-codec";
import { getCurrentUser, setCurrentUser } from "./session";
import {
  claimInvitation,
  createInvitationWithLetter,
  createMailDraft,
  listRelationshipsForUser,
  loadMailStore,
  registerMailUser,
} from "./mail-store";

let directory: string;

beforeEach(async () => {
  directory = await mkdtemp(path.join(os.tmpdir(), "letterbee-profile-name-"));
  vi.stubEnv("MAIL_DATA_DIR", directory);
  vi.stubEnv("MAIL_STORAGE_DRIVER", "fs");
  vi.stubEnv("LETTER_SESSION_SECRET", "test-session-secret-not-for-production");
  jar.clear();
  redirected.path = "";
});

afterEach(async () => {
  vi.unstubAllEnvs();
  await rm(directory, { recursive: true, force: true });
});

function profileForm(entries: Record<string, string>) {
  const data = new FormData();
  for (const [key, value] of Object.entries(entries)) data.set(key, value);
  return data;
}

async function save(entries: Record<string, string>) {
  const { saveProfileAction } = await import("@/app/actions");
  await saveProfileAction(profileForm(entries));
}

it("保存昵称写回会话 cookie 和 mail-store，通信簿与新草稿署名跟着变", async () => {
  const user = await registerMailUser({
    name: "旧名",
    cityId: "shenzhen",
    postOfficeId: "shenzhen-central",
  });
  const friend = await registerMailUser({ name: "对方" });
  const invitation = await createInvitationWithLetter(user, {
    recipientHintName: "对方",
    content: "见字如面",
    expiresInDays: 7,
  });
  expect((await claimInvitation(invitation.token, friend, "", "accept")).ok).toBe(true);
  await setCurrentUser(user);

  await expect(
    save({
      name: "  青禾  ",
      cityId: "chengdu",
      postOfficeId: "chengdu-central",
    }),
  ).rejects.toThrow(/\/app$/);

  const sessionUser = decodeSession(jar.get("zqc_user")!) as {
    id: string;
    name: string;
    publicId: string;
    cityId: string;
    postOfficeId: string;
  };
  expect(sessionUser).toMatchObject({
    id: user.id,
    name: "青禾",
    publicId: user.publicId,
    cityId: "chengdu",
    postOfficeId: "chengdu-central",
  });
  expect(await getCurrentUser()).toMatchObject({ id: user.id, name: "青禾", publicId: user.publicId });

  const stored = (await loadMailStore()).users[user.id];
  expect(stored).toMatchObject({
    id: user.id,
    name: "青禾",
    publicId: user.publicId,
    cityId: "chengdu",
    postOfficeId: "chengdu-central",
  });
  expect(Object.keys((await loadMailStore()).users)).toHaveLength(2);
  expect((await listRelationshipsForUser(friend.id))[0].contact).toMatchObject({
    id: user.id,
    name: "青禾",
    publicId: user.publicId,
  });

  const draft = await createMailDraft(stored);
  expect(draft.document).toMatchObject({ from: "青禾", signoff: "青禾" });

  jar.clear();
  await setCurrentUser({ name: "青禾" });
  expect(await getCurrentUser()).toMatchObject({
    id: user.id,
    name: "青禾",
    publicId: user.publicId,
  });

  jar.clear();
  await setCurrentUser({ name: "旧名" });
  const resumedOldName = await getCurrentUser();
  expect(resumedOldName?.name).toBe("旧名");
  expect(resumedOldName?.id).not.toBe(user.id);
  expect((await loadMailStore()).users[user.id].publicId).toBe(user.publicId);
});

it("空昵称、超长昵称，以及不属于该城市的邮局都不会改会话或资料", async () => {
  const user = await registerMailUser({
    name: "旧名",
    cityId: "shenzhen",
    postOfficeId: "shenzhen-central",
  });
  await setCurrentUser(user);
  const before = jar.get("zqc_user");

  for (const [name, message] of [
    ["", "昵称不能为空。"],
    ["   ", "昵称不能为空。"],
    ["草".repeat(25), "昵称不能超过 24 个字。"],
  ] as const) {
    await expect(
      save({ name, cityId: "chengdu", postOfficeId: "chengdu-central" }),
    ).rejects.toThrow(/\/app\/settings\?error=/);
    expect(decodeURIComponent(redirected.path)).toContain(message);
    expect(jar.get("zqc_user")).toBe(before);
  }

  await expect(
    save({ name: "青禾", cityId: "shenzhen", postOfficeId: "chengdu-central" }),
  ).rejects.toThrow(/\/app\/settings\?error=/);
  expect(decodeURIComponent(redirected.path)).toContain("请选择该城市下的邮政局");
  expect(jar.get("zqc_user")).toBe(before);
  expect((await loadMailStore()).users[user.id]).toMatchObject({
    name: "旧名",
    publicId: user.publicId,
    cityId: "shenzhen",
    postOfficeId: "shenzhen-central",
  });
});
