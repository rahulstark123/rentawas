"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import {
  RefreshCw,
  Lock,
  LogOut,
  Search,
  X,
  ChevronLeft,
  ChevronRight,
  Bell,
  Filter,
} from "lucide-react";

type LogRow = {
  id: string;
  device_id: string | null;
  app_package: string | null;
  app_name: string | null;
  title: string | null;
  text: string | null;
  big_text: string | null;
  received_at: string | null;
  synced_at: string | null;
};

type Filters = {
  search: string;
  appName: string;
  deviceId: string;
  dateFrom: string;
  dateTo: string;
  pageSize: number;
};

const TOKEN_KEY = "nlogs_token";
const EMPTY_FILTERS: Filters = {
  search: "",
  appName: "",
  deviceId: "",
  dateFrom: "",
  dateTo: "",
  pageSize: 50,
};

function fmtDate(iso: string | null): string {
  if (!iso) return "—";
  const d = new Date(iso);
  if (isNaN(d.getTime())) return iso;
  return d.toLocaleString(undefined, {
    year: "numeric",
    month: "short",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
  });
}

export default function NotificationLogsPage() {
  const [token, setToken] = useState<string | null>(null);
  const [authChecked, setAuthChecked] = useState(false);

  // Restore token from sessionStorage on mount.
  useEffect(() => {
    try {
      const t = sessionStorage.getItem(TOKEN_KEY);
      if (t) setToken(t);
    } catch {
      /* ignore */
    }
    setAuthChecked(true);
  }, []);

  const handleAuthed = (t: string) => {
    try {
      sessionStorage.setItem(TOKEN_KEY, t);
    } catch {
      /* ignore */
    }
    setToken(t);
  };

  const handleLogout = () => {
    try {
      sessionStorage.removeItem(TOKEN_KEY);
    } catch {
      /* ignore */
    }
    setToken(null);
  };

  if (!authChecked) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-slate-950 text-slate-400">
        Loading…
      </div>
    );
  }

  if (!token) return <LockScreen onAuthed={handleAuthed} />;

  return <LogsView token={token} onLogout={handleLogout} onExpired={handleLogout} />;
}

/* ----------------------------- Lock Screen ----------------------------- */

function LockScreen({ onAuthed }: { onAuthed: (token: string) => void }) {
  const [key, setKey] = useState("");
  const [passcode, setPasscode] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError("");
    setLoading(true);
    try {
      const res = await fetch("/api/notification-logs/auth", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ key: key.trim(), passcode: passcode.trim() }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data?.error || "Access denied.");
        return;
      }
      onAuthed(data.token);
    } catch {
      setError("Network error. Please try again.");
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen flex items-center justify-center bg-gradient-to-br from-slate-950 via-slate-900 to-slate-950 px-4">
      <form
        onSubmit={submit}
        className="w-full max-w-sm rounded-2xl border border-slate-800 bg-slate-900/70 backdrop-blur p-6 sm:p-8 shadow-2xl"
      >
        <div className="flex flex-col items-center text-center mb-6">
          <div className="w-14 h-14 rounded-2xl bg-indigo-500/15 flex items-center justify-center mb-4">
            <Lock className="w-7 h-7 text-indigo-400" />
          </div>
          <h1 className="text-xl font-semibold text-white">Notification Logs</h1>
          <p className="text-sm text-slate-400 mt-1">
            Enter your access key and passcode to continue.
          </p>
        </div>

        <label className="block text-xs font-medium text-slate-400 mb-1">Key</label>
        <input
          type="text"
          value={key}
          onChange={(e) => setKey(e.target.value)}
          autoComplete="off"
          autoCapitalize="none"
          spellCheck={false}
          placeholder="Access key"
          className="w-full mb-4 rounded-lg bg-slate-800 border border-slate-700 px-3 py-2.5 text-white placeholder-slate-500 focus:outline-none focus:ring-2 focus:ring-indigo-500"
        />

        <label className="block text-xs font-medium text-slate-400 mb-1">
          Passcode
        </label>
        <input
          type="password"
          inputMode="numeric"
          pattern="[0-9]*"
          value={passcode}
          onChange={(e) => setPasscode(e.target.value.replace(/\D/g, ""))}
          autoComplete="off"
          placeholder="Numeric passcode"
          className="w-full mb-5 rounded-lg bg-slate-800 border border-slate-700 px-3 py-2.5 text-white placeholder-slate-500 tracking-widest focus:outline-none focus:ring-2 focus:ring-indigo-500"
        />

        {error && (
          <div className="mb-4 text-sm text-red-400 bg-red-500/10 border border-red-500/30 rounded-lg px-3 py-2">
            {error}
          </div>
        )}

        <button
          type="submit"
          disabled={loading || !key || !passcode}
          className="w-full rounded-lg bg-indigo-600 hover:bg-indigo-500 disabled:opacity-50 disabled:cursor-not-allowed text-white font-medium py-2.5 transition-colors"
        >
          {loading ? "Unlocking…" : "Unlock"}
        </button>
      </form>
    </div>
  );
}

