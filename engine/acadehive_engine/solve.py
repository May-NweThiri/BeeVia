import time
from itertools import combinations

from ortools.sat.python import cp_model

from .check import check_timetable, course_allows
from .dates import iso_weekday, make_session_dates, slot_hours, week_start
from .reasons import unplaced_reason


def solve_timetable(data: dict, time_limit_seconds: float = 300, cancelled=None) -> dict:
    started = time.perf_counter()
    model = cp_model.CpModel()
    courses = {item["id"]: item for item in data["courses"]}
    teachers = {item["id"]: item for item in data["teachers"]}
    slots = {item["id"]: item for item in data["slots"]}
    start = {item["batchId"]: item for item in data.get("startPlacements") or []}
    locked = {
        item["batchId"]: item
        for item in data.get("startPlacements") or []
        if item.get("locked") and item.get("teacherId")
    }
    holidays = {item["date"] if isinstance(item, dict) else item for item in data.get("holidays") or []}
    closed = data["school"]["closedWeekdays"]

    options_by_batch: dict[str, list[dict]] = {}
    choose: dict[tuple[str, int], cp_model.IntVar] = {}
    room_choice: dict[tuple[str, str], cp_model.IntVar] = {}
    placed: dict[str, cp_model.IntVar] = {}
    rooms_for_batch: dict[str, list[dict]] = {}

    for batch in data["batches"]:
        course = courses[batch["courseId"]]
        lock = locked.get(batch["id"])
        options = _options_for_batch(batch, course, data, holidays, closed, lock)
        rooms = (
            [room for room in data["rooms"] if room["id"] == lock["roomId"]]
            if lock
            else [room for room in data["rooms"] if room["seats"] >= batch["expectedStudents"]]
        )
        options_by_batch[batch["id"]] = options
        rooms_for_batch[batch["id"]] = rooms
        placed[batch["id"]] = model.new_bool_var(f"placed_{batch['id']}")
        if not options or not rooms:
            model.add(placed[batch["id"]] == 0)
            continue
        vars_for_batch = []
        for index, option in enumerate(options):
            var = model.new_bool_var(f"c_{batch['id']}_{index}")
            choose[(batch["id"], index)] = var
            vars_for_batch.append(var)
            option["dates"] = make_session_dates(
                batch["startDate"],
                option["weekdays"],
                batch["totalSessions"],
                closed,
                holidays,
            )
            option["hours"] = slot_hours(slots[option["slotId"]]["startTime"], slots[option["slotId"]]["endTime"])
        model.add(sum(vars_for_batch) == placed[batch["id"]])
        room_vars = []
        for room in rooms:
            var = model.new_bool_var(f"r_{batch['id']}_{room['id']}")
            room_choice[(batch["id"], room["id"])] = var
            room_vars.append(var)
        model.add(sum(room_vars) == placed[batch["id"]])
        if lock:
            model.add(placed[batch["id"]] == 1)

    _add_teacher_clashes(model, data, options_by_batch, choose)
    _add_room_clashes(model, data, options_by_batch, choose, room_choice, rooms_for_batch)
    _add_teacher_limits(model, data, options_by_batch, choose, teachers)

    objective = []
    for batch in data["batches"]:
        objective.append(placed[batch["id"]] * 1_000_000)
        previous = start.get(batch["id"])
        course = courses[batch["courseId"]]
        for index, option in enumerate(options_by_batch[batch["id"]]):
            var = choose.get((batch["id"], index))
            if var is None:
                continue
            if option["teacherId"] in (course.get("preferredTeacherIds") or []):
                objective.append(var * 100)
            if previous and previous.get("teacherId"):
                same = (
                    previous.get("teacherId") == option["teacherId"]
                    and previous.get("slotId") == option["slotId"]
                    and list(previous.get("weekdays") or []) == option["weekdays"]
                )
                if same:
                    objective.append(var * 1)
        if previous and previous.get("roomId") and (batch["id"], previous["roomId"]) in room_choice:
            objective.append(room_choice[(batch["id"], previous["roomId"])] * 1)

    for var in _time_option_vars(model, data, options_by_batch, choose):
        objective.append(var * 10_000)

    _add_greedy_hints(model, data, options_by_batch, choose, room_choice, rooms_for_batch, placed)
    model.maximize(sum(objective) if objective else 0)

    solver = cp_model.CpSolver()
    remaining = max(1.0, float(time_limit_seconds) - (time.perf_counter() - started) - 20)
    solver.parameters.max_time_in_seconds = remaining
    solver.parameters.num_search_workers = 8

    class StopIfCancelled(cp_model.CpSolverSolutionCallback):
        def on_solution_callback(self) -> None:
            if cancelled and cancelled():
                self.stop_search()

    if cancelled:
        status = solver.solve(model, StopIfCancelled())
        if cancelled():
            return {"cancelled": True}
    else:
        status = solver.solve(model)

    if status not in (cp_model.OPTIMAL, cp_model.FEASIBLE):
        placements = []
        for batch in data["batches"]:
            lock = locked.get(batch["id"])
            if lock:
                placements.append({**lock, "locked": True})
            else:
                placements.append(
                    {
                        "batchId": batch["id"],
                        "teacherId": None,
                        "roomId": None,
                        "slotId": None,
                        "weekdays": [],
                        "locked": False,
                        "unplacedReason": unplaced_reason(batch, data),
                    }
                )
        return _result(data, placements, locked)

    placements = []
    for batch in data["batches"]:
        chosen = None
        for index, option in enumerate(options_by_batch[batch["id"]]):
            var = choose.get((batch["id"], index))
            if var is not None and solver.value(var) == 1:
                chosen = option
                break
        room_id = None
        for room in rooms_for_batch[batch["id"]]:
            var = room_choice.get((batch["id"], room["id"]))
            if var is not None and solver.value(var) == 1:
                room_id = room["id"]
                break
        if chosen and room_id:
            placements.append(
                {
                    "batchId": batch["id"],
                    "teacherId": chosen["teacherId"],
                    "roomId": room_id,
                    "slotId": chosen["slotId"],
                    "weekdays": chosen["weekdays"],
                    "locked": batch["id"] in locked,
                    "unplacedReason": None,
                }
            )
        else:
            placements.append(
                {
                    "batchId": batch["id"],
                    "teacherId": None,
                    "roomId": None,
                    "slotId": None,
                    "weekdays": [],
                    "locked": False,
                    "unplacedReason": unplaced_reason(batch, data),
                }
            )
    return _result(data, placements, locked)


