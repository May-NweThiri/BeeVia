from acadehive_engine.check import check_timetable
from acadehive_engine.reasons import MORE_HOURS, NO_ROOM, NO_TEACHER
from acadehive_engine.solve import solve_timetable


def school(**overrides):
    data = {
        "school": {"closedWeekdays": [3], "maxTeachingDaysPerWeek": 4},
        "holidays": [],
        "slots": [
            {"id": "s1", "startTime": "09:00", "endTime": "10:30", "isEvening": False},
            {"id": "s2", "startTime": "11:00", "endTime": "12:30", "isEvening": False},
        ],
        "rooms": [{"id": "r1", "name": "Room 1", "seats": 12}],
        "teachers": [
            {
                "id": "t1",
                "name": "Daw Hnin",
                "weeklyHourLimit": 25,
                "canTeachEvenings": True,
                "availableWeekdays": [1, 2, 4, 5],
                "courseIds": ["c1"],
            }
        ],
        "courses": [
            {
                "id": "c1",
                "name": "Architecture Drawing",
                "sessionsPerWeek": 2,
                "allowedWeekdays": [],
                "allowedSlotIds": [],
                "timeOptionsPerMonth": 2,
                "preferredTeacherIds": [],
                "exceptions": [],
            }
        ],
        "batches": [
            {
                "id": "b1",
                "code": "AD-A",
                "courseId": "c1",
                "startDate": "2027-01-04",
                "totalSessions": 2,
                "expectedStudents": 8,
            }
        ],
        "startPlacements": [],
    }
    data.update(overrides)
    return data


def test_small_known_answer():
    result = solve_timetable(school(), time_limit_seconds=10)
    assert result["placed"] == 1
    assert result["problems"] == []
    placement = result["placements"][0]
    assert placement["teacherId"] == "t1"
    assert placement["roomId"] == "r1"
    assert len(placement["weekdays"]) == 2


def test_impossible_no_teacher():
    data = school()
    data["teachers"][0]["courseIds"] = []
    result = solve_timetable(data, time_limit_seconds=5)
    assert result["placed"] == 0
    assert result["unplaced"][0]["reason"] == NO_TEACHER


def test_impossible_more_hours():
    data = school()
    data["teachers"][0]["weeklyHourLimit"] = 1
    result = solve_timetable(data, time_limit_seconds=5)
    assert result["placed"] == 0
    assert result["unplaced"][0]["reason"] == MORE_HOURS


def test_impossible_no_room():
    data = school()
    data["rooms"][0]["seats"] = 2
    result = solve_timetable(data, time_limit_seconds=5)
    assert result["placed"] == 0
    assert result["unplaced"][0]["reason"] == NO_ROOM


def test_locked_classes_stay():
    data = school()
    data["startPlacements"] = [
        {
            "batchId": "b1",
            "teacherId": "t1",
            "roomId": "r1",
            "slotId": "s2",
            "weekdays": [2, 5],
            "locked": True,
        }
    ]
    result = solve_timetable(data, time_limit_seconds=10)
    placement = result["placements"][0]
    assert placement["slotId"] == "s2"
    assert placement["weekdays"] == [2, 5]
    assert check_timetable({**data, "placements": result["placements"], "lockedFromStart": data["startPlacements"]}) == []


def test_thingyan_batch_skips_holiday():
    data = school()
    data["holidays"] = [{"date": f"2027-04-{day}", "name": "Thingyan"} for day in range(10, 19)]
    data["batches"][0]["startDate"] = "2027-04-05"
    data["batches"][0]["totalSessions"] = 4
    result = solve_timetable(data, time_limit_seconds=10)
    assert result["placed"] == 1
    checked = {**data, "placements": result["placements"]}
    assert check_timetable(checked) == []
