// A user's complaints. The reporter comes from the verified Clerk token, never from the request.
import { NextRequest, NextResponse } from "next/server";
import { verifyToken } from "@clerk/nextjs/server";
import { ObjectId } from "mongodb";
import { UTApi } from "uploadthing/server";
import clientPromise from "../../../../lib/mongodb";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const CATEGORIES = ["host", "event", "user", "payment", "other"];
const MAX_FILE = 16 * 1024 * 1024;

async function userIdFrom(req: NextRequest) {
  const token = req.headers.get("authorization")?.replace(/^Bearer /, "");
  if (!token) return null;
  try {
    return (await verifyToken(token, { secretKey: process.env.CLERK_SECRET_KEY })).sub;
  } catch {
    return null;
  }
}

const reports = async () => (await clientPromise).db(process.env.MONGODB_DB || "assis_auth");
const fail = (error: string, status: number) => NextResponse.json({ error }, { status });

export async function GET(req: NextRequest) {
  const userId = await userIdFrom(req);
  if (!userId) return fail("Unauthorized", 401);
  const docs = await (await reports()).collection("reports").find({ userId }).sort({ createdAt: -1 }).limit(100).toArray();
  return NextResponse.json({
    reports: docs.map((r) => ({
      ticketId: r.ticketId, category: r.category, description: r.description, status: r.status,
      eventTitle: r.eventTitle || "", reply: r.reply || "", createdAt: r.createdAt, updatedAt: r.updatedAt,
    })),
  });
}

export async function POST(req: NextRequest) {
  const userId = await userIdFrom(req);
  if (!userId) return fail("Unauthorized", 401);
  const form = await req.formData().catch(() => null);
  if (!form) return fail("Invalid request", 400);
  const text = (key: string, max = 100) => String(form.get(key) ?? "").trim().slice(0, max);

  const category = text("category");
  const description = text("description", 2000);
  if (!CATEGORIES.includes(category)) return fail("Choose a category", 400);
  if (description.length < 10) return fail("Describe what happened in at least 10 characters", 400);

  const db = await reports();
  const since = new Date(Date.now() - 864e5);
  if ((await db.collection("reports").countDocuments({ userId, createdAt: { $gt: since } })) >= 10) {
    return fail("You have sent too many reports today. Please try again tomorrow.", 429);
  }

  // Attach the event and the user's booking for it, when the report is about an event.
  const eventId = text("eventId");
  const event = ObjectId.isValid(eventId) ? await db.collection("events").findOne({ _id: new ObjectId(eventId) }) : null;
  const booking = event ? await db.collection("bookings").findOne({ bookerId: userId, eventId }) : null;
  const targetUserId = text("targetUserId") || (category === "host" || category === "event" ? String(event?.creatorClerkId || "") : "");

  let attachmentUrl = "";
  const file = form.get("file");
  if (file && typeof file !== "string" && file.size) {
    if (!/^(image|video)\//.test(file.type)) return fail("Only photos and videos can be attached", 400);
    if (file.size > MAX_FILE) return fail("The attachment must be 16 MB or smaller", 400);
    const uploaded = await new UTApi().uploadFiles(file);
    if (!uploaded.data) return fail("Upload failed. Please try again.", 502);
    attachmentUrl = uploaded.data.ufsUrl;
  }

  const now = new Date();
  const ticketId = `TKT-${new ObjectId().toString().slice(-8).toUpperCase()}`;
  await db.collection("reports").insertOne({
    ticketId, userId, category, description, status: "submitted", createdAt: now, updatedAt: now,
    ...(event && { eventId, eventTitle: String(event.title || "Event") }),
    ...(booking && { bookingId: String(booking._id) }),
    ...(targetUserId && { targetUserId }),
    ...(attachmentUrl && { attachmentUrl }),
  });
  return NextResponse.json({ ticketId, status: "submitted" }, { status: 201 });
}