def _result(data: dict, placements: list[dict], locked: dict) -> dict:
    check_data = {
        **data,
        "placements": placements,
        "lockedFromStart": list(locked.values()),
    }
    problems = check_timetable(check_data)
    placed = sum(1 for item in placements if item.get("teacherId"))
    return {
        "cancelled": False,
        "placements": placements,
        "placed": placed,
        "total": len(data["batches"]),
        "problems": problems,
        "unplaced": [
            {
                "batchId": item["batchId"],
                "code": next(batch["code"] for batch in data["batches"] if batch["id"] == item["batchId"]),
                "reason": item.get("unplacedReason"),
            }
            for item in placements
            if not item.get("teacherId")
        ],
    }


def _options_for_batch(batch, course, data, holidays, closed, lock):
    if lock:
        return [
            {
                "teacherId": lock["teacherId"],
                "slotId": lock["slotId"],
                "weekdays": list(lock["weekdays"]),
            }
        ]
    days = _candidate_days(course, closed)
    teachers = [teacher for teacher in data["teachers"] if batch["courseId"] in teacher["courseIds"]]
    options = []
    for teacher in teachers:
        teacher_days = [day for day in days if day in teacher["availableWeekdays"]]
        if len(teacher_days) < course["sessionsPerWeek"]:
            continue
        for weekdays in combinations(teacher_days, course["sessionsPerWeek"]):
            dates = make_session_dates(batch["startDate"], list(weekdays), batch["totalSessions"], closed, holidays)
            if len(dates) != batch["totalSessions"]:
                continue
            finish = dates[-1]
            for slot in data["slots"]:
                if slot["isEvening"] and not teacher["canTeachEvenings"]:
                    continue
                if any(not course_allows(course, slot["id"], iso_weekday(day), finish) for day in dates):
                    continue
                options.append(
                    {
                        "teacherId": teacher["id"],
                        "slotId": slot["id"],
                        "weekdays": list(weekdays),
                    }
                )
    return options


