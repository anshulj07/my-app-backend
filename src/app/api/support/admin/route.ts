// Support team inbox. Needs SUPPORT_ADMIN_KEY; closed when the key is not set.
import { NextRequest, NextResponse } from "next/server";
import { cleanText, supportMessages } from "../../../../../lib/support";
import clientPromise from "../../../../../lib/mongodb";
import { isSupportAdmin } from "../../../../../lib/supportAdmin";
import { userNames } from "../../../../../lib/eventGroup";

export const dynamic = "force-dynamic";

const unauthorized = () => NextResponse.json({ error: "Unauthorized" }, { status: 401 });

// GET            -> list of conversations
// GET ?userId=X  -> one conversation
export async function GET(req: NextRequest) {
  if (!isSupportAdmin(req)) return unauthorized();
  const coll = await supportMessages();
  const userId = req.nextUrl.searchParams.get("userId");

  if (userId) {
    const eventId = req.nextUrl.searchParams.get("eventId") || null;
    const messages = await coll.find({ userId, eventId }).sort({ createdAt: -1 }).limit(200).toArray();
    return NextResponse.json({
      messages: messages.reverse().map((m) => ({ id: m._id.toString(), from: m.from, eventId: m.eventId, context: m.context, text: m.text, createdAt: m.createdAt, attachment: m.attachment })),
    });
  }

  const threads = await coll
    .aggregate([
      { $match: { auto: { $ne: true } } }, // an auto reply does not count as answered
      { $sort: { createdAt: -1 } },
      { $group: { _id: { userId: "$userId", eventId: "$eventId" }, title: { $max: "$eventTitle" }, text: { $first: "$text" }, from: { $first: "$from" }, createdAt: { $first: "$createdAt" } } },
      { $sort: { createdAt: -1 } },
      { $limit: 100 },
    ])
    .toArray();
  const db = (await clientPromise).db(process.env.MONGODB_DB || "assis_auth");
  const names = await userNames(db, threads.map((t) => String(t._id.userId)));
  return NextResponse.json({
    threads: threads.map((t) => ({
      userId: t._id.userId,
      eventId: t._id.eventId || "",
      title: t.title || "",
      name: names.get(String(t._id.userId)) || t._id.userId,
      text: t.text,
      waiting: t.from === "user",
      createdAt: t.createdAt,
    })),
  });
}

export async function POST(req: NextRequest) {
  if (!isSupportAdmin(req)) return unauthorized();
  const body = await req.json().catch(() => null);
  const userId = typeof body?.userId === "string" ? body.userId : "";
  const text = cleanText(body?.text);
  const eventId = cleanText(body?.eventId);
  if (!userId || !text) return NextResponse.json({ error: "userId and text are required" }, { status: 400 });
  const coll = await supportMessages();
  await coll.insertOne({ userId, from: "support", unread: true, text, ...(eventId && { eventId }), createdAt: new Date().toISOString() });
  return NextResponse.json({ ok: true }, { status: 201 });
}
