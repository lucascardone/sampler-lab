// The letter that comes with the gift build (lib/gift.ts), as a text file left on the desk.
import { useTranslation } from "react-i18next";
import { LETTER } from "../../lib/gift";
import { Dialog } from "../../ui/Dialog";

export function LetterDialog({ onClose }: { onClose: () => void }) {
  const { t } = useTranslation();
  return (
    <Dialog title="read_me.txt" onClose={onClose} closeLabel={t("settings.close")} className="letter">
      <pre lang="en">{LETTER}</pre>
    </Dialog>
  );
}
