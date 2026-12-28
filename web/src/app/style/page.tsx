import { Card } from "@/components/Card";
import { ChoiceDemo } from "@/components/ChoiceDemo";
import { ClassCard } from "@/components/ClassCard";
import { ExerciseBookRow } from "@/components/ExerciseBookRow";
import { MainButton } from "@/components/MainButton";
import { MessageBar } from "@/components/MessageBar";
import { PageTitle } from "@/components/PageTitle";
import { COURSE_COLOURS } from "@/lib/course-colours";

export default function StylePage() {
  return (
    <main className="page-main style-stack">
      <PageTitle title="Style" />
      <MessageBar>Daw Hnin needs a free room on Monday.</MessageBar>
      <Card>
        <h2 className="section-title">Main button</h2>
        <MainButton type="button">Save timetable</MainButton>
      </Card>
      <Card>
        <h2 className="section-title">Choice buttons</h2>
        <ChoiceDemo />
      </Card>
      <Card>
        <h2 className="section-title">Class cards</h2>
        <div className="style-stack">
          {COURSE_COLOURS.map((colour) => (
            <ClassCard
              key={colour.id}
              course={colour.label}
              colour={colour.id}
              detail="Daw Hnin is teaching in Room 1."
            />
          ))}
        </div>
      </Card>
      <div className="exercise-list">
        <ExerciseBookRow time="09:00">Portfolio with Daw Hnin in Room 1.</ExerciseBookRow>
        <ExerciseBookRow time="11:00">Model Making with U Aung in Room 2.</ExerciseBookRow>
      </div>
    </main>
  );
}
