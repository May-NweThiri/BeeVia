"use client";

import { useActionState } from "react";
import { setTeacherPausedAction } from "@/app/setup/actions";

export function PauseTeacherButton({
  id,
  paused,
  disabled,
}: {
  id: string;
  paused: boolean;
  disabled: boolean;
}) {
  const [state, action, pending] = useActionState(setTeacherPausedAction, undefined);
  return (
    <form action={action} className="inline-action">
      <input type="hidden" name="id" value={id} />
      <input type="hidden" name="paused" value={paused ? "no" : "yes"} />
      <button type="submit" className="choice-button" disabled={disabled || pending}>
        {paused ? "Resume" : "Pause"}
      </button>
      {state?.message ? <p className="form-message">{state.message}</p> : null}
    </form>
  );
}
