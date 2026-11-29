import { useEffect, useState } from "react";
import { Ban, ChevronLeft, ChevronRight, Crown, Mail, Search, ShieldCheck, ShieldOff, Unlock } from "lucide-react";
import type { AdminUser, AdminUserPage, UserStatusFilter } from "@/apis/adminApi";
import { blockUser, listUsers, sendPasswordReset, setUserAdmin, unblockUser } from "@/apis/adminApi";
import { useAuthStore } from "@/auth/authStore";
import { Spinner } from "@/components/ui/spinner";
import { cn } from "@/lib/utils";
import { ConfirmDialog, EmptyNote, Modal, SecondaryButton, inputClass } from "../characters/editor/ui";

const PAGE_SIZE = 25;

const FILTERS: { value: UserStatusFilter; label: string }[] = [
  { value: "ALL", label: "All" },
  { value: "ACTIVE", label: "Active" },
  { value: "BLOCKED", label: "Blocked" },
  { value: "ADMIN", label: "Admins" },
];

const formatDate = (value: string | null) => (value ? new Date(value).toLocaleDateString() : "never");

/** Find users, block or unblock them, and email them a password reset link. */
export default function AdminUsers() {
  const me = useAuthStore((state) => state.user?.id);
  const iAmHead = useAuthStore((state) => state.user?.headAdmin ?? false);
  const [search, setSearch] = useState("");
  const [query, setQuery] = useState("");
  const [status, setStatus] = useState<UserStatusFilter>("ALL");
  const [page, setPage] = useState(0);
  const [data, setData] = useState<AdminUserPage | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [confirmBlock, setConfirmBlock] = useState<AdminUser | null>(null);
  const [confirmReset, setConfirmReset] = useState<AdminUser | null>(null);
  const [confirmAdmin, setConfirmAdmin] = useState<AdminUser | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  // Search once typing pauses, from the first page.
  useEffect(() => {
    const timer = window.setTimeout(() => {
      setQuery(search);
      setPage(0);
    }, 300);
    return () => window.clearTimeout(timer);
  }, [search]);

  useEffect(() => {
    const controller = new AbortController();
    listUsers(query, status, page, PAGE_SIZE, controller.signal)
      .then((result) => {
        setData(result);
        setError(null);
      })
      .catch((reason: unknown) => {
        if (controller.signal.aborted) return;
        setError(reason instanceof Error ? reason.message : "Could not load the users");
      });
    return () => controller.abort();
  }, [query, status, page]);

  const replace = (user: AdminUser) =>
    setData((current) => current && { ...current, users: current.users.map((u) => (u.id === user.id ? user : u)) });

  const act = async (user: AdminUser, action: () => Promise<void>) => {
    setBusyId(user.id);
    setError(null);
    setNotice(null);
    try {
      await action();
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Something went wrong");
    } finally {
      setBusyId(null);
    }
  };

  const block = (user: AdminUser, reason: string) =>
    act(user, async () => {
      replace(await blockUser(user.id, reason));
      setNotice(
        `${user.displayName} is blocked and was signed out everywhere.${user.email ? " The reason was emailed to them." : ""}`,
      );
    });
  const unblock = (user: AdminUser) =>
    act(user, async () => {
      replace(await unblockUser(user.id));
      setNotice(`${user.displayName} can sign in again.`);
    });
  const toggleAdmin = (user: AdminUser) =>
    act(user, async () => {
      replace(await setUserAdmin(user.id, !user.admin));
      setNotice(
        user.admin
          ? `${user.displayName} is no longer an admin.`
          : `${user.displayName} is now an admin. The admin tools appear for them the next time their app contacts the server.`,
      );
    });
  const reset = (user: AdminUser) =>
    act(user, async () => {
      await sendPasswordReset(user.id);
      setNotice(`A password reset link was emailed to ${user.email}. It works once, for 30 minutes.`);
    });

  const pages = data ? Math.max(1, Math.ceil(data.total / PAGE_SIZE)) : 1;

  return (
    <div className="space-y-4">
      <div className="space-y-2">
        <div className="relative">
          <Search size={16} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
          <input
            type="search"
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            placeholder="Search by name, username, or email"
            aria-label="Search users"
            className={cn(inputClass, "pl-9")}
          />
        </div>
        <div className="flex flex-wrap gap-1.5" role="group" aria-label="Show">
          {FILTERS.map((f) => (
            <button
              key={f.value}
              type="button"
              aria-pressed={status === f.value}
              onClick={() => {
                setStatus(f.value);
                setPage(0);
              }}
              className={cn(
                "rounded-full border px-3 py-1 text-xs font-semibold",
                status === f.value ? "border-violet-500 bg-violet-600 text-white" : "border-slate-200 bg-surface text-slate-600",
              )}
            >
              {f.label}
            </button>
          ))}
        </div>
      </div>

      {notice && <p className="rounded-lg bg-emerald-50 px-3 py-2 text-sm text-emerald-800">{notice}</p>}
      {error && <p className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{error}</p>}

      {!data ? (
        <div className="flex items-center justify-center gap-2 py-10 text-slate-500">
          <Spinner className="h-4 w-4" /> Loading users…
        </div>
      ) : data.users.length === 0 ? (
        <EmptyNote>No users match.</EmptyNote>
      ) : (
        <ul className="space-y-2">
          {data.users.map((user) => {
            const isMe = user.id === me;
            const busy = busyId === user.id;
            return (
              <li
                key={user.id}
                className={cn(
                  "rounded-2xl border bg-surface p-4 shadow-sm",
                  user.blockedAt ? "border-red-200 bg-red-50/40" : "border-slate-200",
                )}
              >
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="truncate font-semibold text-slate-900">{user.displayName}</span>
                      {user.headAdmin ? (
                        <span className="inline-flex items-center gap-1 rounded-full bg-amber-100 px-2 py-0.5 text-[0.6875rem] font-bold text-amber-800">
                          <Crown size={12} /> Head admin
                        </span>
                      ) : (
                        user.admin && (
                          <span className="inline-flex items-center gap-1 rounded-full bg-violet-100 px-2 py-0.5 text-[0.6875rem] font-bold text-violet-700">
                            <ShieldCheck size={12} /> Admin
                          </span>
                        )
                      )}
                      {user.blockedAt && (
                        <span className="rounded-full bg-red-100 px-2 py-0.5 text-[0.6875rem] font-bold text-red-700">
                          Blocked {formatDate(user.blockedAt)}
                        </span>
                      )}
                      {user.blockedAt && user.blockedReason && (
                        <span className="basis-full text-xs text-red-700">Reason: {user.blockedReason}</span>
                      )}
                      {isMe && <span className="text-xs text-slate-500">(you)</span>}
                    </div>
                    <div className="mt-0.5 text-sm text-slate-600">
                      {user.username ? `@${user.username}` : "No username"} · {user.email ?? "No email"}
                    </div>
                    <div className="mt-0.5 text-xs text-slate-500">
                      Joined {formatDate(user.createdAt)} · Last sign-in {formatDate(user.lastLoginAt)}
                    </div>
                  </div>

                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      disabled={busy || !user.canResetPassword || !!user.blockedAt}
                      onClick={() => setConfirmReset(user)}
                      title={
                        user.blockedAt
                          ? "Unblock the account first"
                          : user.canResetPassword
                            ? "Email a password reset link"
                            : "Needs an email address and a password sign-in"
                      }
                      className="flex items-center gap-1.5 rounded-lg border border-slate-200 bg-surface px-3 py-1.5 text-sm font-semibold text-slate-700 hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-50"
                    >
                      <Mail size={15} /> Reset password
                    </button>
                    {iAmHead && !user.headAdmin && !user.blockedAt && (
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => setConfirmAdmin(user)}
                        className={cn(
                          "flex items-center gap-1.5 rounded-lg border bg-surface px-3 py-1.5 text-sm font-semibold disabled:opacity-50",
                          user.admin
                            ? "border-slate-200 text-slate-700 hover:bg-slate-50"
                            : "border-violet-200 text-violet-700 hover:bg-violet-50",
                        )}
                      >
                        {user.admin ? <ShieldOff size={15} /> : <ShieldCheck size={15} />}
                        {user.admin ? "Remove admin" : "Make admin"}
                      </button>
                    )}
                    {/* The head admin cannot be blocked; other admins only by the head admin. */}
                    {!isMe && !user.headAdmin && (!user.admin || iAmHead) &&
                      (user.blockedAt ? (
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => void unblock(user)}
                          className="flex items-center gap-1.5 rounded-lg border border-emerald-200 bg-surface px-3 py-1.5 text-sm font-semibold text-emerald-700 hover:bg-emerald-50 disabled:opacity-50"
                        >
                          <Unlock size={15} /> Unblock
                        </button>
                      ) : (
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => setConfirmBlock(user)}
                          className="flex items-center gap-1.5 rounded-lg border border-red-200 bg-surface px-3 py-1.5 text-sm font-semibold text-red-700 hover:bg-red-50 disabled:opacity-50"
                        >
                          <Ban size={15} /> Block
                        </button>
                      ))}
                    {busy && <Spinner className="h-4 w-4 self-center" />}
                  </div>
                </div>
              </li>
            );
          })}
        </ul>
      )}

      {data && data.total > PAGE_SIZE && (
        <div className="flex items-center justify-between text-sm text-slate-600">
          <button
            type="button"
            disabled={page === 0}
            onClick={() => setPage((p) => p - 1)}
            className="flex items-center gap-1 rounded-lg px-2 py-1.5 font-semibold hover:bg-slate-100 disabled:opacity-40"
          >
            <ChevronLeft size={16} /> Previous
          </button>
          <span>
            Page {page + 1} of {pages} · {data.total} users
          </span>
          <button
            type="button"
            disabled={page + 1 >= pages}
            onClick={() => setPage((p) => p + 1)}
            className="flex items-center gap-1 rounded-lg px-2 py-1.5 font-semibold hover:bg-slate-100 disabled:opacity-40"
          >
            Next <ChevronRight size={16} />
          </button>
        </div>
      )}

      {confirmBlock && (
        <BlockDialog
          user={confirmBlock}
          onClose={() => setConfirmBlock(null)}
          onBlock={(reason) => {
            const user = confirmBlock;
            setConfirmBlock(null);
            void block(user, reason);
          }}
        />
      )}
      {confirmAdmin && (
        <ConfirmDialog
          title={confirmAdmin.admin ? `Remove ${confirmAdmin.displayName}'s admin rights?` : `Make ${confirmAdmin.displayName} an admin?`}
          message={
            confirmAdmin.admin
              ? "They can no longer manage users, imports, or official content. This takes effect on their next request."
              : "Admins can block users, send reset emails, import documents, and change the official Core and Calthora content and rules. Only you can grant or remove admin rights."
          }
          confirmLabel={confirmAdmin.admin ? "Remove admin" : "Make admin"}
          onClose={() => setConfirmAdmin(null)}
          onConfirm={() => {
            const user = confirmAdmin;
            setConfirmAdmin(null);
            void toggleAdmin(user);
          }}
        />
      )}
      {confirmReset && (
        <ConfirmDialog
          title={`Email ${confirmReset.displayName} a reset link?`}
          message={
            <>
              A link to choose a new password is sent to <strong>{confirmReset.email}</strong>. Their current password
              keeps working until they use the link.
            </>
          }
          confirmLabel="Send email"
          onClose={() => setConfirmReset(null)}
          onConfirm={() => {
            const user = confirmReset;
            setConfirmReset(null);
            void reset(user);
          }}
        />
      )}
    </div>
  );
}

