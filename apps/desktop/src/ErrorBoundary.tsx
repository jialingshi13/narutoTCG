import { Component, type ErrorInfo, type ReactNode } from "react";
import { detectLocale } from "./i18n/locale";
import { t } from "./i18n/ui";

type Props = { children: ReactNode };
type State = { error: Error | null };

export class ErrorBoundary extends Component<Props, State> {
  state: State = { error: null };

  static getDerivedStateFromError(error: Error): State {
    return { error };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error(error, info.componentStack);
  }

  render() {
    if (!this.state.error) return this.props.children;
    const locale = detectLocale();
    return (
      <div className="crashSheet">
        <h1>{t(locale, "crashTitle")}</h1>
        <p>{this.state.error.message}</p>
        <button className="primary" onClick={() => window.location.reload()}>
          {t(locale, "crashReload")}
        </button>
      </div>
    );
  }
}
