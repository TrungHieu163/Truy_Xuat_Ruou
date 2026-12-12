import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { keccak256, toUtf8Bytes } from "ethers";
import hre from "hardhat";
import { generateBottleCodes } from "./generate-bottle-codes.js";
import { hashRawFile } from "./hash-metadata.js";

interface DeploymentFile {
  address: string;
  chainId: number;
  abi: readonly unknown[];
}

interface SeedBottleRecord {
  bottleId: number;
  batchId: number;
  batchName: string;
  status: "Active" | "Sold" | "Recalled";
  secret: string;
  codeHash: string;
}

async function loadDeployment(): Promise<DeploymentFile> {
  const deploymentPath = path.resolve(
    process.cwd(),
    "frontend",
    "public",
    "deployment.json",
  );
  let raw: string;
  try {
    raw = await readFile(deploymentPath, "utf8");
  } catch {
    throw new Error(
      `Không tìm thấy ${deploymentPath}. Hãy chạy deploy trước (ví dụ: npm run deploy:localhost).`,
    );
  }
  const parsed = JSON.parse(raw) as Partial<DeploymentFile>;
  if (!parsed.address || !Array.isArray(parsed.abi)) {
    throw new Error("Tệp deployment.json không hợp lệ.");
  }
  return parsed as DeploymentFile;
}

