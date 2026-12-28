from .dates import iso_weekday, make_session_dates, slot_hours, week_start


def course_allows(course: dict, slot_id: str, weekday: int, finish_date: str) -> bool:
    allowed_days = course.get("allowedWeekdays") or []
    allowed_slots = course.get("allowedSlotIds") or []
    weekday_ok = not allowed_days or weekday in allowed_days
    slot_ok = not allowed_slots or slot_id in allowed_slots
    if weekday_ok and slot_ok:
        return True
    for exception in course.get("exceptions") or []:
        if finish_date > exception["endDate"]:
            continue
        extra_days = exception.get("weekdays") or []
        extra_slots = exception.get("slotIds") or []
        weekday_granted = weekday_ok or not extra_days or weekday in extra_days
        slot_granted = slot_ok or not extra_slots or slot_id in extra_slots
        if not weekday_granted or not slot_granted:
            continue
        if not weekday_ok and extra_slots and slot_id not in extra_slots:
            continue
        if not slot_ok and extra_days and weekday not in extra_days:
            continue
        return True
    return False


def check_placement(teacher, room, course_id, dates, slot, students, settings, holidays, sessions, ignore_batch_id=None):
    problems = []
    holiday_dates = {item["date"] for item in holidays}
    others = [session for session in sessions if session["batchId"] != ignore_batch_id]
    hours = slot_hours(slot["startTime"], slot["endTime"])

    if course_id not in teacher["courseIds"]:
        problems.append("teacher_cannot_teach_course")
    if slot["isEvening"] and not teacher["canTeachEvenings"]:
        problems.append("teacher_no_evening")
    if students > room["seats"]:
        problems.append("too_many_students")

    for day in dates:
        weekday = iso_weekday(day)
        if day in holiday_dates or weekday in settings["closedWeekdays"]:
            problems.append("holiday_or_closed")
        if weekday not in teacher["availableWeekdays"]:
            problems.append("teacher_unavailable")
        if any(
            session["date"] == day and session["slotId"] == slot["id"] and session["teacherId"] == teacher["id"]
            for session in others
        ):
            problems.append("teacher_busy")
        if any(
            session["date"] == day and session["slotId"] == slot["id"] and session["roomId"] == room["id"]
            for session in others
        ):
            problems.append("room_busy")

    weeks = {week_start(day) for day in dates}
    for start in weeks:
        week_dates = [day for day in dates if week_start(day) == start]
        existing = [
            session
            for session in others
            if session["teacherId"] == teacher["id"] and week_start(session["date"]) == start
        ]
        teaching_days = {session["date"] for session in existing} | set(week_dates)
        if len(teaching_days) > settings["maxTeachingDaysPerWeek"]:
            problems.append("too_many_teaching_days")
        placed_hours = sum(session["hours"] for session in existing)
        next_hours = round(placed_hours + hours * len(week_dates), 2)
        if next_hours > teacher["weeklyHourLimit"]:
            problems.append("over_hour_limit")
    return problems


def check_timetable(data: dict) -> list[dict]:
    problems = []
    teachers = {item["id"]: item for item in data["teachers"]}
    rooms = {item["id"]: item for item in data["rooms"]}
    slots = {item["id"]: item for item in data["slots"]}
    courses = {item["id"]: item for item in data["courses"]}
    batches = {item["id"]: item for item in data["batches"]}
    holidays = data.get("holidays") or []
    holiday_dates = {item["date"] if isinstance(item, dict) else item for item in holidays}
    holiday_rows = [{"date": day, "name": ""} for day in holiday_dates]
    sessions = []

    for placement in data["placements"]:
        batch = batches.get(placement["batchId"])
        if not batch:
            problems.append({"batchCode": placement["batchId"], "message": "missing batch"})
            continue
        if not placement.get("teacherId") or not placement.get("roomId") or not placement.get("slotId"):
            continue
        teacher = teachers.get(placement["teacherId"])
        room = rooms.get(placement["roomId"])
        slot = slots.get(placement["slotId"])
        course = courses.get(batch["courseId"])
        if not teacher or not room or not slot or not course:
            problems.append({"batchCode": batch["code"], "message": "unknown resource"})
            continue
        if len(placement.get("weekdays") or []) != course["sessionsPerWeek"]:
            problems.append({"batchCode": batch["code"], "message": "weekdays"})
        dates = make_session_dates(
            batch["startDate"],
            placement["weekdays"],
            batch["totalSessions"],
            data["school"]["closedWeekdays"],
            holiday_dates,
        )
        if len(dates) != batch["totalSessions"]:
            problems.append({"batchCode": batch["code"], "message": "dates"})
        if any(not course_allows(course, slot["id"], iso_weekday(day), dates[-1]) for day in dates):
            problems.append({"batchCode": batch["code"], "message": "course_rule"})
        hours = slot_hours(slot["startTime"], slot["endTime"])
        for day in dates:
            sessions.append(
                {
                    "date": day,
                    "slotId": slot["id"],
                    "teacherId": teacher["id"],
                    "roomId": room["id"],
                    "batchId": batch["id"],
                    "hours": hours,
                }
            )

    settings = {
        "closedWeekdays": data["school"]["closedWeekdays"],
        "maxTeachingDaysPerWeek": data["school"]["maxTeachingDaysPerWeek"],
    }
    for placement in data["placements"]:
        batch = batches.get(placement["batchId"])
        if not batch or not placement.get("teacherId"):
            continue
        teacher = teachers[placement["teacherId"]]
        room = rooms[placement["roomId"]]
        slot = slots[placement["slotId"]]
        dates = [session["date"] for session in sessions if session["batchId"] == batch["id"]]
        found = check_placement(
            teacher,
            room,
            batch["courseId"],
            dates,
            slot,
            batch["expectedStudents"],
            settings,
            holiday_rows,
            sessions,
            batch["id"],
        )
        for code in found:
            problems.append({"batchCode": batch["code"], "message": code})

    for locked in data.get("lockedFromStart") or []:
        if not locked.get("locked") or not locked.get("teacherId"):
            continue
        now = next((item for item in data["placements"] if item["batchId"] == locked["batchId"]), None)
        batch = batches.get(locked["batchId"])
        if (
            not now
            or now.get("teacherId") != locked.get("teacherId")
            or now.get("roomId") != locked.get("roomId")
            or now.get("slotId") != locked.get("slotId")
            or list(now.get("weekdays") or []) != list(locked.get("weekdays") or [])
        ):
            problems.append({"batchCode": batch["code"] if batch else locked["batchId"], "message": "locked"})
    return problems


def sessions_from_placements(data: dict) -> list[dict]:
    holiday_dates = {item["date"] if isinstance(item, dict) else item for item in data.get("holidays") or []}
    rows = []
    batches = {item["id"]: item for item in data["batches"]}
    for placement in data["placements"]:
        batch = batches.get(placement["batchId"])
        if not batch or not placement.get("teacherId"):
            continue
        dates = make_session_dates(
            batch["startDate"],
            placement["weekdays"],
            batch["totalSessions"],
            data["school"]["closedWeekdays"],
            holiday_dates,
        )
        for day in dates:
            rows.append(
                {
                    "batchId": batch["id"],
                    "date": day,
                    "slotId": placement["slotId"],
                    "teacherId": placement["teacherId"],
                    "roomId": placement["roomId"],
                }
            )
    return rows
