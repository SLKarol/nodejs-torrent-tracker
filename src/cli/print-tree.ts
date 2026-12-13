import { readdirSync } from "node:fs";
import { join, resolve } from "node:path";

// Рекурсивно печатает дерево директории без внешних зависимостей
function formatDirectory(dirPath: string, prefix = ""): string[] {
  const entries = readdirSync(dirPath, { withFileTypes: true }).sort((a, b) => {
    if (a.isDirectory() !== b.isDirectory()) {
      return a.isDirectory() ? -1 : 1;
    }
    return a.name.localeCompare(b.name);
  });

  const lines: string[] = [];

  entries.forEach((entry, index) => {
    const isLast = index === entries.length - 1;
    const connector = isLast ? "└── " : "├── ";
    const suffix = entry.isDirectory() ? "/" : "";
    lines.push(`${prefix}${connector}${entry.name}${suffix}`);

    if (entry.isDirectory()) {
      const nextPrefix = `${prefix}${isLast ? "    " : "│   "}`;
      lines.push(...formatDirectory(join(dirPath, entry.name), nextPrefix));
    }
  });

  return lines;
}

export function printTree(targetDir = "src"): void {
  const absoluteTarget = resolve(process.cwd(), targetDir);
  console.log(`${targetDir}/`);
  for (const line of formatDirectory(absoluteTarget)) {
    console.log(line);
  }
}
