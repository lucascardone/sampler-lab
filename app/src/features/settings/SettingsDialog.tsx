// "Ajustes": things about this PC's app, not about a song: the app's colour (lib/theme.ts),
// where to change only this app's volume (Windows' volume mixer, see mixer_name.rs) and the
// language (i18n/index.ts).
// Opened from the "Ajustes" button in the top bar.
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { Dialog } from "../../ui/Dialog";
import { Icon } from "../../ui/Icon";
import { api } from "../../lib/api";
import { isMac } from "../../lib/platform";
import { ACCENTS, DEFAULT_ACCENT, accentVars, loadAccent, saveAccent } from "../../lib/theme";
import { LANGS, currentLang, setLang } from "../../i18n";
import { Segmented } from "../../ui/Segmented";

export function SettingsDialog({ onClose, onError }: { onClose: () => void; onError: (e: unknown) => void }) {
  const { t } = useTranslation();
  const [accent, setAccent] = useState(loadAccent);
  const pick = (hex: string) => {
    saveAccent(hex);
    setAccent(hex);
  };
  const custom = !ACCENTS.some((a) => a.hex === accent);
  // What the app really uses (a very dark pick is lifted so it reads).
  const shown = accentVars(accent)["--accent"];

  return (
    <Dialog title={t("settings.title")} onClose={onClose} closeLabel={t("settings.close")}>
      <h3 className="settings-h">{t("settings.color")}</h3>
      <p className="muted small">{t("settings.colorLead")}</p>
      <div className="swatches" role="radiogroup" aria-label={t("settings.color")}>
        {ACCENTS.map((a) => (
          <button
            key={a.id}
            role="radio"
            aria-checked={accent === a.hex}
            className={`swatch ${accent === a.hex ? "on" : ""}`}
            onClick={() => pick(a.hex)}
          >
            <i style={{ background: a.hex }} />
            <span>{t(`settings.colors.${a.id}`)}</span>
          </button>
        ))}
        <label className={`swatch ${custom ? "on" : ""}`}>
          <i style={{ background: custom ? shown : "conic-gradient(red, yellow, lime, cyan, blue, magenta, red)" }} />
          <span>{t("settings.colorOther")}</span>
          <input
            type="color"
            className="visually-hidden"
            value={shown}
            aria-label={t("settings.colorOther")}
            onChange={(e) => pick(e.target.value)}
          />
        </label>
      </div>
      <div className="settings-preview" aria-hidden="true">
        <button className="primary" tabIndex={-1}>
          <Icon name="play" /> {t("settings.preview")}
        </button>
        <span className="settings-preview-text">{t("settings.previewText")}</span>
      </div>
      {accent !== DEFAULT_ACCENT && (
        <button className="link" onClick={() => pick(DEFAULT_ACCENT)}>
          {t("settings.colorReset")}
        </button>
      )}
      <h3 className="settings-h">{t("settings.language")}</h3>
      <p className="muted small">{t("settings.languageLead")}</p>
      <div className="settings-lang">
        <Segmented
          label={t("settings.language")}
          value={currentLang()}
          options={LANGS.map((l) => ({ value: l, label: t(`settings.languages.${l}`) }))}
          onChange={setLang}
        />
      </div>
      {/* macOS has no per-app volume. */}
      {!isMac && (
        <>
          <h3 className="settings-h">{t("settings.volume")}</h3>
          <p className="muted small">{t("settings.volumeLead")}</p>
          <button onClick={() => api.openVolumeMixer().catch(onError)}>
            <Icon name="volume" /> {t("settings.volumeOpen")}
          </button>
        </>
      )}
    </Dialog>
  );
}
