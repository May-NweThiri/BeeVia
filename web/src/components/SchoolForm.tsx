"use client";

import { useActionState, useState } from "react";
import { saveSchoolAction } from "@/app/setup/actions";
import { ChoiceButton } from "@/components/ChoiceButton";
import { FieldError } from "@/components/FieldError";
import { MainButton } from "@/components/MainButton";
import { nextClassTime } from "@/lib/class-times";
import { WEEKDAYS } from "@/lib/weekdays";

type Slot = { id?: string; start: string; end: string; evening: boolean };

export function SchoolForm({
  name,
  timeZone,
  region,
  regions,
  closed,
  maxDays,
  slots,
  disabled,
}: {
  name: string;
  timeZone: string;
  region: string;
  regions: { code: string; name: string }[];
  closed: number[];
  maxDays: number;
  slots: Slot[];
  disabled: boolean;
}) {
  const readySlots = slots.map((slot) => ({
    ...slot,
    start: slot.start.slice(0, 5),
    end: slot.end.slice(0, 5),
  }));
  const [state, action, pending] = useActionState(saveSchoolAction, undefined);
  const [closedDays, setClosedDays] = useState(closed);
  const [times, setTimes] = useState(readySlots.length ? readySlots : [{ start: "09:00", end: "10:30", evening: false }]);

  return (
    <form action={action} className="auth-form">
      <label>
        Name
        <input name="name" defaultValue={state?.values?.name ?? name} disabled={disabled} />
        <FieldError message={state?.errors?.name} />
      </label>
      <label>
        Time zone
        <input name="timeZone" defaultValue={state?.values?.timeZone ?? timeZone} disabled={disabled} />
        <FieldError message={state?.errors?.timeZone} />
      </label>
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
      <fieldset>
        <legend>Closed days</legend>
        <div className="choice-row">
          {WEEKDAYS.map((day) => (
            <ChoiceButton
              key={day.n}
              selected={closedDays.includes(day.n)}
              disabled={disabled}
              onClick={() =>
                setClosedDays((current) =>
                  current.includes(day.n) ? current.filter((item) => item !== day.n) : [...current, day.n],
                )
              }
            >
              {day.label}
            </ChoiceButton>
          ))}
        </div>
        {closedDays.map((day) => (
          <input key={day} type="hidden" name="closed" value={day} />
        ))}
      </fieldset>
      <label>
        Most teaching days a week
        <input name="maxDays" type="number" min={1} defaultValue={state?.values?.maxDays ?? maxDays} disabled={disabled} />
        <FieldError message={state?.errors?.maxDays} />
      </label>
      <fieldset className="slot-list">
        <legend>Class times</legend>
        <FieldError message={state?.errors?.slots} />
        {times.map((slot, index) => (
          <div key={slot.id ?? `new-${index}`} className="slot-row">
            <input type="hidden" name={`slotId${index}`} value={slot.id ?? ""} />
            <p className="slot-row-title">Class {index + 1}</p>
            <div className="slot-times">
              <label>
                Start
                <input
                  name={`slotStart${index}`}
                  type="time"
                  value={slot.start}
                  disabled={disabled}
                  onChange={(event) =>
                    setTimes((current) => current.map((item, i) => (i === index ? { ...item, start: event.target.value } : item)))
                  }
                />
              </label>
              <label>
                End
                <input
                  name={`slotEnd${index}`}
                  type="time"
                  value={slot.end}
                  disabled={disabled}
                  onChange={(event) =>
                    setTimes((current) => current.map((item, i) => (i === index ? { ...item, end: event.target.value } : item)))
                  }
                />
              </label>
            </div>
            <input type="hidden" name={`slotEvening${index}`} value={slot.evening ? "yes" : "no"} />
          </div>
        ))}
        <input type="hidden" name="slotCount" value={times.length} />
        <button
          type="button"
          className="choice-button add-slot"
          disabled={disabled}
          onClick={() => setTimes((current) => [...current, nextClassTime(current)])}
        >
          Add a class time
        </button>
      </fieldset>
      {state?.needsConfirm ? <input type="hidden" name="confirm" value="yes" /> : null}
      <MainButton type="submit" disabled={disabled || pending}>
        {state?.needsConfirm ? "Save and leave the classes" : "Save"}
      </MainButton>
      {state?.needsConfirm ? (
        <div className="card">
          <p>These planned classes may be affected. They will not be moved.</p>
          <ul>
            {state.sessions?.map((session) => (
              <li key={session}>{session}</li>
            ))}
          </ul>
        </div>
      ) : null}
      {state?.message ? <p className="form-message">{state.message}</p> : null}
    </form>
  );
}
