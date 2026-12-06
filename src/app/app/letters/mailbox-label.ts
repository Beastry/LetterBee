import type { MailLetter } from "@/lib/mail-store";

/** Workbench wording for one letter. Distinct from relationship archive labels. */
export function mailboxLetterLabel(
  letter: Pick<MailLetter, "senderId" | "status">,
  userId: string,
) {
  if (letter.senderId === userId) {
    if (letter.status === "IN_TRANSIT") return "寄出 · 运输中";
    if (letter.status === "PENDING_INVITE") return "寄出 · 待认领";
    return "寄出";
  }
  if (letter.status === "IN_TRANSIT") return "信在路上";
  if (letter.status === "OPENED") return "收到 · 已拆阅";
  return "收到 · 待拆阅";
}

export function mailboxLetterWhen(letter: Pick<MailLetter, "status" | "deliveredAt" | "createdAt">) {
  if (letter.status === "IN_TRANSIT" && letter.deliveredAt) {
    return `预计 ${new Date(letter.deliveredAt).toLocaleString("zh-CN", {
      timeZone: "Asia/Shanghai",
    })} 到达（上海时区）`;
  }
  return `${new Date(letter.createdAt).toLocaleString("zh-CN", {
    timeZone: "Asia/Shanghai",
  })}（上海时区）`;
}
