-- As sessions.sqlite.sql: Kody keeps 40 sessions, whatever a check signs in.
INSERT INTO "Session" (id, "expirationDate", "createdAt", "updatedAt", "userId")
SELECT 'kept-' || i, '2100-01-01', timestamp '2023-11-14' + i * interval '1 ms', timestamp '2023-11-14' + i * interval '1 ms', (SELECT id FROM "User" WHERE username = 'kody') FROM generate_series(1, 40) i;
CREATE OR REPLACE FUNCTION kept_sessions() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
	IF (SELECT count(*) FROM "Session" WHERE "userId" = NEW."userId") > 40 THEN
		DELETE FROM "Session" WHERE id = (SELECT id FROM "Session" WHERE "userId" = NEW."userId" ORDER BY "createdAt" LIMIT 1);
	END IF;
	RETURN NULL;
END $$;
CREATE TRIGGER kept_sessions AFTER INSERT ON "Session" FOR EACH ROW EXECUTE FUNCTION kept_sessions();
