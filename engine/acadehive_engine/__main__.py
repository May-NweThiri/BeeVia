import os
from pathlib import Path

import psycopg2
from dotenv import load_dotenv

from .jobs import loop


def connect():
    load_dotenv(Path(__file__).resolve().parents[2] / ".env")
    url = os.environ.get("DATABASE_OWNER_URL")
    if not url:
        raise SystemExit("DATABASE_OWNER_URL is missing.")
    return psycopg2.connect(url)


def main() -> None:
    print("The timetable engine is waiting for jobs.")
    loop(connect)


if __name__ == "__main__":
    main()
