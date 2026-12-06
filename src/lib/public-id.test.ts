import { describe, expect, it, vi } from "vitest";
import {
  allocatePublicId,
  CUSTOM_PUBLIC_ID_MAX_LENGTH,
  CUSTOM_PUBLIC_ID_MIN_LENGTH,
  generatePublicId,
  PUBLIC_ID_ALPHABET,
  validateCustomPublicId,
} from "./public-id";

describe("public IDs", () => {
  it("generates seven characters without ambiguous letters or digits", () => {
    for (let i = 0; i < 100; i++) {
      expect(generatePublicId()).toMatch(/^[23456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz]{7}$/);
    }
  });

  it("retries a collision before returning an available ID", async () => {
    const exists = vi.fn().mockResolvedValueOnce(true).mockResolvedValueOnce(false);
    const id = await allocatePublicId(exists);
    expect(exists).toHaveBeenCalledTimes(2);
    expect(exists).toHaveBeenLastCalledWith(id);
  });

  it("throws after the maximum number of attempts", async () => {
    const exists = vi.fn(() => true);
    await expect(allocatePublicId(exists, 3)).rejects.toThrow("maximum attempts");
    expect(exists).toHaveBeenCalledTimes(3);
  });

  it("accepts generated ids and nearby custom codes without changing them", () => {
    for (let i = 0; i < 40; i++) {
      const generated = generatePublicId();
      expect(validateCustomPublicId(generated)).toEqual({ ok: true, publicId: generated });
    }
    for (const id of ["near", "xiaocao", "0O1Ilx", "AbC9", "a".repeat(CUSTOM_PUBLIC_ID_MAX_LENGTH)]) {
      expect(validateCustomPublicId(id)).toEqual({ ok: true, publicId: id });
    }
    expect(PUBLIC_ID_ALPHABET.split("").every((char) => validateCustomPublicId(`${char}abc`).ok)).toBe(true);
  });

  it("rejects empty, whitespace, short, long, and unsafe public ids in Chinese", () => {
    expect(validateCustomPublicId("")).toEqual({ ok: false, error: "公开邮寄号不能为空。" });
    expect(validateCustomPublicId("   ")).toEqual({ ok: false, error: "公开邮寄号不能为空。" });
    expect(validateCustomPublicId("\n")).toEqual({ ok: false, error: "公开邮寄号不能为空。" });
    expect(validateCustomPublicId("ab cd")).toEqual({ ok: false, error: "公开邮寄号不能包含空格。" });
    expect(validateCustomPublicId(" abcd")).toEqual({ ok: false, error: "公开邮寄号不能包含空格。" });
    expect(validateCustomPublicId("abcd ")).toEqual({ ok: false, error: "公开邮寄号不能包含空格。" });
    expect(validateCustomPublicId("a".repeat(CUSTOM_PUBLIC_ID_MIN_LENGTH - 1))).toEqual({
      ok: false,
      error: "公开邮寄号至少 4 个字符。",
    });
    expect(validateCustomPublicId("a".repeat(CUSTOM_PUBLIC_ID_MAX_LENGTH + 1))).toEqual({
      ok: false,
      error: "公开邮寄号不能超过 16 个字符。",
    });
    for (const raw of ["邮寄号abc", "abc-def", "abc_def", "abc.def", "abc/def", "abc@def", "ab\u200bcd"]) {
      expect(validateCustomPublicId(raw)).toEqual({ ok: false, error: "公开邮寄号只能使用字母和数字。" });
    }
  });
});
