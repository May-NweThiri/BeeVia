import { hashPassword } from "better-auth/crypto";
import { config } from "dotenv";
import { randomUUID } from "node:crypto";
import { stdin, stdout } from "node:process";
import { createInterface } from "node:readline";
import { Pool } from "pg";

config({ path: "../.env" });

function ask(question: string) {
  const rl = createInterface({ input: stdin, output: stdout });
  return new Promise<string>((resolve) => {
    rl.question(question, (answer) => {
      rl.close();
      resolve(answer.trim());
    });
  });
}

function askHidden(question: string) {
  stdout.write(question);
  return new Promise<string>((resolve) => {
    const wasRaw = stdin.isRaw;
    stdin.setRawMode?.(true);
    stdin.resume();
    let value = "";
    const onData = (chunk: Buffer) => {
      const text = chunk.toString("utf8");
      if (text === "\n" || text === "\r" || text === "\r\n") {
        stdin.setRawMode?.(wasRaw ?? false);
        stdin.pause();
        stdin.off("data", onData);
        stdout.write("\n");
        resolve(value);
        return;
      }
      if (text === "\u0003") process.exit(1);
      if (text === "\u007f") {
        value = value.slice(0, -1);
        return;
      }
      value += text;
    };
    stdin.on("data", onData);
  });
}

async function main() {
  const url = process.env.DATABASE_OWNER_URL;
  if (!url) throw new Error("DATABASE_OWNER_URL is missing.");

  const name = await ask("Name: ");
  const email = (await ask("Email: ")).toLowerCase();
  const password = await askHidden("Password: ");
  if (!name || !email || password.length < 8) {
    throw new Error("Please give a name, email, and a password of at least 8 characters.");
  }

  const pool = new Pool({ connectionString: url });
  const existing = await pool.query(`select 1 from users where is_platform_owner = true`);
  if (existing.rowCount) {
    await pool.end();
    throw new Error("A platform owner already exists.");
  }

  const userId = randomUUID();
  const passwordHash = await hashPassword(password);
  await pool.query(
    `insert into users (id, name, email, is_platform_owner) values ($1, $2, $3, true)`,
    [userId, name, email],
  );
  await pool.query(
    `insert into accounts (id, user_id, account_id, provider_id, password)
     values ($1, $2, $3, 'credential', $4)`,
    [randomUUID(), userId, userId, passwordHash],
  );
  await pool.end();
  console.log("Platform owner created.");
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : "Could not create the platform owner.");
  process.exit(1);
});
