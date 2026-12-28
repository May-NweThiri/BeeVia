"use client";

import { useActionState, useMemo, useState } from "react";
import { addClassAction } from "@/app/add-class/actions";
import { ChoiceButton } from "@/components/ChoiceButton";
import { FieldError } from "@/components/FieldError";
import { MainButton } from "@/components/MainButton";
import { daysPhrase } from "@/lib/add-class-days";
import { WEEKDAYS } from "@/lib/weekdays";

type Course = { id: string; name: string; sessions_per_week: number };
type Batch = { id: string; code: string; course_id: string };
type Teacher = { id: string; name: string; courseIds: string[] };
type Room = { id: string; name: string };
type Slot = { id: string; start_time: string; end_time: string };

export function AddClassForm({
  courses,
  batches,
  teachers,
  rooms,
  slots,
  closed,
  disabled,
  existing,
}: {
  courses: Course[];
  batches: Batch[];
  teachers: Teacher[];
  rooms: Room[];
  slots: Slot[];
  closed: number[];
  disabled: boolean;
  existing?: {
    courseId: string;
    batchId: string;
    teacherId: string;
    roomId: string;
    slotId: string;
    weekdays: number[];
  };
}) {
  const [state, action, pending] = useActionState(addClassAction, undefined);
  const [courseId, setCourseId] = useState(existing?.courseId ?? courses[0]?.id ?? "");
  const [batchId, setBatchId] = useState(existing?.batchId ?? "");
  const [teacherId, setTeacherId] = useState(existing?.teacherId ?? "");
  const [roomId, setRoomId] = useState(existing?.roomId ?? "");
  const [days, setDays] = useState<number[]>(existing?.weekdays ?? []);
  const [slotId, setSlotId] = useState(existing?.slotId ?? slots[0]?.id ?? "");
  const course = courses.find((item) => item.id === courseId);
  const courseBatches = batches.filter((item) => item.course_id === courseId);
  const courseTeachers = teachers.filter((item) => item.courseIds.includes(courseId));
  const openDays = WEEKDAYS.filter((day) => !closed.includes(day.n));
  const needed = course?.sessions_per_week ?? 2;
  const editing = Boolean(existing);
  const dayNote = useMemo(() => {
    if (!days.length) {
      return (course?.sessions_per_week ?? 2) === 3
        ? "Choose days. You can combine them, such as Monday, Tuesday and Friday."
        : "Choose days. You can combine them, such as Monday and Tuesday.";
    }
    return daysPhrase(days);
  }, [course, days]);

  return (
    <form action={action} className="auth-form">
      <label>
        Class name
        <select
          name={editing ? undefined : "courseId"}
          value={courseId}
          disabled={disabled || editing}
          onChange={(event) => {
            setCourseId(event.target.value);
            setBatchId("");
            setTeacherId("");
            setDays([]);
          }}
        >
          <option value="">Choose a class</option>
          {courses.map((item) => (
            <option key={item.id} value={item.id}>
              {item.name}
            </option>
          ))}
        </select>
        {editing ? <input type="hidden" name="courseId" value={courseId} /> : null}
        <FieldError message={state?.errors?.courseId} />
      </label>
      <label>
        Batch
        <select
          name={editing ? undefined : "batchId"}
          value={batchId}
          disabled={disabled || editing}
          onChange={(event) => setBatchId(event.target.value)}
        >
          <option value="">New batch</option>
          {courseBatches.map((item) => (
            <option key={item.id} value={item.id}>
              {item.code}
            </option>
          ))}
        </select>
        {editing ? <input type="hidden" name="batchId" value={batchId} /> : null}
        <FieldError message={state?.errors?.batchId} />
      </label>
      {!batchId ? (
        <>
          <label>
            Batch number
            <input name="newBatchCode" disabled={disabled} />
            <FieldError message={state?.errors?.newBatchCode} />
          </label>
          <label>
            Start date
            <input name="startDate" type="date" disabled={disabled} />
            <FieldError message={state?.errors?.startDate} />
          </label>
          <label>
            End date
            <input name="endDate" type="date" disabled={disabled} />
            <FieldError message={state?.errors?.endDate} />
          </label>
          <label>
            Expected students
            <input name="expectedStudents" defaultValue="8" disabled={disabled} />
          </label>
        </>
      ) : null}
      <label>
        Teacher
        <select
          name="teacherId"
          value={teacherId}
          disabled={disabled}
          onChange={(event) => setTeacherId(event.target.value)}
        >
          <option value="">Choose a teacher</option>
          {courseTeachers.map((item) => (
            <option key={item.id} value={item.id}>
              {item.name}
            </option>
          ))}
        </select>
        <FieldError message={state?.errors?.teacherId} />
      </label>
      {course && courseTeachers.length === 0 ? <p>No teacher can teach this class yet.</p> : null}
      <label>
        Room
        <select name="roomId" disabled={disabled} value={roomId} onChange={(event) => setRoomId(event.target.value)}>
          <option value="">Choose a room</option>
          {rooms.map((item) => (
            <option key={item.id} value={item.id}>
              {item.name}
            </option>
          ))}
        </select>
        <FieldError message={state?.errors?.roomId} />
      </label>
      <fieldset>
        <legend>Days</legend>
        <p>
          {course ? `${course.name} meets ${needed} days a week. ` : null}
          {dayNote}
        </p>
        <FieldError message={state?.errors?.weekdays} />
        <div className="choice-grid">
          {openDays.map((day) => (
            <ChoiceButton
              key={day.n}
              selected={days.includes(day.n)}
              disabled={disabled}
              onClick={() =>
                setDays((current) =>
                  current.includes(day.n) ? current.filter((item) => item !== day.n) : [...current, day.n],
                )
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
      <fieldset>
        <legend>Time</legend>
        <FieldError message={state?.errors?.slotId} />
        <div className="choice-grid">
          {slots.map((slot) => (
            <ChoiceButton
              key={slot.id}
              selected={slotId === slot.id}
              disabled={disabled}
              onClick={() => setSlotId(slot.id)}
            >
              {slot.start_time.slice(0, 5)}–{slot.end_time.slice(0, 5)}
            </ChoiceButton>
          ))}
        </div>
        <input type="hidden" name="slotId" value={slotId} />
      </fieldset>
      {state?.message ? <p className="form-message">{state.message}</p> : null}
      {state?.sentence ? <p>{state.sentence}</p> : null}
      <MainButton type="submit" disabled={disabled || pending}>
        {editing ? "Save changes" : "Save class"}
      </MainButton>
    </form>
  );
}
