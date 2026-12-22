-- Kody keeps 40 sessions: the settings page shows the number, and a check signs in more often on one app than on the other.
WITH RECURSIVE n(i) AS (SELECT 1 UNION ALL SELECT i + 1 FROM n WHERE i < 40)
INSERT INTO Session (id, expirationDate, createdAt, updatedAt, userId)
SELECT 'kept-' || i, 4102444800000, 1700000000000 + i, 1700000000000 + i, (SELECT id FROM User WHERE username = 'kody') FROM n;
CREATE TRIGGER kept_sessions AFTER INSERT ON Session WHEN (SELECT count(*) FROM Session WHERE userId = NEW.userId) > 40
BEGIN DELETE FROM Session WHERE id = (SELECT id FROM Session WHERE userId = NEW.userId ORDER BY createdAt LIMIT 1); END;
