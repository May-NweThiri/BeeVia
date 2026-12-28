"use client";

import { startTransition, useActionState, useEffect, useState } from "react";
import {
  createBuildBatchAction,
  duplicateBatchAction,
  readBuildChoicesAction,
  saveBuildAction,
} from "@/app/build/actions";
import { ChoiceButton } from "@/components/ChoiceButton";
import { FieldError } from "@/components/FieldError";
import { MainButton } from "@/components/MainButton";
import { WEEKDAYS } from "@/lib/weekdays";

type Course = { id: string; name: string; sessions_per_week: number };
type Batch = { id: string; code: string; course_id: string; start_date: string };
type Slot = { id: string; start_time: string; end_time: string };

export function BuildForm({
  courses,
  batches,
  slots,
  closed,
  today,
  version,
  existing,
  disabled,
}: {
  courses: Course[];
  batches: Batch[];
  slots: Slot[];
  closed: number[];
  today: string;
  version: "draft" | "published";
  existing?: {
    courseId: string;
    batchId: string;
    startDate: string;
    endDate: string;
    weekdays: number[];
    slotId: string;
    roomId: string;
    teacherId: string;
  };
  disabled: boolean;
}) {
  const [state, action, pending] = useActionState(saveBuildAction, undefined);
  const [courseId, setCourseId] = useState(existing?.courseId ?? "");
  const [batchId, setBatchId] = useState(existing?.batchId ?? "");
  const [batchNumber, setBatchNumber] = useState("");
  const [expectedStudents, setExpectedStudents] = useState("8");
  const [startDate, setStartDate] = useState(existing?.startDate ?? "");
  const [endDate, setEndDate] = useState(existing?.endDate ?? "");
  const [days, setDays] = useState<number[]>(existing?.weekdays ?? []);
  const [slotId, setSlotId] = useState(existing?.slotId ?? "");
  const [roomId, setRoomId] = useState(existing?.roomId ?? "");
  const [teacherId, setTeacherId] = useState(existing?.teacherId ?? "");
  const [loaded, setLoaded] = useState<{
    key: string;
    rooms: { id: string; name: string }[];
    teachers: { id: string; name: string }[];
    note: string;
  }>({ key: "", rooms: [], teachers: [], note: "" });
  const [note, setNote] = useState("");
  const [batchError, setBatchError] = useState("");
  const [batchList, setBatchList] = useState(batches);
  const [creating, setCreating] = useState(false);
  const course = courses.find((item) => item.id === courseId);
  const courseBatches = batchList.filter((item) => item.course_id === courseId);
  const makingBatch = batchId === "new";
  const batch = courseBatches.find((item) => item.id === batchId);
  const started = Boolean(batch && batch.start_date < today);
  const openDays = WEEKDAYS.filter((day) => !closed.includes(day.n));
  const needed = course?.sessions_per_week ?? 2;
  const ready = Boolean(courseId && batch && startDate && endDate && slotId && days.length === needed);
  const requestKey = ready ? [courseId, batchId, startDate, endDate, days.join(","), slotId, version].join("|") : "";
  const choicesReady = Boolean(requestKey) && loaded.key === requestKey;
  const rooms = choicesReady ? loaded.rooms : [];
  const teachers = choicesReady ? loaded.teachers : [];
  const choiceNote = choicesReady ? loaded.note : "";

  useEffect(() => {
    if (!requestKey) return;
    let live = true;
    startTransition(() => {
      readBuildChoicesAction({
        courseId,
        batchId,
        startDate,
        endDate,
        weekdays: days,
        slotId,
        version,
      }).then((result) => {
        if (!live) return;
        setLoaded({
          key: requestKey,
          rooms: result.rooms,
          teachers: result.teachers,
          note: "message" in result ? result.message ?? "" : "",
        });
        setRoomId((current) => (result.rooms.some((room) => room.id === current) ? current : ""));
        setTeacherId((current) => (result.teachers.some((teacher) => teacher.id === current) ? current : ""));
      });
    });
    return () => {
      live = false;
    };
  }, [requestKey, courseId, batchId, startDate, endDate, days, slotId, version]);

  return (
    <form action={action} className="auth-form">
      <input type="hidden" name="version" value={version} />
      <label>
        Course
        <select
          name="courseId"
          value={courseId}
          disabled={disabled || Boolean(existing)}
          onChange={(event) => {
            const nextCourse = event.target.value;
            const nextBatches = batchList.filter((item) => item.course_id === nextCourse);
            setCourseId(nextCourse);
            setBatchId(nextBatches.length === 0 && nextCourse ? "new" : "");
            setDays([]);
            setSlotId("");
            setRoomId("");
            setTeacherId("");
            setNote("");
            setBatchError("");
          }}
        >
          <option value="">Choose a course</option>
          {courses.map((item) => (
            <option key={item.id} value={item.id}>
              {item.name}
            </option>
          ))}
        </select>
        {existing ? <input type="hidden" name="courseId" value={courseId} /> : null}
        <FieldError message={state?.errors?.courseId} />
      </label>
      {courseId ? (
        <label>
          Batch
          <select
            name="batchId"
            value={batchId}
            disabled={disabled || Boolean(existing)}
            onChange={(event) => {
              const next = courseBatches.find((item) => item.id === event.target.value);
              setBatchId(event.target.value);
              setStartDate(next?.start_date ?? "");
              setDays([]);
              setSlotId("");
              setRoomId("");
              setTeacherId("");
              setNote("");
              setBatchError("");
            }}
          >
            <option value="">Choose a batch</option>
            {courseBatches.map((item) => (
              <option key={item.id} value={item.id}>
                {item.code}
              </option>
            ))}
            {existing ? null : <option value="new">New batch</option>}
          </select>
          {existing ? <input type="hidden" name="batchId" value={batchId} /> : null}
          <FieldError message={state?.errors?.batchId} />
        </label>
      ) : null}
      {courseId && courseBatches.length === 0 && !makingBatch ? <p>This course has no batch yet. Create a batch.</p> : null}
      {makingBatch ? (
        <>
          <label>
            Batch number
            <input
              value={batchNumber}
              disabled={disabled}
              onChange={(event) => setBatchNumber(event.target.value)}
            />
            <FieldError message={batchError || state?.errors?.newBatchCode} />
          </label>
          <label>
            Expected students
            <input
              value={expectedStudents}
              disabled={disabled}
              onChange={(event) => setExpectedStudents(event.target.value)}
            />
          </label>
          <button
            type="button"
            className="choice-button"
            disabled={disabled || creating}
            onClick={async () => {
              setCreating(true);
              const result = await createBuildBatchAction({
                courseId,
                code: batchNumber,
                expectedStudents,
                startDate: startDate || today,
              });
              setCreating(false);
              if ("id" in result && result.id && result.code) {
                setBatchList((current) => [
                  ...current,
                  {
                    id: result.id,
                    code: result.code,
                    course_id: result.course_id,
                    start_date: result.start_date,
                  },
                ]);
                setBatchId(result.id);
                setStartDate(result.start_date);
                setBatchNumber("");
                setBatchError("");
                setNote(`Created batch ${result.code}.`);
              } else {
                setBatchError(("message" in result && result.message) || "The batch could not be saved.");
              }
            }}
          >
            Create this batch
          </button>
        </>
      ) : null}
      {batch ? (
        started ? (
          <p>This batch already started. You cannot duplicate it.</p>
        ) : (
          <button
            type="button"
            className="choice-button"
            disabled={disabled}
            onClick={async () => {
              const result = await duplicateBatchAction(batch.id);
              if (result.id && result.code) {
                setBatchList((current) => [
                  ...current,
                  { id: result.id!, code: result.code!, course_id: batch.course_id, start_date: batch.start_date },
                ]);
                setBatchId(result.id);
                setNote(`Duplicated as ${result.code}.`);
              } else {
                setNote(result.message ?? "This batch could not be duplicated.");
              }
            }}
          >
            Duplicate this batch
          </button>
        )
      ) : null}
      {batch ? (
        <>
          <label>
            Start date
            <input
              name="startDate"
              type="date"
              value={startDate}
              disabled={disabled}
              onChange={(event) => setStartDate(event.target.value)}
            />
            <FieldError message={state?.errors?.startDate} />
          </label>
          <label>
            End date
            <input
              name="endDate"
              type="date"
              value={endDate}
              disabled={disabled}
              onChange={(event) => setEndDate(event.target.value)}
            />
            <FieldError message={state?.errors?.endDate} />
          </label>
          <fieldset>
            <legend>Days</legend>
            <p>Choose {needed} days.</p>
            <FieldError message={state?.errors?.weekdays} />
            <div className="choice-row">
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
            <div className="choice-row">
              {slots.map((slot) => (
                <ChoiceButton key={slot.id} selected={slotId === slot.id} disabled={disabled} onClick={() => setSlotId(slot.id)}>
                  {slot.start_time.slice(0, 5)}–{slot.end_time.slice(0, 5)}
                </ChoiceButton>
              ))}
            </div>
            <input type="hidden" name="slotId" value={slotId} />
          </fieldset>
        </>
      ) : null}
      {batch && startDate && endDate ? (
        <>
          {days.length !== needed || !slotId ? (
            <p>Choose the days and the time. Then the available rooms and teachers appear.</p>
          ) : (
            <>
              <label>
                Room
                <select name="roomId" value={roomId} disabled={disabled} onChange={(event) => setRoomId(event.target.value)}>
                  <option value="">Choose an available room</option>
                  {rooms.map((item) => (
                    <option key={item.id} value={item.id}>
                      {item.name}
                    </option>
                  ))}
                </select>
                <FieldError message={state?.errors?.roomId} />
              </label>
              {choicesReady && rooms.length === 0 ? <p>No room is free for those days and that time.</p> : null}
              <label>
                Teacher
                <select
                  name="teacherId"
                  value={teacherId}
                  disabled={disabled}
                  onChange={(event) => setTeacherId(event.target.value)}
                >
                  <option value="">Choose an available teacher</option>
                  {teachers.map((item) => (
                    <option key={item.id} value={item.id}>
                      {item.name}
                    </option>
                  ))}
                </select>
                <FieldError message={state?.errors?.teacherId} />
              </label>
              {choicesReady && teachers.length === 0 ? <p>No teacher is free for those days and that time.</p> : null}
            </>
          )}
        </>
      ) : null}
      {note || choiceNote ? <p>{note || choiceNote}</p> : null}
      {state?.message ? <p className="form-message">{state.message}</p> : null}
      <MainButton type="submit" disabled={disabled || pending || !batch}>
        Save
      </MainButton>
    </form>
  );
}
