"use client";

import { useActionState, useEffect, useState, type ReactNode } from "react";
import {
  confirmOfficialDayAction,
  confirmYearAction,
  loadDraftAction,
  removeHolidayAction,
  saveHolidayAction,
  type HolidayFormState,
} from "@/app/holidays/actions";
import { FieldError } from "@/components/FieldError";
import { MainButton } from "@/components/MainButton";
import { MONTHS } from "@/lib/holiday-dates";

function kindLabel(status: string) {
  if (status === "estimated") return "Estimated";
  if (status === "school_closing_day") return "School closing day";
  return "Holiday";
}

function showDate(iso: string) {
  const [year, month, day] = iso.split("-").map(Number);
  return `${day} ${MONTHS[month - 1]} ${year}`;
}

function HolidayNotice({ state }: { state?: HolidayFormState }) {
  const [hiddenFor, setHiddenFor] = useState<HolidayFormState>();
  const message = state?.message;
  const visible = Boolean(message) && hiddenFor !== state;

  useEffect(() => {
    if (!state?.ok || !state.message) return;
    const timer = window.setTimeout(() => setHiddenFor(state), 5000);
    return () => window.clearTimeout(timer);
  }, [state]);

  return (
    <p className="form-message holiday-notice" aria-live="polite">
      {visible && message ? message : ""}
    </p>
  );
}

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
  const fieldError = state?.errors?.region || state?.errors?.year;
  const note = fieldError || state?.message || "";
  return (
    <form action={action} className="auth-form">
      <input type="hidden" name="currentYear" value={year} />
      <label>
        Region
        <select name="region" defaultValue={state?.values?.region ?? region} disabled={disabled}>
          {regions.map((item) => (
            <option key={item.code} value={item.code}>
              {item.name}
            </option>
          ))}
        </select>
      </label>
      <label>
        Year
        <select name="year" defaultValue={state?.values?.year ?? String(year)} disabled={disabled}>
          <option value="2026">2026</option>
          <option value="2027">2027</option>
          <option value="2028">2028</option>
        </select>
      </label>
      <MainButton type="submit" disabled={disabled || pending}>
        Load draft list
      </MainButton>
      <p className={`holiday-notice ${fieldError ? "field-error" : "form-message"}`} aria-live="polite">
        {note}
      </p>
    </form>
  );
}

export function ConfirmOfficialDayForm({
  year,
  date,
  name,
  disabled,
}: {
  year: number;
  date: string;
  name: string;
  disabled: boolean;
}) {
  const [state, action, pending] = useActionState(confirmOfficialDayAction, undefined);
  return (
    <form action={action}>
      <input type="hidden" name="year" value={year} />
      <input type="hidden" name="date" value={date} />
      <input type="hidden" name="name" value={name} />
      <MainButton type="submit" disabled={disabled || pending}>
        Confirm
      </MainButton>
      <HolidayNotice state={state} />
    </form>
  );
}

export function HolidayEditForm({
  holiday,
  disabled,
  remove,
}: {
  holiday?: { id: string; date: string; name: string; status: string; confirmed?: boolean };
  disabled: boolean;
  remove?: ReactNode;
}) {
  const [state, action, pending] = useActionState(saveHolidayAction, undefined as HolidayFormState | undefined);
  const [editing, setEditing] = useState(false);
  const [savedState, setSavedState] = useState<HolidayFormState>();
  if (state?.ok && savedState !== state) {
    setSavedState(state);
    setEditing(false);
  }
  const unconfirmed = Boolean(holiday) && holiday?.confirmed === false;
  const viewing = Boolean(holiday?.confirmed) && !editing && !state?.errors;

  return (
    <>
      {holiday && viewing ? (
        <div className="holiday-view">
          <p>
            <span>Date</span>
            <strong>{showDate(holiday.date)}</strong>
          </p>
          <p>
            <span>Name</span>
            <strong>{holiday.name}</strong>
          </p>
          <p>
            <span>Kind</span>
            <strong>{kindLabel(holiday.status)}</strong>
          </p>
          <div className="holiday-actions">
            <button type="button" className="choice-button" disabled={disabled} onClick={() => setEditing(true)}>
              Edit
            </button>
            <form action={removeHolidayAction}>
              <input type="hidden" name="id" value={holiday.id} />
              <button type="submit" className="choice-button" disabled={disabled}>
                Remove
              </button>
            </form>
          </div>
        </div>
      ) : (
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
          <div className="holiday-actions">
            <MainButton type="submit" disabled={disabled || pending}>
              {unconfirmed ? "Confirm" : holiday ? "Save" : "Add holiday"}
            </MainButton>
            {holiday?.confirmed ? (
              <button type="button" className="choice-button" disabled={disabled || pending} onClick={() => setEditing(false)}>
                Cancel
              </button>
            ) : (
              remove
            )}
          </div>
        </form>
      )}
      <HolidayNotice state={state} />
    </>
  );
}

export function ConfirmYearForm({
  year, disabled, addOfficial = false,
}: { year: number; disabled: boolean; addOfficial?: boolean }) {
  const [state, action, pending] = useActionState(confirmYearAction, undefined);
  return (
    <form action={action}>
      <input type="hidden" name="year" value={year} />
      {addOfficial ? <input type="hidden" name="addOfficial" value="yes" /> : null}
      <MainButton type="submit" disabled={disabled || pending}>
        {addOfficial ? "Confirm additional Myanmar holidays" : "Confirm this year"}
      </MainButton>
      {state?.message ? <p className="form-message">{state.message}</p> : null}
    </form>
  );
}
