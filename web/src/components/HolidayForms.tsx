"use client";

import { useActionState } from "react";
import {
  confirmYearAction,
  loadDraftAction,
  saveHolidayAction,
  type HolidayFormState,
} from "@/app/holidays/actions";
import { FieldError } from "@/components/FieldError";
import { MainButton } from "@/components/MainButton";

export function LoadDraftForm({
  regions,
  region,
  year,
  disabled,
}: {
  regions: { code: string; name: string }[];
  region: string;
  year: number;
  disabled: boolean;
}) {
  const [state, action, pending] = useActionState(loadDraftAction, undefined);
  return (
    <form action={action} className="auth-form">
      <label>
        Region
        <select name="region" defaultValue={state?.values?.region ?? region} disabled={disabled}>
          {regions.map((item) => (
            <option key={item.code} value={item.code}>
              {item.name}
            </option>
          ))}
        </select>
        <FieldError message={state?.errors?.region} />
      </label>
      <label>
        Year
        <select name="year" defaultValue={state?.values?.year ?? String(year)} disabled={disabled}>
          <option value="2026">2026</option>
          <option value="2027">2027</option>
          <option value="2028">2028</option>
        </select>
        <FieldError message={state?.errors?.year} />
      </label>
      {state?.message ? <p className="form-message">{state.message}</p> : null}
      <MainButton type="submit" disabled={disabled || pending}>
        Load draft list
      </MainButton>
    </form>
  );
}

export function HolidayEditForm({
  holiday,
  disabled,
}: {
  holiday?: { id: string; date: string; name: string; status: string };
  disabled: boolean;
}) {
  const [state, action, pending] = useActionState(saveHolidayAction, undefined as HolidayFormState | undefined);
  return (
    <form action={action} className="auth-form holiday-edit">
      {holiday ? <input type="hidden" name="id" value={holiday.id} /> : null}
      <label>
        Date
        <input name="date" type="date" defaultValue={state?.values?.date ?? holiday?.date ?? ""} disabled={disabled} />
        <FieldError message={state?.errors?.date} />
      </label>
      <label>
        Name
        <input name="name" defaultValue={state?.values?.name ?? holiday?.name ?? ""} disabled={disabled} />
        <FieldError message={state?.errors?.name} />
      </label>
      <label>
        Kind
        <select name="status" defaultValue={state?.values?.status ?? holiday?.status ?? "confirmed"} disabled={disabled}>
          <option value="confirmed">Holiday</option>
          <option value="estimated">Estimated</option>
          <option value="school_closing_day">School closing day</option>
        </select>
      </label>
      {state?.message ? <p className="form-message">{state.message}</p> : null}
      <MainButton type="submit" disabled={disabled || pending}>
        {holiday ? "Save holiday" : "Add holiday"}
      </MainButton>
    </form>
  );
}

export function ConfirmYearForm({ year, disabled }: { year: number; disabled: boolean }) {
  const [state, action, pending] = useActionState(confirmYearAction, undefined);
  return (
    <form action={action}>
      <input type="hidden" name="year" value={year} />
      {state?.message ? <p className="form-message">{state.message}</p> : null}
      <MainButton type="submit" disabled={disabled || pending}>
        Confirm this year
      </MainButton>
    </form>
  );
}
