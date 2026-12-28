// The signed-in host's own payout details. The user ID comes from the verified
// Clerk token, never from the request.
import { NextRequest, NextResponse } from "next/server";
import { verifyToken } from "@clerk/nextjs/server";
import { encrypt, payoutAccounts, payoutsConfigured } from "../../../../lib/payout";
import { countryForms, readPayout } from "../../../../lib/payoutForms";

export const dynamic = "force-dynamic";

async function userIdFrom(req: NextRequest) {
  const token = req.headers.get("authorization")?.replace(/^Bearer /, "");
  if (!token) return null;
  try {
    return (await verifyToken(token, { secretKey: process.env.CLERK_SECRET_KEY })).sub;
  } catch {
    return null;
  }
}

const fail = (error: string, status: number) => NextResponse.json({ error }, { status });

export async function GET(req: NextRequest) {
  const userId = await userIdFrom(req);
  if (!userId) return fail("Unauthorized", 401);
  const saved = await (await payoutAccounts()).findOne({ userId });
  // the full account number is never sent back to the app
  return NextResponse.json({
    countries: countryForms(),
    account: saved ? { country: saved.country, holderName: saved.holderName, last4: saved.last4 } : null,
  });
}

export async function PUT(req: NextRequest) {
  const userId = await userIdFrom(req);
  if (!userId) return fail("Unauthorized", 401);
  if (!payoutsConfigured()) return fail("Payout details cannot be saved right now.", 503);

  const body = await req.json().catch(() => null);
  const holderName = String(body?.holderName ?? "").trim().slice(0, 80);
  if (holderName.length < 3) return fail("Enter the account holder's name.", 400);
  const read = readPayout(body?.country, body?.values);
  if (typeof read === "string") return fail(read, 400);

  await (await payoutAccounts()).updateOne(
    { userId },
    {
      // all the bank fields are encrypted together
      $set: { country: body.country, holderName, last4: read.account.slice(-4), details: encrypt(JSON.stringify(read.values)), updatedAt: new Date() },
      $unset: { accountNumber: "", ifsc: "" },
      $setOnInsert: { userId, createdAt: new Date() },
    },
    { upsert: true }
  );
  return NextResponse.json({ ok: true });
}
