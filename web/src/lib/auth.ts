import "server-only";
import { drizzleAdapter } from "@better-auth/drizzle-adapter";
import { accounts, authSessions, users, verifications } from "acadehive-db";
import { betterAuth } from "better-auth";
import { nextCookies } from "better-auth/next-js";
import { config } from "dotenv";
import { db } from "./db";

config({ path: "../.env" });

export const auth = betterAuth({
  secret: process.env.BETTER_AUTH_SECRET,
  baseURL: process.env.BETTER_AUTH_URL,
  database: drizzleAdapter(db, {
    provider: "pg",
    schema: {
      users,
      auth_sessions: authSessions,
      accounts,
      verifications,
    },
  }),
  emailAndPassword: {
    enabled: true,
    disableSignUp: true,
  },
  user: {
    modelName: "users",
    additionalFields: {
      displayRegion: { type: "string", required: false, input: false },
      isPlatformOwner: { type: "boolean", required: false, defaultValue: false, input: false },
    },
  },
  session: {
    modelName: "auth_sessions",
    additionalFields: {
      currentSchoolId: { type: "string", required: false, input: false },
    },
  },
  account: { modelName: "accounts" },
  verification: { modelName: "verifications" },
  rateLimit: {
    enabled: true,
    window: 60,
    max: 30,
    customRules: {
      "/sign-in/email": { window: 60, max: 5 },
    },
  },
  plugins: [nextCookies()],
});
