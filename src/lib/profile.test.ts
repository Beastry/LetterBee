import { describe, expect, it } from "vitest";
import { validateDisplayName, validateProfileSelection } from "./profile";

const cities = [
  {
    id: "shenzhen",
    name: "深圳",
    postOffices: [{ id: "shenzhen-central", name: "深圳中央邮政局" }],
  },
];

describe("validateDisplayName", () => {
  it("trims a name and keeps internal spaces", () => {
    expect(validateDisplayName("  新 草  ")).toEqual({ ok: true, name: "新 草" });
  });

  it("accepts a name of exactly 24 characters after trim", () => {
    const name = ` ${"草".repeat(24)} `;
    expect(validateDisplayName(name)).toEqual({ ok: true, name: "草".repeat(24) });
  });

  it("rejects an empty or whitespace-only name", () => {
    for (const raw of ["", "   ", "\n\t"]) {
      const result = validateDisplayName(raw);
      expect(result.ok).toBe(false);
      if (!result.ok) expect(result.error).toBe("昵称不能为空。");
    }
  });

  it("rejects a name longer than 24 characters", () => {
    const result = validateDisplayName("草".repeat(25));
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error).toBe("昵称不能超过 24 个字。");
  });
});

describe("validateProfileSelection", () => {
  it("accepts a post office that belongs to the selected city", () => {
    const result = validateProfileSelection({
      cityId: "shenzhen",
      postOfficeId: "shenzhen-central",
      cities,
    });

    expect(result.ok).toBe(true);
  });

  it("rejects a post office outside the selected city", () => {
    const result = validateProfileSelection({
      cityId: "shenzhen",
      postOfficeId: "chengdu-central",
      cities,
    });

    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.error).toBe("请选择该城市下的邮政局");
    }
  });
});
