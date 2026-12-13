/**
 * Глобальные предпочтения для фильтрации.
 * Используется для настройки порогов и категорий.
 */
export interface Preferences {
  /** Порог уверенности для включения релиза (0..1) */
  threshold: number;
  /** Интересующие категории */
  categories: string[];
  /** Ключевые слова для поиска */
  keywords: string[];
  /** NSFW-категории */
  nsfwCategories: string[];
  /** Модель для NSFW-контента (null — использовать модель трекера) */
  nsfwModel?: string | null;
}