/* ----------------------------- Logs View ----------------------------- */

function LogsView({
  token,
  onLogout,
  onExpired,
}: {
  token: string;
  onLogout: () => void;
  onExpired: () => void;
}) {
  // Applied filters (used for queries) vs draft (in the inputs).
  const [applied, setApplied] = useState<Filters>(EMPTY_FILTERS);
  const [draft, setDraft] = useState<Filters>(EMPTY_FILTERS);
  const [page, setPage] = useState(1);

  const [rows, setRows] = useState<LogRow[]>([]);
  const [count, setCount] = useState(0);
  const [totalPages, setTotalPages] = useState(1);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  const [appNames, setAppNames] = useState<string[]>([]);
  const [deviceIds, setDeviceIds] = useState<string[]>([]);
  const [showFilters, setShowFilters] = useState(false);

  const authHeaders = { "x-logs-token": token };

  const fetchFacets = useCallback(async () => {
    try {
      const res = await fetch("/api/notification-logs?facets=1", {
        headers: authHeaders,
      });
      if (res.status === 401) return onExpired();
      const data = await res.json();
      if (res.ok) {
        setAppNames(data.appNames || []);
        setDeviceIds(data.deviceIds || []);
      }
    } catch {
      /* non-fatal */
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [token]);

  const fetchRows = useCallback(
    async (f: Filters, p: number) => {
      setLoading(true);
      setError("");
      try {
        const params = new URLSearchParams({
          page: String(p),
          pageSize: String(f.pageSize),
        });
        if (f.search) params.set("search", f.search);
        if (f.appName) params.set("appName", f.appName);
        if (f.deviceId) params.set("deviceId", f.deviceId);
        if (f.dateFrom) params.set("dateFrom", new Date(f.dateFrom).toISOString());
        if (f.dateTo) params.set("dateTo", new Date(f.dateTo).toISOString());

        const res = await fetch(`/api/notification-logs?${params.toString()}`, {
          headers: authHeaders,
        });
        if (res.status === 401) return onExpired();
        const data = await res.json();
        if (!res.ok) {
          setError(data?.error || "Failed to load logs.");
          return;
        }
        setRows(data.rows || []);
        setCount(data.count || 0);
        setTotalPages(data.totalPages || 1);
      } catch {
        setError("Network error while loading logs.");
      } finally {
        setLoading(false);
      }
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [token]
  );

  // Initial load.
  useEffect(() => {
    fetchFacets();
    fetchRows(EMPTY_FILTERS, 1);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const applyFilters = () => {
    setApplied(draft);
    setPage(1);
    fetchRows(draft, 1);
  };

  const clearFilters = () => {
    setDraft(EMPTY_FILTERS);
    setApplied(EMPTY_FILTERS);
    setPage(1);
    fetchRows(EMPTY_FILTERS, 1);
  };

  const refresh = () => {
    fetchFacets();
    fetchRows(applied, page);
  };

  const goToPage = (p: number) => {
    const next = Math.min(Math.max(1, p), totalPages);
    setPage(next);
    fetchRows(applied, next);
  };

  const activeFilterCount = [
    applied.search,
    applied.appName,
    applied.deviceId,
    applied.dateFrom,
    applied.dateTo,
  ].filter(Boolean).length;

  return (
    <div className="min-h-screen bg-slate-950 text-slate-200">
      {/* Header */}
      <header className="sticky top-0 z-20 border-b border-slate-800 bg-slate-950/90 backdrop-blur">
        <div className="max-w-7xl mx-auto px-3 sm:px-6 py-3 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-9 h-9 rounded-xl bg-indigo-500/15 flex items-center justify-center shrink-0">
              <Bell className="w-5 h-5 text-indigo-400" />
            </div>
            <div className="min-w-0">
              <h1 className="text-sm sm:text-base font-semibold text-white truncate">
                Notification Logs
              </h1>
              <p className="text-xs text-slate-500">
                {count.toLocaleString()} records
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <button
              onClick={refresh}
              disabled={loading}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-800 hover:bg-slate-700 px-3 py-2 text-sm font-medium disabled:opacity-50 transition-colors"
              title="Refresh"
            >
              <RefreshCw
                className={`w-4 h-4 ${loading ? "animate-spin" : ""}`}
              />
              <span className="hidden sm:inline">Refresh</span>
            </button>
            <button
              onClick={onLogout}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-800 hover:bg-slate-700 px-3 py-2 text-sm font-medium transition-colors"
              title="Lock"
            >
              <LogOut className="w-4 h-4" />
              <span className="hidden sm:inline">Lock</span>
            </button>
          </div>
        </div>
      </header>

      <main className="max-w-7xl mx-auto px-3 sm:px-6 py-4">
        {/* Filter toggle (mobile) + search (always) */}
        <div className="flex items-center gap-2 mb-3">
          <div className="relative flex-1">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-500" />
            <input
              type="text"
              value={draft.search}
              onChange={(e) => setDraft({ ...draft, search: e.target.value })}
              onKeyDown={(e) => e.key === "Enter" && applyFilters()}
              placeholder="Search title, text, app…"
              className="w-full rounded-lg bg-slate-900 border border-slate-800 pl-9 pr-3 py-2.5 text-sm text-white placeholder-slate-500 focus:outline-none focus:ring-2 focus:ring-indigo-500"
            />
          </div>
          <button
            onClick={() => setShowFilters((s) => !s)}
            className="relative inline-flex items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-800 hover:bg-slate-700 px-3 py-2.5 text-sm font-medium shrink-0 transition-colors"
          >
            <Filter className="w-4 h-4" />
            <span className="hidden sm:inline">Filters</span>
            {activeFilterCount > 0 && (
              <span className="absolute -top-1.5 -right-1.5 w-5 h-5 text-[10px] rounded-full bg-indigo-500 text-white flex items-center justify-center">
                {activeFilterCount}
              </span>
            )}
          </button>
        </div>

        {/* Filter panel */}
        {showFilters && (
          <div className="mb-4 rounded-xl border border-slate-800 bg-slate-900/60 p-3 sm:p-4 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
            <div>
              <label className="block text-xs text-slate-400 mb-1">App name</label>
              <input
                list="nlogs-apps"
                value={draft.appName}
                onChange={(e) => setDraft({ ...draft, appName: e.target.value })}
                placeholder="Any app"
                className="w-full rounded-lg bg-slate-800 border border-slate-700 px-3 py-2 text-sm text-white focus:outline-none focus:ring-2 focus:ring-indigo-500"
              />
              <datalist id="nlogs-apps">
                {appNames.map((a) => (
                  <option key={a} value={a} />
                ))}
              </datalist>
            </div>
            <div>
              <label className="block text-xs text-slate-400 mb-1">Device ID</label>
              <input
                list="nlogs-devices"
                value={draft.deviceId}
                onChange={(e) =>
                  setDraft({ ...draft, deviceId: e.target.value })
                }
                placeholder="Any device"
                className="w-full rounded-lg bg-slate-800 border border-slate-700 px-3 py-2 text-sm text-white focus:outline-none focus:ring-2 focus:ring-indigo-500"
              />
              <datalist id="nlogs-devices">
                {deviceIds.map((d) => (
                  <option key={d} value={d} />
                ))}
              </datalist>
            </div>
            <div>
              <label className="block text-xs text-slate-400 mb-1">
                Rows per page
              </label>
              <select
                value={draft.pageSize}
                onChange={(e) =>
                  setDraft({ ...draft, pageSize: Number(e.target.value) })
                }
                className="w-full rounded-lg bg-slate-800 border border-slate-700 px-3 py-2 text-sm text-white focus:outline-none focus:ring-2 focus:ring-indigo-500"
              >
                {[25, 50, 100, 200].map((n) => (
                  <option key={n} value={n}>
                    {n}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs text-slate-400 mb-1">From</label>
              <input
                type="datetime-local"
                value={draft.dateFrom}
                onChange={(e) =>
                  setDraft({ ...draft, dateFrom: e.target.value })
                }
                className="w-full rounded-lg bg-slate-800 border border-slate-700 px-3 py-2 text-sm text-white focus:outline-none focus:ring-2 focus:ring-indigo-500"
              />
            </div>
            <div>
              <label className="block text-xs text-slate-400 mb-1">To</label>
              <input
                type="datetime-local"
                value={draft.dateTo}
                onChange={(e) => setDraft({ ...draft, dateTo: e.target.value })}
                className="w-full rounded-lg bg-slate-800 border border-slate-700 px-3 py-2 text-sm text-white focus:outline-none focus:ring-2 focus:ring-indigo-500"
              />
            </div>
            <div className="flex items-end gap-2">
              <button
                onClick={applyFilters}
                className="flex-1 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-white text-sm font-medium py-2 transition-colors"
              >
                Apply
              </button>
              <button
                onClick={clearFilters}
                className="inline-flex items-center gap-1 rounded-lg border border-slate-700 bg-slate-800 hover:bg-slate-700 text-sm px-3 py-2 transition-colors"
              >
                <X className="w-4 h-4" /> Clear
              </button>
            </div>
          </div>
        )}

        {error && (
          <div className="mb-4 text-sm text-red-400 bg-red-500/10 border border-red-500/30 rounded-lg px-3 py-2">
            {error}
          </div>
        )}

        {/* Desktop table */}
        <div className="hidden md:block rounded-xl border border-slate-800 overflow-hidden">
          <table className="w-full text-sm">
            <thead className="bg-slate-900 text-slate-400">
              <tr>
                <th className="text-left font-medium px-4 py-3 w-40">App</th>
                <th className="text-left font-medium px-4 py-3">Notification</th>
                <th className="text-left font-medium px-4 py-3 w-44">Device</th>
                <th className="text-left font-medium px-4 py-3 w-44">Received</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800">
              {rows.map((r) => (
                <tr key={r.id} className="hover:bg-slate-900/50 align-top">
                  <td className="px-4 py-3">
                    <div className="font-medium text-white truncate max-w-[9rem]">
                      {r.app_name || "—"}
                    </div>
                    <div className="text-xs text-slate-500 truncate max-w-[9rem]">
                      {r.app_package}
                    </div>
                  </td>
                  <td className="px-4 py-3 max-w-md">
                    {r.title && (
                      <div className="font-medium text-slate-200 break-words">
                        {r.title}
                      </div>
                    )}
                    <div className="text-slate-400 break-words whitespace-pre-wrap">
                      {r.big_text || r.text || "—"}
                    </div>
                  </td>
                  <td className="px-4 py-3">
                    <span className="text-xs font-mono text-slate-400 break-all">
                      {r.device_id || "—"}
                    </span>
                  </td>
                  <td className="px-4 py-3 text-slate-400 whitespace-nowrap">
                    {fmtDate(r.received_at)}
                  </td>
                </tr>
              ))}
              {!loading && rows.length === 0 && (
                <tr>
                  <td colSpan={4} className="px-4 py-12 text-center text-slate-500">
                    No notifications found.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>

        {/* Mobile cards */}
        <div className="md:hidden space-y-2.5">
          {rows.map((r) => (
            <div
              key={r.id}
              className="rounded-xl border border-slate-800 bg-slate-900/60 p-3.5"
            >
              <div className="flex items-center justify-between gap-2 mb-1.5">
                <span className="text-sm font-medium text-white truncate">
                  {r.app_name || "—"}
                </span>
                <span className="text-[11px] text-slate-500 whitespace-nowrap shrink-0">
                  {fmtDate(r.received_at)}
                </span>
              </div>
              {r.title && (
                <div className="text-sm font-medium text-slate-200 break-words">
                  {r.title}
                </div>
              )}
              <div className="text-sm text-slate-400 break-words whitespace-pre-wrap mt-0.5">
                {r.big_text || r.text || "—"}
              </div>
              <div className="mt-2 text-[11px] font-mono text-slate-600 break-all">
                {r.device_id}
              </div>
            </div>
          ))}
          {!loading && rows.length === 0 && (
            <div className="py-12 text-center text-slate-500">
              No notifications found.
            </div>
          )}
        </div>

        {loading && (
          <div className="py-8 text-center text-slate-500 text-sm">Loading…</div>
        )}

        {/* Pagination */}
        {rows.length > 0 && (
          <div className="mt-4 flex items-center justify-between gap-3">
            <span className="text-xs sm:text-sm text-slate-500">
              Page {page} of {totalPages}
            </span>
            <div className="flex items-center gap-2">
              <button
                onClick={() => goToPage(page - 1)}
                disabled={page <= 1 || loading}
                className="inline-flex items-center gap-1 rounded-lg border border-slate-700 bg-slate-800 hover:bg-slate-700 px-3 py-2 text-sm disabled:opacity-40 disabled:cursor-not-allowed transition-colors"
              >
                <ChevronLeft className="w-4 h-4" /> Prev
              </button>
              <button
                onClick={() => goToPage(page + 1)}
                disabled={page >= totalPages || loading}
                className="inline-flex items-center gap-1 rounded-lg border border-slate-700 bg-slate-800 hover:bg-slate-700 px-3 py-2 text-sm disabled:opacity-40 disabled:cursor-not-allowed transition-colors"
              >
                Next <ChevronRight className="w-4 h-4" />
              </button>
            </div>
          </div>
        )}
      </main>
    </div>
  );
}
