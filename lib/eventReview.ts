// New and edited events wait for approval from the admin dashboard.
const UNREVIEWED = ["waiting", "pending", "rejected"];

/** Events that are not approved cannot be joined, booked or paid for. */
export function notApproved(event: any) {
  return UNREVIEWED.includes(String(event?.status || "").toLowerCase());
}
