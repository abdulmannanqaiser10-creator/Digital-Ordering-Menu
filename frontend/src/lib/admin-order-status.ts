export const ADMIN_ORDER_STATUSES = ["NEW", "COMPLETE", "REPORTED"] as const;

export type AdminOrderStatus = (typeof ADMIN_ORDER_STATUSES)[number];

export function adminOrderStatus(status: string, reportedAt: string | Date | null): AdminOrderStatus {
  if (reportedAt) return "REPORTED";
  return status === "COMPLETED" ? "COMPLETE" : "NEW";
}

export const ADMIN_ORDER_STATUS_LABELS: Record<AdminOrderStatus, string> = {
  NEW: "New",
  COMPLETE: "Complete",
  REPORTED: "Reported",
};

export const ADMIN_ORDER_STATUS_STYLES: Record<AdminOrderStatus, string> = {
  NEW: "border-blue-500/30 bg-blue-500/10 text-blue-300",
  COMPLETE: "border-emerald-500/30 bg-emerald-500/10 text-emerald-300",
  REPORTED: "border-amber-500/30 bg-amber-500/10 text-amber-300",
};
