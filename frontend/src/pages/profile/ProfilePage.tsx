import { useEffect, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { ArrowLeft, Camera, KeyRound } from "lucide-react";
import Header from "../../components/Header";
import AvatarCropModal from "../../components/AvatarCropModal";
import UserAvatar from "../../components/UserAvatar";
import { api } from "../../services/api/client";
import { useAuthStore } from "../../features/auth/auth.store";
import { t } from "../../i18n";
import { useLocale } from "../../i18n/useLocale";

type UserProfile = {
  id: number;
  username: string;
  displayName?: string | null;
  avatar: string | null;
  role?: string;
  createdAt?: string;
};

export default function ProfilePage() {
  useLocale();
  const navigate = useNavigate();
  const setToken = useAuthStore((s) => s.setToken);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [displayName, setDisplayName] = useState("");
  const [avatar, setAvatar] = useState("");
  const [rawImageSrc, setRawImageSrc] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState(false);

  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmNewPassword, setConfirmNewPassword] = useState("");
  const [changingPassword, setChangingPassword] = useState(false);
  const [passwordError, setPasswordError] = useState<string | null>(null);
  const [passwordSuccess, setPasswordSuccess] = useState(false);

  useEffect(() => {
    let mounted = true;
    api
      .get("/users/me")
      .then((resp) => {
        if (!mounted) return;
        const data: UserProfile = resp.data;
        setProfile(data);
        setDisplayName(data.displayName || data.username || "");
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

  const handleFileSelected = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;

    if (!file.type.startsWith("image/")) {
      setError("Vui lòng chọn tệp hình ảnh hợp lệ.");
      return;
    }

    setError(null);
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === "string") {
        setRawImageSrc(reader.result);
      }
    };
    reader.readAsDataURL(file);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSuccess(false);

    const INVISIBLE_RE = /[\u0000-\u001F\u007F-\u009F\u00AD\u034F\u061C\u115F\u1160\u17B4\u17B5\u180E\u200B-\u200F\u202A-\u202E\u2060-\u206F\u2800\u3164\uFEFF\uFFA0]+/g;
    const trimmedName = displayName.replace(INVISIBLE_RE, "").trim();
    if (!trimmedName) {
      setError("Tên người dùng không hợp lệ.");
      return;
    }

    setSaving(true);
    try {
      const resp = await api.put("/users/me", {
        displayName: trimmedName,
        avatar: avatar.trim(),
      });
      const updated: UserProfile = resp.data;
      setProfile(updated);
      setDisplayName(updated.displayName || updated.username || "");
      setAvatar(updated.avatar ?? "");
      setSuccess(true);
      window.dispatchEvent(new CustomEvent("profile-updated", { detail: updated }));
    } catch (err: any) {
      const msg = err?.response?.data?.message;
      setError(typeof msg === "string" && msg.trim() ? msg : t("common.error"));
    } finally {
      setSaving(false);
    }
  };

  const handleChangePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    setPasswordError(null);
    setPasswordSuccess(false);

    if (!currentPassword) {
      setPasswordError(t("auth.error.passwordRequired"));
      return;
    }
    if (newPassword.length < 6) {
      setPasswordError(t("auth.error.passwordTooShort"));
      return;
    }
    if (newPassword !== confirmNewPassword) {
      setPasswordError(t("auth.error.confirmPasswordMismatch"));
      return;
    }

    setChangingPassword(true);
    try {
      const resp = await api.post<{ accessToken?: string }>("/auth/change-password", {
        currentPassword,
        newPassword,
      });
      if (resp.data?.accessToken) {
        setToken(resp.data.accessToken);
      }
      setCurrentPassword("");
      setNewPassword("");
      setConfirmNewPassword("");
      setPasswordSuccess(true);
    } catch (err: any) {
      const code = err?.response?.data?.message;
      if (code === "AUTH_WRONG_CURRENT_PASSWORD") {
        setPasswordError(t("security.wrongCurrentPassword"));
      } else if (code === "AUTH_SAME_PASSWORD") {
        setPasswordError(t("security.samePassword"));
      } else if (code === "AUTH_PASSWORD_TOO_SHORT") {
        setPasswordError(t("auth.error.passwordTooShort"));
      } else {
        setPasswordError(t("common.error"));
      }
    } finally {
      setChangingPassword(false);
    }
  };

  return (
    <div className="min-h-screen flex flex-col bg-background text-text">
      <Header />

      <div className="flex-1 flex flex-col items-center gap-5 py-5 sm:py-8 px-3 sm:px-4">
        <div className="w-full max-w-lg rounded-2xl bg-surface border border-border p-4 sm:p-6 shadow-sm">
          <div className="flex items-center justify-between gap-2 mb-5 sm:mb-6">
            <h1 className="text-xl sm:text-2xl font-bold text-text truncate">
              {t("nav.profile")}
            </h1>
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
            <form onSubmit={handleSubmit} className="flex flex-col gap-5">
              <div className="flex flex-col items-center gap-3 pb-2">
                <div className="relative group">
                  <UserAvatar
                    src={avatar}
                    name={displayName || profile?.username}
                    sizeClassName="w-28 h-28"
                    textClassName="text-3xl"
                    className="border-2 border-border"
                  />
                  <button
                    type="button"
                    onClick={() => fileInputRef.current?.click()}
                    title="Chọn ảnh từ máy tính"
                    className="absolute bottom-0 right-0 p-2 rounded-full bg-primary text-primary-text shadow-md hover:opacity-90 transition-opacity"
                  >
                    <Camera className="w-4 h-4" />
                  </button>
                </div>

                <input
                  ref={fileInputRef}
                  type="file"
                  accept="image/*"
                  onChange={handleFileSelected}
                  className="hidden"
                />

                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  className="px-3.5 py-1.5 rounded-lg border border-border text-sm text-text hover:bg-background transition-colors"
                >
                  Chọn ảnh từ máy tính
                </button>

                {profile?.username && (
                  <div className="text-xs text-muted-text">@{profile.username}</div>
                )}
              </div>

              <div className="flex flex-col gap-1.5">
                <label className="text-sm font-medium text-text">
                  Tên người dùng
                </label>
                <input
                  type="text"
                  maxLength={100}
                  value={displayName}
                  onChange={(e) => setDisplayName(e.target.value)}
                  placeholder="Nhập tên người dùng..."
                  className="p-2.5 rounded-lg bg-surface text-text placeholder:text-muted-text border border-border outline-none"
                />
              </div>

              {error && <div className="text-sm text-red-500">{error}</div>}
              {success && (
                <div className="text-sm text-green-600 dark:text-green-400">
                  Đã lưu thay đổi thành công.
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

        <div className="w-full max-w-lg rounded-2xl bg-surface border border-border p-4 sm:p-6 shadow-sm">
          <div className="flex items-center gap-2 mb-4">
            <KeyRound className="w-5 h-5 text-primary" />
            <h2 className="text-lg font-semibold text-text">
              {t("security.changePassword")}
            </h2>
          </div>

          <form onSubmit={handleChangePassword} className="flex flex-col gap-4">
            <div className="flex flex-col gap-1.5">
              <label className="text-sm font-medium text-text">
                {t("security.currentPassword")}
              </label>
              <input
                type="password"
                value={currentPassword}
                onChange={(e) => setCurrentPassword(e.target.value)}
                autoComplete="current-password"
                className="p-2.5 rounded-lg bg-surface text-text placeholder:text-muted-text border border-border outline-none"
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="flex flex-col gap-1.5">
                <label className="text-sm font-medium text-text">
                  {t("security.newPassword")}
                </label>
                <input
                  type="password"
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                  autoComplete="new-password"
                  className="p-2.5 rounded-lg bg-surface text-text placeholder:text-muted-text border border-border outline-none"
                />
              </div>

              <div className="flex flex-col gap-1.5">
                <label className="text-sm font-medium text-text">
                  {t("security.confirmNewPassword")}
                </label>
                <input
                  type="password"
                  value={confirmNewPassword}
                  onChange={(e) => setConfirmNewPassword(e.target.value)}
                  autoComplete="new-password"
                  className="p-2.5 rounded-lg bg-surface text-text placeholder:text-muted-text border border-border outline-none"
                />
              </div>
            </div>

            {passwordError && (
              <div className="text-sm text-red-500">{passwordError}</div>
            )}
            {passwordSuccess && (
              <div className="text-sm text-green-600 dark:text-green-400">
                {t("security.changePasswordSuccess")}
              </div>
            )}

            <div className="flex justify-end">
              <button
                type="submit"
                disabled={changingPassword}
                className="px-4 py-2 rounded-lg bg-primary text-primary-text text-sm font-medium disabled:opacity-50"
              >
                {changingPassword ? t("common.loading") : t("security.changePassword")}
              </button>
            </div>
          </form>
        </div>
      </div>

      <AvatarCropModal
        imageSrc={rawImageSrc}
        onCancel={() => setRawImageSrc(null)}
        onConfirm={(croppedDataUrl) => {
          setAvatar(croppedDataUrl);
          setRawImageSrc(null);
          setSuccess(false);
        }}
      />
    </div>
  );
}
