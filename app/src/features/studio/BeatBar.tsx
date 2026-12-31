// Rhythms to start from, in the UI: the styles to start from (start screen) and the strip over the
// steps that adds an instrument at a time, changes the rhythm or drops it all. The
// rhythms are Andrés's (rhythms.ts); how they become a pattern is in starters.ts.
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { Icon } from "../../ui/Icon";
import { Dropdown, Picker } from "../../ui/Picker";
import { PADS } from "./colors";
import { STYLES, type StyleGroup } from "./rhythms";
import { firstRhythm, makeBeat, nextRhythm, styleOf } from "./starters";
import { useEdition } from "../../lib/edition";

const GROUPS: StyleGroup[] = ["electronic", "hiphop", "rock", "jamaica", "latin"];
const COLOR: Record<StyleGroup, string> = { electronic: PADS[4], hiphop: PADS[5], rock: PADS[0], jamaica: PADS[2], latin: PADS[1] };
/** The four on show, one of each kind of music; the rest are behind "Ver todos". */
const FEATURED = ["house", "lofi", "reggaeton", "rock"];

const light = (id: string) => ({ "--ch": COLOR[styleOf(id).group] }) as React.CSSProperties;

/** Every style of `styles` as chips, a line per kind of music. */
function StyleList({ styles, now, onPick }: { styles: typeof STYLES; now?: string; onPick: (style: string) => void }) {
  const { t } = useTranslation();
  return (
    <div className="style-list">
      {GROUPS.filter((g) => styles.some((s) => s.group === g)).map((g) => (
        <section key={g} aria-label={t(`beat.groups.${g}`)}>
          <h4>{t(`beat.groups.${g}`)}</h4>
          <div>
            {styles.filter((s) => s.group === g).map((s) => (
              <button key={s.id} className={`style-btn ${now === s.id ? "on" : ""}`} aria-pressed={now === undefined ? undefined : now === s.id} style={light(s.id)} title={t(`beat.styleDesc.${s.id}`)} onClick={() => onPick(s.id)}>
                {t(`beat.styles.${s.id}`)}
              </button>
            ))}
          </div>
        </section>
      ))}
    </div>
  );
}

/** The .exe edition draws each style with its own steps: the first bar, a line per drum. */
function PadSteps({ style }: { style: string }) {
  const rows = Object.values(makeBeat(style, firstRhythm(style)).drums).slice(0, 4);
  return (
    <span className="pad-steps" aria-hidden="true">
      {rows.map((row, i) => row.slice(0, 16).map((v, k) => <i key={`${i}-${k}`} className={v > 0 ? "on" : ""} />))}
    </span>
  );
}

/** Four big pads, like the ones of a sampler: press one and it sounds. */
export function StylePads({ onPick }: { onPick: (style: string) => void }) {
  const { t } = useTranslation();
  const [all, setAll] = useState(false);
  const exe = useEdition() === "exe";
  return (
    <>
      <div className="mood-pads">
        {FEATURED.map((id) => (
          <button key={id} className="mood-pad" style={light(id)} onClick={() => onPick(id)}>
            {exe && <PadSteps style={id} />}
            <strong>{t(`beat.styles.${id}`)}</strong>
            <span>{t(`beat.styleDesc.${id}`)}</span>
          </button>
        ))}
      </div>
      <div id="all-styles">{all && <StyleList styles={STYLES.filter((s) => !FEATURED.includes(s.id))} onPick={onPick} />}</div>
      <div className="style-foot">
        <button className="link" aria-expanded={all} aria-controls="all-styles" onClick={() => setAll((x) => !x)}>
          {t(all ? "beat.fewerStyles" : "beat.allStyles")}
        </button>
        <span className="muted small">{t("beat.credit")}</span>
      </div>
    </>
  );
}

interface Props {
  /** The beat in this pattern, or null when it didn't start from one. */
  now: { style: string; at: number } | null;
  /** Nothing in the pattern yet. */
  empty: boolean;
  onStyle: (style: string) => void;
  onRhythm: (at: number) => void;
  onNext: () => void;
  /** Drop the rhythm: an empty pattern again. */
  onClear: () => void;
}

export function BeatBar({ now, empty, onStyle, onRhythm, onNext, onClear }: Props) {
  const { t } = useTranslation();
  const next = now && nextRhythm(now.style, now.at);
  /** What the next step brings in, by name: "Shaker y aro". */
  const adds = next?.adds.map((d, i) => (i ? t(`studio.drums.${d}`).toLowerCase() : t(`studio.drums.${d}`))).join(` ${t("beat.and")} `);
  const name = (at: number) => t(`beat.rhythms.${now!.style}.${at}`);
  return (
    <div className="beat-bar" role="group" aria-label={t("beat.title")}>
      {empty && <strong>{t("beat.emptyTitle")}</strong>}
      <Dropdown label={t("beat.pickStyle")} display={now ? t(`beat.styles.${now.style}`) : t("beat.pickStyle")} panelClass="style-panel">
        {() => (
          <>
            {/* It stays open: click one after the other until you hear yours. */}
            <p className="muted small">{t("beat.listen")}</p>
            <StyleList styles={STYLES} now={now?.style ?? ""} onPick={onStyle} />
          </>
        )}
      </Dropdown>
      {now && next && (
        <>
          <Picker
            className="rhythm-picker"
            label={t("beat.rhythmLabel")}
            title={t("beat.rhythmLabel")}
            value={now.at}
            groups={[{ options: styleOf(now.style).rhythms.map((_, i) => ({ value: i, label: `${i + 1}. ${name(i)}` })) }]}
            onPick={onRhythm}
          />
          <button onClick={onNext} title={t(adds ? "beat.addHint" : "beat.variationHint", { name: name(next.at) })}>
            <Icon name={adds ? "plus" : "refresh"} /> <span className="beat-next">{adds ? t("beat.add", { name: adds }) : t("beat.variation")}</span>
          </button>
        </>
      )}
      <div className="spacer" />
      {/* Always here, whatever the pattern has, and away from the button you press in a row. */}
      <button className="beat-clear" onClick={onClear} disabled={empty} title={t("beat.clearHint")}>
        <Icon name="eraser" /> {t("beat.clear")}
      </button>
    </div>
  );
}
