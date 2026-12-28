// The signed-in user's own support thread. The user ID comes from the verified
// Clerk token, never from the request, so nobody can read someone else's chat.
import { NextRequest, NextResponse } from "next/server";
import { verifyToken } from "@clerk/nextjs/server";
import { cleanText, supportMessages } from "../../../../lib/support";
import { FALLBACK, supportEventDetails, supportReply } from "../../../../lib/supportReply";
import { uploadAttachment, type Attachment } from "../../../../lib/supportUpload";

export const dynamic = "force-dynamic";

async function userIdFrom(req: NextRequest) {
  const token = req.headers.get("authorization")?.replace(/^Bearer /, "");
  if (!token) return null;
  try {
    const claims = await verifyToken(token, { secretKey: process.env.CLERK_SECRET_KEY });
    return claims.sub;
  } catch (e: any) {
    console.warn("[support] token rejected:", e?.reason || e?.message);
    return null;
  }
}

const unauthorized = () => NextResponse.json({ error: "Unauthorized" }, { status: 401 });

export async function GET(req: NextRequest) {
  const userId = await userIdFrom(req);
  if (!userId) return unauthorized();
  const coll = await supportMessages();

  // replies the user has not opened yet, for the badge on the help icon
  if (req.nextUrl.searchParams.get("count")) {
    return NextResponse.json({ unread: await coll.countDocuments({ userId, unread: true }) });
  }

  if (req.nextUrl.searchParams.get("list")) {
    const threads = await coll
      .aggregate([
        { $match: { userId } },
        { $sort: { createdAt: -1 } },
        // eventTitle: $max picks the title over missing values
        { $group: { _id: "$eventId", title: { $max: "$eventTitle" }, text: { $first: "$text" }, createdAt: { $first: "$createdAt" } } },
        { $sort: { createdAt: -1 } },
      ])
      .toArray();
    return NextResponse.json({
      threads: threads.map((t) => ({ eventId: t._id || "", title: t.title || "", text: t.text, createdAt: t.createdAt })),
    });
  }

  const eventId = req.nextUrl.searchParams.get("eventId") || null; // null matches "no event"
  await coll.updateMany({ userId, eventId, unread: true }, { $unset: { unread: "" } }); // opening a chat reads it
  const latest = await coll.find({ userId, eventId }).sort({ createdAt: -1 }).limit(200).toArray();
  return NextResponse.json({
    messages: latest.reverse().map((m) => ({ id: m._id.toString(), from: m.from, auto: m.auto === true, text: m.text, createdAt: m.createdAt, attachment: m.attachment })),
  });
}

export async function POST(req: NextRequest) {
  const userId = await userIdFrom(req);
  if (!userId) return unauthorized();
  const body = await req.json().catch(() => null);
  let text = cleanText(body?.text);
  const eventId = cleanText(body?.eventId);
  const context = cleanText(body?.context);
  const eventTitle = cleanText(body?.title).slice(0, 120);
  const thread = { userId, eventId: eventId || null };
  if (!text && !body?.file) return NextResponse.json({ error: "text or file is required" }, { status: 400 });
  const coll = await supportMessages();

  let attachment: Attachment | undefined;
  if (body?.file) {
    const dayAgo = new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString();
    if ((await coll.countDocuments({ userId, "attachment.url": { $exists: true }, createdAt: { $gt: dayAgo } })) >= 20) {
      return NextResponse.json({ error: "You have reached today's limit for attachments." }, { status: 429 });
    }
    const uploaded = await uploadAttachment(body.file);
    if (typeof uploaded === "string") return NextResponse.json({ error: uploaded }, { status: 400 });
    attachment = uploaded;
    text ||= "📎 Attachment";
  }
  await coll.insertOne({ userId, from: "user", text, ...(attachment && { attachment }), ...(eventId && { eventId }), ...(eventTitle && { eventTitle }), ...(context && { context }), createdAt: new Date().toISOString() });

  // The assistant stays quiet once a person from the team has replied (for a day),
  // and is capped per user so it cannot be used to run up the OpenAI bill.
  const since = new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString();
  const human = await coll.findOne({ ...thread, from: "support", auto: { $ne: true }, createdAt: { $gt: since } });
  const aiCount = await coll.countDocuments({ userId, auto: true, createdAt: { $gt: since } });
  // past the daily cap the user still gets an answer, just not one that costs anything
  if (!human && aiCount >= 20) {
    await coll.insertOne({ userId, from: "support", auto: true, text: FALLBACK, ...(eventId && { eventId }), createdAt: new Date().toISOString() });
  } else if (!human) {
    const history = await coll.find(thread).sort({ createdAt: -1 }).limit(10).toArray();
    const reply = await supportReply(history.reverse().map((m) => ({
      from: String(m.from),
      // the assistant gets neither the file nor its name
      text: m.attachment ? `${m.text} [The user attached a file. You cannot see it; the team will.]` : String(m.text),
    })), eventTitle, eventId ? await supportEventDetails(eventId, userId) : "");
    await coll.insertOne({ userId, from: "support", auto: true, unread: true, text: reply, ...(eventId && { eventId }), createdAt: new Date().toISOString() });
  }
  return NextResponse.json({ ok: true }, { status: 201 });
}
