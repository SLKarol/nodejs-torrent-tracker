import { type FilterVerdict } from "./filter-verdict.js";
import { type ReleaseItem } from "./release.js";

export type TrackerRunStatus =
  | "pending"
  | "in_progress"
  | "done"
  | "error"
  | "skipped";

export interface TrackerScrapeState {
  /** Статус обработки трекера */
  status: TrackerRunStatus;
  /** Номер последней обработанной страницы */
  lastPage: number;
  /** Список найденных релизов */
  releases: ReleaseItem[];
  /** Результаты фильтрации */
  verdicts: FilterVerdict[];
  /** Ошибка обработки (если есть) */
  error: string | null;
}
/**
 * Состояние полного запуска скрапинга.
 * Используется для сохранения прогресса и отладки.
 */
export interface ScrapeState {
  /** Уникальный идентификатор запуска (ISO timestamp) */
  runId: string;
  /** Время старта запуска */
  startedAt: string;
  /** Количество дней скрапинга */
  days: number;
  /** Состояние каждого трекера */
  perTracker: Record<string, TrackerScrapeState>;
}
