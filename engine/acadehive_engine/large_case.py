def make_large_case(batch_count: int = 107) -> dict:
    slots = [
        {"id": f"s{index}", "startTime": start, "endTime": end, "isEvening": evening}
        for index, (start, end, evening) in enumerate(
            [
                ("09:00", "10:30", False),
                ("11:00", "12:30", False),
                ("13:00", "14:30", False),
                ("15:00", "16:30", False),
                ("17:00", "18:30", True),
            ]
        )
    ]
    rooms = [{"id": f"r{index}", "name": f"Room {index}", "seats": 12} for index in range(1, 7)]
    teachers = [
        {
            "id": f"t{index}",
            "name": f"Teacher {index}",
            "weeklyHourLimit": 25,
            "canTeachEvenings": True,
            "availableWeekdays": [1, 2, 4, 5, 6, 7],
            "courseIds": ["c1", "c2", "c3"],
        }
        for index in range(1, 10)
    ]
    courses = [
        {
            "id": f"c{index}",
            "name": f"Course {index}",
            "sessionsPerWeek": 2,
            "allowedWeekdays": [],
            "allowedSlotIds": [],
            "timeOptionsPerMonth": 2,
            "preferredTeacherIds": [f"t{index}"],
            "exceptions": [],
        }
        for index in range(1, 4)
    ]
    batches = []
    for index in range(batch_count):
        start_day = 4 + (index % 8) * 7
        month = 1 + (start_day - 1) // 28
        day = ((start_day - 1) % 28) + 1
        batches.append(
            {
                "id": f"b{index}",
                "code": f"B-{index + 1:03d}",
                "courseId": f"c{(index % 3) + 1}",
                "startDate": f"2027-{month:02d}-{day:02d}",
                "totalSessions": 8,
                "expectedStudents": 8,
            }
        )
    return {
        "school": {"closedWeekdays": [3], "maxTeachingDaysPerWeek": 4},
        "holidays": [],
        "slots": slots,
        "rooms": rooms,
        "teachers": teachers,
        "courses": courses,
        "batches": batches,
        "startPlacements": [],
    }
