/**
 * Результат фильтрации одного релиза.
 * Содержит решение и обоснование от LLM.
 */
export interface FilterVerdict {
  /** Идентификатор раздачи */
  releaseId: string;
  /** Включать ли в итоговый список */
  include: boolean;
  /** Уверенность модели (0..1) */
  confidence: number;
  /** Объяснение решения на русском */
  reason: string;
  /** Ошибка, если модель вернула невалидный JSON */
  error: string | null;
}
