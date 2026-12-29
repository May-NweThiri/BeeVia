import type { Metadata } from "next";
import { Refused } from "@/components/Refused";
import { firstPage, requireAdmin } from "@/lib/access";
import { AREA_MANAGE } from "@/lib/brand";
import { AppShell } from "@/lib/shell";

export const setupMetadata: Metadata = { title: AREA_MANAGE };

export async function SetupPage({ children }: { children: React.ReactNode }) {
  const { actor, allowed } = await requireAdmin();
  if (!allowed) {
    return (
      <AppShell actor={actor} area={actor.role === "teacher" ? "teach" : "learn"}>
        <Refused href={firstPage(actor)} />
      </AppShell>
    );
  }
  return (
    <AppShell actor={actor} area="manage">
      {children}
    </AppShell>
  );
}
