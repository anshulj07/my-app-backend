// app/api/events/notifications/route.ts
// Returns activity feed for host: recent joins + pending approval requests
import { NextResponse } from "next/server";
import clientPromise from "../../../../../lib/mongodb";

function requireApiKey(req: Request) {
  const key = process.env.EVENT_API_KEY;
  if (!key) return null;
  return req.headers.get("x-api-key") === key
    ? null
    : NextResponse.json({ error: "Unauthorized" }, { status: 401 });
}

export async function GET(req: Request) {
  const guard = requireApiKey(req);
  if (guard) return guard;

  try {
    const { searchParams } = new URL(req.url);
    const clerkUserId = searchParams.get("clerkUserId")?.trim();
    if (!clerkUserId)
      return NextResponse.json({ error: "clerkUserId required" }, { status: 400 });

    const client = await clientPromise;
    const db = client.db("assis_auth");

    // ✅ Fetch from 'events' and 'notifications' (bot alerts)
    const [evDocs, botNotifs] = await Promise.all([
      db.collection("events").find(
        { creatorClerkId: clerkUserId, status: { $nin: ["deleted"] } },
        { projection: { title: 1, emoji: 1, attendees: 1, pendingRequests: 1, joinPolicy: 1, status: 1, moderation: 1, createdAt: 1, updatedAt: 1 } }
      ).toArray(),
      db.collection("notifications").find(
        { recipientClerkId: clerkUserId }
      ).toArray()
    ]);
    const events = [...evDocs];

    type NotifItem = {
      id: string;
      type: "joined" | "pending" | "bot_alert";
      eventId: string;
      eventTitle: string;
      eventEmoji: string;
      userName: string;
      userClerkId: string;
      userImageUrl: string;
      message: string;
      timestamp: string;
      paid?: boolean; // ✅ Added to track payment status
      flags?: any[];
      isApproved?: boolean;
      outcome?: "approved" | "rejected" | "changes_requested" | "review" | "report" | "notice";
      moderatorNote?: string;
    };

    const items: NotifItem[] = [];
    const allUserIds = new Set<string>();

    for (const ev of events) {
      for (const a of (ev as any).attendees || []) if (a.clerkId) allUserIds.add(a.clerkId);
      for (const p of (ev as any).pendingRequests || []) if (p.clerkUserId) allUserIds.add(p.clerkUserId);
    }

    // Fetch proper profiles
    const profileDocs = await db.collection("users").find(
      { clerkUserId: { $in: Array.from(allUserIds) } },
      { projection: { clerkUserId: 1, profile: 1, clerk: 1 } }
    ).toArray();

    const profileMap = new Map();
    for (const d of profileDocs) {
      const p = d.profile || {};
      const c = d.clerk || {};
      const firstName = String(p.firstName ?? c.firstName ?? "").trim();
      const lastName = String(p.lastName ?? c.lastName ?? "").trim();
      const fullName = `${firstName} ${lastName}`.trim();
      profileMap.set(d.clerkUserId, {
        name: fullName || "Someone",
        imageUrl: p.avatar?.url || p.avatar || c.imageUrl || ""
      });
    }

    for (const ev of events) {
      const eventId = (ev as any)._id.toString();
      const eventTitle = String((ev as any).title || "Event");
      const eventEmoji = String((ev as any).emoji || "📍");

      // Recent joins
      for (const a of ((ev as any).attendees || []).slice(-30)) {
        const timestamp = a.joinedAt ? new Date(a.joinedAt).toISOString() : new Date().toISOString();
        const prof = profileMap.get(a.clerkId) || {};
        items.push({
          id: `join-${eventId}-${a.clerkId}-${timestamp}`,
          type: "joined",
          eventId, eventTitle, eventEmoji,
          userName: prof.name || String(a.name || "Someone"),
          userClerkId: String(a.clerkId || ""),
          userImageUrl: prof.imageUrl || String(a.imageUrl || ""),
          message: String(a.message || ""),
          timestamp,
          paid: !!a.razorpayPaymentId,
        });
      }

      // Pending approval requests
      for (const p of ((ev as any).pendingRequests || [])) {
        const timestamp = p.requestedAt ? new Date(p.requestedAt).toISOString() : new Date().toISOString();
        const prof = profileMap.get(p.clerkUserId) || {};
        items.push({
          id: `pending-${eventId}-${p.clerkUserId}-${timestamp}`,
          type: "pending",
          eventId, eventTitle, eventEmoji,
          userName: prof.name || String(p.name || "Someone"),
          userClerkId: String(p.clerkUserId || ""),
          userImageUrl: prof.imageUrl || String(p.imageUrl || ""),
          message: String(p.message || ""),
          timestamp,
          paid: !!p.paid,
        });
      }
    }

    // Review updates, read from the decision the admin dashboard writes on the event
    const REVIEW = {
      approved: { emoji: "✅", message: "Your event is approved." },
      rejected: { emoji: "⚠️", message: "Your event was rejected." },
      changes_requested: { emoji: "✏️", message: "Edit your event so we can approve it." },
      review: { emoji: "⏳", message: "We are reviewing your event." },
    };
    for (const ev of events as any[]) {
      const m = ev.moderation;
      const waiting = ev.status === "waiting";
      // edited after the last decision, so it is back in review
      const edited = waiting && m?.at && ev.updatedAt && new Date(ev.updatedAt) > new Date(m.at);
      const outcome = edited || (!m && waiting) ? "review" : (m?.status as keyof typeof REVIEW);
      if (!REVIEW[outcome]) continue;
      const at = new Date((outcome === "review" ? ev.updatedAt || ev.createdAt : m.at) || ev.createdAt || 0);
      const changes = outcome === "changes_requested" ? (m.changes || []).map((c: any) => `• ${c.fix}`).join("\n") : "";
      items.push({
        id: `mod-${ev._id}-${outcome}-${at.getTime()}`,
        type: "bot_alert",
        eventId: ev._id.toString(),
        eventTitle: String(ev.title || "Your Listing"),
        eventEmoji: REVIEW[outcome].emoji,
        userName: "Moderator",
        userClerkId: "bot",
        userImageUrl: "",
        message: changes || REVIEW[outcome].message,
        timestamp: at.toISOString(),
        isApproved: outcome === "approved",
        outcome,
      });
    }

    // Progress on the user's own complaints
    const reportDocs = await db.collection("reports").find({ userId: clerkUserId, status: { $ne: "submitted" } }).limit(50).toArray();
    const STATUS: Record<string, string> = { under_review: "is under review", action_taken: "has had action taken", resolved: "is resolved" };
    for (const r of reportDocs) {
      items.push({
        id: `report-${r.ticketId}-${r.status}`,
        type: "bot_alert",
        eventId: r.eventId || "",
        eventTitle: String(r.ticketId),
        eventEmoji: "🚩",
        userName: "Support",
        userClerkId: "bot",
        userImageUrl: "",
        message: r.reply || `Your complaint ${STATUS[r.status] || "was updated"}.`,
        timestamp: new Date(r.updatedAt).toISOString(),
        outcome: "report",
      });
    }

    // Account notices: warnings, suspensions and appeal results
    const noticeDocs = await db.collection("account_notices").find({ userId: clerkUserId }).limit(50).toArray();
    for (const n of noticeDocs) {
      items.push({
        id: `notice-${n._id}`,
        type: "bot_alert",
        eventId: "",
        eventTitle: String(n.eventTitle || "your account"),
        eventEmoji: "🛡️",
        userName: "Support",
        userClerkId: "bot",
        userImageUrl: "",
        message: String(n.message),
        timestamp: new Date(n.createdAt).toISOString(),
        outcome: "notice",
      });
    }

    // Bot notifications
    for (const n of botNotifs) {
      if (n.type === "event_rejected" || n.type === "service_rejected" || n.type === "event_approved" || n.type === "service_approved") {
        const isApproved = n.type.includes("approved");
        items.push({
          id: n._id.toString(),
          type: "bot_alert",
          eventId: n.eventId || n.serviceId || "",
          eventTitle: n.eventTitle || "Your Listing",
          eventEmoji: isApproved ? "✅" : "⚠️",
          userName: "AI Moderator",
          userClerkId: "bot",
          userImageUrl: "",
          message: n.message || (isApproved ? "Your listing was approved." : "Your listing was rejected."),
          timestamp: n.createdAt ? new Date(n.createdAt).toISOString() : new Date().toISOString(),
          flags: n.flags || [],
          moderatorNote: n.moderatorNote || "",
          isApproved,
        });
      }
    }

    // Sort: pending first, then by recency
    items.sort((a, b) => {
      if (a.type === "pending" && b.type !== "pending") return -1;
      if (b.type === "pending" && a.type !== "pending") return 1;
      return new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime();
    });

    return NextResponse.json({
      ok: true,
      items,
      pendingCount: items.filter(i => i.type === "pending").length,
    });
  } catch (e: any) {
    return NextResponse.json({ error: "Server error", detail: e?.message }, { status: 500 });
  }
}