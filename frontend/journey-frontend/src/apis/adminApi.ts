import { authorizedFetch, authorizedFetchUrl, errorMessage } from "../auth/session";

/** Where the agent service (importers) is reached: Caddy (and the dev server) forward /agents/* to it. */
export const AGENTS_BASE_URL = (import.meta.env.VITE_AGENTS_BASE_URL || "/agents").replace(/\/$/, "");

async function parse<T>(response: Response): Promise<T> {
  if (!response.ok) throw new Error(await errorMessage(response));
  if (response.status === 202 || response.status === 204) {
    const text = await response.text();
    return (text ? JSON.parse(text) : undefined) as T;
  }
  return (await response.json()) as T;
}

// ----------------------------
// Users
// ----------------------------

export type UserStatusFilter = "ALL" | "ACTIVE" | "BLOCKED" | "ADMIN";

export interface AdminUser {
  id: string;
  username: string | null;
  displayName: string;
  email: string | null;
  admin: boolean;
  /** The head admin: cannot be blocked or lose admin rights. */
  headAdmin: boolean;
  blockedAt: string | null;
  /** Why the account was blocked (emailed to the user). */
  blockedReason: string | null;
  lastLoginAt: string | null;
  createdAt: string | null;
  canResetPassword: boolean;
}

export interface AdminUserPage {
  users: AdminUser[];
  total: number;
  page: number;
  size: number;
}

export async function listUsers(
  query: string,
  status: UserStatusFilter,
  page: number,
  size: number,
  signal?: AbortSignal,
): Promise<AdminUserPage> {
  const params = new URLSearchParams({ status, page: String(page), size: String(size) });
  if (query.trim()) params.set("q", query.trim());
  return parse(await authorizedFetch(`/admin/users?${params}`, { signal }));
}

export async function blockUser(id: string, reason: string): Promise<AdminUser> {
  return parse(
    await authorizedFetch(`/admin/users/${encodeURIComponent(id)}/block`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ reason }),
    }),
  );
}

export async function unblockUser(id: string): Promise<AdminUser> {
  return parse(await authorizedFetch(`/admin/users/${encodeURIComponent(id)}/unblock`, { method: "POST" }));
}

/** Grants or removes admin rights (head admin only). */
export async function setUserAdmin(id: string, admin: boolean): Promise<AdminUser> {
  return parse(
    await authorizedFetch(`/admin/users/${encodeURIComponent(id)}/admin`, {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ admin }),
    }),
  );
}

export async function sendPasswordReset(id: string): Promise<void> {
  return parse(await authorizedFetch(`/admin/users/${encodeURIComponent(id)}/password-reset`, { method: "POST" }));
}

// ----------------------------
// Import jobs (agent service)
// ----------------------------

export type ImportKind = "traits" | "powers" | "jobs" | "races" | "items" | "creatures" | "rules";
/** "preview": one document; "archive": a .zip of documents (creatures and rules only). */
export type ImportAction = "preview" | "archive";

export interface ImportJob {
  id: string;
  kind: ImportKind;
  action: ImportAction;
  file_name: string;
  params: Record<string, string>;
  started_by: string | null;
  created_at: string;
  finished_at: string | null;
  status: "running" | "done" | "failed";
  status_code: number | null;
  error: string | null;
  committed: boolean;
  /** How many entries each list in the result has (valid_traits: 12, invalid_traits: 1, ...). */
  counts: Record<string, number>;
}

export interface ImportJobWithResult extends ImportJob {
  result: Record<string, unknown> | null;
}

export async function startImportJob(
  kind: ImportKind,
  action: ImportAction,
  file: File,
  params: Record<string, string | boolean | undefined>,
): Promise<ImportJob> {
  const query = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    if (value !== undefined && value !== "") query.set(key, String(value));
  }
  const body = new FormData();
  body.append("file", file);
  return parse(
    await authorizedFetchUrl(`${AGENTS_BASE_URL}/api/import-jobs/${kind}/${action}?${query}`, { method: "POST", body }),
  );
}

export async function listImportJobs(signal?: AbortSignal): Promise<ImportJob[]> {
  return parse(await authorizedFetchUrl(`${AGENTS_BASE_URL}/api/import-jobs`, { signal }));
}

export async function getImportJob(id: string): Promise<ImportJobWithResult> {
  return parse(await authorizedFetchUrl(`${AGENTS_BASE_URL}/api/import-jobs/${encodeURIComponent(id)}`));
}
