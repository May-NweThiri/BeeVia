import json
from pathlib import Path

from acadehive_engine.check import check_timetable, sessions_from_placements

FOLDER = Path(__file__).resolve().parents[2] / "shared" / "rule-cases"


def test_shared_rule_cases():
    files = sorted(FOLDER.glob("*.json"))
    assert files
    for path in files:
        data = json.loads(path.read_text())
        problems = check_timetable(data)
        assert (len(problems) == 0) is data["expectOk"], path.name
        if data.get("expectDates"):
            dates = [
                row["date"]
                for row in sessions_from_placements(data)
                if row["batchId"] == data["batches"][0]["id"]
            ]
            assert dates == data["expectDates"], path.name
