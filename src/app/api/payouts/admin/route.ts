// For whoever transfers the money. Returns full account numbers, so it has its own
// key and stays closed until PAYOUT_ADMIN_KEY is set.
// GET /api/payouts/admin?userId=X with header x-payout-key
import crypto from "crypto";
import { NextRequest, NextResponse } from "next/server";
import { decrypt, payoutAccounts } from "../../../../../lib/payout";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  const expected = process.env.PAYOUT_ADMIN_KEY;
  const got = req.headers.get("x-payout-key") || "";
  const same = !!expected && got.length === expected.length && crypto.timingSafeEqual(Buffer.from(got), Buffer.from(expected));
  if (!same) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const userId = req.nextUrl.searchParams.get("userId");
  if (!userId) return NextResponse.json({ error: "userId is required" }, { status: 400 });
  const saved = await (await payoutAccounts()).findOne({ userId });
  if (!saved) return NextResponse.json({ error: "No payout details" }, { status: 404 });
  return NextResponse.json({
    country: saved.country, holderName: saved.holderName,
    // older records kept the two Indian fields on their own
    ...(saved.details ? JSON.parse(decrypt(saved.details)) : { ifsc: saved.ifsc, accountNumber: decrypt(saved.accountNumber) }),
  });
}
