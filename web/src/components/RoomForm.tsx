"use client";

import { useActionState } from "react";
import { saveRoomAction } from "@/app/setup/actions";
import { FieldError } from "@/components/FieldError";
import { MainButton } from "@/components/MainButton";

export function RoomForm({
  room,
  disabled,
}: {
  room?: { id: string; number: number; name: string; seats: number };
  disabled: boolean;
}) {
  const [state, action, pending] = useActionState(saveRoomAction, undefined);
  return (
    <form action={action} className="auth-form">
      {room ? <input type="hidden" name="id" value={room.id} /> : null}
      <label>
        Number
        <input name="number" defaultValue={state?.values?.number ?? room?.number ?? ""} disabled={disabled} />
        <FieldError message={state?.errors?.number} />
      </label>
      <label>
        Name
        <input name="name" defaultValue={state?.values?.name ?? room?.name ?? ""} disabled={disabled} />
        <FieldError message={state?.errors?.name} />
      </label>
      <label>
        Seats
        <input name="seats" defaultValue={state?.values?.seats ?? room?.seats ?? ""} disabled={disabled} />
        <FieldError message={state?.errors?.seats} />
      </label>
      <MainButton type="submit" disabled={disabled || pending}>
        Save
      </MainButton>
      {state?.message ? <p className="form-message">{state.message}</p> : null}
    </form>
  );
}
