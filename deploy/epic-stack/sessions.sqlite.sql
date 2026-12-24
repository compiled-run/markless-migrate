-- Kody keeps 1000 sessions: the settings page shows the number, and a check signs in more often on one app than on the other. No real one is
-- ever taken away (one of them is the check's own, and nothing tells which): a whole check signs in some hundreds of times.
WITH RECURSIVE n(i) AS (SELECT 1 UNION ALL SELECT i + 1 FROM n WHERE i < 1000)
INSERT INTO Session (id, expirationDate, createdAt, updatedAt, userId)
SELECT 'kept-' || i, 4102444800000, 1700000000000 + i, 1700000000000 + i, (SELECT id FROM User WHERE username = 'kody') FROM n;
-- A sign-in takes the place of a kept one.
CREATE TRIGGER kept_sessions AFTER INSERT ON Session WHEN (SELECT count(*) FROM Session WHERE userId = NEW.userId) > 1000
BEGIN DELETE FROM Session WHERE id = (SELECT id FROM Session WHERE userId = NEW.userId AND id LIKE 'kept-%' ORDER BY createdAt LIMIT 1); END;
-- A logout gives it back. Signing out of the other sessions, and deleting the user, take the kept ones too: nothing comes back until
-- restore.sh fills them up.
CREATE TRIGGER kept_after_logout AFTER DELETE ON Session
WHEN OLD.id NOT LIKE 'kept-%' AND (SELECT count(*) FROM Session WHERE userId = OLD.userId) = 999 AND EXISTS (SELECT 1 FROM User WHERE id = OLD.userId)
BEGIN INSERT INTO Session (id, expirationDate, createdAt, updatedAt, userId) VALUES ('kept-' || hex(randomblob(8)), 4102444800000, 1700000000000, 1700000000000, OLD.userId); END;
-- Row by row, as SQLite deletes, the first of the others signed out looks like a logout; at the second the kept ones all go, with the one just given.
CREATE TRIGGER kept_all_go AFTER DELETE ON Session WHEN (SELECT count(*) FROM Session WHERE userId = OLD.userId) = 998
BEGIN DELETE FROM Session WHERE userId = OLD.userId AND id LIKE 'kept-%'; END;
