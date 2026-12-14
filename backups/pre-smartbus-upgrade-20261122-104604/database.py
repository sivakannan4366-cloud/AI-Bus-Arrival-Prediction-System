"""Small MySQL adapter retaining the app's execute/fetch calling style."""

import re

import mysql.connector

from config import Config


class MySQLConnection:
    def __init__(self, connection):
        self.connection = connection

    def execute(self, query, params=None):
        # The app's existing parameterized queries use SQLite's '?' placeholder.
        query = re.sub(r"\?", "%s", query)
        query = re.sub(r"\bINSERT\s+OR\s+IGNORE\s+INTO\b", "INSERT IGNORE INTO", query, flags=re.I)
        cursor = self.connection.cursor(dictionary=True, buffered=True)
        cursor.execute(query, tuple(params or ()))
        return cursor

    def commit(self):
        self.connection.commit()

    def close(self):
        self.connection.close()


def _connection_options(include_database=True):
    options = {
        "host": Config.DB_HOST,
        "port": Config.DB_PORT,
        "user": Config.DB_USER,
        "password": Config.DB_PASSWORD,
        "charset": "utf8mb4",
        "connection_timeout": 10,
    }
    if include_database:
        options["database"] = Config.DB_NAME
    return options


def ensure_database():
    if not re.fullmatch(r"[A-Za-z0-9_]+", Config.DB_NAME):
        raise ValueError("MYSQL_DATABASE may contain only letters, numbers and underscores.")
    server = mysql.connector.connect(**_connection_options(include_database=False), autocommit=True)
    try:
        cursor = server.cursor()
        cursor.execute(
            f"CREATE DATABASE IF NOT EXISTS `{Config.DB_NAME}` "
            "CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci"
        )
        cursor.close()
    finally:
        server.close()


def get_db():
    return MySQLConnection(mysql.connector.connect(**_connection_options()))
