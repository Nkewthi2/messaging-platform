import { useEffect, useState } from "react";
import { useForm } from "react-hook-form";
import { login } from "../api";
import { t, getLocale, onLocaleChange, type Locale } from "../../../i18n";
import { useAuthStore } from "../../auth/auth.store";
import { useLocation, useNavigate } from "react-router-dom";

type LoginFormData = {
  username: string;
  password: string;
};

const resolveAuthError = (err: any): string => {
  if (!err?.response) {
    return t("auth.error.network");
  }
  const code = err.response.data?.message;
  const status = err.response.status;
  switch (code) {
    case "AUTH_USERNAME_REQUIRED":
      return t("auth.error.usernameRequired");
    case "AUTH_PASSWORD_REQUIRED":
      return t("auth.error.passwordRequired");
    case "AUTH_USER_NOT_FOUND":
      return t("auth.error.userNotFound");
    case "AUTH_WRONG_PASSWORD":
      return t("auth.error.wrongPassword");
    default:
      if (status === 404) return t("auth.error.userNotFound");
      if (status === 401) return t("auth.error.wrongPassword");
      return t("common.error");
  }
};

export default function LoginForm() {
  const { register, handleSubmit } = useForm<LoginFormData>();
  const [, setLocaleState] = useState<Locale>(getLocale());
  const setToken = useAuthStore((s) => s.setToken);
  const navigate = useNavigate();
  const location = useLocation();
  const justRegistered = Boolean(
    (location.state as { registered?: boolean } | null)?.registered
  );

  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    const unsub = onLocaleChange((l) => setLocaleState(l));
    return unsub;
  }, []);

  const onSubmit = async (data: LoginFormData) => {
    const username = data.username?.trim() ?? "";
    const password = data.password ?? "";

    if (!username) {
      setError(t("auth.error.usernameRequired"));
      return;
    }
    if (!password) {
      setError(t("auth.error.passwordRequired"));
      return;
    }

    setError(null);
    setSubmitting(true);
    try {
      const response = await login({ username, password });
      const token =
        (response &&
          (response.token || response.accessToken || response.access_token)) ??
        null;
      if (token) {
        setToken(token);
        navigate("/", { replace: true });
        return;
      }
      setError(t("common.error"));
    } catch (err) {
      setError(resolveAuthError(err));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <form onSubmit={handleSubmit(onSubmit)} className="flex flex-col gap-4">
      <div className="flex items-center justify-center">
        <h1 className="text-3xl font-bold text-primary">{t("auth.login")}</h1>
      </div>

      {justRegistered && !error && (
        <p className="text-sm text-green-600 dark:text-green-400 text-center">
          {t("auth.registerSuccess")}
        </p>
      )}

      <input
        {...register("username")}
        autoComplete="username"
        placeholder={t("auth.username")}
        className="p-3 rounded-lg bg-surface text-text placeholder:text-muted-text border border-border outline-none"
      />

      <input
        {...register("password")}
        type="password"
        autoComplete="current-password"
        placeholder={t("auth.password")}
        className="p-3 rounded-lg bg-surface text-text placeholder:text-muted-text border border-border outline-none"
      />

      {error && <p className="text-sm text-red-500 text-center">{error}</p>}

      <div className="flex justify-center gap-1 text-sm text-text">
        <p className="text-muted-text">{t("auth.notHaveAccount")}</p>
        <span
          role="button"
          tabIndex={0}
          onClick={() => navigate("/register")}
          onKeyDown={(e) => {
            if (e.key === "Enter" || e.key === " ") navigate("/register");
          }}
          className="text-primary cursor-pointer hover:underline"
        >
          {t("auth.register")}
        </span>
      </div>
      <button
        type="submit"
        disabled={submitting}
        className="self-center text-white font-medium p-3 px-6 rounded-full bg-primary disabled:opacity-50"
      >
        {submitting ? t("common.loading") : t("auth.confirm")}
      </button>
    </form>
  );
}