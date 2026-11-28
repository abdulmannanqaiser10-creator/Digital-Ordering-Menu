import type { Metadata } from "next";
import { AdminRewards } from "@/components/AdminRewards";

export const metadata: Metadata = {
  title: "Rewards",
};

export default function AdminRewardsPage() {
  return (
    <div className="p-4 sm:p-6">
      <AdminRewards />
    </div>
  );
}
