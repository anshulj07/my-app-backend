// One group chat per event. The event is the group; its id is the message groupId.
import { Db, ObjectId } from "mongodb";

export function hostIdOf(ev: any): string {
  return String(ev?.creatorClerkId || ev?.clerkUserId || "").trim();
}

export function isMember(ev: any, userId: string): boolean {
  if (!ev || !userId) return false;
  if (hostIdOf(ev) === userId) return true;
  return (Array.isArray(ev.attendees) ? ev.attendees : []).some(
    (a: any) => (a.clerkId || a.clerkUserId || a.userId) === userId
  );
}

export async function findEvent(db: Db, eventId: string): Promise<any> {
  if (!/^[a-fA-F0-9]{24}$/.test(eventId)) return null;
  return db.collection("events").findOne({ _id: new ObjectId(eventId) });
}

export async function userNames(db: Db, ids: string[]): Promise<Map<string, string>> {
  const users = ids.length
    ? await db.collection("users")
        .find({ clerkUserId: { $in: ids } })
        .project({ clerkUserId: 1, "profile.firstName": 1, "profile.lastName": 1, "clerk.firstName": 1, "clerk.lastName": 1 })
        .toArray()
    : [];
  return new Map(users.map((u: any) => [
    u.clerkUserId,
    [u.profile?.firstName || u.clerk?.firstName, u.profile?.lastName || u.clerk?.lastName].filter(Boolean).join(" "),
  ]));
}

// Host first, then each joined guest once.
export async function groupMembers(db: Db, ev: any) {
  const hostId = hostIdOf(ev);
  const ids = Array.from(new Set<string>([
    hostId,
    ...(Array.isArray(ev.attendees) ? ev.attendees : []).map((a: any) => a.clerkId || a.clerkUserId || a.userId),
  ].filter(Boolean)));
  const users = await db.collection("users")
    .find({ clerkUserId: { $in: ids } })
    .project({ clerkUserId: 1, "profile.firstName": 1, "profile.lastName": 1, "profile.avatar": 1, "profile.photos": 1, "clerk.firstName": 1, "clerk.lastName": 1, "clerk.imageUrl": 1 })
    .toArray();
  const byId = new Map(users.map((u: any) => [u.clerkUserId, u]));
  return ids.map(id => {
    const u: any = byId.get(id);
    const avatar = u?.profile?.avatar || u?.profile?.photos?.[0] || u?.clerk?.imageUrl;
    return {
      id,
      name: [u?.profile?.firstName || u?.clerk?.firstName, u?.profile?.lastName || u?.clerk?.lastName].filter(Boolean).join(" ") || (id === hostId ? "Host" : "Guest"),
      avatar: (typeof avatar === "string" ? avatar : avatar?.url) || "",
      isHost: id === hostId,
    };
  });
}

// "Event name - Host name - 26 Dec 2026"
export function groupName(ev: any, hostName?: string): string {
  const host = hostName || (ev.creatorName !== "Local Host" ? ev.creatorName : "") || "Host";
  const raw = ev.date ? `${String(ev.date).slice(0, 10)}T00:00:00Z` : ev.startsAt;
  const d = raw ? new Date(raw) : null;
  const date = d && Number.isFinite(d.getTime())
    ? d.toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" })
    : "";
  return [ev.title || "Event", host, date].filter(Boolean).join(" - ");
}
