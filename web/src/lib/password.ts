import { createHash, randomBytes } from "node:crypto";

export const WRONG_LOGIN = "The email or password is wrong.";
export const LOCAL_PASSWORD_HINT = "Hive-local-2027";

export function hashToken(token: string) {
  return createHash("sha256").update(token).digest("hex");
}

export function newInviteToken() {
  return randomBytes(24).toString("hex");
}

export function shortNameFrom(name: string) {
  const base = name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "")
    .slice(0, 40);
  return base || "school";
}
