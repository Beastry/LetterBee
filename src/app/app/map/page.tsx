import Link from "next/link";
import { redirect } from "next/navigation";
import { PostalMap } from "./postal-map";
import { listMailboxLettersIncludingArchived } from "@/lib/mail-store";
import { listMapPostOffices, mapTransitRoutes } from "@/lib/mail-map";
import { ensurePublicId, getCurrentUser } from "@/lib/session";

export default async function MapPage() {
  const rawUser = await getCurrentUser();
  if (!rawUser) redirect("/login?next=/app/map");

  const user = await ensurePublicId(rawUser);
  const now = new Date();
  const letters = await listMailboxLettersIncludingArchived(user.id, now);
  const offices = listMapPostOffices();
  const routes = mapTransitRoutes(letters, user.id, now);

  return (
    <main className="min-h-screen bg-[#f5efe3] px-6 py-12 text-[#2f241b]">
      <div className="mx-auto max-w-6xl">
        <Link href="/app" className="text-sm text-[#7d5d35]">
          ← 回到工作台
        </Link>
        <div className="mt-8">
          <p className="text-sm tracking-[0.3em] text-[#8a6a45]">邮路地图</p>
          <h1 className="mt-2 text-3xl font-semibold">邮局与运输中的信</h1>
          <p className="mt-3 max-w-2xl leading-7 text-[#6f5a43]">
            点位来自已经写好的城市邮局。这里只画出你寄出或寄给你、还在路上或已到达尚未拆阅的信，不含正文。从往来列表归档的信如果还在路上或尚未拆阅，仍会画在这里。
          </p>
        </div>
        <PostalMap offices={offices} routes={routes} />
      </div>
    </main>
  );
}
