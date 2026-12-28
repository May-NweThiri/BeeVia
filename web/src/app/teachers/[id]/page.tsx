import { PageTitle } from "@/components/PageTitle";
import { Refused } from "@/components/Refused";
import { requireAdmin } from "@/lib/access";
import { AppShell } from "@/lib/shell";
import { readTeacher } from "@/lib/saves";

export const instant = false;

export default async function TeacherPage({ params }: { params: Promise<{ id: string }> }) {
  const { actor, allowed } = await requireAdmin();
  const { id } = await params;
  if (!allowed) {
    return (
      <AppShell actor={actor} area={actor.role === "teacher" ? "teach" : "learn"}>
        <Refused />
      </AppShell>
    );
  }

  const teacher = await readTeacher(actor, id);
  return (
    <AppShell actor={actor} area="manage">
      {teacher ? <PageTitle title={teacher.name} /> : <Refused />}
    </AppShell>
  );
}
