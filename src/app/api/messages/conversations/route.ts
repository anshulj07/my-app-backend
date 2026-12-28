// app/api/messages/conversations/route.ts
// GET /api/messages/conversations?clerkUserId=X

import { NextRequest, NextResponse } from "next/server";
import clientPromise from "../../../../../lib/mongodb";
import { groupName, hostIdOf, userNames } from "../../../../../lib/eventGroup";

export const dynamic = "force-dynamic";

function checkApiKey(req: NextRequest): NextResponse | null {
  const key      = req.headers.get("x-api-key");
  const expected = process.env.EVENT_API_KEY;
  if (expected && key !== expected) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  return null;
}

const DB   = process.env.MONGODB_DB || "assis_auth";
const COLL = "messages";

export async function GET(req: NextRequest) {
  const authErr = checkApiKey(req);
  if (authErr) return authErr;

  const { searchParams } = new URL(req.url);
  const clerkUserId = searchParams.get("clerkUserId")?.trim();

  if (!clerkUserId) {
    return NextResponse.json({ error: "clerkUserId is required" }, { status: 400 });
  }

  try {
    const client = await clientPromise;
    const db     = client.db(DB);

    const allMsgs = await db.collection(COLL)
      .find({
        $or: [
          { fromClerkUserId: clerkUserId },
          { toClerkUserId:   clerkUserId },
        ],
        deletedFor: { $ne: clerkUserId },
        groupId: { $exists: false },
      })
      .sort({ createdAt: -1 })
      .toArray();

    // Group by other user — keep latest message per conversation
    const convMap = new Map<string, any>();

    for (const msg of allMsgs) {
      const otherId = msg.fromClerkUserId === clerkUserId
        ? msg.toClerkUserId
        : msg.fromClerkUserId;

      if (!convMap.has(otherId)) {
        convMap.set(otherId, {
          otherId,
          lastMessage:   msg.text,
          lastMessageAt: msg.createdAt,
          lastFromMe:    msg.fromClerkUserId === clerkUserId,
          lastStatus:    msg.status || "sent",
          unreadCount:   0,
        });
      }

      if (msg.toClerkUserId === clerkUserId && msg.status !== "read") {
        convMap.get(otherId).unreadCount++;
      }
    }

    const otherIds = Array.from(convMap.keys());

    const users = otherIds.length > 0
      ? await db.collection("users")
          .find({ clerkUserId: { $in: otherIds } })
          .project({
            clerkUserId: 1,
            "profile.firstName": 1, "profile.lastName": 1,
            "profile.avatar": 1,   "profile.photos": 1, "profile.verificationStatus": 1,
            "clerk.firstName": 1,  "clerk.lastName": 1, "clerk.imageUrl": 1,
          })
          .toArray()
      : [];

    const userMap = new Map(users.map(u => [u.clerkUserId, u]));

    const conversations = Array.from(convMap.values())
      .map(conv => {
        const user      = userMap.get(conv.otherId);
        const profile   = user?.profile || {};
        const clerkData = user?.clerk   || {};

        const fn   = profile.firstName || clerkData.firstName || "";
        const ln   = profile.lastName  || clerkData.lastName  || "";
        const name = [fn, ln].filter(Boolean).join(" ") || "Unknown User";
        const getStr = (val: any) => (typeof val === "string" ? val : val?.url || null);
        const rawAvatar = profile.avatar || profile.photos?.[0] || clerkData.imageUrl || null;
        const avatar = getStr(rawAvatar);
        const isVerified = profile.verificationStatus === "verified";

        return {
          otherUserId:   conv.otherId,
          otherName:     name,
          otherAvatar:   avatar || "",
          isVerified:    isVerified,
          lastMessage:   conv.lastMessage,
          lastMessageAt: conv.lastMessageAt,
          unreadCount:   conv.unreadCount,
          lastFromMe:    conv.lastFromMe,
          lastStatus:    conv.lastStatus,
        };
      })


    // Event groups this user hosts or has joined, once they have a message.
    const events = await db.collection("events")
      .find({ $or: [
        { creatorClerkId: clerkUserId },
        { clerkUserId },
        { "attendees.clerkId": clerkUserId },
        { "attendees.clerkUserId": clerkUserId },
        { "attendees.userId": clerkUserId },
      ] })
      .project({ title: 1, date: 1, startsAt: 1, creatorName: 1, creatorClerkId: 1, clerkUserId: 1 })
      .toArray();

    const groupMsgs = events.length > 0
      ? await db.collection(COLL)
          .find({ groupId: { $in: events.map(e => e._id.toString()) }, deletedFor: { $ne: clerkUserId } })
          .sort({ createdAt: -1 })
          .toArray()
      : [];

    const hostNames = await userNames(db, Array.from(new Set(events.map(hostIdOf))));

    const groups = events.flatMap(ev => {
      const id = ev._id.toString();
      const msgs = groupMsgs.filter(m => m.groupId === id);
      if (msgs.length === 0) return [];
      return [{
        otherUserId:   id,
        isGroup:       true,
        otherName:     groupName(ev, hostNames.get(hostIdOf(ev))),
        otherAvatar:   "",
        isVerified:    false,
        lastMessage:   msgs[0].text,
        lastMessageAt: msgs[0].createdAt,
        unreadCount:   msgs.filter(m => m.fromClerkUserId !== clerkUserId && !m.readBy?.includes(clerkUserId)).length,
        lastFromMe:    msgs[0].fromClerkUserId === clerkUserId,
        lastStatus:    "sent",
      }];
    });

    const all = [...conversations, ...groups]
      .sort((a, b) => new Date(b.lastMessageAt).getTime() - new Date(a.lastMessageAt).getTime());

    return NextResponse.json({ conversations: all });
  } catch (e: any) {
    console.error("[GET /api/messages/conversations]", e);
    return NextResponse.json({ error: "Server error" }, { status: 500 });
  }
}