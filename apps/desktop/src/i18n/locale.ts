import { createContext, createElement, useContext, useEffect, useMemo, useState, type ReactNode } from "react";

export type Locale = "zh-Hant" | "zh-Hans" | "en";

export const LOCALES: { id: Locale; label: string }[] = [
  { id: "zh-Hant", label: "繁體中文" },
  { id: "zh-Hans", label: "简体中文" },
  { id: "en", label: "English" }
];

const STORAGE_KEY = "naruto-tcg-locale";

export function detectLocale(): Locale {
  try {
    const saved = localStorage.getItem(STORAGE_KEY);
    if (saved === "zh-Hant" || saved === "zh-Hans" || saved === "en") return saved;
  } catch {
    /* ignore */
  }
  const nav = typeof navigator !== "undefined" ? navigator.language.toLowerCase() : "zh-tw";
  if (nav.includes("hans") || nav === "zh-cn" || nav === "zh-sg") return "zh-Hans";
  if (nav.startsWith("zh")) return "zh-Hant";
  if (nav.startsWith("en")) return "en";
  return "zh-Hant";
}

export function persistLocale(locale: Locale) {
  try {
    localStorage.setItem(STORAGE_KEY, locale);
  } catch {
    /* ignore */
  }
}

type LocaleContextValue = {
  locale: Locale;
  setLocale: (locale: Locale) => void;
};

const LocaleContext = createContext<LocaleContextValue>({
  locale: "zh-Hant",
  setLocale: () => {}
});

export function LocaleProvider({ children }: { children: ReactNode }) {
  const [locale, setLocaleState] = useState<Locale>(() => detectLocale());

  useEffect(() => {
    document.documentElement.lang = locale === "en" ? "en" : locale;
    persistLocale(locale);
  }, [locale]);

  const value = useMemo<LocaleContextValue>(
    () => ({
      locale,
      setLocale: (next) => setLocaleState(next)
    }),
    [locale]
  );

  return createElement(LocaleContext.Provider, { value }, children);
}

export function useLocale(): LocaleContextValue {
  return useContext(LocaleContext);
}
