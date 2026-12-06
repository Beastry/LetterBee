import { expect, it } from "vitest";
import { copyCurrentPublicId } from "./public-id-card";

it("复制按钮写入当前公开邮寄号，失败时给出中文提示", async () => {
  const writes: string[] = [];
  expect(await copyCurrentPublicId("OldId01", async (value) => {
    writes.push(value);
  })).toBe("已复制，捎给熟人吧。");
  expect(await copyCurrentPublicId("NewCode7", async (value) => {
    writes.push(value);
  })).toBe("已复制，捎给熟人吧。");
  expect(writes).toEqual(["OldId01", "NewCode7"]);
  expect(await copyCurrentPublicId("NewCode7", async () => {
    throw new Error("clipboard denied");
  })).toBe("未能复制，请长按或选中邮寄号复制。");
});
