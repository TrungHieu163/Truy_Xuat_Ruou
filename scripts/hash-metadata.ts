import { readdir, readFile } from "node:fs/promises";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { keccak256 } from "ethers";

export async function hashRawFile(filePath: string): Promise<string> {
  // Đọc byte thô của file để hash khớp 100% với frontend khi fetch nguyên bản
  const rawBytes = await readFile(filePath);
  return keccak256(rawBytes);
}

async function main(): Promise<void> {
  const targetArg = process.argv[2];
  if (targetArg) {
    const resolved = path.resolve(process.cwd(), targetArg);
    const hash = await hashRawFile(resolved);
    console.log(`${targetArg} -> ${hash}`);
    return;
  }

  const metadataDir = path.resolve(
    process.cwd(),
    "frontend",
    "public",
    "metadata",
  );
  const entries = await readdir(metadataDir, { withFileTypes: true });
  const jsonFiles = entries
    .filter((entry) => entry.isFile() && entry.name.endsWith(".json"))
    .map((entry) => entry.name)
    .sort();

  if (jsonFiles.length === 0) {
    console.log(
      "Không tìm thấy file JSON nào trong frontend/public/metadata/.",
    );
    return;
  }

  for (const filename of jsonFiles) {
    const fullPath = path.join(metadataDir, filename);
    const hash = await hashRawFile(fullPath);
    console.log(`/metadata/${filename} -> ${hash}`);
  }
}

if (
  process.argv[1] &&
  import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href
) {
  main().catch((error: unknown) => {
    console.error(error);
    process.exitCode = 1;
  });
}
