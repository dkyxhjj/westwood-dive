import { AdminPanel } from "./AdminPanel";
import "./admin.css";

export const metadata = { title: "Admin · Bruin Dive", robots: { index: false } };

export default function AdminPage() {
  return (
    <div className="pool admin">
      <AdminPanel />
    </div>
  );
}
