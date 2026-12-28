import { useCallback, useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import {
  ArrowLeft,
  ChevronLeft,
  ChevronRight,
  RefreshCw,
  Search,
  ShieldCheck,
} from "lucide-react";
import Header from "../../components/Header";
import { api } from "../../services/api/client";
import { t } from "../../i18n";
import { useLocale } from "../../i18n/useLocale";

type AuditAction =
  | "LOGIN_SUCCESS"
  | "LOGIN_FAILED"
  | "REGISTER_SUCCESS"
  | "REGISTER_FAILED"
  | "PASSWORD_CHANGED"
  | "PASSWORD_CHANGE_FAILED"
  | "TOKEN_REVOKED";

type AuditStatus = "SUCCESS" | "FAILED";

type AuditLogItem = {
  id: number;
  userId: number | null;
  username: string | null;
  action: AuditAction;
  status: AuditStatus;
  ipAddress: string | null;
  userAgent: string | null;
  details: string | null;
  createdAt: string;
};

type AuditLogPageResponse = {
  items: AuditLogItem[];
  page: number;
  size: number;
  totalElements: number;
  totalPages: number;
  hasMore: boolean;
};

const ACTION_LABEL_MAP: Record<AuditAction, () => string> = {
  LOGIN_SUCCESS: () => t("security.action.LOGIN_SUCCESS"),
  LOGIN_FAILED: () => t("security.action.LOGIN_FAILED"),
  REGISTER_SUCCESS: () => t("security.action.REGISTER_SUCCESS"),
  REGISTER_FAILED: () => t("security.action.REGISTER_FAILED"),
  PASSWORD_CHANGED: () => t("security.action.PASSWORD_CHANGED"),
  PASSWORD_CHANGE_FAILED: () => t("security.action.PASSWORD_CHANGE_FAILED"),
  TOKEN_REVOKED: () => t("security.action.TOKEN_REVOKED"),
};

const formatDateTime = (iso?: string) => {
  if (!iso) return "";
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  return date.toLocaleString([], {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  });
};

const summarizeUserAgent = (ua?: string | null): string => {
  if (!ua) return "—";
  let browser = "Trình duyệt";
  if (ua.includes("Edg/")) browser = "Edge";
  else if (ua.includes("Chrome/")) browser = "Chrome";
  else if (ua.includes("Firefox/")) browser = "Firefox";
  else if (ua.includes("Safari/")) browser = "Safari";

  let os = "";
  if (ua.includes("Windows")) os = "Windows";
  else if (ua.includes("Android")) os = "Android";
  else if (ua.includes("iPhone") || ua.includes("iPad")) os = "iOS";
  else if (ua.includes("Mac OS")) os = "macOS";
  else if (ua.includes("Linux")) os = "Linux";

  return os ? `${browser} · ${os}` : browser;
};

export default function AdminAuditLogPage() {
  useLocale();
  const navigate = useNavigate();

  const [checkingRole, setCheckingRole] = useState(true);
  const [isAdmin, setIsAdmin] = useState(false);

  const [logs, setLogs] = useState<AuditLogItem[]>([]);
  const [usernameFilter, setUsernameFilter] = useState("");
  const [debouncedUsername, setDebouncedUsername] = useState("");
  const [actionFilter, setActionFilter] = useState<AuditAction | "">("");
  const [statusFilter, setStatusFilter] = useState<AuditStatus | "">("");
  const [page, setPage] = useState(0);
  const [totalPages, setTotalPages] = useState(0);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let mounted = true;
    api
      .get("/users/me")
      .then((resp) => {
        if (!mounted) return;
        const role = String(resp.data?.role ?? "").toUpperCase();
        if (role !== "ADMIN") {
          navigate("/", { replace: true });
          return;
        }
        setIsAdmin(true);
      })
      .catch(() => {
        if (!mounted) return;
        navigate("/", { replace: true });
      })
      .finally(() => {
        if (mounted) setCheckingRole(false);
      });

    return () => {
      mounted = false;
    };
  }, [navigate]);

  useEffect(() => {
    const timer = setTimeout(() => {
      setDebouncedUsername(usernameFilter.trim());
      setPage(0);
    }, 300);
    return () => clearTimeout(timer);
  }, [usernameFilter]);

  const fetchLogs = useCallback(async () => {
    if (!isAdmin) return;
    setLoading(true);
    setError(null);
    try {
      const params: Record<string, string | number> = {
        page,
        size: 20,
      };
      if (debouncedUsername) params.username = debouncedUsername;
      if (actionFilter) params.action = actionFilter;
      if (statusFilter) params.status = statusFilter;

      const resp = await api.get<AuditLogPageResponse>("/admin/audit-logs", {
        params,
      });
      setLogs(resp.data.items ?? []);
      setTotalPages(resp.data.totalPages ?? 0);
    } catch (err: any) {
      if (err?.response?.status === 403) {
        navigate("/", { replace: true });
        return;
      }
      setError(t("common.error"));
    } finally {
      setLoading(false);
    }
  }, [isAdmin, page, debouncedUsername, actionFilter, statusFilter, navigate]);

  useEffect(() => {
    void fetchLogs();
  }, [fetchLogs]);

  if (checkingRole) {
    return (
      <div className="min-h-screen flex flex-col bg-background text-text">
        <Header />
        <div className="flex-1 flex items-center justify-center text-muted-text">
          {t("common.loading")}
        </div>
      </div>
    );
  }

  if (!isAdmin) {
    return null;
  }

  return (
    <div className="min-h-screen flex flex-col bg-background text-text">
      <Header />

      <div className="flex-1 w-full max-w-6xl mx-auto py-5 sm:py-8 px-3 sm:px-6 flex flex-col gap-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <ShieldCheck className="w-6 h-6 text-primary flex-none" />
            <h1 className="text-xl sm:text-2xl font-bold text-text">
              {t("nav.admin")}
            </h1>
          </div>

          <button
            type="button"
            onClick={() => navigate("/")}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-border bg-surface text-sm text-text hover:bg-background transition-colors"
          >
            <ArrowLeft className="w-4 h-4" />
            <span>{t("nav.chat")}</span>
          </button>
        </div>

        {/* Filter bar */}
        <div className="rounded-xl bg-surface border border-border p-3 sm:p-4 flex flex-col sm:flex-row flex-wrap items-stretch sm:items-center gap-2.5">
          <div className="relative flex-1 min-w-[200px]">
            <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-muted-text" />
            <input
              type="search"
              value={usernameFilter}
              onChange={(e) => setUsernameFilter(e.target.value)}
              placeholder="Tìm theo tên đăng nhập..."
              className="w-full pl-9 pr-3 py-2 rounded-lg border border-border bg-background text-text placeholder:text-muted-text text-sm outline-none"
            />
          </div>

          <select
            value={actionFilter}
            onChange={(e) => {
              setActionFilter(e.target.value as AuditAction | "");
              setPage(0);
            }}
            aria-label="Lọc theo hành động"
            className="px-3 py-2 rounded-lg border border-border bg-background text-text text-sm outline-none"
          >
            <option value="">Tất cả hành động</option>
            <option value="LOGIN_SUCCESS">{t("security.action.LOGIN_SUCCESS")}</option>
            <option value="LOGIN_FAILED">{t("security.action.LOGIN_FAILED")}</option>
            <option value="PASSWORD_CHANGED">{t("security.action.PASSWORD_CHANGED")}</option>
            <option value="PASSWORD_CHANGE_FAILED">
              {t("security.action.PASSWORD_CHANGE_FAILED")}
            </option>
            <option value="TOKEN_REVOKED">{t("security.action.TOKEN_REVOKED")}</option>
            <option value="REGISTER_SUCCESS">{t("security.action.REGISTER_SUCCESS")}</option>
            <option value="REGISTER_FAILED">{t("security.action.REGISTER_FAILED")}</option>
          </select>

          <select
            value={statusFilter}
            onChange={(e) => {
              setStatusFilter(e.target.value as AuditStatus | "");
              setPage(0);
            }}
            aria-label="Lọc theo trạng thái"
            className="px-3 py-2 rounded-lg border border-border bg-background text-text text-sm outline-none"
          >
            <option value="">Tất cả trạng thái</option>
            <option value="SUCCESS">{t("security.statusSuccess")}</option>
            <option value="FAILED">{t("security.statusFailed")}</option>
          </select>

          <button
            type="button"
            onClick={() => void fetchLogs()}
            className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-lg border border-border bg-background text-sm text-text hover:bg-surface transition-colors"
          >
            <RefreshCw className={`w-4 h-4 ${loading ? "animate-spin" : ""}`} />
            <span>Làm mới</span>
          </button>
        </div>

        {/* Table / list */}
        <div className="rounded-xl bg-surface border border-border overflow-hidden">
          {loading && logs.length === 0 ? (
            <div className="py-12 text-center text-sm text-muted-text">
              {t("common.loading")}
            </div>
          ) : error ? (
            <div className="py-12 text-center text-sm text-red-500">{error}</div>
          ) : logs.length === 0 ? (
            <div className="py-12 text-center text-sm text-muted-text">
              {t("security.auditEmpty")}
            </div>
          ) : (
            <>
              {/* Desktop table */}
              <div className="hidden md:block overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="border-b border-border bg-background/60 text-xs uppercase text-muted-text">
                      <th className="py-3 px-4 font-semibold">Thời gian</th>
                      <th className="py-3 px-4 font-semibold">Tài khoản</th>
                      <th className="py-3 px-4 font-semibold">Hành động</th>
                      <th className="py-3 px-4 font-semibold">Trạng thái</th>
                      <th className="py-3 px-4 font-semibold">Chi tiết</th>
                      <th className="py-3 px-4 font-semibold">IP / Thiết bị</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border text-sm">
                    {logs.map((item) => {
                      const label = ACTION_LABEL_MAP[item.action]?.() ?? item.action;
                      const isOk = item.status === "SUCCESS";
                      return (
                        <tr
                          key={item.id}
                          className="hover:bg-background/50 transition-colors"
                        >
                          <td className="py-3 px-4 whitespace-nowrap text-xs text-muted-text">
                            {formatDateTime(item.createdAt)}
                          </td>
                          <td className="py-3 px-4 whitespace-nowrap">
                            <span className="font-medium text-text">
                              {item.username ? `@${item.username}` : "—"}
                            </span>
                            {item.userId != null && (
                              <span className="ml-1.5 text-xs text-muted-text">
                                #{item.userId}
                              </span>
                            )}
                          </td>
                          <td className="py-3 px-4 whitespace-nowrap text-text">
                            {label}
                          </td>
                          <td className="py-3 px-4 whitespace-nowrap">
                            <span
                              className={`inline-block text-xs font-medium px-2 py-0.5 rounded-full ${
                                isOk
                                  ? "bg-emerald-500/15 text-emerald-600 dark:text-emerald-400"
                                  : "bg-red-500/15 text-red-600 dark:text-red-400"
                              }`}
                            >
                              {isOk
                                ? t("security.statusSuccess")
                                : t("security.statusFailed")}
                            </span>
                          </td>
                          <td className="py-3 px-4 text-xs text-muted-text max-w-[220px] truncate" title={item.details ?? ""}>
                            {item.details || "—"}
                          </td>
                          <td className="py-3 px-4 text-xs text-muted-text">
                            <div>{item.ipAddress || "—"}</div>
                            <div className="opacity-80">
                              {summarizeUserAgent(item.userAgent)}
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>

              {/* Mobile cards */}
              <div className="md:hidden divide-y divide-border">
                {logs.map((item) => {
                  const label = ACTION_LABEL_MAP[item.action]?.() ?? item.action;
                  const isOk = item.status === "SUCCESS";
                  return (
                    <div key={item.id} className="p-3.5 flex flex-col gap-1.5">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-sm font-semibold text-text">
                          {item.username ? `@${item.username}` : "—"}
                        </span>
                        <span
                          className={`text-[11px] font-medium px-2 py-0.5 rounded-full ${
                            isOk
                              ? "bg-emerald-500/15 text-emerald-600 dark:text-emerald-400"
                              : "bg-red-500/15 text-red-600 dark:text-red-400"
                          }`}
                        >
                          {isOk
                            ? t("security.statusSuccess")
                            : t("security.statusFailed")}
                        </span>
                      </div>
                      <div className="text-sm text-text">{label}</div>
                      {item.details && (
                        <div className="text-xs text-muted-text break-all">
                          {item.details}
                        </div>
                      )}
                      <div className="text-xs text-muted-text flex flex-wrap gap-x-3 gap-y-0.5">
                        <span>{formatDateTime(item.createdAt)}</span>
                        {item.ipAddress && <span>IP: {item.ipAddress}</span>}
                        <span>{summarizeUserAgent(item.userAgent)}</span>
                      </div>
                    </div>
                  );
                })}
              </div>

              {/* Pagination */}
              {totalPages > 1 && (
                <div className="px-4 py-3 border-t border-border flex items-center justify-between text-xs sm:text-sm">
                  <span className="text-muted-text">
                    Trang <strong className="text-text">{page + 1}</strong> /{" "}
                    {totalPages}
                  </span>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      disabled={page <= 0 || loading}
                      onClick={() => setPage((p) => Math.max(0, p - 1))}
                      className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border border-border text-text hover:bg-background disabled:opacity-40 transition-colors"
                    >
                      <ChevronLeft className="w-4 h-4" />
                      <span>Trang trước</span>
                    </button>
                    <button
                      type="button"
                      disabled={page + 1 >= totalPages || loading}
                      onClick={() => setPage((p) => p + 1)}
                      className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border border-border text-text hover:bg-background disabled:opacity-40 transition-colors"
                    >
                      <span>Trang sau</span>
                      <ChevronRight className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              )}
            </>
          )}
        </div>
      </div>
    </div>
  );
}
