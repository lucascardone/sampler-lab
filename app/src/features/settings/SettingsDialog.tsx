// "Ajustes": things about this PC's app, not about a song: its style (lib/edition.ts) and
// colour (lib/theme.ts; the .exe style has its own),
// how the panels are arranged (lib/layout.ts), where to change only this app's volume (Windows' volume mixer, see mixer_name.rs) and the
// language (i18n/index.ts), and whether to look for new versions (lib/updates.ts).
// Three short pages (colour, panels, the rest) so there is one topic on screen at a time.
// Opened from the "Ajustes" button in the top bar.
import { useRef, useState, type KeyboardEvent } from "react";
import { useTranslation } from "react-i18next";
import { Dialog } from "../../ui/Dialog";
import { Icon, type IconName } from "../../ui/Icon";
import { api } from "../../lib/api";
import { isMac } from "../../lib/platform";
import { setUpdatesOn, updatesOn } from "../../lib/updates";
import { ACCENTS, DEFAULT_ACCENT, accentVars, loadAccent, saveAccent } from "../../lib/theme";
import { EDITIONS, saveEdition, useEdition } from "../../lib/edition";
import { LETTER } from "../../lib/gift";
import { LetterDialog } from "../onesound/LetterDialog";
import { LANGS, currentLang, setLang } from "../../i18n";
import { Segmented } from "../../ui/Segmented";
import { DEFAULT_LAYOUT, presetOf, setLayout, sideOf, useLayout, withPreset, withSide, type Layout } from "../../lib/layout";

type Page = "look" | "panels" | "general";
const PAGES: { id: Page; icon: IconName }[] = [
  { id: "look", icon: "sparkle" },
  { id: "panels", icon: "panel" },
  { id: "general", icon: "sliders" },
];
/** The page you were on, until the app closes. */
let lastPage: Page = "look";

/** A small drawing of the Studio as it is arranged now. */
function LayoutMap({ layout }: { layout: Layout }) {
  const { t } = useTranslation();
  return (
    <div className="layout-map" aria-hidden="true">
      {layout.columns.map((c) =>
        c === "main" ? (
          <div key={c} className={`map-main ${layout.songAt}`}>
            <i className="map-steps">{Array.from({ length: 16 }, (_, i) => <b key={i} className={i % 4 === 0 ? "on" : ""} />)}</i>
            <i className="map-box">{t("settings.layoutSong")}</i>
          </div>
        ) : (
          <i key={c} className="map-box" style={{ flexGrow: layout[c] / 100 }}>
            {t(c === "side" ? "settings.mapSounds" : "settings.layoutInspector")}
          </i>
        ),
      )}
    </div>
  );
}

