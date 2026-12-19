import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { ADMIN_COOKIE, isAdminSession } from "@/lib/security";
import { TierPreview } from "./TierPreview";

export const metadata = { title: "Tier graphics · Bruin Dive", robots: { index: false } };

export default async function TiersPage() {
  if (!isAdminSession((await cookies()).get(ADMIN_COOKIE)?.value)) redirect("/admin");
  return <TierPreview />;
}
