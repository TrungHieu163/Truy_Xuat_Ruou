import { spawn } from "node:child_process";
import { existsSync } from "node:fs";
import path from "node:path";

const ROOT_DIR = process.cwd();
const FRONTEND_DIR = path.join(ROOT_DIR, "frontend");
const RPC_URL = "http://127.0.0.1:8545";
const EXPECTED_CHAIN_HEX = "0x7a69"; // 31337
const IS_WINDOWS = process.platform === "win32";
const NPM_BIN = IS_WINDOWS ? "npm.cmd" : "npm";
const NPX_BIN = IS_WINDOWS ? "npx.cmd" : "npx";

const children = [];
let shuttingDown = false;

function killChildTree(child) {
  if (!child || child.exitCode !== null || child.killed) return;
  if (IS_WINDOWS && child.pid) {
    spawn("taskkill", ["/pid", String(child.pid), "/T", "/F"], {
      stdio: "ignore",
    });
  } else {
    child.kill("SIGTERM");
  }
}

function shutdown(exitCode = 0) {
  if (shuttingDown) return;
  shuttingDown = true;
  console.log("\nĐang dừng Hardhat node và Frontend...");
  for (const child of children) {
    killChildTree(child);
  }
  setTimeout(() => process.exit(exitCode), 300);
}

process.on("SIGINT", () => shutdown(0));
process.on("SIGTERM", () => shutdown(0));

async function isRpcReady() {
  try {
    const res = await fetch(RPC_URL, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        jsonrpc: "2.0",
        method: "eth_chainId",
        params: [],
        id: 1,
      }),
    });
    if (!res.ok) return false;
    const data = await res.json();
    return data?.result === EXPECTED_CHAIN_HEX;
  } catch {
    return false;
  }
}

function runStep(command, args, cwd = ROOT_DIR) {
  return new Promise((resolve, reject) => {
    const proc = spawn(command, args, {
      cwd,
      stdio: "inherit",
      shell: IS_WINDOWS,
    });
    proc.on("error", reject);
    proc.on("close", (code) => {
      if (code === 0) resolve();
      else
        reject(
          new Error(
            `Lệnh "${command} ${args.join(" ")}" thất bại (mã ${code}).`,
          ),
        );
    });
  });
}

async function waitForRpc(timeoutMs = 30000) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    if (await isRpcReady()) return true;
    await new Promise((r) => setTimeout(r, 400));
  }
  return false;
}

async function main() {
  if (!existsSync(path.join(ROOT_DIR, "node_modules"))) {
    console.error("Chưa cài thư viện ở thư mục gốc. Hãy chạy: npm ci");
    process.exit(1);
  }
  if (!existsSync(path.join(FRONTEND_DIR, "node_modules"))) {
    console.error(
      "Chưa cài thư viện ở frontend/. Hãy chạy: npm --prefix frontend ci",
    );
    process.exit(1);
  }

  if (await isRpcReady()) {
    console.error(
      `Cổng 8545 đang có node chạy sẵn (${RPC_URL}). Hãy tắt node cũ rồi chạy lại "npm run dev".`,
    );
    process.exit(1);
  }

  console.log("[1/4] Đang khởi động Hardhat local node (chainId 31337)...");
  // Dùng "ignore" cho stdout để tránh đầy bộ đệm pipe trên Windows gây treo node khi nhận nhiều RPC
  const nodeProc = spawn(NPX_BIN, ["hardhat", "node", "--port", "8545"], {
    cwd: ROOT_DIR,
    stdio: ["ignore", "ignore", "pipe"],
    shell: IS_WINDOWS,
  });
  children.push(nodeProc);

  nodeProc.stderr?.on("data", (chunk) => {
    process.stderr.write(`[hardhat-node] ${chunk}`);
  });

  nodeProc.on("close", (code) => {
    if (!shuttingDown) {
      console.error(`\nHardhat node đã dừng đột ngột (mã ${code}).`);
      shutdown(code ?? 1);
    }
  });

  const ready = await waitForRpc();
  if (!ready) {
    console.error("Hardhat node không khởi động kịp trong 30 giây.");
    shutdown(1);
    return;
  }
  console.log(`      Hardhat node sẵn sàng tại ${RPC_URL}`);

  console.log("\n[2/4] Đang triển khai contract & cấp 4 vai trò demo...");
  await runStep(NPM_BIN, ["run", "deploy:localhost"]);

  console.log("\n[3/4] Đang nạp dữ liệu demo (3 lô, 22 chai)...");
  await runStep(NPM_BIN, ["run", "seed:localhost"]);

  console.log("\n[4/4] Đang khởi động Frontend (Vite)...");
  console.log("      Bảng mã bí mật demo: private/demo-bottles.md");
  console.log("      Nhấn Ctrl+C để dừng cả Hardhat node và Frontend.\n");

  const feProc = spawn(NPM_BIN, ["--prefix", "frontend", "run", "dev"], {
    cwd: ROOT_DIR,
    stdio: "inherit",
    shell: IS_WINDOWS,
  });
  children.push(feProc);

  feProc.on("close", (code) => {
    if (!shuttingDown) {
      shutdown(code ?? 0);
    }
  });
}

main().catch((err) => {
  console.error("\nLỗi khởi động:", err instanceof Error ? err.message : err);
  shutdown(1);
});
