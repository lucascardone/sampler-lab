// The words the scenes write on screen, in the UI's language.
import { useMemo } from "react";
import { useTranslation } from "react-i18next";
import type { VisualWords } from "./scenes";

export function useVisualWords(): VisualWords {
  const { t } = useTranslation();
  return useMemo(() => ({ idle: t("visuals.words.idle"), back: t("visuals.words.back"), copying: t("visuals.words.copying") }), [t]);
}
