"""Copy existing local SQLite records into the configured MySQL database."""

import sqlite3
import sys

import mysql.connector

from config import Config
from database import ensure_database, get_db
from app import init_db


TABLES = ("users", "bookings", "fleet", "routes", "bus_locations", "operators")


def migrate():
    source = Config.BASE_DIR / "bus_project.db"
    if not source.exists():
        raise FileNotFoundError(f"SQLite source database was not found: {source}")

    ensure_database()
    init_db()
    target = get_db()
    copied = {}
    try:
        with sqlite3.connect(str(source)) as legacy:
            legacy.row_factory = sqlite3.Row
            existing_tables = {
                row[0]
                for row in legacy.execute("SELECT name FROM sqlite_master WHERE type='table'")
            }
            for table in TABLES:
                if table not in existing_tables:
                    copied[table] = 0
                    continue
                rows = legacy.execute(f'SELECT * FROM "{table}"').fetchall()
                if not rows:
                    copied[table] = 0
                    continue
                columns = list(rows[0].keys())
                column_sql = ",".join(f"`{column}`" for column in columns)
                placeholders = ",".join("?" for _ in columns)
                query = f"INSERT IGNORE INTO `{table}` ({column_sql}) VALUES ({placeholders})"
                inserted = 0
                cursor = target.connection.cursor()
                for row in rows:
                    cursor.execute(
                        query.replace("?", "%s"),
                        tuple(row[column] for column in columns),
                    )
                    inserted += max(cursor.rowcount, 0)
                cursor.close()
                copied[table] = inserted
        target.commit()
    except Exception:
        target.connection.rollback()
        raise
    finally:
        target.close()

    total = sum(copied.values())
    print(f"SQLite migration complete: {total} rows inserted into MySQL database '{Config.DB_NAME}'.")
    for table, count in copied.items():
        print(f"{table}: {count} rows inserted")


if __name__ == "__main__":
    try:
        migrate()
    except Exception as error:
        print(f"Migration failed: {error}", file=sys.stderr)
        sys.exit(1)
