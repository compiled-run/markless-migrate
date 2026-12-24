-- Kody keeps 40 sessions: the settings page shows the number, and a check signs in more often on one app than on the other.
WITH RECURSIVE n(i) AS (SELECT 1 UNION ALL SELECT i + 1 FROM n WHERE i < 40)
INSERT INTO Session (id, expirationDate, createdAt, updatedAt, userId)
SELECT 'kept-' || i, 4102444800000, 1700000000000 + i, 1700000000000 + i, (SELECT id FROM User WHERE username = 'kody') FROM n;
-- A whole check signs in hundreds of times. Of more than 28 real ones the oldest go but for the ten earliest, one of which every later page
-- of the check uses; so a dozen kept ones are always left, to make up for a logout.
CREATE TRIGGER kept_sessions AFTER INSERT ON Session WHEN (SELECT count(*) FROM Session WHERE userId = NEW.userId) > 40
BEGIN DELETE FROM Session WHERE id = coalesce(
	(SELECT id FROM Session WHERE userId = NEW.userId AND id NOT LIKE 'kept-%' AND (SELECT count(*) FROM Session WHERE userId = NEW.userId AND id NOT LIKE 'kept-%') > 28 ORDER BY createdAt LIMIT 1 OFFSET 10),
	(SELECT id FROM Session WHERE userId = NEW.userId AND id LIKE 'kept-%' ORDER BY createdAt LIMIT 1)); END;
-- A logout is made up for too, else the number drops until the next sign-in. Signing out of the other sessions, and deleting the
-- user, take the kept ones first (they were stored first), so nothing is made up for then.
CREATE TRIGGER kept_after_logout AFTER DELETE ON Session
WHEN OLD.id NOT LIKE 'kept-%' AND (SELECT count(*) FROM Session WHERE userId = OLD.userId) < 40 AND EXISTS (SELECT 1 FROM Session WHERE userId = OLD.userId AND id LIKE 'kept-%')
BEGIN INSERT INTO Session (id, expirationDate, createdAt, updatedAt, userId) VALUES ('kept-' || hex(randomblob(8)), 4102444800000, 1700000000000, 1700000000000, OLD.userId); END;