def _candidate_days(course, closed):
    allowed = course.get("allowedWeekdays") or []
    extra = []
    for exception in course.get("exceptions") or []:
        extra.extend(exception.get("weekdays") or [])
    days = allowed or [1, 2, 3, 4, 5, 6, 7]
    return [day for day in sorted(set(days + extra)) if day not in closed]


def _add_teacher_clashes(model, data, options_by_batch, choose):
    teacher_uses: dict[tuple, list] = {}
    for batch in data["batches"]:
        for index, option in enumerate(options_by_batch[batch["id"]]):
            var = choose.get((batch["id"], index))
            if var is None:
                continue
            for day in option["dates"]:
                teacher_uses.setdefault((option["teacherId"], day, option["slotId"]), []).append(var)
    for vars_for_key in teacher_uses.values():
        if len(vars_for_key) > 1:
            model.add(sum(vars_for_key) <= 1)


def _add_room_clashes(model, data, options_by_batch, choose, room_choice, rooms_for_batch):
    occupy: dict[tuple, list] = {}
    for batch in data["batches"]:
        dates_by_slot: dict[str, set[str]] = {}
        for index, option in enumerate(options_by_batch[batch["id"]]):
            var = choose.get((batch["id"], index))
            if var is None:
                continue
            for day in option["dates"]:
                dates_by_slot.setdefault(option["slotId"], set()).add(day)
        for slot_id, days in dates_by_slot.items():
            slot_used = model.new_bool_var(f"slot_{batch['id']}_{slot_id}")
            related = [
                choose[(batch["id"], index)]
                for index, option in enumerate(options_by_batch[batch["id"]])
                if option["slotId"] == slot_id and (batch["id"], index) in choose
            ]
            if not related:
                continue
            model.add(sum(related) == slot_used)
            for day in days:
                day_used = model.new_bool_var(f"dayuse_{batch['id']}_{slot_id}_{day}")
                day_related = [
                    choose[(batch["id"], index)]
                    for index, option in enumerate(options_by_batch[batch["id"]])
                    if option["slotId"] == slot_id and day in option["dates"] and (batch["id"], index) in choose
                ]
                model.add(sum(day_related) == day_used)
                for room in rooms_for_batch[batch["id"]]:
                    room_var = room_choice[(batch["id"], room["id"])]
                    both = model.new_bool_var(f"occ_{batch['id']}_{room['id']}_{day}_{slot_id}")
                    model.add(both <= day_used)
                    model.add(both <= room_var)
                    model.add(both >= day_used + room_var - 1)
                    occupy.setdefault((room["id"], day, slot_id), []).append(both)
    for vars_for_key in occupy.values():
        if len(vars_for_key) > 1:
            model.add(sum(vars_for_key) <= 1)


