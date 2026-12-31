import { useEffect, useState } from "react";
import { AlertCircle, Bell, Smartphone, X } from "lucide-react";
import { t } from "../../../i18n";
import { useAuthStore } from "../../auth/auth.store";
import {
  dismissPushPrompt,
  isIosSafariNeedingPwa,
  isPushPromptDismissed,
  isPushSupported,
  isServerPushEnabled,
  isUserOptedOutOfPush,
  onPushStatusChange,
  subscribeToPush,
} from "../push.service";

export default function PushPromptBanner() {
  const token = useAuthStore((s) => s.token);
  const [showPrompt, setShowPrompt] = useState(false);
  const [showIosHint, setShowIosHint] = useState(false);
  const [dismissed, setDismissed] = useState(() => isPushPromptDismissed());
  const [loading, setLoading] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  useEffect(() => {
    if (!token || dismissed || isUserOptedOutOfPush()) return;

    let mounted = true;

    if (isIosSafariNeedingPwa()) {
      isServerPushEnabled().then((enabled) => {
        if (mounted && enabled) {
          setShowIosHint(true);
        }
      });
    } else if (isPushSupported() && Notification.permission === "default") {
      isServerPushEnabled().then((enabled) => {
        if (mounted && enabled && Notification.permission === "default") {
          setShowPrompt(true);
        }
      });
    }

    const unsub = onPushStatusChange((next) => {
      if (!mounted) return;
      if (next === "subscribed" || next === "denied") {
        setShowPrompt(false);
      }
    });

    return () => {
      mounted = false;
      unsub();
    };
  }, [token, dismissed]);

  if (!token || dismissed) return null;

  const handleDismiss = () => {
    dismissPushPrompt(14);
    setDismissed(true);
    setShowPrompt(false);
    setShowIosHint(false);
    setErrorMessage(null);
  };

  const handleEnable = async () => {
    if (loading) return;
    setLoading(true);
    setErrorMessage(null);
    try {
      const result = await subscribeToPush();
      if (result.status === "subscribed") {
        setShowPrompt(false);
      } else if (result.status === "denied") {
        setShowPrompt(false);
        setErrorMessage(t("notifications.blockedGuide"));
      } else if (result.errorCode === "push_service_error") {
        setErrorMessage(t("notifications.serviceError"));
      } else if (result.errorCode === "unknown") {
        setErrorMessage(t("common.error"));
      }
    } finally {
      setLoading(false);
    }
  };

  if (showIosHint) {
    return (
      <div className="w-full bg-primary/10 border-b border-primary/20 px-3 sm:px-6 py-2 flex items-center justify-between gap-3 text-xs sm:text-sm text-text">
        <div className="flex items-center gap-2 min-w-0">
          <Smartphone className="w-4 h-4 text-primary flex-none" />
          <span className="truncate sm:whitespace-normal">
            {t("notifications.iosHint")}
          </span>
        </div>
        <button
          type="button"
          onClick={handleDismiss}
          className="px-2.5 py-1 rounded-md bg-primary text-primary-text text-xs font-medium hover:opacity-90 transition-opacity flex-none"
        >
          {t("notifications.gotIt")}
        </button>
      </div>
    );
  }

  if (errorMessage) {
    return (
      <div className="w-full bg-amber-500/10 border-b border-amber-500/30 px-3 sm:px-6 py-2 flex items-center justify-between gap-3 text-xs sm:text-sm text-text">
        <div className="flex items-center gap-2 min-w-0">
          <AlertCircle className="w-4 h-4 text-amber-500 flex-none" />
          <span>{errorMessage}</span>
        </div>
        <button
          type="button"
          onClick={handleDismiss}
          aria-label={t("common.close")}
          className="p-1 rounded-md text-muted-text hover:text-text hover:bg-background transition-colors flex-none"
        >
          <X className="w-4 h-4" />
        </button>
      </div>
    );
  }

  if (!showPrompt) {
    return null;
  }

  return (
    <div className="w-full bg-primary/10 border-b border-primary/20 px-3 sm:px-6 py-2 flex flex-wrap items-center justify-between gap-2 sm:gap-3 text-xs sm:text-sm text-text">
      <div className="flex items-center gap-2 min-w-0 flex-1">
        <Bell className="w-4 h-4 text-primary flex-none" />
        <span className="min-w-0">{t("notifications.promptText")}</span>
      </div>
      <div className="flex items-center gap-2 flex-none">
        <button
          type="button"
          disabled={loading}
          onClick={handleEnable}
          className="px-3 py-1 rounded-md bg-primary text-primary-text text-xs font-semibold hover:opacity-90 transition-opacity disabled:opacity-50"
        >
          {loading ? t("common.loading") : t("notifications.promptEnable")}
        </button>
        <button
          type="button"
          disabled={loading}
          onClick={handleDismiss}
          className="px-2.5 py-1 rounded-md border border-border bg-surface text-muted-text hover:text-text text-xs font-medium transition-colors"
        >
          {t("notifications.promptLater")}
        </button>
      </div>
    </div>
  );
}
