import { keccak256, type Contract, type EventLog, type JsonRpcProvider, type Log } from "ethers";
import { formatShortAddress } from "./chain";
import {
  formatShortHash,
  formatTemperature,
  getStageLabel,
  TEMP_MAX_C,
  TEMP_MIN_C,
} from "./format";

export interface OffchainMetadata {
  schemaVersion?: number;
  name?: string;
  vintage?: number;
  grapeVarieties?: string[];
  appellation?: string;
  country?: string;
  abvPercent?: number;
  volumeMl?: number;
  tastingNotes?: string;
  images?: string[];
  labReport?: { file?: string; keccak256?: string };
  producer?: { name?: string; website?: string };
}

export interface MetadataVerificationResult {
  status: "matched" | "mismatch" | "unavailable";
  metadata: OffchainMetadata | null;
  computedHash?: string;
}

export interface TimelineEntry {
  key: string;
  blockNumber: number;
  logIndex: number;
  title: string;
  detail: string;
  actor?: string;
  actorRole?: string;
  timestamp: number;
  isWarning?: boolean;
}

export interface ConditionEntry {
  key: string;
  temperatureDeciC: number;
  humidityPercent: number;
  location: string;
  note: string;
  by: string;
  at: number;
  outOfRange: boolean;
}

export interface CertificationAlertItem {
  index: number;
  name: string;
  revoked: boolean;
  isValid: boolean;
  expiresAt: number;
}

export function getUtf8ByteLength(value: string): number {
  return new TextEncoder().encode(value).length;
}

function isEventLog(log: Log | EventLog): log is EventLog {
  return "args" in log && "fragment" in log;
}

export async function verifyOffchainMetadata(
  metadataURI: string,
  expectedHash: string,
): Promise<MetadataVerificationResult> {
  try {
    const res = await fetch(metadataURI, { cache: "no-store" });
    if (!res.ok) {
      return { status: "unavailable", metadata: null };
    }

    // Tính keccak256 trên byte thô để không sai lệch do serialize lại JSON
    const buffer = await res.arrayBuffer();
    const computedHash = keccak256(new Uint8Array(buffer));
    const isMatched = computedHash.toLowerCase() === expectedHash.toLowerCase();

    let parsed: OffchainMetadata | null = null;
    try {
      const text = new TextDecoder().decode(buffer);
      parsed = JSON.parse(text) as OffchainMetadata;
    } catch {
      parsed = null;
    }

    return {
      status: isMatched ? "matched" : "mismatch",
      metadata: parsed,
      computedHash,
    };
  } catch {
    return { status: "unavailable", metadata: null };
  }
}

async function resolveActorRoles(
  readContract: Contract,
  addresses: string[],
): Promise<Map<string, string>> {
  const result = new Map<string, string>();
  if (addresses.length === 0) return result;

  try {
    const [adminRole, producerRole, certifierRole, distributorRole, retailerRole] =
      await Promise.all([
        readContract.DEFAULT_ADMIN_ROLE() as Promise<string>,
        readContract.PRODUCER_ROLE() as Promise<string>,
        readContract.CERTIFIER_ROLE() as Promise<string>,
        readContract.DISTRIBUTOR_ROLE() as Promise<string>,
        readContract.RETAILER_ROLE() as Promise<string>,
      ]);

    await Promise.all(
      addresses.map(async (addr) => {
        const [isAdmin, isProducer, isCertifier, isDistributor, isRetailer] = await Promise.all([
          readContract.hasRole(adminRole, addr) as Promise<boolean>,
          readContract.hasRole(producerRole, addr) as Promise<boolean>,
          readContract.hasRole(certifierRole, addr) as Promise<boolean>,
          readContract.hasRole(distributorRole, addr) as Promise<boolean>,
          readContract.hasRole(retailerRole, addr) as Promise<boolean>,
        ]);

        const labels: string[] = [];
        if (isProducer) labels.push("Nhà sản xuất");
        if (isCertifier) labels.push("Cơ quan kiểm định");
        if (isDistributor) labels.push("Nhà phân phối");
        if (isRetailer) labels.push("Nhà bán lẻ");
        if (isAdmin) labels.push("Quản trị");
        if (labels.length > 0) {
          result.set(addr.toLowerCase(), labels.join(" / "));
        }
      }),
    );
  } catch {
    // Bỏ qua nếu không truy vấn được role; fallback sẽ dùng ngữ cảnh sự kiện
  }

  return result;
}

