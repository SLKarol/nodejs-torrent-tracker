import { runFullCycle } from "./application/use-cases/run-full-cycle.js";
import { configCheck } from "./application/use-cases/config-check.js";
import { scrape } from "./application/use-cases/scrape.js";
import { printTree } from "./cli/print-tree.js";
import { printPorts } from "./cli/print-ports.js";
import {
  loadPreferencesConfig,
  loadTrackersConfig,
} from "./infrastructure/config/load-config.js";

async function main(): Promise<void> {
  const command = process.argv[2];

  if (command === "tree") {
    printTree("src");
    process.exitCode = 0;
    return;
  }

  if (command === "ports") {
    printPorts();
    return;
  }

  if (command === "config:check") {
    process.exitCode = await configCheck(process.argv.slice(3), {
      loadTrackers: loadTrackersConfig,
      loadPreferences: loadPreferencesConfig,
    });
    return;
  }

  if (command === "scrape") {
    process.exitCode = await scrape(process.argv.slice(3));
    return;
  }

  process.exitCode = await runFullCycle(process.argv.slice(2));
}

void main();
