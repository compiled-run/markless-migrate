// Shared by the seed loaders and the e2e fixtures.
// Every seeded user signs in with this password (the generator's "demo" is shorter than GoTrue's minimum of 6).
export const SEED_PASSWORD = "atomic-crm-demo";
// Sale n (1-based) belongs to user 00000000-0000-4000-8000-00000000000n, so dumps of both sides are stable.
export const userUuid = (n) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
