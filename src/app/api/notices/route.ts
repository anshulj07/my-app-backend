// Account notices for the signed-in user (warning, suspension, appeal result) and their appeals.
import { NextRequest, NextResponse } from "next/server";
import { verifyToken } from "@clerk/nextjs/server";
import { ObjectId } from "mongodb";
import clientPromise from "../../../../lib/mongodb";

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

const notices = async () => (await clientPromise).db(process.env.MONGODB_DB || "assis_auth").collection("account_notices");
const unauthorized = () => NextResponse.json({ error: "Unauthorized" }, { status: 401 });

// GET          -> all my notices, and marks them read
// GET ?count=1 -> only how many are unread
export async function GET(req: NextRequest) {
  const userId = await userIdFrom(req);
  if (!userId) return unauthorized();
  const coll = await notices();
  const unread = await coll.countDocuments({ userId, readAt: { $exists: false } });
  if (req.nextUrl.searchParams.get("count")) return NextResponse.json({ unread });

  const docs = await coll.find({ userId }).sort({ createdAt: -1 }).limit(100).toArray();
  await coll.updateMany({ userId, readAt: { $exists: false } }, { $set: { readAt: new Date() } });
  // Only these fields leave the server: who reported is never shown.
  return NextResponse.json({
    notices: docs.map((n) => ({
      id: n._id.toString(), type: n.type, message: n.message, eventTitle: n.eventTitle || "",
      ticketId: n.ticketId || "", createdAt: n.createdAt, isNew: !n.readAt,
      appeal: n.appeal ? { text: n.appeal.text, decision: n.appeal.decision || "" } : null,
    })),
  });
}

// One appeal for each warning or suspension.
export async function POST(req: NextRequest) {
  const userId = await userIdFrom(req);
  if (!userId) return unauthorized();
  const body = await req.json().catch(() => null);
  const id = String(body?.id ?? "");
  const text = String(body?.text ?? "").trim().slice(0, 1000);
  if (!ObjectId.isValid(id) || text.length < 10) {
    return NextResponse.json({ error: "Explain your appeal in at least 10 characters" }, { status: 400 });
  }
  const res = await (await notices()).updateOne(
    { _id: new ObjectId(id), userId, type: { $in: ["warning", "suspended"] }, appeal: { $exists: false } },
    { $set: { appeal: { text, at: new Date() } } },
  );
  if (!res.modifiedCount) return NextResponse.json({ error: "This notice cannot be appealed" }, { status: 409 });
  return NextResponse.json({ ok: true }, { status: 201 });
}
