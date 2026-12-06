import { expect, it } from "vitest";
import { safeContactsReturnPath, safeNextPath } from "./navigation";
it("登录只允许站内跳转", () => {
  expect(safeNextPath("/invite/token?test=1")).toBe("/invite/token?test=1");
  for (const value of ["/../other-site", "/app/%2e%2e/%2e%2e/", "/%2fexample.com", "https://example.com", "//example.com", "/\\example.com", "/\n/example.com", ""]) expect(safeNextPath(value)).toBe("/app/settings");
});
it("归档回跳只留在通信簿", () => {
  const contactId = "c0123456789abcdef0123456789abcdef";
  expect(safeContactsReturnPath("/app/contacts")).toBe("/app/contacts");
  expect(safeContactsReturnPath("/app/contacts/archived")).toBe("/app/contacts/archived");
  expect(safeContactsReturnPath("/app/contacts/blocked")).toBe("/app/contacts/blocked");
  expect(safeContactsReturnPath(`/app/contacts/${contactId}`)).toBe(`/app/contacts/${contactId}`);
  expect(safeContactsReturnPath("/app/contacts/blocked", "/app/contacts/blocked")).toBe("/app/contacts/blocked");
  for (const value of ["/app/settings", "https://example.com", "/app/contacts/../settings", "/app/contacts/archived?next=https://example.com", "/app/contacts/blocked?next=https://example.com", "/letterbee/app/contacts/blocked", ""]) {
    expect(safeContactsReturnPath(value)).toBe("/app/contacts");
  }
  expect(safeContactsReturnPath("https://example.com", "/app/contacts/blocked")).toBe("/app/contacts/blocked");
});
