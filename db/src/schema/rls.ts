import { sql } from "drizzle-orm";
import { pgPolicy } from "drizzle-orm/pg-core";

export function schoolIsolation(tableName: string) {
  const match = sql`school_id = nullif(current_setting('app.current_school_id', true), '')::uuid`;
  return pgPolicy(`${tableName}_school_isolation`, {
    for: "all",
    to: "public",
    using: match,
    withCheck: match,
  });
}

export function ownMembershipRead() {
  return pgPolicy("memberships_own_user", {
    for: "select",
    to: "public",
    using: sql`user_id = nullif(current_setting('app.current_user_id', true), '')`,
  });
}
