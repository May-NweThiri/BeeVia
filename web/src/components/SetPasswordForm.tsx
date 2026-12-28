"use client";

import { useActionState } from "react";
import { setPasswordAction } from "@/app/actions";
import { MainButton } from "@/components/MainButton";

export function SetPasswordForm({ token }: { token: string }) {
  const [state, action, pending] = useActionState(setPasswordAction, undefined);

  return (
    <form action={action} className="auth-form">
      <input type="hidden" name="token" value={token} />
      <label>
        New password
        <input name="password" type="password" minLength={8} required />
      </label>
      {state?.message ? <p className="form-message">{state.message}</p> : null}
      <MainButton type="submit" disabled={pending}>
        Save password
      </MainButton>
    </form>
  );
}
