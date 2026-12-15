export interface RateLimitConfig {
  /** Задержка между страницами списка раздач (мс) */
  pageDelayMs: number;
  /** Задержка между трекерами (мс) */
  trackerDelayMs: number;
  /** Задержка холодного старта трекера (мс) */
  coldStartDelayMs: number;
}

export interface TrackerSelectors {
  /** Таблица с раздачами */
  table: string;
  /** Ссылка на название */
  titleLink: string;
  /** Ссылка на категорию */
  categoryLink: string;
  /** Номер колонки размера (1-based) */
  sizeColumn: number;
  /** Номер колонки сидов (1-based) */
  seedsColumn: number;
  /** Номер колонки даты добавления (1-based) */
  addedColumn: number;
  /**
   * Контейнер пагинации.
   * Семантика: не «прямая ссылка на следующую», а контейнер,
   * внутри которого адаптер ищет next-ссылку (см. шаг 4).
   */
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
  /** Настройки rate limit */
  rateLimit: RateLimitConfig;
  /** Имя модели LLM для фильтрации */
  model?: string | null;
  /** Запускать ли браузер в headless для этого трекера. По умолчанию true. */
  headless?: boolean;
  /** Максимальное количество страниц для безопасности */
  maxPagesSafety: number;
}
