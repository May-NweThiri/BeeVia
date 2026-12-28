import { chooseSchoolAction } from "@/app/actions";
import { requireLogin } from "@/lib/access";
import { MainButton } from "@/components/MainButton";

export const instant = false;

export default async function ChooseSchoolPage() {
  const actor = await requireLogin();
  return (
    <main className="page-main">
      <h1 className="page-title">Which school?</h1>
      <div className="style-stack">
        {actor.memberships.map((school) => (
          <form key={school.schoolId} action={chooseSchoolAction}>
            <input type="hidden" name="schoolId" value={school.schoolId} />
            <MainButton type="submit">{school.schoolName}</MainButton>
          </form>
        ))}
      </div>
    </main>
  );
}
