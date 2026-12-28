from datetime import date, timedelta


def iso_weekday(value: str) -> int:
    day = date.fromisoformat(value).isoweekday()
    return day


def add_days(value: str, days: int) -> str:
    return (date.fromisoformat(value) + timedelta(days=days)).isoformat()


def week_start(value: str) -> str:
    return add_days(value, 1 - iso_weekday(value))


def slot_hours(start_time: str, end_time: str) -> float:
    return (minutes_of(end_time) - minutes_of(start_time)) / 60


def make_session_dates(
    start_date: str,
    weekdays: list[int],
    total_sessions: int,
    closed_weekdays: list[int],
    holidays: set[str],
) -> list[str]:
    dates: list[str] = []
    cursor = start_date
    guard = 0
    while len(dates) < total_sessions and guard < 800:
        weekday = iso_weekday(cursor)
        open_day = weekday in weekdays and weekday not in closed_weekdays and cursor not in holidays
        if open_day:
            dates.append(cursor)
        cursor = add_days(cursor, 1)
        guard += 1
    return dates


def minutes_of(value: str) -> int:
    hours, minutes = value.split(":")[:2]
    return int(hours) * 60 + int(minutes)
