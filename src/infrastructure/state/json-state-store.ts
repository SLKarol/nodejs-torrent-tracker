import { mkdir, open, readFile, rename, unlink } from "node:fs/promises";
import { basename, dirname, join } from "node:path";

import type { ScrapeState } from "../../domain/index.js";
import type { StateStore } from "../../domain/ports/state-store.js";

interface LatestPointer {
  runId: string;
  updatedAt: string;
}

/**
 * Реализация StateStore: атомарная запись JSON.
 * Файлы: state/run-<runId>.json + указатель state/latest.json.
 * Атомарность: tmp (в том же каталоге) + fsync + rename.
 */
export class JsonStateStore implements StateStore {
  constructor(private readonly stateDir: string) {}

  private runPath(runId: string): string {
    return join(this.stateDir, `run-${runId}.json`);
  }

  private latestPath(): string {
    return join(this.stateDir, "latest.json");
  }

  private tmpFor(target: string): string {
    const dir = dirname(target);
    const base = basename(target); // ← было target.split("/").pop()
    return join(dir, `.${base}.${process.pid}.tmp`);
  }

  /** Атомарная запись: tmp → fsync → rename. */
  private async atomicWrite(target: string, content: string): Promise<void> {
    await mkdir(dirname(target), { recursive: true });
    const tmp = this.tmpFor(target);

    let handle: Awaited<ReturnType<typeof open>> | null = null;
    try {
      handle = await open(tmp, "w");
      await handle.writeFile(content, "utf8");
      await handle.sync();
    } finally {
      if (handle) await handle.close();
    }

    try {
      await rename(tmp, target);
    } catch (error) {
      // Убираем tmp, чтобы не копить мусор
      await unlink(tmp).catch(() => {});
      throw error;
    }
  }

  async load(runId: string): Promise<ScrapeState | null> {
    try {
      const raw = await readFile(this.runPath(runId), "utf8");
      return this.parseJson<ScrapeState>(raw, `state/run-${runId}.json`);
    } catch (error) {
      const code = (error as NodeJS.ErrnoException).code;
      if (code === "ENOENT") return null;
      throw error;
    }
  }

  async save(state: ScrapeState): Promise<void> {
    await mkdir(this.stateDir, { recursive: true });

    const json = JSON.stringify(state, null, 2);
    await this.atomicWrite(this.runPath(state.runId), json);

    const latest: LatestPointer = {
      runId: state.runId,
      updatedAt: new Date().toISOString(),
    };
    await this.atomicWrite(this.latestPath(), JSON.stringify(latest, null, 2));
  }

  async latest(): Promise<string | null> {
    try {
      const raw = await readFile(this.latestPath(), "utf8");
      const parsed = this.parseJson<Partial<LatestPointer>>(
        raw,
        "state/latest.json",
      );
      return typeof parsed.runId === "string" && parsed.runId.length > 0
        ? parsed.runId
        : null;
    } catch (error) {
      const code = (error as NodeJS.ErrnoException).code;
      if (code === "ENOENT") return null;
      throw error;
    }
  }

  /** Снимает BOM (U+FEFF), который может добавить PowerShell 5.1 / Notepad. */
  private parseJson<T>(raw: string, source: string): T {
    const cleaned = raw.charCodeAt(0) === 0xfeff ? raw.slice(1) : raw;
    try {
      return JSON.parse(cleaned) as T;
    } catch (error) {
      const msg = error instanceof Error ? error.message : String(error);
      throw new Error(`${source}: невалидный JSON (${msg})`);
    }
  }
}

/** Хелпер: сгенерировать runId из Date (ISO → безопасно для имён файлов). */
export function makeRunId(now: Date): string {
  return now.toISOString().replace(/[:.]/g, "-");
}
