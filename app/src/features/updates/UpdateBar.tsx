// The strip under the top bar when there's a newer version (lib/updates.ts). It only opens
// the download page: the app never downloads or installs anything by itself.
import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { api } from "../../lib/api";
import { checkForUpdate, dismissUpdate } from "../../lib/updates";
import { Icon } from "../../ui/Icon";

export function UpdateBar({ onError }: { onError: (e: unknown) => void }) {
  const { t } = useTranslation();
  const [version, setVersion] = useState<string | null>(null);
  useEffect(() => {
    let gone = false;
    const look = () => void checkForUpdate().then((v) => !gone && setVersion(v));
    look();
    // The app can stay open in the tray for days (checkForUpdate asks once a day at most).
    const id = setInterval(look, 6 * 60 * 60 * 1000);
    return () => {
      gone = true;
      clearInterval(id);
    };
  }, []);
  if (!version) return null;
  return (
    <div className="update-bar" role="status">
      <Icon name="sparkle" />
      <span>{t("updates.available", { version })}</span>
      <button className="primary" onClick={() => api.openDownloadPage().catch(onError)}>
        <Icon name="download" /> {t("updates.open")}
      </button>
      <button
        className="link"
        onClick={() => {
          dismissUpdate(version);
          setVersion(null);
        }}
      >
        {t("updates.later")}
      </button>
    </div>
  );
}
