from itertools import combinations

from .check import check_placement, course_allows
from .dates import iso_weekday, make_session_dates


NO_TEACHER = "no teacher hired for this course"
MORE_HOURS = "more teacher hours needed"
NO_ROOM = "no room or time free"


def unplaced_reason(batch: dict, data: dict) -> str:
    teachers = [teacher for teacher in data["teachers"] if batch["courseId"] in teacher["courseIds"]]
    if not teachers:
        return NO_TEACHER
    rooms = [room for room in data["rooms"] if room["seats"] >= batch["expectedStudents"]]
    if not rooms:
        return NO_ROOM
    if _teacher_can_take_alone(batch, data, teachers):
        return NO_ROOM
    return MORE_HOURS


def _teacher_can_take_alone(batch: dict, data: dict, teachers: list[dict]) -> bool:
    course = next(item for item in data["courses"] if item["id"] == batch["courseId"])
    holidays = {item["date"] if isinstance(item, dict) else item for item in data.get("holidays") or []}
    holiday_rows = [{"date": day, "name": ""} for day in holidays]
    settings = {
        "closedWeekdays": data["school"]["closedWeekdays"],
        "maxTeachingDaysPerWeek": data["school"]["maxTeachingDaysPerWeek"],
    }
    rooms = [room for room in data["rooms"] if room["seats"] >= batch["expectedStudents"]]
    if not rooms:
        return False
    days = _candidate_days(course, data["school"]["closedWeekdays"])
    if len(days) < course["sessionsPerWeek"]:
        return False
    for teacher in teachers:
        teacher_days = [day for day in days if day in teacher["availableWeekdays"]]
        if len(teacher_days) < course["sessionsPerWeek"]:
            continue
        for weekdays in combinations(teacher_days, course["sessionsPerWeek"]):
            dates = make_session_dates(
                batch["startDate"],
                list(weekdays),
                batch["totalSessions"],
                data["school"]["closedWeekdays"],
                holidays,
            )
            if len(dates) != batch["totalSessions"]:
                continue
            finish = dates[-1]
            for slot in data["slots"]:
                if any(not course_allows(course, slot["id"], iso_weekday(day), finish) for day in dates):
                    continue
                problems = check_placement(
                    teacher,
                    rooms[0],
                    batch["courseId"],
                    dates,
                    slot,
                    batch["expectedStudents"],
                    settings,
                    holiday_rows,
                    [],
                    batch["id"],
                )
                if not problems:
                    return True
    return False


def _candidate_days(course: dict, closed: list[int]) -> list[int]:
    allowed = course.get("allowedWeekdays") or []
    extra = []
    for exception in course.get("exceptions") or []:
        extra.extend(exception.get("weekdays") or [])
    days = allowed or [1, 2, 3, 4, 5, 6, 7]
    return [day for day in sorted(set(days + extra)) if day not in closed]
