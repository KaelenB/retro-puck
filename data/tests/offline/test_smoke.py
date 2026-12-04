from sqlalchemy import Connection, text


def test_db_select_one(db_conn: Connection) -> None:
    assert db_conn.execute(text("select 1")).scalar() == 1
