import { afterEach, expect, it, vi } from "vitest";

const headerState = vi.hoisted(() => ({
  current: new Headers(),
}));

vi.mock("next/navigation", () => ({
  redirect: (path: string) => {
    throw new Error(path);
  },
}));
vi.mock("next/headers", () => ({
  headers: async () => headerState.current,
}));

afterEach(() => {
  vi.unstubAllEnvs();
  vi.resetModules();
  headerState.current = new Headers();
});

it("server action 303显式带生产prefix，已带prefix的目标不会重复", async () => {
  vi.stubEnv("NEXT_PUBLIC_BASE_PATH", "/letterbee");
  const { appRedirect } = await import("./app-redirect");
  await expect(appRedirect("/app/write")).rejects.toThrow("/letterbee/app/write");
  await expect(appRedirect("/letterbee/app/write")).rejects.toThrow(
    /^\/letterbee\/app\/write$/,
  );
  await expect(appRedirect("//outside.example")).rejects.toThrow(
    "safe application-relative",
  );
});

it("server action本地根路径开关仍可用", async () => {
  vi.stubEnv("NEXT_PUBLIC_BASE_PATH", "");
  const { appRedirect } = await import("./app-redirect");
  await expect(appRedirect("/app/write")).rejects.toThrow(/^\/app\/write$/);
});

it("带 next-action 的请求交给 Next 的地址不含 prefix", async () => {
  vi.stubEnv("NEXT_PUBLIC_BASE_PATH", "/letterbee");
  headerState.current = new Headers({ "next-action": "abc" });
  const { appRedirect } = await import("./app-redirect");
  await expect(appRedirect("/app/write")).rejects.toThrow(/^\/app\/write$/);
  await expect(appRedirect("/letterbee/app/write")).rejects.toThrow(/^\/app\/write$/);
  await expect(appRedirect("/letterbee/app/write?x=1")).rejects.toThrow(
    /^\/app\/write\?x=1$/,
  );
  await expect(appRedirect("/app?to=a")).rejects.toThrow(/^\/app\?to=a$/);
  await expect(appRedirect("/")).rejects.toThrow(/^\/$/);
  await expect(appRedirect("//outside.example")).rejects.toThrow(
    "safe application-relative",
  );
});
