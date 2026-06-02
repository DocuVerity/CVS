# services/db_service/db_initial_insert.py

def insert_initial_record(conn, cursor, filename):
    try:
        cursor.execute(
            "SELECT 1 FROM customersupdated WHERE filename = %s",
            (filename,)
        )

        if cursor.fetchone():
            print(f"⚠️ File already exists: {filename}")
            return False

        cursor.execute(
            """
            INSERT INTO customersupdated (filename)
            VALUES (%s)
            """,
            (filename,)
        )

        conn.commit()
        print(f"✅ Inserted initial record for {filename}")
        return True

    except Exception as e:
        conn.rollback()
        print(f"❌ Initial insert failed: {e}")
        return False
