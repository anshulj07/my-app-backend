// Shared key check for the team's admin APIs. Closed when the key is not set.
import { timingSafeEqual } from "crypto";

export function isSupportAdmin(req: Request) {
  const expected = Buffer.from(process.env.SUPPORT_ADMIN_KEY || "");
  const given = Buffer.from(req.headers.get("x-support-key") || "");
  return expected.length > 0 && expected.length === given.length && timingSafeEqual(expected, given);
}
