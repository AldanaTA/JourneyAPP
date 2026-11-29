import { authorizedFetch, errorMessage } from "../auth/session";

export type FeedbackKind = "bug" | "idea" | "other";
export type FeedbackStatus = "new" | "read" | "resolved";

export interface Feedback {
  id: string;
  kind: FeedbackKind;
  status: FeedbackStatus;
  message: string;
  page: string | null;
  userAgent: string | null;
  errorReference: string | null;
  adminNote: string | null;
  userId: string | null;
  userName: string | null;
  userEmail: string | null;
  handledByName: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface FeedbackPage {
  items: Feedback[];
  total: number;
  newCount: number;
  page: number;
  size: number;
}

async function send<T>(path: string, method: string, body?: unknown): Promise<T> {
  const response = await authorizedFetch(path, {
    method,
    headers: body === undefined ? undefined : { "Content-Type": "application/json" },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  if (!response.ok) throw new Error(await errorMessage(response));
  const text = await response.text();
  return (text ? JSON.parse(text) : undefined) as T;
}

export const sendFeedback = (body: { kind: FeedbackKind; message: string; page?: string; error_reference?: string }) =>
  send<void>("/feedback", "POST", body);

export const listFeedback = (status: FeedbackStatus | "all", page: number, size = 25) =>
  send<FeedbackPage>(`/admin/feedback?status=${status}&page=${page}&size=${size}`, "GET");

export const updateFeedback = (id: string, body: { status?: FeedbackStatus; admin_note?: string }) =>
  send<Feedback>(`/admin/feedback/${encodeURIComponent(id)}`, "PATCH", body);
