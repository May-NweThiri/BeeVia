"use client";

import { useActionState } from "react";
import { signInAction } from "@/app/actions";
import { MainButton } from "@/components/MainButton";

export function SignInForm() {
  const [state, action, pending] = useActionState(signInAction, undefined);

  return (
    <form action={action} className="auth-form">
      <label>
        Email
        <input name="email" type="email" autoComplete="username" required />
      </label>
      <label>
        Password
        <input name="password" type="password" autoComplete="current-password" required />
      </label>
      {state?.message ? <p className="form-message">{state.message}</p> : null}
      <MainButton type="submit" disabled={pending}>
        Sign in
      </MainButton>
    </form>
  );
}
