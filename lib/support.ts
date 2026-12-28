import clientPromise from "./mongodb";

export async function supportMessages() {
  const db = (await clientPromise).db(process.env.MONGODB_DB || "assis_auth");
  return db.collection("support_messages");
}

export function cleanText(value: unknown) {
  return typeof value === "string" ? value.trim().slice(0, 1000) : "";
}
