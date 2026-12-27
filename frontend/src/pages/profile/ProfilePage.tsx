import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { ArrowLeft } from "lucide-react";
import Header from "../../components/Header";
import { api } from "../../services/api/client";
import { t } from "../../i18n";

type UserProfile = {
  id: number;
  username: string;
  avatar: string | null;
  createdAt?: string;
};

export default function ProfilePage() {
  const navigate = useNavigate();
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [avatar, setAvatar] = useState("");
  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState(false);

  useEffect(() => {
    let mounted = true;
    api
      .get("/users/me")
      .then((resp) => {
        if (!mounted) return;
        const data: UserProfile = resp.data;
        setProfile(data);
        setAvatar(data.avatar ?? "");
      })
      .catch(() => {
        if (!mounted) return;
        setError(t("common.error"));
      })
      .finally(() => {
        if (mounted) setLoading(false);
      });

    return () => {
      mounted = false;
    };
  }, []);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSuccess(false);

    if (newPassword && newPassword !== confirmPassword) {
      setError(`${t("auth.password")} ≠ ${t("auth.confirmPassword")}`);
      return;
    }

    setSaving(true);
    try {
      const resp = await api.put("/users/me", {
        avatar: avatar.trim(),
        currentPassword: currentPassword || null,
        newPassword: newPassword || null,
      });
      const updated: UserProfile = resp.data;
      setProfile(updated);
      setAvatar(updated.avatar ?? "");
      setCurrentPassword("");
      setNewPassword("");
      setConfirmPassword("");
      setSuccess(true);
      window.dispatchEvent(new CustomEvent("profile-updated", { detail: updated }));
    } catch (err: any) {
      const msg = err?.response?.data?.message;
      setError(typeof msg === "string" && msg.trim() ? msg : t("common.error"));
    } finally {
      setSaving(false);
    }
  };

  const previewAvatar =
    avatar.trim() || `https://i.pravatar.cc/96?u=${profile?.id ?? "me"}`;

  return (
    <div className="min-h-screen flex flex-col bg-background text-text">
      <Header />

      <div className="flex-1 flex items-start justify-center py-10 px-4">
        <div className="w-full max-w-lg rounded-2xl bg-surface border border-border p-6 shadow-sm">
          <div className="flex items-center justify-between mb-6">
            <h1 className="text-2xl font-bold text-text">{t("nav.profile")}</h1>
            <button
              type="button"
              onClick={() => navigate("/")}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-border text-sm text-text hover:bg-background transition-colors"
            >
              <ArrowLeft className="w-4 h-4" />
              <span>{t("nav.chat")}</span>
            </button>
          </div>

          {loading ? (
            <div className="py-10 text-center text-muted-text">
              {t("common.loading")}
            </div>
          ) : (
            <form onSubmit={handleSubmit} className="flex flex-col gap-4">
              <div className="flex items-center gap-4 pb-2">
                <img
                  src={previewAvatar}
                  alt={profile?.username ?? "avatar"}
                  className="w-16 h-16 rounded-full object-cover border border-border flex-none"
                />
                <div className="min-w-0">
                  <div className="text-lg font-semibold text-text truncate">
                    {profile?.username}
                  </div>
                  <div className="text-xs text-muted-text">
                    ID #{profile?.id}
                  </div>
                </div>
              </div>

              <div className="flex flex-col gap-1.5">
                <label className="text-sm font-medium text-text">
                  {t("auth.username")}
                </label>
                <input
                  type="text"
                  value={profile?.username ?? ""}
                  disabled
                  className="p-2.5 rounded-lg bg-background text-muted-text border border-border cursor-not-allowed"
                />
              </div>

              <div className="flex flex-col gap-1.5">
                <label className="text-sm font-medium text-text">
                  Avatar URL
                </label>
                <input
                  type="url"
                  value={avatar}
                  onChange={(e) => setAvatar(e.target.value)}
                  placeholder="https://example.com/avatar.png"
                  className="p-2.5 rounded-lg bg-surface text-text placeholder:text-muted-text border border-border outline-none"
                />
              </div>

              <div className="pt-2 border-t border-border flex flex-col gap-3">
                <div className="text-sm font-semibold text-text">
                  {t("auth.password")}
                </div>

                <input
                  type="password"
                  value={currentPassword}
                  onChange={(e) => setCurrentPassword(e.target.value)}
                  placeholder={`${t("auth.password")} (hiện tại)`}
                  className="p-2.5 rounded-lg bg-surface text-text placeholder:text-muted-text border border-border outline-none"
                />

                <input
                  type="password"
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                  placeholder={`${t("auth.password")} (mới)`}
                  className="p-2.5 rounded-lg bg-surface text-text placeholder:text-muted-text border border-border outline-none"
                />

                <input
                  type="password"
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  placeholder={t("auth.confirmPassword")}
                  className="p-2.5 rounded-lg bg-surface text-text placeholder:text-muted-text border border-border outline-none"
                />
              </div>

              {error && (
                <div className="text-sm text-red-500">{error}</div>
              )}
              {success && (
                <div className="text-sm text-green-600 dark:text-green-400">
                  {t("settings.save")} ✓
                </div>
              )}

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => navigate("/")}
                  className="px-4 py-2 rounded-lg border border-border text-sm text-text hover:bg-background transition-colors"
                >
                  {t("common.cancel")}
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="px-4 py-2 rounded-lg bg-primary text-primary-text text-sm font-medium disabled:opacity-50"
                >
                  {saving ? t("common.loading") : t("settings.save")}
                </button>
              </div>
            </form>
          )}
        </div>
      </div>
    </div>
  );
}
