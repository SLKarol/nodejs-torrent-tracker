import { readFile } from "node:fs/promises";
import type { z } from "zod";
import type { TrackerConfig } from "../../domain/tracker-config.js";
import type { Preferences } from "../../domain/preferences.js";
import { PreferencesSchema, TrackersConfigSchema } from "./schemas.js";

export class ConfigError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "ConfigError";
  }
}

function formatIssuePath(root: string, path: PropertyKey[]): string {
  let result = root;
  for (const segment of path) {
    if (typeof segment === "number") {
      result += `[${segment}]`;
    } else {
      result += `.${String(segment)}`;
    }
  }
  return result;
}

function formatZodIssues(
  root: string,
  filePath: string,
  error: z.ZodError,
): string {
  const details = error.issues.map((issue) => {
    const fieldPath = formatIssuePath(root, issue.path);
    return `${fieldPath}: ${issue.message}`;
  });
  return `${details.join("; ")} (file: ${filePath})`;
}

async function readJsonFile(filePath: string): Promise<unknown> {
  let raw: string;
  try {
    raw = await readFile(filePath, "utf8");
  } catch (error) {
    const reason = error instanceof Error ? error.message : String(error);
    throw new ConfigError(`${filePath}: cannot read file (${reason})`);
  }

  try {
    return JSON.parse(raw) as unknown;
  } catch (error) {
    const reason = error instanceof Error ? error.message : String(error);
    throw new ConfigError(`${filePath}: invalid JSON (${reason})`);
  }
}

export async function loadTrackersConfig(
  path: string,
): Promise<TrackerConfig[]> {
  const data = await readJsonFile(path);
  const parsed = TrackersConfigSchema.safeParse(data);
  if (!parsed.success) {
    throw new ConfigError(formatZodIssues("trackers", path, parsed.error));
  }
  return parsed.data;
}

export async function loadPreferencesConfig(
  path: string,
): Promise<Preferences> {
  const data = await readJsonFile(path);
  const parsed = PreferencesSchema.safeParse(data);
  if (!parsed.success) {
    throw new ConfigError(formatZodIssues("preferences", path, parsed.error));
  }
  return parsed.data;
}
