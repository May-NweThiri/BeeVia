import json
import os
from pathlib import Path
from uuid import uuid4

import psycopg2
from dotenv import load_dotenv

from acadehive_engine.jobs import claim_job, run_job
from acadehive_engine.load import load_school, school_fingerprint

load_dotenv(Path(__file__).resolve().parents[2] / ".env")


def connect():
    return psycopg2.connect(os.environ["DATABASE_OWNER_URL"])


def school_ids(conn):
    with conn.cursor() as cur:
        cur.execute("select id, short_name from schools")
        rows = {row[1]: str(row[0]) for row in cur.fetchall()}
        cur.execute("select id from users where email = 'nilar@example.test'")
        nv_admin = cur.fetchone()[0]
        cur.execute("select id from users where email = 'aung@example.test'")
        hill_admin = cur.fetchone()[0]
    return rows["new-vision"], rows["hill-school"], nv_admin, hill_admin


def insert_job(conn, school_id, user_id):
    job_id = str(uuid4())
    with conn.cursor() as cur:
        cur.execute(
            """
            insert into timetable_jobs (id, school_id, status, settings, created_by)
            values (%s, %s, 'waiting', %s, %s)
            """,
            (job_id, school_id, json.dumps({"timeLimitSeconds": 20}), user_id),
        )
    conn.commit()
    return job_id


def cleanup(conn, school_ids_):
    with conn.cursor() as cur:
        cur.execute("delete from timetable_jobs where school_id = any(%s::uuid[])", (school_ids_,))
        cur.execute(
            """
            delete from sessions where version_id in (
              select id from timetable_versions where school_id = any(%s::uuid[]) and status = 'draft'
            )
            """,
            (school_ids_,),
        )
        cur.execute(
            """
            delete from placements where version_id in (
              select id from timetable_versions where school_id = any(%s::uuid[]) and status = 'draft'
            )
            """,
            (school_ids_,),
        )
        cur.execute(
            "delete from timetable_versions where school_id = any(%s::uuid[]) and status = 'draft'",
            (school_ids_,),
        )
    conn.commit()


def test_two_schools_jobs_do_not_mix():
    conn = connect()
    nv, hill, nv_admin, hill_admin = school_ids(conn)
    cleanup(conn, [nv, hill])
    try:
        insert_job(conn, nv, nv_admin)
        insert_job(conn, hill, hill_admin)
        first = claim_job(conn)
        second = claim_job(conn)
        assert first and second
        assert {first["schoolId"], second["schoolId"]} == {nv, hill}
        run_job(conn, first, connect)
        run_job(conn, second, connect)
        nv_data = load_school(conn, nv)
        hill_data = load_school(conn, hill)
        nv_ids = school_fingerprint(nv_data)
        hill_ids = school_fingerprint(hill_data)
        assert nv_ids.isdisjoint(hill_ids - {nv, hill})
        with conn.cursor() as cur:
            cur.execute("select status, result from timetable_jobs where school_id = %s", (nv,))
            nv_job = cur.fetchone()
            cur.execute("select status, result from timetable_jobs where school_id = %s", (hill,))
            hill_job = cur.fetchone()
            cur.execute(
                """
                select distinct s.teacher_id::text, s.room_id::text, b.id::text
                from sessions s
                join timetable_versions v on v.id = s.version_id
                join batches b on b.id = s.batch_id
                where v.school_id = %s and v.status = 'draft'
                """,
                (nv,),
            )
            nv_rows = cur.fetchall()
            cur.execute(
                """
                select distinct s.teacher_id::text, s.room_id::text, b.id::text
                from sessions s
                join timetable_versions v on v.id = s.version_id
                join batches b on b.id = s.batch_id
                where v.school_id = %s and v.status = 'draft'
                """,
                (hill,),
            )
            hill_rows = cur.fetchall()
            cur.execute("select status from timetable_versions where school_id = %s and status = 'published'", (nv,))
            assert cur.fetchone()
        assert nv_job[0] == "finished"
        assert hill_job[0] == "finished"
        nv_used = {item for row in nv_rows for item in row if item}
        hill_used = {item for row in hill_rows for item in row if item}
        assert nv_used.isdisjoint(hill_used)
        nv_result = nv_job[1] if isinstance(nv_job[1], dict) else json.loads(nv_job[1])
        hill_result = hill_job[1] if isinstance(hill_job[1], dict) else json.loads(hill_job[1])
        assert "Hill" not in json.dumps(nv_result)
        assert "Daw Hnin" not in json.dumps(hill_result)
    finally:
        cleanup(conn, [nv, hill])
        conn.close()


def test_claim_uses_row_lock_and_one_job_per_school():
    conn = connect()
    nv, hill, nv_admin, _hill_admin = school_ids(conn)
    cleanup(conn, [nv, hill])
    other = connect()
    try:
        insert_job(conn, nv, nv_admin)
        first = claim_job(conn)
        second = claim_job(other)
        assert first is not None
        assert second is None
    finally:
        cleanup(conn, [nv, hill])
        conn.close()
        other.close()