export function SettingsDialog({ onClose, onError }: { onClose: () => void; onError: (e: unknown) => void }) {
  const { t } = useTranslation();
  const [accent, setAccent] = useState(loadAccent);
  const layout = useLayout();
  const [updates, setUpdates] = useState(updatesOn);
  const [page, setPageState] = useState<Page>(lastPage);
  const nav = useRef<HTMLDivElement>(null);
  const setPage = (p: Page) => {
    lastPage = p;
    setPageState(p);
  };
  // One Tab stop for the list; the arrows move between pages.
  const onNavKey = (e: KeyboardEvent) => {
    const step = { ArrowDown: 1, ArrowRight: 1, ArrowUp: -1, ArrowLeft: -1 }[e.key];
    if (!step) return;
    e.preventDefault();
    const i = (PAGES.findIndex((p) => p.id === page) + step + PAGES.length) % PAGES.length;
    setPage(PAGES[i].id);
    nav.current?.querySelectorAll<HTMLElement>("[role=tab]")[i]?.focus();
  };
  const pick = (hex: string) => {
    saveAccent(hex);
    setAccent(hex);
  };
  const edition = useEdition();
  const [letter, setLetter] = useState(false);
  const custom = !ACCENTS.some((a) => a.hex === accent);
  // What the app really uses (a very dark pick is lifted so it reads).
  const shown = accentVars(accent)["--accent"];

  return (
    <Dialog title={t("settings.title")} onClose={onClose} closeLabel={t("settings.close")} className="settings-dialog">
      <div className="settings">
        <div className="settings-nav" role="tablist" aria-orientation="vertical" aria-label={t("settings.title")} ref={nav} onKeyDown={onNavKey}>
          {PAGES.map((p) => (
            <button
              key={p.id}
              id={`settings-tab-${p.id}`}
              role="tab"
              aria-selected={page === p.id}
              aria-controls="settings-page"
              tabIndex={page === p.id ? 0 : -1}
              className={page === p.id ? "on" : ""}
              data-autofocus={page === p.id ? "" : undefined}
              onClick={() => setPage(p.id)}
            >
              <Icon name={p.icon} /> {t(`settings.pages.${p.id}`)}
            </button>
          ))}
        </div>
        <div className="settings-page" id="settings-page" role="tabpanel" aria-labelledby={`settings-tab-${page}`}>
          {page === "look" && (
            <>
            <h3 className="settings-h">{t("settings.style")}</h3>
            <p className="muted small">{t("settings.styleLead")}</p>
            <div className="editions" role="radiogroup" aria-label={t("settings.style")}>
              {EDITIONS.map((e) => (
                <button key={e} role="radio" aria-checked={edition === e} className={`edition-card ${edition === e ? "on" : ""}`} onClick={() => saveEdition(e)}>
                  <span className={`edition-art ${e}`} aria-hidden="true">
                    <span>{e === "exe" ? "sampler lab.exe" : "Sampler Lab"}</span>
                  </span>
                  <strong>{t(`settings.styles.${e}.name`)}</strong>
                  <span className="muted small">{t(`settings.styles.${e}.desc`)}</span>
                </button>
              ))}
            </div>
            {edition === "classic" && (
              <>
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
              </>
            )}
            </>
          )}
          {page === "panels" && (
            <>
            <h3 className="settings-h">{t("settings.layout")}</h3>
            <p className="muted small">{t("settings.layoutLead")}</p>
            <LayoutMap layout={layout} />
            <div className="settings-layout">
              <span>{t("settings.layoutSide")}</span>
              <Segmented
                label={t("settings.layoutSide")}
                value={sideOf(layout, "side")}
                options={(["left", "right"] as const).map((v) => ({ value: v, label: t(`settings.layoutAt.${v}`) }))}
                onChange={(side) => setLayout({ ...withSide(layout, "side", side), samplesOn: side })}
              />
              <span>{t("settings.layoutInspector")}</span>
              <Segmented
                label={t("settings.layoutInspector")}
                value={sideOf(layout, "inspector")}
                options={(["left", "right"] as const).map((v) => ({ value: v, label: t(`settings.layoutAt.${v}`) }))}
                onChange={(side) => setLayout(withSide(layout, "inspector", side))}
              />
              <span>{t("settings.layoutSong")}</span>
              <Segmented
                label={t("settings.layoutSong")}
                value={layout.songAt}
                options={(["top", "bottom"] as const).map((v) => ({ value: v, label: t(`settings.layoutAt.${v}`) }))}
                onChange={(songAt) => setLayout({ ...layout, songAt })}
              />
              <span>{t("settings.layoutSize")}</span>
              <Segmented
                label={t("settings.layoutSize")}
                value={presetOf(layout) ?? "custom"}
                options={(["small", "normal", "large"] as const).map((v) => ({ value: v as string, label: t(`settings.layoutSizes.${v}`) }))}
                onChange={(p) => setLayout(withPreset(layout, p as "small" | "normal" | "large"))}
              />
            </div>
            <button className="link settings-layout-reset" onClick={() => setLayout(DEFAULT_LAYOUT)}>
              {t("settings.layoutReset")}
            </button>
            </>
          )}
          {page === "general" && (
            <>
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
            <h3 className="settings-h">{t("updates.title")}</h3>
            <p className="muted small">{t("updates.lead")}</p>
            <label className="check settings-lang">
              <input
                type="checkbox"
                checked={updates}
                onChange={(e) => {
                  setUpdatesOn(e.target.checked);
                  setUpdates(e.target.checked);
                }}
              />
              {t("updates.check")}
            </label>
            <h3 className="settings-h">{t("thanks.title")}</h3>
            <p className="muted small settings-thanks">
              {t("thanks.andres")} <span>andrusio.github.io/drums-patterns</span>
            </p>
            {LETTER && (
              <p>
                <button className="link" onClick={() => setLetter(true)}>
                  read_me.txt
                </button>
              </p>
            )}
            {letter && <LetterDialog onClose={() => setLetter(false)} />}
            </>
          )}
        </div>
      </div>
    </Dialog>
  );
}
