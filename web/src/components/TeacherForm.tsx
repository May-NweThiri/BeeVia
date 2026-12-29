"use client";

import { useActionState, useState } from "react";
import { saveTeacherAction } from "@/app/setup/actions";
import { ChoiceButton } from "@/components/ChoiceButton";
import { FieldError } from "@/components/FieldError";
import { MainButton } from "@/components/MainButton";
import { WEEKDAYS } from "@/lib/weekdays";

export function TeacherForm({
  teacher,
  courses,
  closed,
  disabled,
}: {
  teacher?: {
    id: string;
    name: string;
    weekly_hour_limit: string;
    can_teach_evenings: boolean;
    courseIds: string[];
    days: number[];
  };
  courses: { id: string; name: string }[];
  closed: number[];
  disabled: boolean;
}) {
  const [state, action, pending] = useActionState(saveTeacherAction, undefined);
  const [courseIds, setCourseIds] = useState(teacher?.courseIds ?? []);
  const [days, setDays] = useState(teacher?.days ?? []);
  const [evenings, setEvenings] = useState(teacher?.can_teach_evenings ?? false);
  const openDays = WEEKDAYS.filter((day) => !closed.includes(day.n));

  return (
    <form action={action} className="auth-form">
      {teacher ? <input type="hidden" name="id" value={teacher.id} /> : null}
      <label>
        Name
        <input name="name" defaultValue={state?.values?.name ?? teacher?.name ?? ""} disabled={disabled} />
        <FieldError message={state?.errors?.name} />
      </label>
      <fieldset>
        <legend>Courses</legend>
        <div className="choice-row">
          {courses.map((course) => (
            <ChoiceButton
              key={course.id}
              selected={courseIds.includes(course.id)}
              disabled={disabled}
              onClick={() =>
                setCourseIds((current) =>
                  current.includes(course.id) ? current.filter((id) => id !== course.id) : [...current, course.id],
                )
              }
            >
              {course.name}
            </ChoiceButton>
          ))}
        </div>
        {courseIds.map((id) => (
          <input key={id} type="hidden" name="courseId" value={id} />
        ))}
      </fieldset>
      <label>
        Weekly hour limit
        <input
          name="weeklyHourLimit"
          defaultValue={
            state?.values?.weeklyHourLimit ??
            (teacher ? String(Number(teacher.weekly_hour_limit)) : "20")
          }
          disabled={disabled}
        />
        <FieldError message={state?.errors?.weeklyHourLimit} />
      </label>
      <fieldset>
        <legend>Evenings</legend>
        <div className="choice-row">
          <ChoiceButton selected={evenings} disabled={disabled} onClick={() => setEvenings(true)}>
            Yes
          </ChoiceButton>
          <ChoiceButton selected={!evenings} disabled={disabled} onClick={() => setEvenings(false)}>
            No
          </ChoiceButton>
        </div>
        <input type="hidden" name="evenings" value={evenings ? "yes" : "no"} />
      </fieldset>
      <fieldset>
        <legend>Days</legend>
        <FieldError message={state?.errors?.days} />
        <div className="choice-row">
          {openDays.map((day) => (
            <ChoiceButton
              key={day.n}
              selected={days.includes(day.n)}
              disabled={disabled}
              onClick={() =>
                setDays((current) => (current.includes(day.n) ? current.filter((item) => item !== day.n) : [...current, day.n]))
              }
            >
              {day.label}
            </ChoiceButton>
          ))}
        </div>
        {days.map((day) => (
          <input key={day} type="hidden" name="day" value={day} />
        ))}
      </fieldset>
      <MainButton type="submit" disabled={disabled || pending}>
        Save
      </MainButton>
      {state?.message ? <p className="form-message">{state.message}</p> : null}
    </form>
  );
}
