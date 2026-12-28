"use client";

import { useActionState, useMemo, useState } from "react";
import { saveBatchAction } from "@/app/setup/actions";
import { FieldError } from "@/components/FieldError";
import { MainButton } from "@/components/MainButton";
type Course = { id: string; name: string; weeks: number; sessions_per_week: number };

export function BatchForm({
  batch,
  courses,
  ended = false,
  disabled,
}: {
  batch?: {
    id: string;
    code: string;
    course_id: string;
    start_date: string;
    end_date: string;
    expected_students: number;
    minimum_students: number;
    total_sessions: number;
  };
  courses: Course[];
  ended?: boolean;
  disabled: boolean;
}) {
  const [state, action, pending] = useActionState(saveBatchAction, undefined);
  const [courseId, setCourseId] = useState(state?.values?.courseId ?? batch?.course_id ?? courses[0]?.id ?? "");
  const course = courses.find((item) => item.id === courseId);
  const suggested = course ? course.weeks * course.sessions_per_week : 1;
  const [total, setTotal] = useState(String(state?.values?.totalSessions ?? batch?.total_sessions ?? suggested));
  const [touchedTotal, setTouchedTotal] = useState(Boolean(batch));

  const shownTotal = useMemo(() => (touchedTotal ? total : String(suggested)), [touchedTotal, total, suggested]);

  return (
    <form action={action} className="auth-form">
      {batch ? <input type="hidden" name="id" value={batch.id} /> : null}
      <label>
        Course
        <select
          name="courseId"
          value={courseId}
          disabled={disabled}
          onChange={(event) => {
            setCourseId(event.target.value);
            if (!touchedTotal) {
              const next = courses.find((item) => item.id === event.target.value);
              if (next) setTotal(String(next.weeks * next.sessions_per_week));
            }
          }}
        >
          <option value="">Choose a course</option>
          {courses.map((item) => (
            <option key={item.id} value={item.id}>
              {item.name}
            </option>
          ))}
        </select>
        <FieldError message={state?.errors?.courseId} />
      </label>
      <label>
        Batch number
        <input
          name="code"
          defaultValue={state?.values?.code ?? batch?.code ?? ""}
          disabled={disabled || ended}
        />
        {ended && batch ? <input type="hidden" name="code" value={batch.code} /> : null}
        <FieldError message={state?.errors?.code} />
      </label>
      <label>
        Start date
        <input
          name="startDate"
          type="date"
          defaultValue={state?.values?.startDate ?? batch?.start_date ?? ""}
          disabled={disabled}
        />
        <FieldError message={state?.errors?.startDate} />
      </label>
      <label>
        End date
        <input
          name="endDate"
          type="date"
          defaultValue={state?.values?.endDate ?? batch?.end_date ?? ""}
          disabled={disabled}
        />
        <FieldError message={state?.errors?.endDate} />
      </label>
      {ended ? <p>This batch has ended. Its name cannot be used again.</p> : null}
      <label>
        Expected students
        <input
          name="expectedStudents"
          defaultValue={state?.values?.expectedStudents ?? batch?.expected_students ?? ""}
          disabled={disabled}
        />
        <FieldError message={state?.errors?.expectedStudents} />
      </label>
      <label>
        Minimum students
        <input
          name="minimumStudents"
          defaultValue={state?.values?.minimumStudents ?? batch?.minimum_students ?? ""}
          disabled={disabled}
        />
        <FieldError message={state?.errors?.minimumStudents} />
      </label>
      <label>
        Total sessions
        <input
          name="totalSessions"
          value={shownTotal}
          disabled={disabled}
          onChange={(event) => {
            setTouchedTotal(true);
            setTotal(event.target.value);
          }}
        />
        <FieldError message={state?.errors?.totalSessions} />
      </label>
      {state?.message ? <p className="form-message">{state.message}</p> : null}
      <MainButton type="submit" disabled={disabled || pending}>
        Save
      </MainButton>
    </form>
  );
}
