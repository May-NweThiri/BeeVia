import { redirect } from "next/navigation";
import { Refused } from "@/components/Refused";
import { firstPage, requireAdmin } from "@/lib/access";
import { AppShell } from "@/lib/shell";

export const instant = false;

export default async function TeacherPage({ params }: { params: Promise<{ id: string }> }) {
  const { actor, allowed } = await requireAdmin();
  const { id } = await params;
  if (!allowed) {
    return (
      <AppShell actor={actor} area={actor.role === "teacher" ? "teach" : "learn"}>
        <Refused href={firstPage(actor)} />
      </AppShell>
    );
  }

  redirect(`/setup/teachers/${id}`);
}