def _add_teacher_limits(model, data, options_by_batch, choose, teachers):
    uses: dict[tuple[str, str], list] = {}
    for batch in data["batches"]:
        for index, option in enumerate(options_by_batch[batch["id"]]):
            var = choose.get((batch["id"], index))
            if var is None:
                continue
            for day in option["dates"]:
                uses.setdefault((option["teacherId"], week_start(day)), []).append((var, day, option["hours"]))
    max_days = data["school"]["maxTeachingDaysPerWeek"]
    for (teacher_id, week), items in uses.items():
        teacher = teachers[teacher_id]
        half_limit = int(round(teacher["weeklyHourLimit"] * 2))
        model.add(sum(var * int(round(hours * 2)) for var, _day, hours in items) <= half_limit)
        days = sorted({day for _var, day, _hours in items})
        day_vars = []
        for day in days:
            day_var = model.new_bool_var(f"tday_{teacher_id}_{day}")
            day_vars.append(day_var)
            day_choices = [var for var, item_day, _hours in items if item_day == day]
            model.add(sum(day_choices) >= day_var)
            model.add(sum(day_choices) <= len(day_choices) * day_var)
        if day_vars:
            model.add(sum(day_vars) <= max_days)


def _add_greedy_hints(model, data, options_by_batch, choose, room_choice, rooms_for_batch, placed):
    teacher_busy = set()
    room_busy = set()
    hinted = set()
    for batch in data["batches"]:
        chosen = None
        chosen_room = None
        for index, option in enumerate(options_by_batch[batch["id"]]):
            if (batch["id"], index) not in choose:
                continue
            teacher_ok = all((option["teacherId"], day, option["slotId"]) not in teacher_busy for day in option["dates"])
            if not teacher_ok:
                continue
            for room in rooms_for_batch[batch["id"]]:
                if all((room["id"], day, option["slotId"]) not in room_busy for day in option["dates"]):
                    chosen = index
                    chosen_room = room["id"]
                    break
            if chosen is not None:
                break
        model.add_hint(placed[batch["id"]], 1 if chosen is not None else 0)
        for index, _option in enumerate(options_by_batch[batch["id"]]):
            var = choose.get((batch["id"], index))
            if var is not None:
                model.add_hint(var, 1 if index == chosen else 0)
        for room in rooms_for_batch[batch["id"]]:
            var = room_choice.get((batch["id"], room["id"]))
            if var is not None:
                model.add_hint(var, 1 if room["id"] == chosen_room else 0)
        if chosen is None or chosen_room is None:
            continue
        option = options_by_batch[batch["id"]][chosen]
        for day in option["dates"]:
            teacher_busy.add((option["teacherId"], day, option["slotId"]))
            room_busy.add((chosen_room, day, option["slotId"]))
        hinted.add(batch["id"])
    return hinted


def _time_option_vars(model, data, options_by_batch, choose):
    used = []
    months_by_course: dict[str, set[str]] = {}
    for batch in data["batches"]:
        for option in options_by_batch[batch["id"]]:
            for day in option.get("dates") or []:
                months_by_course.setdefault(batch["courseId"], set()).add(day[:7])
    slot_ids = [slot["id"] for slot in data["slots"]]
    for course in data["courses"]:
        target = course.get("timeOptionsPerMonth") or 1
        for month in months_by_course.get(course["id"], []):
            slot_flags = []
            for slot_id in slot_ids:
                flag = model.new_bool_var(f"opt_{course['id']}_{month}_{slot_id}")
                slot_flags.append(flag)
                related = []
                for batch in data["batches"]:
                    if batch["courseId"] != course["id"]:
                        continue
                    for index, option in enumerate(options_by_batch[batch["id"]]):
                        if option["slotId"] == slot_id and any(day.startswith(month) for day in option.get("dates") or []):
                            var = choose.get((batch["id"], index))
                            if var is not None:
                                related.append(var)
                if related:
                    model.add(sum(related) >= flag)
                    model.add(sum(related) <= len(related) * flag)
                else:
                    model.add(flag == 0)
            count = model.new_int_var(0, target, f"optcount_{course['id']}_{month}")
            model.add(count <= sum(slot_flags))
            used.append(count)
    return used
