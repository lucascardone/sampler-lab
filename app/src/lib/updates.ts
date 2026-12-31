// "Hay una versión nueva": once a day at most, asks GitHub for the list of releases and
// compares it with this version. Nothing about the user or the PC is sent (only the request
// itself), it can be turned off in Ajustes, and without internet it says nothing.
import { getVersion } from "@tauri-apps/api/app";

const RELEASES = "https://api.github.com/repos/lucascardone/sampler-lab/releases?per_page=30";
const OFF_KEY = "updates.off";
/** This branch is a special edition: it follows its own releases, not the normal app's (which
 * would replace it). The normal app shares this storage, so what was found is kept apart. */
const EDITION_TAG = "se-ninajirachi-";
const CHECKED_KEY = "updates.exe.checked";
const FOUND_KEY = "updates.exe.found";
const DISMISSED_KEY = "updates.dismissed";
const DAY = 24 * 60 * 60 * 1000;

const parse = (v: string) => {
  const m = /^v?(\d+)\.(\d+)\.(\d+)$/.exec(v.trim());
  return m ? [Number(m[1]), Number(m[2]), Number(m[3])] : null;
};

/** True if version `a` is later than `b` ("0.10.0" > "0.9.1"). Anything odd = false. */
export function isNewer(a: string, b: string): boolean {
  const [x, y] = [parse(a), parse(b)];
  if (!x || !y) return false;
  const i = x.findIndex((n, k) => n !== y[k]);
  return i >= 0 && x[i] > y[i];
}

/**
 * The newest version of this edition ("se-ninajirachi-v0.5.0") in GitHub's list, or null.
 * The normal app's releases, drafts and test versions don't count.
 */
export function newestRelease(list: unknown): string | null {
  if (!Array.isArray(list)) return null;
  let best: string | null = null;
  for (const r of list) {
    if (!r || typeof r !== "object" || r.draft || r.prerelease || typeof r.tag_name !== "string" || !r.tag_name.startsWith(`${EDITION_TAG}v`)) continue;
    const v = r.tag_name.slice(EDITION_TAG.length);
    if (parse(v) && (!best || isNewer(v, best))) best = v.slice(1);
  }
  return best;
}

const get = (k: string) => {
  try {
    return localStorage.getItem(k);
  } catch {
    return null;
  }
};
const set = (k: string, v: string) => {
  try {
    localStorage.setItem(k, v);
  } catch {
    /* private mode: ask again next time */
  }
};

export const updatesOn = () => get(OFF_KEY) !== "1";
export const setUpdatesOn = (on: boolean) => set(OFF_KEY, on ? "0" : "1");
/** "Ahora no": this version isn't mentioned again (the next one is). */
export const dismissUpdate = (version: string) => set(DISMISSED_KEY, version);

/** The version to tell the user about, or null. Never throws. */
export async function checkForUpdate(now = Date.now()): Promise<string | null> {
  if (!updatesOn()) return null;
  try {
    const mine = await getVersion();
    if (!mine) return null;
    const last = Number(get(CHECKED_KEY)) || 0;
    if (now - last > DAY || now < last) {
      const r = await fetch(RELEASES, { headers: { Accept: "application/vnd.github+json" }, credentials: "omit" });
      if (!r.ok) return null;
      set(FOUND_KEY, newestRelease(await r.json()) ?? "");
      set(CHECKED_KEY, String(now));
    }
    const found = get(FOUND_KEY) ?? "";
    return isNewer(found, mine) && get(DISMISSED_KEY) !== found ? found : null;
  } catch {
    return null; // offline, or GitHub said no
  }
}
