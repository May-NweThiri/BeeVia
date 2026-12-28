"use client";

type ClassChoiceFormProps = {
  week: string;
  room: string;
  version: string;
  date: string;
  slot: string;
  scope: string;
  sessionId: string | null;
  batchId: string;
  classes: { id: string; batchId: string; label: string; sessionId: string | null }[];
};

export function ClassChoiceForm({
  week,
  room,
  version,
  date,
  slot,
  scope,
  sessionId,
  batchId,
  classes,
}: ClassChoiceFormProps) {
  return (
    <form method="get" action="/find-free" className="find-free-class">
      <input type="hidden" name="week" value={week} />
      <input type="hidden" name="room" value={room} />
      <input type="hidden" name="version" value={version} />
      <input type="hidden" name="date" value={date} />
      <input type="hidden" name="slot" value={slot} />
      <input type="hidden" name="scope" value={scope} />
      <label>
        Which class?
        <select
          name="batch"
          defaultValue={batchId}
          onChange={(event) => {
            const chosen = classes.find((item) => item.batchId === event.currentTarget.value);
            const session = event.currentTarget.form?.elements.namedItem("session");
            if (session instanceof HTMLInputElement) session.value = chosen?.sessionId ?? "";
            event.currentTarget.form?.requestSubmit();
          }}
        >
          <option value="">Choose a class</option>
          {classes.map((item) => (
            <option key={item.id} value={item.batchId}>
              {item.label}
            </option>
          ))}
        </select>
      </label>
      <input type="hidden" name="session" defaultValue={sessionId ?? ""} />
      <button type="submit" className="choice-button">
        Show
      </button>
    </form>
  );
}
