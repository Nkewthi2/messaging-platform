import { useEffect, useState } from "react";
import { getLocale, onLocaleChange, type Locale } from "./index";

export function useLocale(): Locale {
  const [locale, setLocaleState] = useState<Locale>(getLocale);

  useEffect(() => {
    return onLocaleChange((next) => setLocaleState(next));
  }, []);

  return locale;
}
