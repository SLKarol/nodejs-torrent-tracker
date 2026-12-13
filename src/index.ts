import { runFullCycle } from "./application/run-full-cycle.js";
import { printTree } from "./cli/print-tree.js";
import { printPorts } from "./cli/print-ports.js";

// Тонкая CLI-точка входа без бизнес-логики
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

  await runFullCycle(process.argv.slice(2));
  process.exitCode = 0;
}

void main();
