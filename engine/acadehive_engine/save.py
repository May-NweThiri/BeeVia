import json
from uuid import uuid4

from .check import check_timetable, sessions_from_placements


def changes_from_start(data: dict, placements: list[dict]) -> list[str]:
    start = {item["batchId"]: item for item in data.get("startPlacements") or []}
    batches = {item["id"]: item for item in data["batches"]}
    teachers = {item["id"]: item["name"] for item in data["teachers"]}
    rooms = {item["id"]: item["name"] for item in data["rooms"]}
    slots = {item["id"]: item for item in data["slots"]}
    sentences = []
    for placement in placements:
        batch = batches[placement["batchId"]]
        previous = start.get(placement["batchId"])
        if not placement.get("teacherId"):
            if previous and previous.get("teacherId"):
                sentences.append(f"{batch['code']} no longer has a place.")
            continue
        slot = slots[placement["slotId"]]
        time = f"{slot['startTime'][:5]}–{slot['endTime'][:5]}"
        teacher = teachers[placement["teacherId"]]
        room = rooms[placement["roomId"]]
        if not previous or not previous.get("teacherId"):
            sentences.append(f"{batch['code']} is now with {teacher} in {room} at {time}.")
            continue
        if (
            previous.get("teacherId") != placement["teacherId"]
            or previous.get("roomId") != placement["roomId"]
            or previous.get("slotId") != placement["slotId"]
            or list(previous.get("weekdays") or []) != list(placement.get("weekdays") or [])
        ):
            sentences.append(f"{batch['code']} moved to {teacher} in {room} at {time}.")
    return sentences


def save_draft(conn, data: dict, result: dict, created_by: str) -> str:
    check_data = {
        **data,
        "placements": result["placements"],
        "lockedFromStart": [item for item in data.get("startPlacements") or [] if item.get("locked")],
    }
    problems = check_timetable(check_data)
    if problems:
        raise RuntimeError("The checker found a problem, so the draft was not saved.")
    sessions = sessions_from_placements(check_data)
    school_id = data["schoolId"]
    with conn.cursor() as cur:
        published_id = data.get("publishedVersionId")
        draft_id = data.get("draftVersionId")
        if draft_id:
            cur.execute("delete from sessions where school_id = %s and version_id = %s", (school_id, draft_id))
            cur.execute("delete from placements where school_id = %s and version_id = %s", (school_id, draft_id))
        else:
            draft_id = str(uuid4())
            cur.execute(
                """
                insert into timetable_versions (id, school_id, name, status, created_by)
                values (%s, %s, %s, 'draft', %s)
                """,
                (draft_id, school_id, "Built draft", created_by),
            )
        if published_id:
            cur.execute(
                "select status from timetable_versions where id = %s and school_id = %s",
                (published_id, school_id),
            )
            row = cur.fetchone()
            if not row or row[0] != "published":
                raise RuntimeError("The published timetable changed during the build.")
        for placement in result["placements"]:
            cur.execute(
                """
                insert into placements (
                  school_id, version_id, batch_id, teacher_id, room_id, slot_id, weekdays, locked, unplaced_reason
                ) values (%s, %s, %s, %s, %s, %s, %s, %s, %s)
                """,
                (
                    school_id,
                    draft_id,
                    placement["batchId"],
                    placement.get("teacherId"),
                    placement.get("roomId"),
                    placement.get("slotId"),
                    placement.get("weekdays") or [],
                    placement.get("locked") or False,
                    placement.get("unplacedReason"),
                ),
            )
        for session in sessions:
            cur.execute(
                """
                insert into sessions (school_id, version_id, batch_id, date, slot_id, teacher_id, room_id, status)
                values (%s, %s, %s, %s, %s, %s, %s, 'planned')
                """,
                (
                    school_id,
                    draft_id,
                    session["batchId"],
                    session["date"],
                    session["slotId"],
                    session["teacherId"],
                    session["roomId"],
                ),
            )
        if published_id:
            cur.execute(
                "select status from timetable_versions where id = %s",
                (published_id,),
            )
            if cur.fetchone()[0] != "published":
                raise RuntimeError("The engine must not change the published timetable.")
    conn.commit()
    return draft_id


def result_payload(data: dict, result: dict, version_id: str) -> dict:
    return {
        "placed": result["placed"],
        "total": result["total"],
        "unplaced": result["unplaced"],
        "changes": changes_from_start(data, result["placements"]),
        "versionId": version_id,
        "summary": f"{result['placed']} of {result['total']} batches have a place",
    }


def dumps(value) -> str:
    return json.dumps(value)
