// Host bank details. The account number is only ever stored encrypted.
import crypto from "crypto";
import clientPromise from "./mongodb";

export async function payoutAccounts() {
  const db = (await clientPromise).db(process.env.MONGODB_DB || "assis_auth");
  return db.collection("payout_accounts");
}

// 32 random bytes in base64. Losing this key makes every saved account number unreadable.
function key() {
  const k = Buffer.from(process.env.PAYOUT_ENCRYPTION_KEY || "", "base64");
  return k.length === 32 ? k : null;
}
export const payoutsConfigured = () => key() !== null;

export function encrypt(text: string) {
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv("aes-256-gcm", key()!, iv);
  const data = Buffer.concat([cipher.update(text, "utf8"), cipher.final()]);
  return [iv, cipher.getAuthTag(), data].map((b) => b.toString("base64")).join(".");
}

export function decrypt(stored: string) {
  const [iv, tag, data] = stored.split(".").map((p) => Buffer.from(p, "base64"));
  const decipher = crypto.createDecipheriv("aes-256-gcm", key()!, iv);
  decipher.setAuthTag(tag);
  return Buffer.concat([decipher.update(data), decipher.final()]).toString("utf8");
}
