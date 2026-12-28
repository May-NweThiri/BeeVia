"use client";

type RoomSelectProps = {
  rooms: { id: string; name: string }[];
  roomId: string;
  week: string;
  version: string;
};

export function RoomSelect({ rooms, roomId, week, version }: RoomSelectProps) {
  return (
    <form method="get" action="/timetable" className="timetable-room-select">
      <input type="hidden" name="week" value={week} />
      <input type="hidden" name="version" value={version} />
      <label>
        Room
        <select
          name="room"
          defaultValue={roomId}
          onChange={(event) => event.currentTarget.form?.requestSubmit()}
        >
          {rooms.map((room) => (
            <option key={room.id} value={room.id}>
              {room.name}
            </option>
          ))}
        </select>
      </label>
    </form>
  );
}
