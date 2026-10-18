import type { Metadata } from "next";
import { AdminOrders } from "@/components/AdminOrders";

export const metadata: Metadata = {
  title: "Recent Orders",
};

export default function AdminPage() {
  return (
    <div className="p-4 sm:p-6">
      <AdminOrders />
    </div>
  );
}
