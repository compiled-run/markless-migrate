// The port's e2e/fixtures.ts: the same exports as the original's (resetDb, createUser, createSales, createCompany,
// createContact, createNotes, menu, dismissToast, test, expect), talking to the port's test-only endpoints
// (/api/e2e/<action>, served only with ATOMIC_E2E=1) instead of the Supabase admin client. The seven specs run
// against it unchanged (run.sh copies them from the pinned commit and checks their bytes).
import { test as base, expect, type Page } from "@playwright/test";

const BASE = process.env.PLAYWRIGHT_BASE_URL ?? "http://127.0.0.1:47360";

async function call<T>(action: string, body: unknown = {}): Promise<T> {
  const res = await fetch(`${BASE}/api/e2e/${action}`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  });
  if (!res.ok) throw new Error(`${action}: ${res.status} ${await res.text()}`);
  return (await res.json()) as T;
}

async function resetDb() {
  await call("resetDb");
}

async function createUser({ email, password }: { email: string; password: string }) {
  return call<{ id: string; email: string }>("createUser", { email, password });
}

async function createSales(data: {
  first_name: string;
  last_name: string;
  email: string;
  password: string;
  administrator?: boolean;
}) {
  return call<{ id: number }>("createSales", data);
}

async function createNotes(data: {
  contactId: string | number;
  salesId: string | number;
  notes: { text: string; date?: string; status?: "cold" | "warm" | "hot" }[];
}) {
  await call("createNotes", data);
}

async function createCompany(data: { name: string; salesId: string | number }) {
  return call<{ id: number }>("createCompany", data);
}

async function createContact(data: {
  first_name: string;
  last_name: string;
  title?: string;
  company_id?: string | number | null;
  sales_id: string | number;
  notes?: { text: string; date?: string; status?: "cold" | "warm" | "hot" }[];
}) {
  return call<{ id: number }>("createContact", data);
}

// Both the desktop sidebar and the mobile bottom bar expose navigation as links,
// so they are announced as links on every viewport.
const getMenuMethod = ({ page }: { page: Page }) => ({
  goToDashboard: async () => {
    await page.getByRole("link", { name: "Dashboard" }).click();
    await page.waitForLoadState("networkidle");
  },
  goToContacts: async () => {
    await page.getByRole("link", { name: "Contacts" }).click();
    await page.waitForLoadState("networkidle");
  },
});

const dismissToast = async (page: Page, content: string) => {
  await expect(page.getByText(content)).toBeVisible();
  await page.getByLabel("Close toast").first().click();
  await page.waitForLoadState("networkidle");
};

export const test = base.extend<{
  resetDb: void;
  createUser: typeof createUser;
  createSales: typeof createSales;
  createCompany: typeof createCompany;
  createContact: typeof createContact;
  createNotes: typeof createNotes;
  menu: ReturnType<typeof getMenuMethod>;
  dismissToast: (content: string) => Promise<void>;
}>({
  resetDb: [
    // eslint-disable-next-line no-empty-pattern
    async ({}, use) => {
      await resetDb();
      await use();
    },
    { auto: true },
  ],
  // eslint-disable-next-line no-empty-pattern
  createUser: async ({}, cb) => {
    await cb(createUser);
  },
  // eslint-disable-next-line no-empty-pattern
  createSales: async ({}, cb) => {
    await cb(createSales);
  },
  // eslint-disable-next-line no-empty-pattern
  createCompany: async ({}, cb) => {
    await cb(createCompany);
  },
  // eslint-disable-next-line no-empty-pattern
  createContact: async ({}, cb) => {
    await cb(createContact);
  },
  // eslint-disable-next-line no-empty-pattern
  createNotes: async ({}, cb) => {
    await cb(createNotes);
  },
  menu: async ({ page }, cb) => {
    await cb(getMenuMethod({ page }));
  },
  dismissToast: async ({ page }, cb) => {
    await cb((content: string) => dismissToast(page, content));
  },
});

export { expect };
