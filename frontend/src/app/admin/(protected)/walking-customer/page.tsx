import type { Metadata } from "next";
import { WalkingCustomer } from "@/components/WalkingCustomer";

export const metadata: Metadata = {
  title: "Walk-in Customer",
};

export default function WalkingCustomerPage() {
  return (
    <div className="p-4 sm:p-6">
      <WalkingCustomer />
    </div>
  );
}
