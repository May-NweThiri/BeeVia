"use client";

import { useActionState } from "react";
import { saveDaysAction } from "@/app/actions";
import { MainButton } from "@/components/MainButton";

export function DaysForm({ days, disabled }: { days: number; disabled: boolean }) {
  const [state, action, pending] = useActionState(saveDaysAction, undefined);

  return (
    <form action={action} className="auth-form">
      <label>
        Most teaching days a week
        <input name="days" type="number" min={1} defaultValue={days} disabled={disabled} required />
      </label>
      {state?.message ? <p className="form-message">{state.message}</p> : null}
      <MainButton type="submit" disabled={disabled || pending}>
        Save
      </MainButton>
    </form>
  );
}
