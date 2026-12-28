"use client";

import { useState } from "react";
import { deleteClassAction } from "@/app/add-class/actions";

export function DeleteClassButton({
  batchId,
  label,
  disabled,
}: {
  batchId: string;
  label: string;
  disabled: boolean;
}) {
  const [confirm, setConfirm] = useState(false);
  if (!confirm) {
    return (
      <button type="button" className="choice-button" disabled={disabled} onClick={() => setConfirm(true)}>
        Delete
      </button>
    );
  }
  return (
    <form action={deleteClassAction} className="choice-row">
      <input type="hidden" name="batchId" value={batchId} />
      <p>Delete {label}?</p>
      <button type="submit" className="choice-button" disabled={disabled}>
        Yes, delete
      </button>
      <button type="button" className="choice-button" onClick={() => setConfirm(false)}>
        Keep
      </button>
    </form>
  );
}
