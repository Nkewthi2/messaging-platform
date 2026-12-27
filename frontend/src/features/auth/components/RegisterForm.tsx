import { useState, useEffect } from "react";
import { useForm } from "react-hook-form";
import { useNavigate } from "react-router-dom";
import { register as registerApi } from "../api";
import { t, getLocale, onLocaleChange, type Locale } from "../../../i18n";

type RegisterFormData = {
  username: string;
  password: string;
  confirmPassword: string;
};

const resolveRegisterError = (err: any): string => {
  if (!err?.response) {
    return t("auth.error.network");
  }
  const code = err.response.data?.message;
  const status = err.response.status;
  switch (code) {
    case "AUTH_USERNAME_REQUIRED":
      return t("auth.error.usernameRequired");
    case "AUTH_USERNAME_INVALID":
      return t("auth.error.usernameInvalid");
    case "AUTH_PASSWORD_REQUIRED":
      return t("auth.error.passwordRequired");
    case "AUTH_PASSWORD_TOO_SHORT":
      return t("auth.error.passwordTooShort");
    case "AUTH_USERNAME_EXISTS":
      return t("auth.error.usernameExists");
    default:
      if (status === 409) return t("auth.error.usernameExists");
      return t("common.error");
  }
};

export default function RegisterForm() {
  const { register, handleSubmit } = useForm<RegisterFormData>();
  const navigate = useNavigate();

  const [, setLocaleState] = useState<Locale>(getLocale());
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    const unsub = onLocaleChange((l) => setLocaleState(l));
    return unsub;
  }, []);

  const onSubmit = async (data: RegisterFormData) => {
    const username = data.username?.trim() ?? "";
    const password = data.password ?? "";
    const confirmPassword = data.confirmPassword ?? "";

    if (!username) {
      setError(t("auth.error.usernameRequired"));
      return;
    }
    if (username.length < 3 || username.length > 50 || /\s/.test(username)) {
      setError(t("auth.error.usernameInvalid"));
      return;
    }
    if (!password) {
      setError(t("auth.error.passwordRequired"));
      return;
    }
    if (password.length < 6) {
      setError(t("auth.error.passwordTooShort"));
      return;
    }
    if (password !== confirmPassword) {
      setError(t("auth.error.confirmPasswordMismatch"));
      return;
    }

    setError(null);
    setSubmitting(true);
    try {
      const ok = await registerApi({ username, password });
      if (ok) {
        navigate("/login", { state: { registered: true } });
        return;
      }
      setError(t("auth.error.usernameExists"));
    } catch (err) {
      setError(resolveRegisterError(err));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <form onSubmit={handleSubmit(onSubmit)} className="flex flex-col gap-4">
      <div className="flex items-center justify-center">
        <h1 className="text-3xl font-bold text-primary">{t("auth.register")}</h1>
      </div>

      <input
        {...register("username")}
        autoComplete="username"
        placeholder={t("auth.username")}
        className="p-3 rounded-lg bg-surface text-text placeholder:text-muted-text border border-border outline-none"
      />

      <input
        {...register("password")}
        type="password"
        autoComplete="new-password"
        placeholder={t("auth.password")}
        className="p-3 rounded-lg bg-surface text-text placeholder:text-muted-text border border-border outline-none"
      />

      <input
        {...register("confirmPassword")}
        type="password"
        autoComplete="new-password"
        placeholder={t("auth.confirmPassword")}
        className="p-3 rounded-lg bg-surface text-text placeholder:text-muted-text border border-border outline-none"
      />

      {error && <p className="text-sm text-red-500 text-center">{error}</p>}

      <button
        type="submit"
        disabled={submitting}
        className="text-white font-medium p-3 rounded-lg bg-primary disabled:opacity-50"
      >
        {submitting ? t("common.loading") : t("auth.register")}
      </button>

      <div className="flex justify-center gap-1 text-sm text-text">
        <p className="text-muted-text">{t("auth.alreadyHaveAccount")}</p>
        <span
          role="button"
          tabIndex={0}
          onClick={() => navigate("/login")}
          onKeyDown={(e) => {
            if (e.key === "Enter" || e.key === " ") navigate("/login");
          }}
          className="text-primary cursor-pointer hover:underline"
        >
          {t("auth.login")}
        </span>
      </div>
    </form>
  );
}