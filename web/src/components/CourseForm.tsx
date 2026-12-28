"use client";

import { useActionState, useState } from "react";
import { saveCourseAction } from "@/app/setup/actions";
import { ChoiceButton } from "@/components/ChoiceButton";
import { ClassCard } from "@/components/ClassCard";
import { FieldError } from "@/components/FieldError";
import { MainButton } from "@/components/MainButton";
import { COURSE_COLOURS } from "@/lib/course-colours";
import { WEEKDAYS } from "@/lib/weekdays";

type TeacherChoice = { id: string; name: string };

export function CourseForm({
  course,
  teachers,
  disabled,
}: {
  course?: {
    id: string;
    name: string;
    sessions_per_week: number;
    background_colour: string;
    text_colour: string;
    allowed_weekdays?: number[];
    preferredTeacherIds?: string[];
  };
  teachers: TeacherChoice[];
  disabled: boolean;
}) {
  const start =
    COURSE_COLOURS.find((item) => item.background === course?.background_colour)?.id ?? COURSE_COLOURS[0].id;
  const [state, action, pending] = useActionState(saveCourseAction, undefined);
  const [colour, setColour] = useState(start);
  const [name, setName] = useState(state?.values?.name ?? course?.name ?? "");
  const [days, setDays] = useState<number[]>(course?.allowed_weekdays ?? []);
  const [preferred, setPreferred] = useState<string[]>(course?.preferredTeacherIds ?? []);
  const pair = COURSE_COLOURS.find((item) => item.id === colour) ?? COURSE_COLOURS[0];

  function toggleNumber(list: number[], value: number, setList: (next: number[]) => void) {
    setList(list.includes(value) ? list.filter((item) => item !== value) : [...list, value]);
  }
  function toggleId(list: string[], value: string, setList: (next: string[]) => void) {
    setList(list.includes(value) ? list.filter((item) => item !== value) : [...list, value]);
  }

  return (
    <form action={action} className="auth-form">
      {course ? <input type="hidden" name="id" value={course.id} /> : null}
      <label>
        Title
        <input
          name="name"
          value={name}
          disabled={disabled}
          onChange={(event) => setName(event.target.value)}
        />
        <FieldError message={state?.errors?.name} />
      </label>
      <label>
        Sessions a week
        <input
          name="sessionsPerWeek"
          defaultValue={state?.values?.sessionsPerWeek ?? course?.sessions_per_week ?? 2}
          disabled={disabled}
        />
        <FieldError message={state?.errors?.sessionsPerWeek} />
      </label>
      <fieldset>
        <legend>Allowed days</legend>
        <p>Leave every day unselected to allow any open day.</p>
        <div className="choice-row">
          {WEEKDAYS.map((day) => (
            <ChoiceButton
              key={day.n}
              selected={days.includes(day.n)}
              disabled={disabled}
              onClick={() => toggleNumber(days, day.n, setDays)}
            >
              {day.label}
            </ChoiceButton>
          ))}
        </div>
        {days.map((day) => (
          <input key={day} type="hidden" name="allowedWeekdays" value={day} />
        ))}
      </fieldset>
      <fieldset>
        <legend>Preferred teachers</legend>
        <div className="choice-row">
          {teachers.map((teacher) => (
            <ChoiceButton
              key={teacher.id}
              selected={preferred.includes(teacher.id)}
              disabled={disabled}
              onClick={() => toggleId(preferred, teacher.id, setPreferred)}
            >
              {teacher.name}
            </ChoiceButton>
          ))}
        </div>
        {preferred.map((id) => (
          <input key={id} type="hidden" name="preferredTeacherIds" value={id} />
        ))}
      </fieldset>
      <fieldset>
        <legend>Colour</legend>
        <FieldError message={state?.errors?.colour} />
        <div className="choice-row">
          {COURSE_COLOURS.map((item) => (
            <ChoiceButton key={item.id} selected={colour === item.id} disabled={disabled} onClick={() => setColour(item.id)}>
              {item.label}
            </ChoiceButton>
          ))}
        </div>
        <input type="hidden" name="colour" value={colour} />
      </fieldset>
      <ClassCard course={name || "Course"} background={pair.background} text={pair.text} detail="A class card preview." />
      {state?.message ? <p className="form-message">{state.message}</p> : null}
      <MainButton type="submit" disabled={disabled || pending}>
        Save
      </MainButton>
    </form>
  );
}
