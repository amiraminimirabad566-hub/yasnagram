import pathlib
import sqlite3
import unittest

ROOT = pathlib.Path(__file__).resolve().parents[1]
MIGRATION = ROOT / "migrations" / "0001_init.sql"


class SchemaSmokeTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.db = sqlite3.connect(":memory:")
        cls.db.execute("PRAGMA foreign_keys = ON")
        cls.db.executescript(MIGRATION.read_text(encoding="utf-8"))

    @classmethod
    def tearDownClass(cls):
        cls.db.close()

    def test_core_tables_exist(self):
        expected = {
            "users", "sessions", "profiles", "posts", "likes", "comments",
            "follows", "stories", "reports", "moderation_events",
            "conversations", "conversation_members", "messages",
        }
        actual = {
            row[0] for row in self.db.execute(
                "SELECT name FROM sqlite_master WHERE type='table'"
            )
        }
        self.assertTrue(expected.issubset(actual), expected - actual)

    def test_post_constraints_reject_empty_body(self):
        self.db.execute(
            "INSERT INTO users (id, username, password_hash) VALUES ('u1','tester','hash')"
        )
        with self.assertRaises(sqlite3.IntegrityError):
            self.db.execute(
                "INSERT INTO posts (id,user_id,body) VALUES ('p1','u1','   ')"
            )

    def test_foreign_keys_are_enabled(self):
        violations = self.db.execute("PRAGMA foreign_key_check").fetchall()
        self.assertEqual(violations, [])


if __name__ == "__main__":
    unittest.main()
