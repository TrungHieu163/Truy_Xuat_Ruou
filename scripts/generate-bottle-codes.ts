import { randomBytes } from "node:crypto";
import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { solidityPackedKeccak256 } from "ethers";

export interface GeneratedBottleCode {
  index: number;
  estimatedBottleId: number;
  secret: string;
  codeHash: string;
}

export function hashBottleSecret(secret: string): string {
  return solidityPackedKeccak256(["string"], [secret]);
}

// Sinh mã bí mật >= 128 bit bằng CSPRNG của Node.js
export function generateBottleCodes(
  count: number,
  startBottleId = 1,
): GeneratedBottleCode[] {
  if (!Number.isInteger(count) || count < 1 || count > 1000) {
    throw new Error("Số lượng chai phải là số nguyên từ 1 đến 1000.");
  }
  if (!Number.isInteger(startBottleId) || startBottleId < 1) {
    throw new Error("ID chai bắt đầu phải là số nguyên >= 1.");
  }

  const results: GeneratedBottleCode[] = [];
  for (let i = 0; i < count; i++) {
    // 16 byte = 128 bit entropy, biểu diễn 32 ký tự hex dễ in trên tem cào
    const secret = randomBytes(16).toString("hex");
    results.push({
      index: i + 1,
      estimatedBottleId: startBottleId + i,
      secret,
      codeHash: hashBottleSecret(secret),
    });
  }
  return results;
}

function parseArgs(argv: string[]): {
  count: number;
  batchId: number;
  startId: number;
} {
  let count = 10;
  let batchId = 1;
  let startId = 1;

  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    const next = argv[i + 1];
    if ((arg === "--count" || arg === "-c") && next) {
      count = Number(next);
      i++;
    } else if ((arg === "--batch" || arg === "-b") && next) {
      batchId = Number(next);
      i++;
    } else if ((arg === "--start-id" || arg === "-s") && next) {
      startId = Number(next);
      i++;
    }
  }

  if (!Number.isInteger(batchId) || batchId < 1) {
    throw new Error("batchId phải là số nguyên >= 1.");
  }
  return { count, batchId, startId };
}

async function main(): Promise<void> {
  const { count, batchId, startId } = parseArgs(process.argv.slice(2));
  const codes = generateBottleCodes(count, startId);

  const privateDir = path.resolve(process.cwd(), "private");
  await mkdir(privateDir, { recursive: true });

  const csvPath = path.join(privateDir, `bottles-batch-${batchId}.csv`);
  const csvLines = [
    "index,estimatedBottleId,secret,codeHash",
    ...codes.map(
      (item) =>
        `${item.index},${item.estimatedBottleId},${item.secret},${item.codeHash}`,
    ),
  ];
  await writeFile(csvPath, `${csvLines.join("\n")}\n`, "utf8");

  const hashesPath = path.join(privateDir, `hashes-batch-${batchId}.json`);
  const hashes = codes.map((item) => item.codeHash);
  await writeFile(hashesPath, `${JSON.stringify(hashes, null, 2)}\n`, "utf8");

  console.log(`Đã sinh ${codes.length} mã chai (>= 128-bit CSPRNG).`);
  console.log(`- File CSV (chứa mã bí mật, KHÔNG commit): ${csvPath}`);
  console.log(`- File mảng hash để dán vào registerBottles: ${hashesPath}`);
  console.log("\nMảng codeHashes (an toàn để đưa lên chain):");
  console.log(JSON.stringify(hashes, null, 2));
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
