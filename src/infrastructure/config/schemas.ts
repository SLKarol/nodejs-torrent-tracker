import { z } from "zod";
import type { Preferences } from "../../domain/preferences.js";
import type { TrackerConfig } from "../../domain/tracker-config.js";

// Проверка структурной эквивалентности типов на этапе компиляции без дублирования интерфейсов
type Equals<A, B> =
  (<T>() => T extends A ? 1 : 2) extends <T>() => T extends B ? 1 : 2
    ? true
    : false;
type Expect<T extends true> = T;

const nonNegativeInt = z.number().int().min(0, "expected non-negative integer");

export const RateLimitConfigSchema = z.object({
  pageDelayMs: nonNegativeInt,
  trackerDelayMs: nonNegativeInt,
  coldStartDelayMs: nonNegativeInt,
});

export const TrackerSelectorsSchema = z.object({
  table: z.string(),
  titleLink: z.string(),
  categoryLink: z.string(),
  sizeColumn: z
    .number()
    .int("expected integer")
    .refine((value) => value === 0 || (value >= 1 && value <= 20), {
      message: "expected 0 (disabled) or integer in range 1..20",
    }),
  seedsColumn: z
    .number()
    .int("expected integer")
    .refine((value) => value === 0 || value >= 1, {
      message: "expected 0 (disabled) or positive integer (>= 1)",
    }),
  addedColumn: z
    .number()
    .int("expected integer")
    .refine((value) => value === 0 || value >= 1, {
      message: "expected 0 (disabled) or positive integer (>= 1)",
    }),
  nextPage: z.string(),
});

export const TrackerConfigSchema = z
  .object({
    id: z.string().trim().min(1, "expected non-empty id"),
    name: z.string().trim().min(1, "expected non-empty name"),
    baseUrl: z.string().url("expected valid URL"),
    listUrl: z.string().url("expected valid URL"),
    profileDir: z.string().trim().min(1, "expected non-empty profileDir"),
    enabled: z.boolean(),
    nsfw: z.boolean(),
    authRequired: z.boolean(),
    rateLimit: RateLimitConfigSchema,
    model: z
      .string()
      .trim()
      .min(1, "expected non-empty model name")
      .nullable()
      .optional(),
    maxPagesSafety: z.number().int().min(1, "expected positive integer"),
    /** Запускать ли браузер в headless для этого трекера. По умолчанию true. */
    headless: z.boolean().optional(),
    selectors: TrackerSelectorsSchema,
  })
  .superRefine((tracker, ctx) => {
    if (!tracker.enabled) {
      return;
    }

    // Учитываем как null, так и undefined, если поле model отсутствует в JSON
    if (!tracker.model || tracker.model.trim().length === 0) {
      ctx.addIssue({
        code: "custom",
        path: ["model"],
        message: "expected non-empty model when enabled is true",
      });
    }

    const requiredStrings: Array<keyof typeof tracker.selectors> = [
      "table",
      "titleLink",
      "categoryLink",
      "nextPage",
    ];
    for (const key of requiredStrings) {
      const value = tracker.selectors[key];
      if (typeof value === "string" && value.trim().length === 0) {
        ctx.addIssue({
          code: "custom",
          path: ["selectors", key],
          message: "expected non-empty selector when enabled is true",
        });
      }
    }

    if (tracker.selectors.sizeColumn < 1 || tracker.selectors.sizeColumn > 20) {
      ctx.addIssue({
        code: "custom",
        path: ["selectors", "sizeColumn"],
        message: "expected integer in range 1..20 when enabled is true",
      });
    }

    if (tracker.selectors.seedsColumn < 1) {
      ctx.addIssue({
        code: "custom",
        path: ["selectors", "seedsColumn"],
        message: "expected positive integer (>= 1) when enabled is true",
      });
    }

    if (tracker.selectors.addedColumn < 1) {
      ctx.addIssue({
        code: "custom",
        path: ["selectors", "addedColumn"],
        message: "expected positive integer (>= 1) when enabled is true",
      });
    }
  });

export const TrackersConfigSchema = z
  .array(TrackerConfigSchema)
  .min(1, "expected at least one tracker")
  .superRefine((trackers, ctx) => {
    const seen = new Map<string, number>();
    trackers.forEach((tracker, index) => {
      const firstIndex = seen.get(tracker.id);
      if (firstIndex !== undefined) {
        ctx.addIssue({
          code: "custom",
          path: [index, "id"],
          message: `duplicate tracker id "${tracker.id}" (already defined at index ${firstIndex})`,
        });
        return;
      }
      seen.set(tracker.id, index);
    });
  });

export const PreferencesSchema = z.object({
  threshold: z
    .number()
    .min(0, "expected number >= 0")
    .max(1, "expected number <= 1"),
  categories: z.array(z.string().trim().min(1, "expected non-empty category")),
  keywords: z.array(z.string().trim().min(1, "expected non-empty keyword")),
  nsfwCategories: z.array(
    z.string().trim().min(1, "expected non-empty NSFW category"),
  ),
  nsfwModel: z
    .string()
    .trim()
    .min(1, "expected non-empty model name")
    .nullable()
    .optional(),
});

type InferredTrackerConfig = z.infer<typeof TrackerConfigSchema>;
type InferredPreferences = z.infer<typeof PreferencesSchema>;

// Expect<Equals<...>> гарантирует двустороннее совпадение ключей и типов с domain
export type _AssertTrackerConfigMatchesDomain = Expect<
  Equals<InferredTrackerConfig, TrackerConfig>
>;
export type _AssertPreferencesMatchesDomain = Expect<
  Equals<InferredPreferences, Preferences>
>;
