import { useState } from "react";
import { useEffect } from "react";
import { useForm } from "react-hook-form";
import { login } from "../api";
import { t, setLocale, getLocale, onLocaleChange, type Locale } from "../../../i18n";
import { useAuthStore } from "../../auth/auth.store";
import { useNavigate } from "react-router-dom";

type LoginFormData = {
  username: string;
  password: string;
};

export default function LoginForm() {
  const {
    register,
    handleSubmit,
  } = useForm<LoginFormData>();

  const [locale, setLocaleState] = useState<Locale>(getLocale())

  const handleChangeLocale = (l: Locale) => {
    setLocale(l)
    setLocaleState(l)
  }

  useEffect(() => {
    const unsub = onLocaleChange((l) => setLocaleState(l))
    return unsub
  }, [])

  const setToken = useAuthStore((s) => s.setToken)
  const navigate = useNavigate()
  const [error, setError] = useState<string | null>(null)

  const onSubmit = async (data: LoginFormData) => {
    setError(null)
    try {
      const response = await login(data);
      // extract token from response (flexible keys)
      const token = (response && (response.token || response.accessToken || response.access_token)) ?? null
      if (token) {
        setToken(token)
        navigate('/', { replace: true })
        return
      }
      setError(t('common.error'))
    } catch {
      setError(t('common.error'))
    }
  };

  return (
    <form
      onSubmit={handleSubmit(onSubmit)}
      className="flex flex-col gap-4"
    >
      <div className="flex items-center justify-center">
        <h1 className="text-3xl font-bold text-primary">{t('auth.login')}</h1>
      </div>

      <input
        {...register("username")}
        placeholder={t('auth.username')}
        className="p-3 rounded-lg bg-surface text-text placeholder:text-muted-text border border-border outline-none"
      />

      <input
        {...register("password")}
        type="password"
        placeholder={t('auth.password')}
        className="p-3 rounded-lg bg-surface text-text placeholder:text-muted-text border border-border outline-none"
      />

      {error && <p className="text-sm text-red-500 text-center">{error}</p>}

      <div className="flex justify-center gap-1 text-sm text-text">
        <p className="text-muted-text">{t('auth.notHaveAccount')}</p>
        <span
          role="button"
          tabIndex={0}
          onClick={() => navigate('/register')}
          onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') navigate('/register') }}
          className="text-primary cursor-pointer hover:underline"
        >
          {t('auth.register')}
        </span>
      </div>
      <button className="self-center text-white font-medium p-3 px-6 rounded-full bg-primary">{t('auth.confirm')}</button>
    </form>
  );
}