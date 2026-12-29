import { useTranslation } from "@/components/LocaleProvider";
import styles from "./MiniPlayerWave.module.css";

export default function MiniPlayerWave({ glass, progress, playing, accent, onOpen }: {
  glass: boolean;
  progress: number;
  playing: boolean;
  accent?: string;
  onOpen: () => void;
}) {
  const t = useTranslation();
  return (
    <button type="button" className={styles.surface} data-glass={glass} aria-label={t("Открыть плеер")} onClick={onOpen}>
      <span className={styles.fill} data-playing={playing} style={{
        color: accent, transform: `translateX(${progress - 100}%)`,
      }} />
    </button>
  );
}
