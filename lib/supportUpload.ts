// Photos attached to a support chat. The server uploads them, so a message can only
// ever link to a file that passed these checks.
import { UTApi, UTFile } from "uploadthing/server";

const MAX_BYTES = 5 * 1024 * 1024;

export type Attachment = { url: string; name: string; type: string };

// the first bytes decide the type; what the app claims is not trusted
function typeOf(b: Buffer) {
  if (b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return { type: "image/jpeg", ext: "jpg" };
  if (b.subarray(0, 4).toString("hex") === "89504e47") return { type: "image/png", ext: "png" };
  return null;
}

/** Returns the stored file, or an error message the user can act on. */
export async function uploadAttachment(file: { base64?: unknown; name?: unknown }): Promise<Attachment | string> {
  const base64 = typeof file.base64 === "string" ? file.base64 : "";
  if (base64.length > (MAX_BYTES * 4) / 3 + 4) return "The file must be 5 MB or smaller.";
  const buffer = Buffer.from(base64, "base64");
  const kind = typeOf(buffer);
  if (!kind) return "Only JPG and PNG photos can be attached.";
  const name = (typeof file.name === "string" && file.name.trim().slice(0, 80)) || `attachment.${kind.ext}`;
  const [result] = await new UTApi().uploadFiles([new UTFile([new Uint8Array(buffer)], `support-${Date.now()}.${kind.ext}`, { type: kind.type })]);
  if (!result.data?.ufsUrl) {
    console.warn("[support] upload failed:", result.error?.message);
    return "The file could not be uploaded. Please try again.";
  }
  return { url: result.data.ufsUrl, name, type: kind.type };
}
