import { randomInt } from "node:crypto";

/** Generator alphabet: letters and digits, without 0/O/o/1/I/l. */
export const PUBLIC_ID_ALPHABET =
  "23456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz";
export const GENERATED_PUBLIC_ID_LENGTH = 7;

/** Custom ids are a nearby superset: any ASCII letter or digit, still case-sensitive. */
export const CUSTOM_PUBLIC_ID_MIN_LENGTH = 4;
export const CUSTOM_PUBLIC_ID_MAX_LENGTH = 16;

export const PUBLIC_ID_EMPTY_ERROR = "公开邮寄号不能为空。";
export const PUBLIC_ID_WHITESPACE_ERROR = "公开邮寄号不能包含空格。";
export const PUBLIC_ID_CHARSET_ERROR = "公开邮寄号只能使用字母和数字。";
export const PUBLIC_ID_TOO_SHORT_ERROR = `公开邮寄号至少 ${CUSTOM_PUBLIC_ID_MIN_LENGTH} 个字符。`;
export const PUBLIC_ID_TOO_LONG_ERROR = `公开邮寄号不能超过 ${CUSTOM_PUBLIC_ID_MAX_LENGTH} 个字符。`;
export const PUBLIC_ID_TAKEN_ERROR = "这个公开邮寄号已经被使用了，请换一个。";
export const PUBLIC_ID_MISSING_USER_ERROR =
  "找不到你的寄信档案，请重新登录后再改邮寄号。";

const CUSTOM_PUBLIC_ID_PATTERN = /^[A-Za-z0-9]+$/u;

export type CustomPublicIdResult =
  | { ok: true; publicId: string }
  | { ok: false; error: string };

export function generatePublicId(): string {
  return Array.from({ length: GENERATED_PUBLIC_ID_LENGTH }, () =>
    PUBLIC_ID_ALPHABET[randomInt(PUBLIC_ID_ALPHABET.length)],
  ).join("");
}

export async function allocatePublicId(
  exists: (id: string) => Promise<boolean> | boolean,
  maxAttempts = 10,
): Promise<string> {
  for (let attempt = 0; attempt < maxAttempts; attempt++) {
    const id = generatePublicId();
    if (!(await exists(id))) return id;
  }
  throw new Error("Unable to allocate a public ID after maximum attempts");
}

/**
 * Accept a user-chosen public mailing id.
 * Does not trim: surrounding or internal whitespace is rejected.
 * Every id `generatePublicId` can emit is valid here.
 */
export function validateCustomPublicId(raw: string): CustomPublicIdResult {
  if (raw.trim() === "") {
    return { ok: false, error: PUBLIC_ID_EMPTY_ERROR };
  }
  if (/\s/u.test(raw)) {
    return { ok: false, error: PUBLIC_ID_WHITESPACE_ERROR };
  }
  if (!CUSTOM_PUBLIC_ID_PATTERN.test(raw)) {
    return { ok: false, error: PUBLIC_ID_CHARSET_ERROR };
  }
  if (raw.length < CUSTOM_PUBLIC_ID_MIN_LENGTH) {
    return { ok: false, error: PUBLIC_ID_TOO_SHORT_ERROR };
  }
  if (raw.length > CUSTOM_PUBLIC_ID_MAX_LENGTH) {
    return { ok: false, error: PUBLIC_ID_TOO_LONG_ERROR };
  }
  return { ok: true, publicId: raw };
}
