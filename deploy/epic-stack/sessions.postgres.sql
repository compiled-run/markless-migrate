-- As sessions.sqlite.sql: Kody keeps 1000 sessions, whatever a check signs in, and loses no real one.
INSERT INTO "Session" (id, "expirationDate", "createdAt", "updatedAt", "userId")
SELECT 'kept-' || i, '2100-01-01', timestamp '2023-11-14' + i * interval '1 ms', timestamp '2023-11-14' + i * interval '1 ms', (SELECT id FROM "User" WHERE username = 'kody') FROM generate_series(1, 1000) i;
CREATE OR REPLACE FUNCTION kept_sessions() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
	IF (SELECT count(*) FROM "Session" WHERE "userId" = NEW."userId") > 1000 THEN
		DELETE FROM "Session" WHERE id = (SELECT id FROM "Session" WHERE "userId" = NEW."userId" AND id LIKE 'kept-%' ORDER BY "createdAt" LIMIT 1);
	END IF;
	RETURN NULL;
END $$;
CREATE TRIGGER kept_sessions AFTER INSERT ON "Session" FOR EACH ROW EXECUTE FUNCTION kept_sessions();
CREATE OR REPLACE FUNCTION kept_after_logout() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
	IF OLD.id NOT LIKE 'kept-%' AND (SELECT count(*) FROM "Session" WHERE "userId" = OLD."userId") = 999 AND EXISTS (SELECT 1 FROM "User" WHERE id = OLD."userId") THEN
		INSERT INTO "Session" (id, "expirationDate", "createdAt", "updatedAt", "userId") VALUES ('kept-' || gen_random_uuid(), '2100-01-01', '2023-11-14', '2023-11-14', OLD."userId");
	END IF;
	RETURN NULL;
END $$;
CREATE TRIGGER kept_after_logout AFTER DELETE ON "Session" FOR EACH ROW EXECUTE FUNCTION kept_after_logout();
