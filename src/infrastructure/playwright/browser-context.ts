import { mkdir } from "node:fs/promises";
import { chromium, type BrowserContext } from "playwright";

export type BrowserChannel = "chrome" | "chromium";

export async function openPersistentContext(
  profileDir: string,
  headless = true,
  channel: BrowserChannel = "chrome",
): Promise<BrowserContext> {
  await mkdir(profileDir, { recursive: true });

  const args = ["--disable-blink-features=AutomationControlled"];
  if (headless) {
    args.push("--headless=new");
  }

  const context = await chromium.launchPersistentContext(profileDir, {
    headless,
    channel,
    args,
  });

  await context.addInitScript(() => {
    Object.defineProperty(navigator, "webdriver", {
      get: () => undefined,
    });
  });

  return context;
}
