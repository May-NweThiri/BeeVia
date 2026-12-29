"use client";

import { useActionState } from "react";
import { makeInactiveAction } from "@/app/setup/actions";

export function InactiveButton({
  kind,
  id,
  disabled,
  label = "Make inactive",
}: {
  kind: string;
  id: string;
  disabled: boolean;
  label?: string;
}) {
  const [state, action, pending] = useActionState(makeInactiveAction, undefined);
  return (
    <form action={action} className="inline-action">
      <input type="hidden" name="kind" value={kind} />
      <input type="hidden" name="id" value={id} />
      {state?.needsConfirm ? <input type="hidden" name="confirm" value="yes" /> : null}
      <button type="submit" className="choice-button" disabled={disabled || pending}>
        {state?.needsConfirm ? "Yes, delete" : label}
      </button>
      {state?.message ? <p className="form-message">{confirmMessage(label, state.message)}</p> : null}
    </form>
  );
}

function confirmMessage(label: string, message: string) {
  if (label !== "Delete") return message;
  if (message === "Made inactive.") return "Deleted.";
  if (message.includes("in use")) return "This is in use. Delete it?";
  if (message.includes("inactive")) return "Delete this?";
  return message;
}
