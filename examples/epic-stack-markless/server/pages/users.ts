// The original's app/routes/users/index.tsx and users/$username/index.tsx loaders.
import { isPostgres, prisma } from '../db.ts';
import { redirect } from '../http.ts';
import type { Context } from '../loaders.ts';

type SearchRow = { id: string; username: string; name: string | null; imageId: string | null; imageObjectKey: string | null };

// prisma/sql/searchUsers.sql on SQLite, as the original runs it through TypedSQL. On Postgres the columns are quoted
// (unquoted names fold to lower case), ILIKE matches regardless of case as SQLite's LIKE does, users without notes
// sort last as SQLite puts NULL last in a descending order, and ties keep SQLite's insertion order (seq).
const sqliteSearch = `SELECT 
  "User".id,
  "User".username,
  "User".name,
  "UserImage".id AS imageId,
  "UserImage".objectKey AS imageObjectKey
FROM "User"
LEFT JOIN "UserImage" ON "User".id = "UserImage".userId
WHERE "User".username LIKE ?
OR "User".name LIKE ?
ORDER BY (
  SELECT "Note".updatedAt
  FROM "Note"
  WHERE "Note".ownerId = "User".id
  ORDER BY "Note".updatedAt DESC
  LIMIT 1
) DESC
LIMIT 50`;

const postgresSearch = `SELECT
  "User"."id",
  "User"."username",
  "User"."name",
  "UserImage"."id" AS "imageId",
  "UserImage"."objectKey" AS "imageObjectKey"
FROM "User"
LEFT JOIN "UserImage" ON "User"."id" = "UserImage"."userId"
WHERE "User"."username" ILIKE $1
OR "User"."name" ILIKE $1
ORDER BY (
  SELECT "Note"."updatedAt"
  FROM "Note"
  WHERE "Note"."ownerId" = "User"."id"
  ORDER BY "Note"."updatedAt" DESC
  LIMIT 1
) DESC NULLS LAST, "User"."seq"
LIMIT 50`;

export async function searchUsers(context: Context) {
	const searchTerm = new URL(context.url).searchParams.get('search');
	if (searchTerm === '') throw redirect('/users');
	const like = `%${searchTerm ?? ''}%`;
	const users = isPostgres
		? await prisma.$queryRawUnsafe<SearchRow[]>(postgresSearch, like)
		: await prisma.$queryRawUnsafe<SearchRow[]>(sqliteSearch, like, like);
	return { status: 'idle' as const, users, search: searchTerm ?? '' };
}

export async function profile(context: Context) {
	const user = await prisma.user.findFirst({
		select: { id: true, name: true, username: true, createdAt: true, image: { select: { id: true, objectKey: true } } },
		where: { username: context.params.username },
	});
	if (!user) throw new Response('User not found', { status: 404 });
	return {
		user: { id: user.id, name: user.name, username: user.username, image: user.image },
		userJoinedDisplay: user.createdAt.toLocaleDateString(),
	};
}
