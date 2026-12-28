"use client";

import { useActionState } from "react";
import { saveFindFreeAction, type FindFreeSaveState } from "@/app/find-free/actions";
import { MainButton } from "@/components/MainButton";

type FindFreeSaveProps = {
  teacherChosen: boolean;
  roomChosen: boolean;
  noTeacherFree: boolean;
  sentence: string | null;
  saveTarget: string;
  nearby: { href: string; label: string }[];
  fields: Record<string, string>;
  canSave: boolean;
};

export function FindFreeSave({
  teacherChosen,
  roomChosen,
  noTeacherFree,
  sentence,
  saveTarget,
  nearby,
  fields,
  canSave,
}: FindFreeSaveProps) {
  const [state, action] = useActionState(saveFindFreeAction, undefined as FindFreeSaveState | undefined);
  const tone = state?.saved ? "find-free-saved" : sentence && !state?.taken ? "find-free-ready" : "find-free-wait";
  let text = "Choose a teacher and a room.";
  if (state?.saved) text = `Saved. ${state.sentence ?? sentence ?? ""}`.trim();
  else if (state?.message) text = state.message;
  else if (noTeacherFree) text = "No teacher is free then. Try another time.";
  else if (teacherChosen && !roomChosen) text = "Now choose a room.";
  else if (!teacherChosen && roomChosen) text = "Now choose a teacher.";
  else if (sentence) text = sentence;

  return (
    <div className={`find-free-bar ${tone}`} role="status" aria-live="polite">
      <p>{text}</p>
      {state?.saved ? <p>{saveTarget}</p> : null}
      {!state?.saved && sentence && !noTeacherFree ? <p>{saveTarget}</p> : null}
      {noTeacherFree && nearby.length ? (
        <p>
          {nearby.map((item, index) => (
            <span key={item.href}>
              {index ? " " : ""}
              <a href={item.href}>{item.label}</a>
            </span>
          ))}
        </p>
      ) : null}
      {sentence && canSave && !state?.saved && !noTeacherFree ? (
        <form action={action}>
          {Object.entries(fields).map(([name, value]) => (
            <input key={name} type="hidden" name={name} value={value} />
          ))}
          <MainButton type="submit">Save class</MainButton>
        </form>
      ) : null}
    </div>
  );
}
