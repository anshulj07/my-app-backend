import { NextResponse } from "next/server";
import clientPromise from "../../../../../lib/mongodb";
import { withoutOtps } from "../../../../../lib/otp";
import { ObjectId } from "mongodb";
import { z } from "zod";

const PatchSchema = z.object({
  title: z.string().min(1).max(120).optional(),
  emoji: z.string().optional(),
  address: z.string().optional(),
  date: z.string().optional(),
  time: z.string().optional(),
  lat: z.number().finite().optional(),
  lng: z.number().finite().optional(),
  description: z.string().optional(),
  bannerUri: z.string().optional(),
  recurringSchedule: z.array(z.any()).optional(),
  recurringDays: z.array(z.number()).optional(),
  bookingWindowDays: z.number().nullable().optional(),
  dailyCapacity: z.number().nullable().optional(),
  joinPolicy: z.string().optional(),
  status: z.string().optional(),
});

function requireApiKey(req: Request) {
  const expected = process.env.EVENT_API_KEY;
  if (!expected) return null;
  const got = req.headers.get("x-api-key");
  return got === expected
    ? null
    : NextResponse.json({ error: "Unauthorized" }, { status: 401 });
}

function toObjectId(id: string) {
  try {
    return new ObjectId(id);
  } catch {
    return null;
  }
}

// ✅ NOTE: context.params can be a Promise in newer Next versions
type Ctx = { params: Promise<{ id: string }> | { id: string } };
async function getId(ctx: Ctx) {
  const p: any = (ctx as any).params;
  const resolved = typeof p?.then === "function" ? await p : p;
  return resolved?.id as string | undefined;
}

export async function GET(req: Request, context: Ctx) {
  const auth = requireApiKey(req);
  if (auth) return auth;

  const id = await getId(context);
  if (!id) return NextResponse.json({ error: "Missing id" }, { status: 400 });

  const _id = toObjectId(id);
  if (!_id) return NextResponse.json({ error: "Invalid id" }, { status: 400 });

  const client = await clientPromise;
  const db = client.db("assis_auth");

  // ✅ Try finding in 'events'
  let doc = await db.collection("events").findOne({ _id });

  if (!doc) return NextResponse.json({ error: "Not found" }, { status: 404 });

  // ✅ Auto-enrich attendee/pending images from users collection if missing
  const attendees = Array.isArray(doc.attendees) ? doc.attendees : [];
  const pending = Array.isArray(doc.pendingRequests) ? doc.pendingRequests : [];

  const allClerkIds = Array.from(new Set([
    doc.creatorClerkId,
    ...attendees.map((a: any) => String(a.clerkId || a.clerkUserId || "")),
    ...pending.map((p: any) => String(p.clerkUserId || ""))
  ])).filter(Boolean);

  console.log(`[GET /api/events/${id}] Enrichment: fetching ${allClerkIds.length} users. Creator ID: ${doc.creatorClerkId}`);

  const usersData = await db.collection("users").find(
    { clerkUserId: { $in: allClerkIds } },
    { projection: { 
        clerkUserId: 1, 
        "profile.firstName": 1, 
        "profile.lastName": 1, 
        "profile.avatar": 1, 
        "profile.photos": 1, 
        "clerk.firstName": 1, 
        "clerk.lastName": 1,
        "clerk.imageUrl": 1,
        "profile.verificationStatus": 1
      } 
    }
  ).toArray();

  console.log(`[GET /api/events/${id}] Found ${usersData.length} user docs.`);

  const userMap = new Map(usersData.map(u => {
    const f = u.profile?.firstName || u.clerk?.firstName || "";
    const l = u.profile?.lastName || u.clerk?.lastName || "";
    const name = `${f} ${l}`.trim();
    
    const getStr = (val: any) => (typeof val === "string" ? val : val?.url || null);
    const photo0 = Array.isArray(u.profile?.photos) ? getStr(u.profile.photos[0]) : null;
    const avatar = getStr(u.profile?.avatar) || u.clerk?.imageUrl || photo0 || "";
    const isVerified = u.profile?.verificationStatus === "verified";

    return [
      u.clerkUserId,
      { name: name || "User", avatar, isVerified }
    ];
  }));

  const creatorInfo = userMap.get(String(doc.creatorClerkId || ""));
  if (creatorInfo) {
    console.log(`[GET /api/events/${id}] Creator enriched: ${creatorInfo.name}`);
  } else {
    console.warn(`[GET /api/events/${id}] NO USER DATA FOUND for creator: ${doc.creatorClerkId}`);
  }

  const enrichedAttendees = attendees.map((a: any) => {
    const u = userMap.get(String(a.clerkId || a.clerkUserId || ""));
    return {
      ...a,
      imageUrl: a.imageUrl || u?.avatar || "",
      isVerified: !!u?.isVerified
    };
  });

  const enrichedPending = pending.map((p: any) => {
    const u = userMap.get(String(p.clerkUserId || ""));
    return {
      ...p,
      imageUrl: p.imageUrl || u?.avatar || "",
      isVerified: !!u?.isVerified
    };
  });

  return NextResponse.json({
    ok: true,
    event: {
      ...doc,
      _id: doc._id.toString(),
      creatorName: (doc.creatorName && doc.creatorName !== "Local Host") 
        ? doc.creatorName 
        : (creatorInfo?.name || "Local Host"),
      creatorAvatar: creatorInfo?.avatar || doc.creatorAvatar || "",
      isVerified: !!creatorInfo?.isVerified,
      attendees: withoutOtps({ attendees: enrichedAttendees }).attendees,
      pendingRequests: enrichedPending
    }
  });
}

export async function PATCH(req: Request, context: Ctx) {
  const auth = requireApiKey(req);
  if (auth) return auth;

  const id = await getId(context);
  if (!id) return NextResponse.json({ error: "Missing id" }, { status: 400 });

  const _id = toObjectId(id);
  if (!_id) return NextResponse.json({ error: "Invalid id" }, { status: 400 });

  const body = await req.json();
  const parsed = PatchSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Invalid payload", details: parsed.error.flatten() },
      { status: 400 }
    );
  }

  const client = await clientPromise;
  const db = client.db("assis_auth");

  const res = await db.collection("events").findOneAndUpdate(
    { _id },
    { $set: { ...parsed.data, updatedAt: new Date() } },
    { returnDocument: "after" }
  );

  if (!res?.value) return NextResponse.json({ error: "Not found" }, { status: 404 });

  return NextResponse.json({ ok: true, event: { ...withoutOtps(res.value), _id: res.value._id.toString() } });
}

export async function DELETE(req: Request, context: Ctx) {
  const auth = requireApiKey(req);
  if (auth) return auth;

  const id = await getId(context);
  if (!id) return NextResponse.json({ error: "Missing id" }, { status: 400 });

  const _id = toObjectId(id);
  if (!_id) return NextResponse.json({ error: "Invalid id" }, { status: 400 });

  const client = await clientPromise;
  const db = client.db("assis_auth");

  const res = await db.collection("events").deleteOne({ _id });
  if (res.deletedCount === 0) return NextResponse.json({ error: "Not found" }, { status: 404 });

  return NextResponse.json({ ok: true });
}
