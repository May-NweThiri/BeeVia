# Engine

This folder holds the Python timetable engine, built with OR-Tools CP-SAT.

The web app adds a waiting job. This process takes one waiting job at a time per school, loads only that school's data, writes a new draft, and never changes the published timetable.

Start it from the repository root:

```
python3 -m engine.acadehive_engine
```

Or from this folder, after `pip3 install -r requirements.txt`:

```
PYTHONPATH=. python3 -m acadehive_engine
```

It stops after 5 minutes by default and keeps the best timetable found.
