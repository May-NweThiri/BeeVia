"use client";

import { useActionState } from "react";
import { createPersonAction } from "@/app/actions";
import { MainButton } from "@/components/MainButton";

export function PeopleForm({ disabled }: { disabled: boolean }) {
  const [state, action, pending] = useActionState(createPersonAction, undefined);

  return (
    <form action={action} className="auth-form">
      <label>
        Name
        <input name="name" required disabled={disabled} />
      </label>
      <label>
        Email
        <input name="email" type="email" required disabled={disabled} />
      </label>
      <label>
        Role
        <select name="role" disabled={disabled} defaultValue="teacher">
          <option value="teacher">Teacher</option>
          <option value="student">Student</option>
        </select>
      </label>
      {state?.message ? <p className="form-message">{state.message}</p> : null}
      {state?.link ? <p className="invite-link">{state.link}</p> : null}
      <MainButton type="submit" disabled={disabled || pending}>
        Create account
      </MainButton>
    </form>
  );
}
