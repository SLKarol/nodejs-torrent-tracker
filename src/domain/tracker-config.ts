export interface TrackerSelectors {
  /** Таблица с раздачами */
  table: string;
  /** Ссылка на название */
  titleLink: string;
  /** Ссылка на категорию */
  categoryLink: string;
  /** Номер колонки размера */
  sizeColumn: number;
  /** Номер колонки сидов */
  seedsColumn: number;
  /** Номер колонки даты добавления */
  addedColumn: number;
  /** Селектор следующей страницы */
  nextPage: string;
}

/**
 * Конфигурация одного трекера.
 * Содержит настройки скрапинга, селекторы и параметры фильтрации.
 */
export interface TrackerConfig {
  /** Уникальный идентификатор трекера */
  id: string;
  /** Название трекера */
  name: string;
  /** Активен ли трекер в текущем запуске */
  enabled: boolean;
  /** Содержит ли трекер NSFW-контент */
  nsfw: boolean;
  /** Требуется авторизация */
  authRequired: boolean;
  /** Путь к профилю браузера для сессии */
  profileDir: string;
  /** Базовый URL трекера */
  baseUrl: string;
  /** URL списка раздач */
  listUrl: string;
  /** Селекторы таблицы и колонок */
  selectors: TrackerSelectors;
  /** Задержка между запросами (мс) */
  rateLimitMs: number;
  /** Имя модели LLM для фильтрации */
  model: string;
  /** Максимальное количество страниц для безопасности */
  maxPagesSafety: number;
}
