"use client";

import { useActionState, useState } from "react";
import { createAccountAction } from "@/app/setup/actions";
import { FieldError } from "@/components/FieldError";
import { MainButton } from "@/components/MainButton";

export function AccountForm({
  teachers,
  batches,
  disabled,
}: {
  teachers: { id: string; name: string }[];
  batches: { id: string; code: string }[];
  disabled: boolean;
}) {
  const [state, action, pending] = useActionState(createAccountAction, undefined);
  const [role, setRole] = useState(state?.values?.role ?? "teacher");

  return (
    <form action={action} className="auth-form">
      <label>
        Name
        <input name="name" defaultValue={state?.values?.name ?? ""} disabled={disabled} />
        <FieldError message={state?.errors?.name} />
      </label>
      <label>
        Email
        <input name="email" type="email" defaultValue={state?.values?.email ?? ""} disabled={disabled} />
        <FieldError message={state?.errors?.email} />
      </label>
      <label>
        Role
        <select name="role" value={role} disabled={disabled} onChange={(event) => setRole(event.target.value)}>
          <option value="admin">Admin</option>
          <option value="teacher">Teacher</option>
          <option value="student">Student</option>
        </select>
        <FieldError message={state?.errors?.role} />
      </label>
      {role === "teacher" ? (
        <label>
          Teacher
          <select name="teacherId" defaultValue={state?.values?.teacherId ?? ""} disabled={disabled}>
            <option value="">Choose a teacher</option>
            {teachers.map((teacher) => (
              <option key={teacher.id} value={teacher.id}>
                {teacher.name}
              </option>
            ))}
          </select>
          <FieldError message={state?.errors?.teacherId} />
        </label>
      ) : null}
      {role === "student" ? (
        <label>
          Batch
          <select name="batchId" defaultValue={state?.values?.batchId ?? ""} disabled={disabled}>
            <option value="">Choose a batch</option>
            {batches.map((batch) => (
              <option key={batch.id} value={batch.id}>
                {batch.code}
              </option>
            ))}
          </select>
          <FieldError message={state?.errors?.batchId} />
        </label>
      ) : null}
      <MainButton type="submit" disabled={disabled || pending}>
        Create login
      </MainButton>
      {state?.message ? <p className="form-message">{state.message}</p> : null}
      {state?.link ? <p className="invite-link">{state.link}</p> : null}
    </form>
  );
}
