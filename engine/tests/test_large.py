import time

from acadehive_engine.check import check_timetable
from acadehive_engine.large_case import make_large_case
from acadehive_engine.solve import solve_timetable


def test_large_case_finishes_without_clashes():
    data = make_large_case(107)
    started = time.perf_counter()
    result = solve_timetable(data, time_limit_seconds=300)
    elapsed = time.perf_counter() - started
    print(f"LARGE_CASE seconds={elapsed:.2f} placed={result['placed']} of {result['total']}")
    assert elapsed <= 300
    assert result["placed"] == 107
    assert result["problems"] == []
    assert check_timetable({**data, "placements": result["placements"]}) == []
    assert result["placed"] > 0
