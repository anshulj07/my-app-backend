import clientPromise from "../../../../lib/mongodb";
import { money } from "../../../../lib/currency";
import { ObjectId } from "mongodb";

// Public page behind the link people get when an event is shared.
// Shows only what an invitee needs, never attendees or contact details.

const esc = (v: unknown) =>
  String(v ?? "").replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

function formatWhen(date?: string, time?: string) {
  const out: string[] = [];
  const d = /^(\d{4})-(\d{2})-(\d{2})/.exec(date || "");
  if (d) {
    out.push(
      new Date(Date.UTC(+d[1], +d[2] - 1, +d[3])).toLocaleDateString("en-GB", {
        weekday: "short", day: "numeric", month: "short", year: "numeric", timeZone: "UTC",
      })
    );
  }
  const t = /^(\d{1,2}):(\d{2})/.exec(time || "");
  if (t) out.push(`${+t[1] % 12 || 12}:${t[2]} ${+t[1] < 12 ? "AM" : "PM"}`);
  return out.join(" · ");
}

function page(title: string, description: string, image: string, body: string, status = 200) {
  const html = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(title)}</title>
<meta property="og:title" content="${esc(title)}">
<meta property="og:description" content="${esc(description)}">
<meta property="og:type" content="website">
${image ? `<meta property="og:image" content="${esc(image)}">` : ""}
<style>
  body{margin:0;background:#F5F3FF;color:#0F172A;font-family:system-ui,sans-serif}
  main{max-width:440px;margin:0 auto;padding:20px}
  .card{background:#fff;border-radius:24px;overflow:hidden;box-shadow:0 10px 30px rgba(76,29,149,.12)}
  img{width:100%;aspect-ratio:16/10;object-fit:cover;display:block}
  .in{padding:20px}
  h1{margin:0 0 14px;font-size:24px}
  p{margin:8px 0;color:#334155;line-height:1.5}
  a{display:block;margin-top:20px;padding:16px;border-radius:16px;background:#7C3AED;color:#fff;text-align:center;text-decoration:none;font-weight:700}
</style>
</head>
<body><main><div class="card">${image ? `<img src="${esc(image)}" alt="">` : ""}<div class="in">${body}</div></div></main></body>
</html>`;
  return new Response(html, { status, headers: { "Content-Type": "text/html; charset=utf-8" } });
}

export async function GET(_req: Request, ctx: { params: Promise<{ eventId: string }> }) {
  const { eventId } = await ctx.params;

  let event: any = null;
  if (/^[a-f0-9]{24}$/i.test(eventId)) {
    const client = await clientPromise;
    event = await client.db("assis_auth").collection("events").findOne({ _id: new ObjectId(eventId) });
  }

  if (!event || event.visibility === "private") {
    return page("Event not available", "This event is no longer available.", "",
      "<h1>Event not available</h1><p>It may have been removed by the host.</p>", 404);
  }

  const title = `${event.emoji || "🎉"} ${event.title || "Event"}`;
  const when = formatWhen(event.date, event.time);
  const where = event.location?.formattedAddress || event.location?.address || event.location?.city || "";
  const price = event.kind === "paid" ? money(event.priceCents, event.location?.countryCode) : "Free";
  const banner = /^https:\/\//.test(event.bannerUri || "") ? event.bannerUri : "";

  const body = [
    `<h1>${esc(title)}</h1>`,
    when && `<p>📅 ${esc(when)}</p>`,
    where && `<p>📍 ${esc(where)}</p>`,
    event.meetupPoint && `<p>🤝 Meet at: ${esc(event.meetupPoint)}</p>`,
    `<p>🎟️ ${esc(price)}</p>`,
    `<a href="yoag://newApp/event-detail?eventId=${eventId}">Open in the app</a>`,
  ].filter(Boolean).join("");

  return page(title, [when, where].filter(Boolean).join(" · "), banner, body);
}
