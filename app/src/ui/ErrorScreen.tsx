// What you see if a screen breaks while drawing, instead of an empty window: the song is
// saved on its own, so opening the app again is enough.
import { Component, type ReactNode } from "react";
import i18n from "../i18n";

export class ErrorScreen extends Component<{ children: ReactNode }, { error: string | null }> {
  state = { error: null as string | null };
  static getDerivedStateFromError(e: unknown) {
    return { error: String(e) };
  }
  render() {
    if (this.state.error === null) return this.props.children;
    return (
      <main className="error-screen" role="alert">
        <h1>{i18n.t("crash.title")}</h1>
        <p>{i18n.t("crash.body")}</p>
        <button className="primary" onClick={() => location.reload()}>
          {i18n.t("crash.reload")}
        </button>
        <p className="muted small">{this.state.error}</p>
      </main>
    );
  }
}
