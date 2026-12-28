import { COURSE_COLOURS, type CourseColourId } from "@/lib/course-colours";

type ClassCardProps = {
  course: string;
  colour?: CourseColourId;
  background?: string;
  text?: string;
  detail: string;
};

export function ClassCard({ course, colour, background, text, detail }: ClassCardProps) {
  const pair = COURSE_COLOURS.find((item) => item.id === colour) ?? COURSE_COLOURS[0];

  return (
    <article
      className="class-card"
      style={{ background: background ?? pair.background, color: text ?? pair.text }}
    >
      <p className="class-card-course">{course}</p>
      <p>{detail}</p>
    </article>
  );
}
