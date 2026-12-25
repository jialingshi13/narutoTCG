import { LOCALES, useLocale } from "./i18n";

export function LanguageSwitch() {
  const { locale, setLocale } = useLocale();
  return (
    <label className="langSwitch">
      <span className="srOnly">{locale === "en" ? "Language" : locale === "zh-Hans" ? "语言" : "語言"}</span>
      <select value={locale} onChange={(e) => setLocale(e.target.value as typeof locale)} aria-label="Language">
        {LOCALES.map((item) => (
          <option key={item.id} value={item.id}>
            {item.label}
          </option>
        ))}
      </select>
    </label>
  );
}
