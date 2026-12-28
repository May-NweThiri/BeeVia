def load_school(conn, school_id: str) -> dict:
    with conn.cursor() as cur:
        cur.execute(
            "select closed_weekdays, max_teaching_days_per_week from school_settings where school_id = %s",
            (school_id,),
        )
        settings = cur.fetchone()
        cur.execute("select region from schools where id = %s", (school_id,))
        region = cur.fetchone()[0]
        cur.execute(
            """
            select h.date::text, h.name
            from holidays h
            join holiday_years y on y.school_id = h.school_id and y.region = h.region
              and y.year = extract(year from h.date)::int
            where h.school_id = %s and h.region = %s and y.confirmed_at is not null
            """,
            (school_id, region),
        )
        holidays = [{"date": row[0], "name": row[1]} for row in cur.fetchall()]
        cur.execute(
            """
            select id, name, weekly_hour_limit::float, can_teach_evenings
            from teachers where school_id = %s and active = true
            """,
            (school_id,),
        )
        teachers = []
        for row in cur.fetchall():
            cur.execute(
                "select weekday from teacher_availability where school_id = %s and teacher_id = %s",
                (school_id, row[0]),
            )
            days = [item[0] for item in cur.fetchall()]
            cur.execute(
                "select course_id from teacher_courses where school_id = %s and teacher_id = %s",
                (school_id, row[0]),
            )
            teachers.append(
                {
                    "id": str(row[0]),
                    "name": row[1],
                    "weeklyHourLimit": float(row[2]),
                    "canTeachEvenings": row[3],
                    "availableWeekdays": days,
                    "courseIds": [str(item[0]) for item in cur.fetchall()],
                }
            )
        cur.execute(
            "select id, name, seats from rooms where school_id = %s and active = true order by number",
            (school_id,),
        )
        rooms = [{"id": str(row[0]), "name": row[1], "seats": row[2]} for row in cur.fetchall()]
        cur.execute(
            """
            select id, start_time::text, end_time::text, is_evening
            from time_slots where school_id = %s and active = true order by sort_order
            """,
            (school_id,),
        )
        slots = [
            {"id": str(row[0]), "startTime": row[1], "endTime": row[2], "isEvening": row[3]}
            for row in cur.fetchall()
        ]
        cur.execute(
            """
            select id, name, sessions_per_week, allowed_weekdays, time_options_per_month
            from courses where school_id = %s and active = true
            """,
            (school_id,),
        )
        courses = []
        for row in cur.fetchall():
            course_id = str(row[0])
            cur.execute(
                "select slot_id from course_allowed_slots where school_id = %s and course_id = %s",
                (school_id, course_id),
            )
            allowed_slots = [str(item[0]) for item in cur.fetchall()]
            cur.execute(
                """
                select end_date::text, weekdays, slot_ids
                from course_exceptions where school_id = %s and course_id = %s
                """,
                (school_id, course_id),
            )
            exceptions = [
                {
                    "endDate": item[0],
                    "weekdays": item[1] or [],
                    "slotIds": [str(slot) for slot in (item[2] or [])],
                }
                for item in cur.fetchall()
            ]
            cur.execute(
                "select teacher_id from course_preferred_teachers where school_id = %s and course_id = %s",
                (school_id, course_id),
            )
            courses.append(
                {
                    "id": course_id,
                    "name": row[1],
                    "sessionsPerWeek": row[2],
                    "allowedWeekdays": row[3] or [],
                    "allowedSlotIds": allowed_slots,
                    "timeOptionsPerMonth": row[4],
                    "preferredTeacherIds": [str(item[0]) for item in cur.fetchall()],
                    "exceptions": exceptions,
                }
            )
        cur.execute(
            """
            select id, code, course_id, start_date::text, total_sessions, expected_students
            from batches where school_id = %s and active = true
            """,
            (school_id,),
        )
        batches = [
            {
                "id": str(row[0]),
                "code": row[1],
                "courseId": str(row[2]),
                "startDate": row[3],
                "totalSessions": row[4],
                "expectedStudents": row[5],
            }
            for row in cur.fetchall()
        ]
        cur.execute(
            """
            select id, status from timetable_versions
            where school_id = %s and status in ('draft', 'published')
            """,
            (school_id,),
        )
        versions = {row[1]: str(row[0]) for row in cur.fetchall()}
        start_id = versions.get("draft") or versions.get("published")
        start_placements = []
        if start_id:
            cur.execute(
                """
                select batch_id, teacher_id, room_id, slot_id, weekdays, locked
                from placements where school_id = %s and version_id = %s
                """,
                (school_id, start_id),
            )
            start_placements = [
                {
                    "batchId": str(row[0]),
                    "teacherId": str(row[1]) if row[1] else None,
                    "roomId": str(row[2]) if row[2] else None,
                    "slotId": str(row[3]) if row[3] else None,
                    "weekdays": row[4] or [],
                    "locked": row[5],
                }
                for row in cur.fetchall()
            ]
    return {
        "schoolId": school_id,
        "school": {
            "closedWeekdays": settings[0] if settings else [],
            "maxTeachingDaysPerWeek": settings[1] if settings else 1,
        },
        "holidays": holidays,
        "teachers": teachers,
        "rooms": rooms,
        "slots": slots,
        "courses": courses,
        "batches": batches,
        "startVersionId": start_id,
        "publishedVersionId": versions.get("published"),
        "draftVersionId": versions.get("draft"),
        "startPlacements": start_placements,
    }


def school_fingerprint(data: dict) -> set[str]:
    ids = {data["schoolId"]}
    for key in ("teachers", "rooms", "slots", "courses", "batches"):
        ids.update(item["id"] for item in data[key])
    return ids
