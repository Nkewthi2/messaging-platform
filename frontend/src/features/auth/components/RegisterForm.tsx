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

    if (!username || !password) {
      setError(t("common.error"));
      return;
    }
    if (password !== confirmPassword) {
      setError(`${t("auth.password")} ≠ ${t("auth.confirmPassword")}`);
      return;
    }

    setError(null);
    setSubmitting(true);
    try {
      const ok = await registerApi({ username, password });
      if (ok) {
        navigate("/login");
        return;
      }
      setError(t("common.error"));
    } catch {
      setError(t("common.error"));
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
        placeholder={t("auth.username")}
        className="p-3 rounded-lg bg-surface text-text placeholder:text-muted-text border border-border outline-none"
      />

      <input
        {...register("password")}
        type="password"
        placeholder={t("auth.password")}
        className="p-3 rounded-lg bg-surface text-text placeholder:text-muted-text border border-border outline-none"
      />

      <input
        {...register("confirmPassword")}
        type="password"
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