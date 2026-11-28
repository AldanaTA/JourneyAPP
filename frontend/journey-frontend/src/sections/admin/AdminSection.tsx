import { lazy, Suspense } from "react";
import { BookMarked, FileUp, Users } from "lucide-react";
import { Navigate, useSearchParams } from "react-router-dom";
import { useAuthStore } from "@/auth/authStore";
import { Spinner } from "@/components/ui/spinner";
import { cn } from "@/lib/utils";

const AdminUsers = lazy(() => import("./AdminUsers"));
const AdminImports = lazy(() => import("./AdminImports"));
const AdminContent = lazy(() => import("./AdminContent"));

const TABS = [
  { value: "users", label: "Users", icon: Users },
  { value: "content", label: "Content", icon: BookMarked },
  { value: "imports", label: "Imports", icon: FileUp },
] as const;

type Tab = (typeof TABS)[number]["value"];

/** Admin tools: users, official content, and document imports. Other users are sent back to the library. */
export default function AdminSection() {
  const admin = useAuthStore((state) => state.user?.admin ?? false);
  const [params, setParams] = useSearchParams();
  const tab: Tab = TABS.find((t) => t.value === params.get("tab"))?.value ?? "users";

  if (!admin) return <Navigate to="/library" replace />;

  return (
    <div className="space-y-5">
      <header className="space-y-1 border-b border-slate-200 pb-3">
        <p className="text-[11px] font-bold uppercase tracking-[0.18em] text-violet-600">Admin</p>
        <h2 className="text-2xl font-semibold tracking-tight text-slate-900 md:text-3xl">
          {TABS.find((t) => t.value === tab)?.label}
        </h2>
      </header>

      <div className="flex gap-1 rounded-xl bg-slate-100 p-1" role="tablist" aria-label="Admin tools">
        {TABS.map(({ value, label, icon: Icon }) => (
          <button
            key={value}
            type="button"
            role="tab"
            aria-selected={tab === value}
            onClick={() => setParams(value === "users" ? {} : { tab: value }, { replace: true })}
            className={cn(
              "flex flex-1 items-center justify-center gap-1.5 rounded-lg px-3 py-2 text-sm font-semibold",
              tab === value ? "bg-white text-violet-700 shadow-sm" : "text-slate-600 hover:text-slate-900",
            )}
          >
            <Icon size={15} /> {label}
          </button>
        ))}
      </div>

      <Suspense
        fallback={
          <div className="flex items-center justify-center gap-2 py-10 text-slate-500">
            <Spinner className="h-4 w-4" /> Loading…
          </div>
        }
      >
        {tab === "users" ? <AdminUsers /> : tab === "content" ? <AdminContent /> : <AdminImports />}
      </Suspense>
    </div>
  );
}
