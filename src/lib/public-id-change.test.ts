import { mkdtemp, rm } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { copyCurrentPublicId } from "@/app/app/settings/public-id-card";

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
  redirect: (target: string) => {
    redirected.path = target;
    throw new Error(target);
  },
}));

import { decodeSession, encodeSession } from "./session-codec";
import { ensurePublicId, getCurrentUser, setCurrentUser } from "./session";
import {
  claimInvitation,
  createInvitationWithLetter,
  findUserByPublicId,
  listRelationshipsForUser,
  loadMailStore,
  PublicIdChangeError,
  registerMailUser,
  sendLetterToConnected,
  updateUserPublicId,
  type MailUser,
} from "./mail-store";

let directory: string;

beforeEach(async () => {
  directory = await mkdtemp(path.join(os.tmpdir(), "letterbee-public-id-"));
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

async function savePublicId(publicId: string) {
  const { savePublicIdAction } = await import("@/app/actions");
  const data = new FormData();
  data.set("publicId", publicId);
  await savePublicIdAction(data);
}

async function connect(sender: MailUser, recipient: MailUser) {
  const invitation = await createInvitationWithLetter(sender, {
    recipientHintName: recipient.name,
    content: "见字如面",
    expiresInDays: 7,
  });
  expect((await claimInvitation(invitation.token, recipient, "", "accept")).ok).toBe(true);
}

function sessionPublicId() {
  return (decodeSession(jar.get("zqc_user")!) as { publicId: string }).publicId;
}

it("保存合法短码后，会话、通信簿和寄信都改用新号，旧号不再定位", async () => {
  const user = await registerMailUser({
    name: "青禾",
    cityId: "chengdu",
    postOfficeId: "chengdu-central",
  });
  const friend = await registerMailUser({
    name: "远山",
    cityId: "shenzhen",
    postOfficeId: "shenzhen-central",
  });
  const assignedId = user.publicId;
  await connect(user, friend);
  const earlier = await sendLetterToConnected(friend, {
    recipientPublicId: assignedId,
    content: "改号前的信",
  });
  const before = await loadMailStore();
  await setCurrentUser(user);

  await expect(savePublicId("NewCode7")).rejects.toThrow("/app/settings?publicIdSaved=1");

  expect(sessionPublicId()).toBe("NewCode7");
  expect(await getCurrentUser()).toMatchObject({
    id: user.id,
    name: "青禾",
    publicId: "NewCode7",
    cityId: "chengdu",
    postOfficeId: "chengdu-central",
  });
  const stored = (await loadMailStore()).users[user.id];
  expect(stored).toMatchObject({
    id: user.id,
    name: "青禾",
    publicId: "NewCode7",
    cityId: "chengdu",
    postOfficeId: "chengdu-central",
    createdAt: before.users[user.id].createdAt,
  });
  expect((await loadMailStore()).letters).toEqual(before.letters);
  expect((await loadMailStore()).relationships).toEqual(before.relationships);
  expect((await loadMailStore()).letters.find((letter) => letter.id === earlier)).toMatchObject({
    content: "改号前的信",
    recipientId: user.id,
  });
  expect((await listRelationshipsForUser(friend.id))[0].contact).toMatchObject({
    id: user.id,
    name: "青禾",
    publicId: "NewCode7",
  });

  const writes: string[] = [];
  expect(await copyCurrentPublicId(sessionPublicId(), async (value) => {
    writes.push(value);
  })).toBe("已复制，捎给熟人吧。");
  expect(writes).toEqual(["NewCode7"]);

  expect(await findUserByPublicId(assignedId)).toBeUndefined();
  await expect(
    sendLetterToConnected(friend, { recipientPublicId: assignedId, content: "旧号" }),
  ).rejects.toThrow("没有找到这位收信人");
  const delivered = await sendLetterToConnected(friend, {
    recipientPublicId: "NewCode7",
    content: "新号见字",
  });
  expect((await loadMailStore()).letters.find((letter) => letter.id === delivered)).toMatchObject({
    recipientId: user.id,
    content: "新号见字",
  });

  await expect(savePublicId("newcode7")).rejects.toThrow("/app/settings?publicIdSaved=1");
  expect(sessionPublicId()).toBe("newcode7");
  expect(await findUserByPublicId("NewCode7")).toBeUndefined();
  expect((await findUserByPublicId("newcode7"))?.id).toBe(user.id);
  await expect(
    sendLetterToConnected(friend, { recipientPublicId: "NewCode7", content: "中间号" }),
  ).rejects.toThrow("没有找到这位收信人");
  expect((await loadMailStore()).relationships).toEqual(before.relationships);
  expect((await loadMailStore()).users[friend.id].publicId).toBe(friend.publicId);
});

it("占用别人的短码时拒绝，自己的号和会话都不变", async () => {
  const user = await registerMailUser({ name: "青禾", cityId: "chengdu", postOfficeId: "chengdu-central" });
  const friend = await registerMailUser({ name: "远山" });
  await updateUserPublicId(friend.id, "TakenId1");
  await setCurrentUser(user);
  const beforeCookie = jar.get("zqc_user");

  await expect(savePublicId("TakenId1")).rejects.toThrow(/\/app\/settings\?publicIdError=/);
  expect(decodeURIComponent(redirected.path)).toContain("这个公开邮寄号已经被使用了，请换一个。");
  expect(jar.get("zqc_user")).toBe(beforeCookie);
  expect((await loadMailStore()).users[user.id].publicId).toBe(user.publicId);
  expect((await loadMailStore()).users[friend.id].publicId).toBe("TakenId1");
  expect((await findUserByPublicId("TakenId1"))?.id).toBe(friend.id);

  await expect(savePublicId("takenid1")).rejects.toThrow("/app/settings?publicIdSaved=1");
  expect((await loadMailStore()).users[user.id].publicId).toBe("takenid1");
  expect((await loadMailStore()).users[friend.id].publicId).toBe("TakenId1");
});

it("空、空白、过短、过长和不安全字符都拒绝，并且不改号", async () => {
  const user = await registerMailUser({ name: "青禾", cityId: "chengdu", postOfficeId: "chengdu-central" });
  await setCurrentUser(user);
  const beforeCookie = jar.get("zqc_user");
  const cases = [
    ["", "公开邮寄号不能为空。"],
    ["   ", "公开邮寄号不能为空。"],
    ["abc", "公开邮寄号至少 4 个字符。"],
    ["a".repeat(17), "公开邮寄号不能超过 16 个字符。"],
    ["ab cd", "公开邮寄号不能包含空格。"],
    [" New7", "公开邮寄号不能包含空格。"],
    ["邮寄abcd", "公开邮寄号只能使用字母和数字。"],
    ["abc-defg", "公开邮寄号只能使用字母和数字。"],
  ] as const;

  for (const [raw, message] of cases) {
    await expect(savePublicId(raw)).rejects.toThrow(/\/app\/settings\?publicIdError=/);
    expect(decodeURIComponent(redirected.path)).toContain(message);
    if (raw.length <= 64) expect(decodeURIComponent(redirected.path)).toContain(`publicIdAttempt=${raw}`);
    expect(jar.get("zqc_user")).toBe(beforeCookie);
    expect((await loadMailStore()).users[user.id]).toMatchObject({
      name: "青禾",
      publicId: user.publicId,
      cityId: "chengdu",
      postOfficeId: "chengdu-central",
    });
  }

  const huge = "b".repeat(65);
  await expect(savePublicId(huge)).rejects.toThrow(/\/app\/settings\?publicIdError=/);
  expect(decodeURIComponent(redirected.path)).toContain("公开邮寄号不能超过 16 个字符。");
  expect(redirected.path.includes(huge)).toBe(false);
  expect((await loadMailStore()).users[user.id].publicId).toBe(user.publicId);
});

it("原样保存自己现在的号仍然成功", async () => {
  const user = await registerMailUser({ name: "青禾", cityId: "chengdu", postOfficeId: "chengdu-central" });
  await setCurrentUser(user);
  await expect(savePublicId(user.publicId)).rejects.toThrow("/app/settings?publicIdSaved=1");
  expect(sessionPublicId()).toBe(user.publicId);
  expect((await loadMailStore()).users[user.id]).toMatchObject({
    name: "青禾",
    publicId: user.publicId,
    cityId: "chengdu",
    postOfficeId: "chengdu-central",
  });
});

it("未登录不能改公开邮寄号", async () => {
  await expect(savePublicId("NewCode7")).rejects.toThrow("/login?next=/app/settings");
});

it("存储层拒绝非法和冲突的短码，同时抢同一个号只有一人成功", async () => {
  const user = await registerMailUser({ name: "青禾" });
  await expect(updateUserPublicId(user.id, "no spaces")).rejects.toThrow("公开邮寄号不能包含空格。");
  await expect(updateUserPublicId("missing-user", "Abcd1234")).rejects.toThrow(
    "找不到你的寄信档案，请重新登录后再改邮寄号。",
  );
  expect((await loadMailStore()).users[user.id].publicId).toBe(user.publicId);

  const other = await registerMailUser({ name: "远山" });
  const results = await Promise.allSettled([
    updateUserPublicId(user.id, "SameCode1"),
    updateUserPublicId(other.id, "SameCode1"),
  ]);
  expect(results.filter((result) => result.status === "fulfilled")).toHaveLength(1);
  const rejected = results.find((result) => result.status === "rejected");
  expect(rejected?.status).toBe("rejected");
  if (rejected?.status === "rejected") {
    expect(rejected.reason).toBeInstanceOf(PublicIdChangeError);
    expect(rejected.reason.message).toBe("这个公开邮寄号已经被使用了，请换一个。");
  }
  const holders = Object.values((await loadMailStore()).users).filter(
    (item) => item.publicId === "SameCode1",
  );
  expect(holders).toHaveLength(1);
  const loser = holders[0].id === user.id ? other : user;
  expect((await loadMailStore()).users[loser.id].publicId).not.toBe("SameCode1");
});

it("会话里还是旧号时，下次进入会改写成存储中的最新号", async () => {
  const user = await registerMailUser({
    name: "青禾",
    cityId: "chengdu",
    postOfficeId: "chengdu-central",
  });
  const assignedId = user.publicId;
  await updateUserPublicId(user.id, "Latest01");
  jar.set(
    "zqc_user",
    encodeSession({
      id: user.id,
      name: user.name,
      publicId: assignedId,
      cityId: "chengdu",
      postOfficeId: "chengdu-central",
    }),
  );

  const synced = await ensurePublicId({
    id: user.id,
    name: user.name,
    publicId: assignedId,
    cityId: "chengdu",
    postOfficeId: "chengdu-central",
  });

  expect(synced.publicId).toBe("Latest01");
  expect(sessionPublicId()).toBe("Latest01");
  expect(await getCurrentUser()).toMatchObject({
    id: user.id,
    publicId: "Latest01",
    cityId: "chengdu",
    postOfficeId: "chengdu-central",
  });
  expect((await loadMailStore()).users[user.id].publicId).toBe("Latest01");
  expect(await findUserByPublicId(assignedId)).toBeUndefined();
});