/** Asks why: the reason is emailed to the user and shown when they try to sign in. */
function BlockDialog({ user, onBlock, onClose }: { user: AdminUser; onBlock: (reason: string) => void; onClose: () => void }) {
  const [reason, setReason] = useState("");
  return (
    <Modal
      title={`Block ${user.displayName}?`}
      onClose={onClose}
      footer={
        <>
          <SecondaryButton onClick={onClose}>Cancel</SecondaryButton>
          <button
            type="button"
            disabled={!reason.trim()}
            onClick={() => onBlock(reason.trim())}
            className="rounded-lg bg-red-600 px-3.5 py-2 text-sm font-semibold text-white hover:brightness-90 disabled:opacity-50"
          >
            Block
          </button>
        </>
      }
    >
      <div className="space-y-3 text-sm text-slate-700">
        <p>
          They are signed out on every device at once and cannot sign in or reset their password until you unblock them.
          Their characters and campaigns are kept.
        </p>
        <label className="block space-y-1">
          <span className="block font-medium text-slate-800">Reason</span>
          <textarea
            value={reason}
            onChange={(event) => setReason(event.target.value)}
            rows={3}
            maxLength={1000}
            placeholder="e.g. Repeated spam in campaign chats"
            className={cn(inputClass, "resize-y")}
          />
          <span className="block text-xs text-slate-500">
            {user.email ? `Emailed to ${user.email} and shown when they try to sign in.` : "They have no email address; it is shown when they try to sign in."}
          </span>
        </label>
      </div>
    </Modal>
  );
}
