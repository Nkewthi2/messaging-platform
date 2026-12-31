import { useEffect, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import {
  AlertCircle,
  ArrowLeft,
  Bell,
  BellOff,
  Camera,
  Check,
  Globe,
  KeyRound,
  Moon,
  Smartphone,
  Sun,
  User as UserIcon,
  Volume2,
  VolumeX,
} from "lucide-react";
import Header from "../../components/Header";
import AvatarCropModal from "../../components/AvatarCropModal";
import UserAvatar from "../../components/UserAvatar";
import { api } from "../../services/api/client";
import { useAuthStore } from "../../features/auth/auth.store";
import {
  isSendSoundEnabled,
  playSendMessageSound,
  setSendSoundEnabled,
} from "../../features/chat/utils/chatSound";
import {
  getPushStatus,
  isIosSafariNeedingPwa,
  onPushStatusChange,
  subscribeToPush,
  unsubscribeFromPush,
  type PushStatus,
} from "../../features/notifications/push.service";
import { getLocale, setLocale, t, type Locale } from "../../i18n";
import { useLocale } from "../../i18n/useLocale";
import {
  defaultTheme,
  getStoredTheme,
  setTheme,
  type ThemeName,
} from "../../theme";

type UserProfile = {
  id: number;
  username: string;
  displayName?: string | null;
  avatar: string | null;
  role?: string;
  createdAt?: string;
};

type SettingsTab = "profile" | "notifications" | "theme" | "language" | "security";

export default function ProfilePage() {
  useLocale();
  const navigate = useNavigate();
  const setToken = useAuthStore((s) => s.setToken);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const [activeTab, setActiveTab] = useState<SettingsTab>("profile");
  const [theme, setThemeState] = useState<ThemeName>(
    () => getStoredTheme() ?? defaultTheme
  );
  const [locale, setLocaleState] = useState<Locale>(() => getLocale());
  const [pushStatus, setPushStatus] = useState<PushStatus>("unsupported");
  const [pushLoading, setPushLoading] = useState(false);
  const [pushError, setPushError] = useState<string | null>(null);
  const [sendSoundOn, setSendSoundOn] = useState<boolean>(() =>
    isSendSoundEnabled()
  );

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

  useEffect(() => {
    let mounted = true;
    getPushStatus().then((status) => {
      if (mounted) setPushStatus(status);
    });
    const unsub = onPushStatusChange((next) => {
      if (mounted) {
        setPushStatus(next);
        if (next === "subscribed") setPushError(null);
      }
    });
    return () => {
      mounted = false;
      unsub();
    };
  }, []);

  const handleTogglePush = async () => {
    if (
      pushLoading ||
      pushStatus === "unsupported" ||
      pushStatus === "disabled_on_server"
    ) {
      return;
    }
    if (pushStatus === "denied") {
      setPushError(t("notifications.blockedGuide"));
      return;
    }
    setPushLoading(true);
    setPushError(null);
    try {
      if (pushStatus === "subscribed") {
        const next = await unsubscribeFromPush({ manual: true });
        setPushStatus(next);
      } else {
        const result = await subscribeToPush();
        setPushStatus(result.status);
        if (result.status === "denied") {
          setPushError(t("notifications.blockedGuide"));
        } else if (result.errorCode === "push_service_error") {
          setPushError(t("notifications.serviceError"));
        } else if (result.errorCode === "unknown") {
          setPushError(t("common.error"));
        }
      }
    } finally {
      setPushLoading(false);
    }
  };

  const handleToggleSendSound = () => {
    const next = !sendSoundOn;
    setSendSoundEnabled(next);
    setSendSoundOn(next);
    if (next) {
      playSendMessageSound();
    }
  };

  const handleThemeSelect = (nextTheme: ThemeName) => {
    setTheme(nextTheme);
    setThemeState(nextTheme);
  };

  const handleLocaleSelect = (nextLocale: Locale) => {
    setLocale(nextLocale);
    setLocaleState(nextLocale);
  };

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

    const INVISIBLE_RE =
      // eslint-disable-next-line no-control-regex, no-misleading-character-class
      /[\u0000-\u001F\u007F-\u009F\u00AD\u034F\u061C\u115F\u1160\u17B4\u17B5\u180E\u200B-\u200F\u202A-\u202E\u2060-\u206F\u2800\u3164\uFEFF\uFFA0]+/g;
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
      window.dispatchEvent(
        new CustomEvent("profile-updated", { detail: updated })
      );
    } catch (err: unknown) {
      const msg = (err as { response?: { data?: { message?: string } } })?.response?.data?.message;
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
      const resp = await api.post<{ accessToken?: string }>(
        "/auth/change-password",
        {
          currentPassword,
          newPassword,
        }
      );
      if (resp.data?.accessToken) {
        setToken(resp.data.accessToken);
      }
      setCurrentPassword("");
      setNewPassword("");
      setConfirmNewPassword("");
      setPasswordSuccess(true);
    } catch (err: unknown) {
      const code = (err as { response?: { data?: { message?: string } } })?.response?.data?.message;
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

  const pushStatusLabel =
    pushStatus === "subscribed"
      ? t("notifications.statusOn")
      : pushStatus === "denied"
      ? t("notifications.statusBlocked")
      : pushStatus === "unsupported" || pushStatus === "disabled_on_server"
      ? t("notifications.statusUnsupported")
      : t("notifications.statusOff");

  const tabs: Array<{
    id: SettingsTab;
    label: string;
    subtitle: string;
    icon: typeof UserIcon;
  }> = [
    {
      id: "profile",
      label: t("settings.profile"),
      subtitle: profile?.username ? `@${profile.username}` : "",
      icon: UserIcon,
    },
    {
      id: "notifications",
      label: t("settings.notifications"),
      subtitle: pushStatusLabel,
      icon: pushStatus === "subscribed" ? Bell : BellOff,
    },
    {
      id: "theme",
      label: t("settings.theme"),
      subtitle: theme === "black" ? t("theme.black") : t("theme.white"),
      icon: theme === "black" ? Moon : Sun,
    },
    {
      id: "language",
      label: t("settings.language"),
      subtitle: locale === "vi" ? "Tiếng Việt" : "English",
      icon: Globe,
    },
    {
      id: "security",
      label: t("settings.security"),
      subtitle: t("security.changePassword"),
      icon: KeyRound,
    },
  ];

  return (
    <div className="min-h-[100dvh] md:h-[100dvh] flex flex-col bg-background text-text md:overflow-hidden">
      <Header />

      <div className="flex-1 min-h-0 w-full p-2 sm:p-4 flex flex-col md:flex-row gap-2 sm:gap-4">
        {/* Left Menu */}
        <aside className="w-full md:w-80 lg:w-96 flex-none rounded-[12px] bg-surface border border-border shadow-sm flex flex-col overflow-hidden">
          <div className="p-4 sm:p-5 border-b border-border flex items-center justify-between gap-2">
            <h1 className="text-lg sm:text-xl font-bold text-text truncate">
              {t("nav.settings")}
            </h1>
            <button
              type="button"
              onClick={() => navigate("/")}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-border bg-background text-xs sm:text-sm font-medium text-text hover:opacity-85 transition-opacity flex-none"
            >
              <ArrowLeft className="w-4 h-4" />
              <span>{t("nav.chat")}</span>
            </button>
          </div>

          {profile && (
            <div className="hidden md:flex items-center gap-3 px-4 py-3.5 border-b border-border bg-background/40">
              <UserAvatar
                src={avatar || profile.avatar}
                name={displayName || profile.username}
                sizeClassName="w-11 h-11"
                textClassName="text-sm"
              />
              <div className="min-w-0 flex-1">
                <div className="text-sm font-semibold text-text truncate">
                  {displayName || profile.username}
                </div>
                <div className="text-xs text-muted-text truncate">
                  @{profile.username}
                </div>
              </div>
            </div>
          )}

          <nav
            aria-label={t("nav.settings")}
            className="p-2.5 flex md:flex-col gap-1.5 overflow-x-auto md:overflow-y-auto flex-1"
          >
            {tabs.map((tab) => {
              const Icon = tab.icon;
              const isActive = activeTab === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setActiveTab(tab.id)}
                  className={`flex items-center gap-3 px-3.5 py-3 rounded-xl text-sm transition-colors text-left whitespace-nowrap md:whitespace-normal ${
                    isActive
                      ? "bg-primary/10 text-primary font-semibold"
                      : "text-text hover:bg-background font-medium"
                  }`}
                >
                  <span
                    className={`w-9 h-9 rounded-full flex items-center justify-center flex-none ${
                      isActive
                        ? "bg-primary text-primary-text"
                        : "bg-background text-muted-text border border-border"
                    }`}
                  >
                    <Icon className="w-4 h-4" />
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate">{tab.label}</span>
                    {tab.subtitle && (
                      <span className="hidden md:block text-xs font-normal text-muted-text truncate mt-0.5">
                        {tab.subtitle}
                      </span>
                    )}
                  </span>
                </button>
              );
            })}
          </nav>
        </aside>

        {/* Right Content */}
        <main className="flex-1 min-w-0 min-h-0 rounded-[12px] bg-surface border border-border shadow-sm overflow-y-auto p-5 sm:p-8 lg:p-10">
          <div className="w-full">
            {activeTab === "profile" && (
              <>
                <div className="pb-5 mb-6 border-b border-border">
                  <h2 className="text-xl font-bold text-text">
                    {t("settings.profile")}
                  </h2>
                </div>

                {loading ? (
                  <div className="py-16 text-center text-muted-text">
                    {t("common.loading")}
                  </div>
                ) : (
                  <form onSubmit={handleSubmit} className="flex flex-col gap-6">
                    <div className="flex flex-col sm:flex-row items-center gap-5 p-4 rounded-xl bg-background/50 border border-border">
                      <div className="relative group flex-none">
                        <UserAvatar
                          src={avatar}
                          name={displayName || profile?.username}
                          sizeClassName="w-24 h-24 sm:w-28 sm:h-28"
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

                      <div className="flex flex-col items-center sm:items-start gap-2 min-w-0">
                        <div className="text-base font-semibold text-text truncate max-w-full">
                          {displayName || profile?.username}
                        </div>
                        {profile?.username && (
                          <div className="text-xs text-muted-text">
                            @{profile.username}
                          </div>
                        )}
                        <button
                          type="button"
                          onClick={() => fileInputRef.current?.click()}
                          className="mt-1 px-4 py-2 rounded-lg border border-border bg-surface text-sm font-medium text-text hover:bg-background transition-colors"
                        >
                          Chọn ảnh từ máy tính
                        </button>
                      </div>
                    </div>

                    <div className="flex flex-col gap-2">
                      <label className="text-sm font-medium text-text">
                        Tên người dùng
                      </label>
                      <input
                        type="text"
                        maxLength={100}
                        value={displayName}
                        onChange={(e) => setDisplayName(e.target.value)}
                        placeholder="Nhập tên người dùng..."
                        className="p-3 rounded-xl bg-background text-text placeholder:text-muted-text border border-border outline-none focus:border-primary"
                      />
                    </div>

                    {error && (
                      <div className="text-sm text-red-500">{error}</div>
                    )}
                    {success && (
                      <div className="text-sm text-green-600 dark:text-green-400">
                        Đã lưu thay đổi thành công.
                      </div>
                    )}

                    <div className="flex justify-end gap-2.5 pt-2">
                      <button
                        type="button"
                        onClick={() => navigate("/")}
                        className="px-4 py-2.5 rounded-xl border border-border text-sm font-medium text-text hover:bg-background transition-colors"
                      >
                        {t("common.cancel")}
                      </button>
                      <button
                        type="submit"
                        disabled={saving}
                        className="px-5 py-2.5 rounded-xl bg-primary text-primary-text text-sm font-semibold hover:opacity-90 transition-opacity disabled:opacity-50"
                      >
                        {saving ? t("common.loading") : t("settings.save")}
                      </button>
                    </div>
                  </form>
                )}
              </>
            )}

            {activeTab === "notifications" && (
              <div className="flex flex-col gap-6">
                <div className="pb-5 border-b border-border">
                  <h2 className="text-xl font-bold text-text">
                    {t("settings.notifications")}
                  </h2>
                  <p className="text-sm text-muted-text mt-1">
                    {t("settings.notificationsHint")}
                  </p>
                </div>

                {/* Web Push Toggle Card */}
                <div className="rounded-2xl border border-border bg-background/50 p-5 flex flex-col gap-4">
                  <div className="flex items-start justify-between gap-4">
                    <div className="flex items-start gap-3.5 min-w-0">
                      <span
                        className={`w-10 h-10 rounded-xl flex items-center justify-center flex-none ${
                          pushStatus === "subscribed"
                            ? "bg-primary/15 text-primary"
                            : "bg-surface text-muted-text border border-border"
                        }`}
                      >
                        {pushStatus === "subscribed" ? (
                          <Bell className="w-5 h-5" />
                        ) : (
                          <BellOff className="w-5 h-5" />
                        )}
                      </span>
                      <div className="min-w-0">
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className="font-semibold text-sm sm:text-base text-text">
                            {t("notifications.pushTitle")}
                          </span>
                          <span
                            className={`text-[11px] font-semibold px-2 py-0.5 rounded-full ${
                              pushStatus === "subscribed"
                                ? "bg-emerald-500/15 text-emerald-600 dark:text-emerald-400"
                                : pushStatus === "denied"
                                ? "bg-amber-500/15 text-amber-600 dark:text-amber-400"
                                : "bg-surface text-muted-text border border-border"
                            }`}
                          >
                            {pushStatusLabel}
                          </span>
                        </div>
                        <p className="text-xs sm:text-sm text-muted-text mt-1">
                          {t("notifications.pushDesc")}
                        </p>
                      </div>
                    </div>

                    <button
                      type="button"
                      role="switch"
                      aria-checked={pushStatus === "subscribed"}
                      aria-label={t("notifications.pushTitle")}
                      disabled={
                        pushLoading ||
                        pushStatus === "unsupported" ||
                        pushStatus === "disabled_on_server"
                      }
                      onClick={handleTogglePush}
                      className={`relative inline-flex h-7 w-12 flex-none items-center rounded-full transition-colors disabled:opacity-40 ${
                        pushStatus === "subscribed"
                          ? "bg-primary"
                          : "bg-border"
                      }`}
                    >
                      <span
                        className={`inline-block h-5 w-5 transform rounded-full bg-white shadow transition-transform ${
                          pushStatus === "subscribed"
                            ? "translate-x-6"
                            : "translate-x-1"
                        }`}
                      />
                    </button>
                  </div>

                  {isIosSafariNeedingPwa() && (
                    <div className="flex items-start gap-2.5 rounded-xl bg-primary/10 border border-primary/20 p-3 text-xs sm:text-sm text-text">
                      <Smartphone className="w-4 h-4 text-primary flex-none mt-0.5" />
                      <span>{t("notifications.iosHint")}</span>
                    </div>
                  )}

                  {pushStatus === "denied" && (
                    <div className="flex items-start gap-2.5 rounded-xl bg-amber-500/10 border border-amber-500/30 p-3 text-xs sm:text-sm text-text">
                      <AlertCircle className="w-4 h-4 text-amber-500 flex-none mt-0.5" />
                      <span>{t("notifications.blockedGuide")}</span>
                    </div>
                  )}

                  {pushStatus === "disabled_on_server" && (
                    <div className="flex items-start gap-2.5 rounded-xl bg-surface border border-border p-3 text-xs sm:text-sm text-muted-text">
                      <AlertCircle className="w-4 h-4 flex-none mt-0.5" />
                      <span>{t("notifications.unavailable")}</span>
                    </div>
                  )}

                  {pushError && pushStatus !== "denied" && (
                    <div className="flex items-start gap-2.5 rounded-xl bg-amber-500/10 border border-amber-500/30 p-3 text-xs sm:text-sm text-text">
                      <AlertCircle className="w-4 h-4 text-amber-500 flex-none mt-0.5" />
                      <span>{pushError}</span>
                    </div>
                  )}
                </div>

                {/* Send Message Sound Toggle Card */}
                <div className="rounded-2xl border border-border bg-background/50 p-5 flex items-start justify-between gap-4">
                  <div className="flex items-start gap-3.5 min-w-0">
                    <span
                      className={`w-10 h-10 rounded-xl flex items-center justify-center flex-none ${
                        sendSoundOn
                          ? "bg-primary/15 text-primary"
                          : "bg-surface text-muted-text border border-border"
                      }`}
                    >
                      {sendSoundOn ? (
                        <Volume2 className="w-5 h-5" />
                      ) : (
                        <VolumeX className="w-5 h-5" />
                      )}
                    </span>
                    <div className="min-w-0">
                      <div className="font-semibold text-sm sm:text-base text-text">
                        {t("notifications.soundTitle")}
                      </div>
                      <p className="text-xs sm:text-sm text-muted-text mt-1">
                        {t("notifications.soundDesc")}
                      </p>
                    </div>
                  </div>

                  <button
                    type="button"
                    role="switch"
                    aria-checked={sendSoundOn}
                    aria-label={t("notifications.soundTitle")}
                    onClick={handleToggleSendSound}
                    className={`relative inline-flex h-7 w-12 flex-none items-center rounded-full transition-colors ${
                      sendSoundOn ? "bg-primary" : "bg-border"
                    }`}
                  >
                    <span
                      className={`inline-block h-5 w-5 transform rounded-full bg-white shadow transition-transform ${
                        sendSoundOn ? "translate-x-6" : "translate-x-1"
                      }`}
                    />
                  </button>
                </div>
              </div>
            )}

            {activeTab === "theme" && (
              <div className="flex flex-col gap-6">
                <div className="pb-5 border-b border-border">
                  <h2 className="text-xl font-bold text-text">
                    {t("settings.theme")}
                  </h2>
                  <p className="text-sm text-muted-text mt-1">
                    {t("settings.themeHint")}
                  </p>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  {(
                    [
                      {
                        id: "white" as ThemeName,
                        label: t("theme.white"),
                        icon: Sun,
                        previewBg: "bg-white border-slate-200",
                        previewBar: "bg-slate-100",
                        previewBubble: "bg-blue-600",
                        previewBubbleMuted: "bg-slate-200",
                      },
                      {
                        id: "black" as ThemeName,
                        label: t("theme.black"),
                        icon: Moon,
                        previewBg: "bg-zinc-900 border-zinc-700",
                        previewBar: "bg-zinc-800",
                        previewBubble: "bg-blue-500",
                        previewBubbleMuted: "bg-zinc-700",
                      },
                    ]
                  ).map((option) => {
                    const Icon = option.icon;
                    const selected = theme === option.id;
                    return (
                      <button
                        key={option.id}
                        type="button"
                        onClick={() => handleThemeSelect(option.id)}
                        className={`flex flex-col gap-3.5 p-4 rounded-2xl border-2 transition-all text-left ${
                          selected
                            ? "border-primary bg-primary/5"
                            : "border-border bg-background/50 hover:border-primary/40"
                        }`}
                      >
                        <div
                          className={`w-full h-24 rounded-xl border p-3 flex flex-col justify-between ${option.previewBg}`}
                        >
                          <div className={`h-2.5 w-1/3 rounded-full ${option.previewBar}`} />
                          <div className="flex flex-col gap-1.5">
                            <div className={`h-3 w-3/5 rounded-full ${option.previewBubbleMuted}`} />
                            <div className={`h-3 w-1/2 rounded-full self-end ${option.previewBubble}`} />
                          </div>
                        </div>

                        <div className="flex items-center justify-between gap-2">
                          <span className="flex items-center gap-2.5">
                            <Icon
                              className={`w-4 h-4 ${
                                selected ? "text-primary" : "text-muted-text"
                              }`}
                            />
                            <span
                              className={`font-semibold text-sm ${
                                selected ? "text-primary" : "text-text"
                              }`}
                            >
                              {option.label}
                            </span>
                          </span>
                          {selected && (
                            <span className="w-5 h-5 rounded-full bg-primary text-primary-text flex items-center justify-center">
                              <Check className="w-3.5 h-3.5" />
                            </span>
                          )}
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            {activeTab === "language" && (
              <div className="flex flex-col gap-6">
                <div className="pb-5 border-b border-border">
                  <h2 className="text-xl font-bold text-text">
                    {t("settings.language")}
                  </h2>
                  <p className="text-sm text-muted-text mt-1">
                    {t("settings.languageHint")}
                  </p>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  {(
                    [
                      {
                        id: "vi" as Locale,
                        code: "VI",
                        label: "Tiếng Việt",
                        sub: "Vietnamese",
                      },
                      {
                        id: "en" as Locale,
                        code: "EN",
                        label: "English",
                        sub: "Tiếng Anh",
                      },
                    ]
                  ).map((option) => {
                    const selected = locale === option.id;
                    return (
                      <button
                        key={option.id}
                        type="button"
                        onClick={() => handleLocaleSelect(option.id)}
                        className={`flex items-center justify-between gap-3 p-4 rounded-2xl border-2 transition-all text-left ${
                          selected
                            ? "border-primary bg-primary/5"
                            : "border-border bg-background/50 hover:border-primary/40"
                        }`}
                      >
                        <span className="flex items-center gap-3.5">
                          <span
                            className={`w-11 h-11 rounded-xl flex items-center justify-center text-xs font-bold ${
                              selected
                                ? "bg-primary text-primary-text"
                                : "bg-surface text-muted-text border border-border"
                            }`}
                          >
                            {option.code}
                          </span>
                          <span className="flex flex-col">
                            <span
                              className={`font-semibold text-sm ${
                                selected ? "text-primary" : "text-text"
                              }`}
                            >
                              {option.label}
                            </span>
                            <span className="text-xs text-muted-text mt-0.5">
                              {option.sub}
                            </span>
                          </span>
                        </span>
                        {selected && (
                          <span className="w-5 h-5 rounded-full bg-primary text-primary-text flex items-center justify-center flex-none">
                            <Check className="w-3.5 h-3.5" />
                          </span>
                        )}
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            {activeTab === "security" && (
              <div className="flex flex-col gap-6">
                <div className="pb-5 border-b border-border flex items-center gap-2.5">
                  <KeyRound className="w-5 h-5 text-primary" />
                  <h2 className="text-xl font-bold text-text">
                    {t("security.changePassword")}
                  </h2>
                </div>

                <form
                  onSubmit={handleChangePassword}
                  className="flex flex-col gap-5"
                >
                  <div className="flex flex-col gap-2">
                    <label className="text-sm font-medium text-text">
                      {t("security.currentPassword")}
                    </label>
                    <input
                      type="password"
                      value={currentPassword}
                      onChange={(e) => setCurrentPassword(e.target.value)}
                      autoComplete="current-password"
                      className="p-3 rounded-xl bg-background text-text placeholder:text-muted-text border border-border outline-none focus:border-primary"
                    />
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div className="flex flex-col gap-2">
                      <label className="text-sm font-medium text-text">
                        {t("security.newPassword")}
                      </label>
                      <input
                        type="password"
                        value={newPassword}
                        onChange={(e) => setNewPassword(e.target.value)}
                        autoComplete="new-password"
                        className="p-3 rounded-xl bg-background text-text placeholder:text-muted-text border border-border outline-none focus:border-primary"
                      />
                    </div>

                    <div className="flex flex-col gap-2">
                      <label className="text-sm font-medium text-text">
                        {t("security.confirmNewPassword")}
                      </label>
                      <input
                        type="password"
                        value={confirmNewPassword}
                        onChange={(e) => setConfirmNewPassword(e.target.value)}
                        autoComplete="new-password"
                        className="p-3 rounded-xl bg-background text-text placeholder:text-muted-text border border-border outline-none focus:border-primary"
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

                  <div className="flex justify-end pt-1">
                    <button
                      type="submit"
                      disabled={changingPassword}
                      className="px-5 py-2.5 rounded-xl bg-primary text-primary-text text-sm font-semibold hover:opacity-90 transition-opacity disabled:opacity-50"
                    >
                      {changingPassword
                        ? t("common.loading")
                        : t("security.changePassword")}
                    </button>
                  </div>
                </form>
              </div>
            )}
          </div>
        </main>
      </div>

      <AvatarCropModal
        imageSrc={rawImageSrc}
        onCancel={() => setRawImageSrc(null)}
        onConfirm={(croppedDataUrl) => {
          setAvatar(croppedDataUrl);
          setRawImageSrc(null);
        }}
      />
    </div>
  );
}