const BATCH_EVENT_NAMES = [
  "BatchRegistered",
  "StageAdvanced",
  "BottlesRegistered",
  "CertificationIssued",
  "CertificationRevoked",
  "ShipmentStarted",
  "ShipmentCancelled",
  "ShipmentReceived",
  "ConditionRecorded",
  "BottleSold",
  "BatchRecalled",
] as const;

export async function fetchBatchHistory(
  readContract: Contract,
  readProvider: JsonRpcProvider,
  deploymentBlock: number,
  batchId: bigint,
  filterBottleId?: number,
): Promise<{
  timeline: TimelineEntry[];
  conditions: ConditionEntry[];
  recallReason: string | null;
}> {
  const allArrays = await Promise.all(
    BATCH_EVENT_NAMES.map(async (eventName) => {
      try {
        const filterFactory = readContract.filters[eventName];
        if (!filterFactory) return [];
        return await readContract.queryFilter(filterFactory(batchId), deploymentBlock, "latest");
      } catch {
        return [];
      }
    }),
  );

  const merged = allArrays
    .flat()
    .filter(isEventLog)
    .sort((a, b) =>
      a.blockNumber !== b.blockNumber ? a.blockNumber - b.blockNumber : a.index - b.index,
    );

  const blockTimestamps = new Map<number, number>();
  const uniqueBlocks = Array.from(new Set(merged.map((l) => l.blockNumber)));
  await Promise.all(
    uniqueBlocks.map(async (bn) => {
      const blk = await readProvider.getBlock(bn);
      if (blk) blockTimestamps.set(bn, Number(blk.timestamp));
    }),
  );

  const entries: TimelineEntry[] = [];
  const conditions: ConditionEntry[] = [];
  const fallbackRoles = new Map<string, string>();
  let recallReason: string | null = null;

  for (const log of merged) {
    const name = log.fragment.name;
    const key = `${log.transactionHash}-${log.index}`;
    const blockTs = blockTimestamps.get(log.blockNumber) ?? 0;
    const args = log.args;

    if (name === "BatchRegistered") {
      const actor = String(args.producer);
      fallbackRoles.set(actor.toLowerCase(), "Nhà sản xuất");
      entries.push({
        key,
        blockNumber: log.blockNumber,
        logIndex: log.index,
        title: "Khởi tạo lô rượu",
        detail: `Lô "${String(args.name)}" (niên vụ ${String(args.vintage)}) được đăng ký ở giai đoạn Thu hoạch.`,
        actor,
        timestamp: blockTs,
      });
    } else if (name === "StageAdvanced") {
      const actor = String(args.by);
      fallbackRoles.set(actor.toLowerCase(), "Nhà sản xuất");
      entries.push({
        key,
        blockNumber: log.blockNumber,
        logIndex: log.index,
        title: `Chuyển giai đoạn → ${getStageLabel(args.newStage as bigint)}`,
        detail: "Nhà sản xuất cập nhật tiến độ sản xuất on-chain.",
        actor,
        timestamp: Number(args.getValue("at") as bigint) || blockTs,
      });
    } else if (name === "BottlesRegistered") {
      const actor = String(args.by);
      fallbackRoles.set(actor.toLowerCase(), "Nhà sản xuất");
      const first = Number(args.firstBottleId as bigint);
      const count = Number(args.count as bigint);
      entries.push({
        key,
        blockNumber: log.blockNumber,
        logIndex: log.index,
        title: `Đăng ký ${count} chai rượu`,
        detail: `Dải ID chai từ #${first} đến #${first + count - 1}.`,
        actor,
        timestamp: blockTs,
      });
    } else if (name === "CertificationIssued") {
      const actor = String(args.certifier);
      fallbackRoles.set(actor.toLowerCase(), "Cơ quan kiểm định");
      entries.push({
        key,
        blockNumber: log.blockNumber,
        logIndex: log.index,
        title: `Cấp chứng nhận: ${String(args.name)}`,
        detail: `Hash tài liệu: ${formatShortHash(String(args.docHash))}.`,
        actor,
        timestamp: blockTs,
      });
    } else if (name === "CertificationRevoked") {
      const actor = String(args.by);
      entries.push({
        key,
        blockNumber: log.blockNumber,
        logIndex: log.index,
        title: `Thu hồi chứng nhận #${Number(args.getValue("index") as bigint) + 1}`,
        detail: `Lý do: ${String(args.reason)}.`,
        actor,
        timestamp: blockTs,
        isWarning: true,
      });
    } else if (name === "ShipmentStarted") {
      const actor = String(args.from);
      entries.push({
        key,
        blockNumber: log.blockNumber,
        logIndex: log.index,
        title: "Bắt đầu vận chuyển",
        detail: `Gửi tới ${formatShortAddress(String(args.to))} tại ${String(args.location)}${args.note ? ` (${String(args.note)})` : ""}.`,
        actor,
        timestamp: Number(args.getValue("at") as bigint) || blockTs,
      });
    } else if (name === "ShipmentCancelled") {
      const actor = String(args.by);
      entries.push({
        key,
        blockNumber: log.blockNumber,
        logIndex: log.index,
        title: "Hủy vận chuyển",
        detail: "Bên giữ hàng đã hủy lượt chuyển giao đang chờ.",
        actor,
        timestamp: Number(args.getValue("at") as bigint) || blockTs,
        isWarning: true,
      });
    } else if (name === "ShipmentReceived") {
      const actor = String(args.to);
      entries.push({
        key,
        blockNumber: log.blockNumber,
        logIndex: log.index,
        title: "Xác nhận nhận hàng",
        detail: `Nhận từ ${formatShortAddress(String(args.from))} tại ${String(args.location)}.`,
        actor,
        timestamp: Number(args.getValue("at") as bigint) || blockTs,
      });
    } else if (name === "ConditionRecorded") {
      const tempDeci = Number(args.temperatureDeciC as bigint);
      const tempC = tempDeci / 10;
      const humidity = Number(args.humidityPercent as bigint);
      const outOfRange = tempC < TEMP_MIN_C || tempC > TEMP_MAX_C;
      const location = String(args.location);
      const note = String(args.note);
      const at = Number(args.getValue("at") as bigint) || blockTs;
      const actor = String(args.by);

      conditions.push({
        key,
        temperatureDeciC: tempDeci,
        humidityPercent: humidity,
        location,
        note,
        by: actor,
        at,
        outOfRange,
      });
      entries.push({
        key,
        blockNumber: log.blockNumber,
        logIndex: log.index,
        title: `Ghi nhận điều kiện bảo quản (${formatTemperature(tempDeci)}, ${humidity}%)`,
        detail: `Vị trí: ${location}${note ? ` — ${note}` : ""}`,
        actor,
        timestamp: at,
        isWarning: outOfRange,
      });
    } else if (name === "BottleSold") {
      const soldBottleId = Number(args.bottleId as bigint);
      const actor = String(args.retailer);
      fallbackRoles.set(actor.toLowerCase(), "Nhà bán lẻ");
      if (filterBottleId === undefined || soldBottleId === filterBottleId) {
        entries.push({
          key,
          blockNumber: log.blockNumber,
          logIndex: log.index,
          title: `Chai #${soldBottleId} đã được bán`,
          detail: "Đại lý chính thức xác nhận bán tới tay người tiêu dùng.",
          actor,
          timestamp: Number(args.getValue("at") as bigint) || blockTs,
        });
      }
    } else if (name === "BatchRecalled") {
      recallReason = String(args.reason);
      const actor = String(args.by);
      entries.push({
        key,
        blockNumber: log.blockNumber,
        logIndex: log.index,
        title: "THU HỒI LÔ RƯỢU (RECALL)",
        detail: `Lý do: ${recallReason}`,
        actor,
        timestamp: Number(args.getValue("at") as bigint) || blockTs,
        isWarning: true,
      });
    }
  }

  const uniqueActors = Array.from(
    new Set(entries.map((e) => e.actor).filter((a): a is string => Boolean(a))),
  );
  const roleMap = await resolveActorRoles(readContract, uniqueActors);

  const enrichedTimeline = entries.map((entry) => ({
    ...entry,
    actorRole: entry.actor
      ? (roleMap.get(entry.actor.toLowerCase()) ?? fallbackRoles.get(entry.actor.toLowerCase()))
      : undefined,
  }));

  return {
    timeline: enrichedTimeline,
    conditions,
    recallReason,
  };
}
