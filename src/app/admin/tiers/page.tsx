import { redirect } from "next/navigation";
import { hasAdminSession } from "@/lib/http";
import { TierPreview } from "./TierPreview";

export const metadata = { title: "Tier graphics · Bruin Dive", robots: { index: false } };

export default async function TiersPage() {
  if (!(await hasAdminSession())) redirect("/admin");
  return <TierPreview />;
}