async function main(): Promise<void> {
  const { ethers, networkName } = await hre.network.create();
  const signers = await ethers.getSigners();
  if (signers.length < 5) {
    throw new Error(
      "Cần ít nhất 5 tài khoản Hardhat (Admin, Producer, Certifier, Distributor, Retailer) để seed dữ liệu demo.",
    );
  }

  const [admin, producer, certifier, distributor, retailer] = signers;
  const deployment = await loadDeployment();
  const network = await ethers.provider.getNetwork();
  if (Number(network.chainId) !== deployment.chainId) {
    throw new Error(
      `Sai chainId: mạng hiện tại là ${network.chainId}, nhưng deployment.json là ${deployment.chainId}.`,
    );
  }

  const contract = await ethers.getContractAt(
    "WineTraceability",
    deployment.address,
    admin,
  );

  // Bảo đảm idempotent nếu seed-demo được chạy lặp lại trên cùng một deployment
  const existingBatches = await contract.batchCount();
  if (existingBatches > 0n) {
    console.log(
      `Contract tại ${deployment.address} trên "${networkName}" đã có ${existingBatches} lô rượu. Bỏ qua seed để tránh trùng lặp.`,
    );
    return;
  }

  console.log(
    `Bắt đầu seed dữ liệu demo lên "${networkName}" tại ${deployment.address}...`,
  );

  const metadataDir = path.resolve(
    process.cwd(),
    "frontend",
    "public",
    "metadata",
  );
  const hashGrandCru = await hashRawFile(
    path.join(metadataDir, "grand-cru-2018.json"),
  );
  const hashValmont = await hashRawFile(
    path.join(metadataDir, "valmont-heritage-2020.json"),
  );
  const hashSolenne = await hashRawFile(
    path.join(metadataDir, "solenne-reserve-2019.json"),
  );

  const bottleRecords: SeedBottleRecord[] = [];
  let nextBottleId = Number(await contract.bottleCount()) + 1;

  // ------------------------------------------------------------------
  // Lô #1: Đã đóng chai (12 chai), có chứng nhận, qua Distributor -> Retailer, 3 chai đã bán
  // ------------------------------------------------------------------
  await (
    await contract.connect(producer).registerBatch({
      name: "Chateau Aurelia Grand Reserve",
      grapeVariety: "Cabernet Sauvignon, Merlot",
      appellation: "Pauillac AOC",
      vintage: 2018,
      abvDeciPercent: 135,
      volumeMl: 750,
      totalBottles: 12,
      metadataURI: "/metadata/grand-cru-2018.json",
      metadataHash: hashGrandCru,
    })
  ).wait();
  const batch1Id = 1n;

  await (await contract.connect(producer).advanceStage(batch1Id)).wait(); // Fermenting
  await (await contract.connect(producer).advanceStage(batch1Id)).wait(); // Aging
  await (await contract.connect(producer).advanceStage(batch1Id)).wait(); // Bottled

  const batch1Codes = generateBottleCodes(12, nextBottleId);
  await (
    await contract.connect(producer).registerBottles(
      batch1Id,
      batch1Codes.map((c) => c.codeHash),
    )
  ).wait();
  nextBottleId += 12;

  await (
    await contract
      .connect(certifier)
      .issueCertification(
        batch1Id,
        "Appellation Verified",
        keccak256(toUtf8Bytes("demo-cert-pauillac-aoc-2018")),
        0n,
      )
  ).wait();

  await (
    await contract
      .connect(producer)
      .shipBatch(
        batch1Id,
        distributor.address,
        "Hầm rượu Pauillac",
        "Xuất kho lô #1 bằng container lạnh",
      )
  ).wait();
  await (
    await contract
      .connect(distributor)
      .receiveBatch(batch1Id, "Kho trung chuyển Cát Lái")
  ).wait();
  await (
    await contract
      .connect(distributor)
      .recordCondition(
        batch1Id,
        125,
        68,
        "Kho lạnh Cát Lái #2",
        "Nhiệt độ ổn định tiêu chuẩn",
      )
  ).wait();

  await (
    await contract
      .connect(distributor)
      .shipBatch(
        batch1Id,
        retailer.address,
        "Kho trung chuyển Cát Lái",
        "Giao chặng cuối tới cửa hàng bán lẻ",
      )
  ).wait();
  await (
    await contract
      .connect(retailer)
      .receiveBatch(batch1Id, "Cửa hàng Rượu vang Quận 1")
  ).wait();
  await (
    await contract
      .connect(retailer)
      .recordCondition(
        batch1Id,
        140,
        65,
        "Hầm trưng bày Quận 1",
        "Sẵn sàng bán lẻ",
      )
  ).wait();

  // Đánh dấu 3 chai đầu tiên đã bán
  for (const soldId of [1n, 2n, 3n]) {
    await (await contract.connect(retailer).markBottleSold(soldId)).wait();
  }

  for (const item of batch1Codes) {
    bottleRecords.push({
      bottleId: item.estimatedBottleId,
      batchId: 1,
      batchName: "Chateau Aurelia Grand Reserve",
      status: item.estimatedBottleId <= 3 ? "Sold" : "Active",
      secret: item.secret,
      codeHash: item.codeHash,
    });
  }
  console.log(
    "  [Lô #1] Chateau Aurelia Grand Reserve — Bottled (12 chai, 3 chai đã bán) tại Retailer.",
  );

  // ------------------------------------------------------------------
  // Lô #2: Đang ủ (Aging), chưa đóng chai, có chứng nhận
  // ------------------------------------------------------------------
  await (
    await contract.connect(producer).registerBatch({
      name: "Maison Valmont Cuvee Heritage",
      grapeVariety: "Pinot Noir",
      appellation: "Cote de Nuits AOC",
      vintage: 2020,
      abvDeciPercent: 130,
      volumeMl: 750,
      totalBottles: 24,
      metadataURI: "/metadata/valmont-heritage-2020.json",
      metadataHash: hashValmont,
    })
  ).wait();
  const batch2Id = 2n;

  await (await contract.connect(producer).advanceStage(batch2Id)).wait(); // Fermenting
  await (await contract.connect(producer).advanceStage(batch2Id)).wait(); // Aging
  await (
    await contract
      .connect(certifier)
      .issueCertification(
        batch2Id,
        "Organic Vineyard",
        keccak256(toUtf8Bytes("demo-cert-organic-2020")),
        0n,
      )
  ).wait();
  await (
    await contract
      .connect(producer)
      .recordCondition(
        batch2Id,
        135,
        74,
        "Hầm gỗ sồi Cote de Nuits",
        "Đang ủ thùng gỗ sồi tháng thứ 14",
      )
  ).wait();
  console.log(
    "  [Lô #2] Maison Valmont Cuvee Heritage — Aging (chưa đóng chai).",
  );

  // ------------------------------------------------------------------
  // Lô #3: Đã đóng chai (10 chai), ghi nhiệt độ vượt ngưỡng và bị thu hồi (Recalled)
  // ------------------------------------------------------------------
  await (
    await contract.connect(producer).registerBatch({
      name: "Villa Solenne Reserve",
      grapeVariety: "Sangiovese",
      appellation: "Chianti Classico DOCG",
      vintage: 2019,
      abvDeciPercent: 140,
      volumeMl: 750,
      totalBottles: 10,
      metadataURI: "/metadata/solenne-reserve-2019.json",
      metadataHash: hashSolenne,
    })
  ).wait();
  const batch3Id = 3n;

  await (await contract.connect(producer).advanceStage(batch3Id)).wait(); // Fermenting
  await (await contract.connect(producer).advanceStage(batch3Id)).wait(); // Aging
  await (await contract.connect(producer).advanceStage(batch3Id)).wait(); // Bottled

  const batch3Codes = generateBottleCodes(10, nextBottleId);
  await (
    await contract.connect(producer).registerBottles(
      batch3Id,
      batch3Codes.map((c) => c.codeHash),
    )
  ).wait();
  nextBottleId += 10;

  await (
    await contract
      .connect(certifier)
      .issueCertification(
        batch3Id,
        "DOCG Quality Seal",
        keccak256(toUtf8Bytes("demo-cert-docg-2019")),
        0n,
      )
  ).wait();
  await (
    await contract
      .connect(producer)
      .shipBatch(
        batch3Id,
        distributor.address,
        "Kho Tuscany",
        "Chuyển cảng xuất khẩu",
      )
  ).wait();
  await (
    await contract.connect(distributor).receiveBatch(batch3Id, "Kho tạm nhập")
  ).wait();
  await (
    await contract
      .connect(distributor)
      .recordCondition(
        batch3Id,
        295,
        82,
        "Bãi container ngoài trời",
        "Sự cố mất điện máy lạnh container",
      )
  ).wait();
  await (
    await contract
      .connect(admin)
      .recallBatch(
        batch3Id,
        "Quá nhiệt bảo quản (29.5 C) và nghi vấn hỏng niêm phong lô",
      )
  ).wait();

  for (const item of batch3Codes) {
    bottleRecords.push({
      bottleId: item.estimatedBottleId,
      batchId: 3,
      batchName: "Villa Solenne Reserve",
      status: "Recalled",
      secret: item.secret,
      codeHash: item.codeHash,
    });
  }
  console.log(
    "  [Lô #3] Villa Solenne Reserve — Recalled (10 chai, có cảnh báo nhiệt độ & thu hồi).",
  );

  // Chỉ ghi bảng ID chai -> mã bí mật vào thư mục private/ (được gitignore), KHÔNG in mã rõ ra console
  const privateDir = path.resolve(process.cwd(), "private");
  await mkdir(privateDir, { recursive: true });

  const csvPath = path.join(privateDir, "demo-bottles.csv");
  const csvLines = [
    "bottleId,batchId,batchName,status,secret,codeHash",
    ...bottleRecords.map(
      (r) =>
        `${r.bottleId},${r.batchId},"${r.batchName}",${r.status},${r.secret},${r.codeHash}`,
    ),
  ];
  await writeFile(csvPath, `${csvLines.join("\n")}\n`, "utf8");

  const tablePath = path.join(privateDir, "demo-bottles.md");
  const mdLines = [
    "# Bảng ID chai & mã bí mật dùng để demo (KHÔNG commit)",
    "",
    "| Bottle ID | Batch ID | Tên lô | Trạng thái | Mã bí mật (secret) |",
    "|-----------|----------|--------|------------|--------------------|",
    ...bottleRecords.map(
      (r) =>
        `| ${r.bottleId} | ${r.batchId} | ${r.batchName} | ${r.status} | \`${r.secret}\` |`,
    ),
    "",
  ];
  await writeFile(tablePath, mdLines.join("\n"), "utf8");

  console.log(
    `\nSeed hoàn tất: 3 lô, ${bottleRecords.length} chai (ID #1..#${nextBottleId - 1}).`,
  );
  console.log(`Bảng mã bí mật demo đã lưu tại: ${csvPath} và ${tablePath}`);
}

main().catch((error: unknown) => {
  console.error(error);
  process.exitCode = 1;
});
