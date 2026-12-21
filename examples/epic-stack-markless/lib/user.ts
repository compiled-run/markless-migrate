// The original's userHasPermission (app/utils/user.ts) over the root data's user.
type User = { readonly roles: ReadonlyArray<{ readonly permissions: ReadonlyArray<{ readonly entity: string; readonly action: string; readonly access: string }> }> };

export function userHasPermission(user: User | null | undefined, permission: string) {
	if (!user) return false;
	const [action, entity, access] = permission.split(':') as [string, string, string | undefined];
	const accesses = access?.split(',');
	return user.roles.some((role) =>
		role.permissions.some((p) => p.entity === entity && p.action === action && (!accesses || accesses.includes(p.access))),
	);
}
