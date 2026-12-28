import json
import threading
import time

from .load import load_school
from .save import dumps, result_payload, save_draft
from .solve import solve_timetable

STALE_SECONDS = 90


def recover_stopped_jobs(conn) -> None:
    with conn.cursor() as cur:
        cur.execute(
            """
            update timetable_jobs
            set status = case when attempts >= 2 then 'failed'::timetable_job_status else 'waiting'::timetable_job_status end,
                error_message = case when attempts >= 2 then 'The engine stopped. Please try again.' else error_message end,
                started_at = case when attempts >= 2 then started_at else null end,
                finished_at = case when attempts >= 2 then now() else null end,
                heartbeat_at = null
            where status = 'running'
              and (heartbeat_at is null or heartbeat_at < now() - (%s || ' seconds')::interval)
            """,
            (STALE_SECONDS,),
        )
    conn.commit()


def claim_job(conn):
    with conn.cursor() as cur:
        cur.execute(
            """
            with next as (
              select j.id
              from timetable_jobs j
              where j.status = 'waiting'
                and not exists (
                  select 1 from timetable_jobs r
                  where r.school_id = j.school_id and r.status = 'running'
                )
              order by j.created_at
              for update skip locked
              limit 1
            )
            update timetable_jobs
            set status = 'running',
                started_at = now(),
                heartbeat_at = now(),
                attempts = attempts + 1
            where id = (select id from next)
            returning id, school_id, settings, created_by, attempts
            """
        )
        row = cur.fetchone()
    conn.commit()
    if not row:
        return None
    settings = row[2] if isinstance(row[2], dict) else json.loads(row[2])
    return {
        "id": str(row[0]),
        "schoolId": str(row[1]),
        "settings": settings,
        "createdBy": row[3],
        "attempts": row[4],
    }


def job_status(conn, job_id: str) -> str | None:
    with conn.cursor() as cur:
        cur.execute("select status from timetable_jobs where id = %s", (job_id,))
        row = cur.fetchone()
    return row[0] if row else None


def heartbeat(conn, job_id: str) -> None:
    with conn.cursor() as cur:
        cur.execute(
            "update timetable_jobs set heartbeat_at = now() where id = %s and status = 'running'",
            (job_id,),
        )
    conn.commit()


def finish_job(conn, job_id: str, status: str, result=None, error=None) -> None:
    with conn.cursor() as cur:
        cur.execute(
            """
            update timetable_jobs
            set status = %s, result = %s, error_message = %s, finished_at = now(), heartbeat_at = now()
            where id = %s and status = 'running'
            """,
            (status, dumps(result) if result is not None else None, error, job_id),
        )
    conn.commit()


def run_job(conn, job: dict, connect=None) -> None:
    stop = threading.Event()

    def beat():
        beat_conn = connect() if connect else conn
        try:
            while not stop.wait(15):
                heartbeat(beat_conn, job["id"])
        finally:
            if connect:
                beat_conn.close()

    thread = threading.Thread(target=beat, daemon=True)
    thread.start()
    try:
        if job_status(conn, job["id"]) == "cancelled":
            return
        data = load_school(conn, job["schoolId"])
        limit = float(job["settings"].get("timeLimitSeconds") or 300)

        def cancelled():
            return job_status(conn, job["id"]) == "cancelled"

        solved = solve_timetable(data, time_limit_seconds=limit, cancelled=cancelled)
        if solved.get("cancelled") or cancelled():
            finish_job(conn, job["id"], "cancelled")
            return
        if solved.get("problems"):
            finish_job(conn, job["id"], "failed", error="The checker found a problem, so the draft was not saved.")
            return
        version_id = save_draft(conn, data, solved, job["createdBy"])
        finish_job(conn, job["id"], "finished", result_payload(data, solved, version_id))
    except Exception as error:
        conn.rollback()
        attempts = job["attempts"]
        if attempts < 2:
            with conn.cursor() as cur:
                cur.execute(
                    """
                    update timetable_jobs
                    set status = 'waiting', started_at = null, heartbeat_at = null
                    where id = %s and status = 'running'
                    """,
                    (job["id"],),
                )
            conn.commit()
        else:
            finish_job(conn, job["id"], "failed", error=str(error) or "The timetable could not be built.")
    finally:
        stop.set()


def loop(connect, once: bool = False) -> None:
    running: dict[str, threading.Thread] = {}
    while True:
        conn = connect()
        try:
            recover_stopped_jobs(conn)
            finished = [school_id for school_id, thread in running.items() if not thread.is_alive()]
            for school_id in finished:
                running.pop(school_id, None)
            job = claim_job(conn)
            if job and job["schoolId"] not in running:
                def work(claimed=job):
                    worker = connect()
                    try:
                        run_job(worker, claimed, connect)
                    finally:
                        worker.close()

                thread = threading.Thread(target=work, daemon=True)
                running[job["schoolId"]] = thread
                thread.start()
            elif job:
                with conn.cursor() as cur:
                    cur.execute(
                        "update timetable_jobs set status = 'waiting', attempts = attempts - 1, started_at = null where id = %s",
                        (job["id"],),
                    )
                conn.commit()
        finally:
            conn.close()
        if once and not running:
            return
        if once and running:
            for thread in list(running.values()):
                thread.join()
            return
        time.sleep(1)
