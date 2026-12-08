import { useCallback, useEffect, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { keccak256, type EventLog, type Log } from "ethers";
import { StageStepper } from "../components/StageStepper";
import { useContract } from "../hooks/useContract";
import { formatShortAddress } from "../lib/chain";
import { decodeContractError } from "../lib/errors";
import {
  formatAbv,
  formatDateTime,
  formatShortHash,
  formatTemperature,
  getStageLabel,
  TEMP_MAX_C,
  TEMP_MIN_C,
} from "../lib/format";

interface BatchData {
  id: bigint;
  producer: string;
  custodian: string;
  pendingCustodian: string;
  stage: number;
  recalled: boolean;
  vintage: number;
  abvDeciPercent: number;
  volumeMl: number;
  totalBottles: number;
  registeredBottles: number;
  createdAt: bigint;
  name: string;
  grapeVariety: string;
  appellation: string;
  metadataURI: string;
  metadataHash: string;
}

interface CertData {
  index: number;
  certifier: string;
  name: string;
  docHash: string;
  issuedAt: bigint;
  expiresAt: bigint;
  revoked: boolean;
  isValid: boolean;
}

interface OffchainMetadata {
  tastingNotes?: string;
  country?: string;
  producer?: { name?: string; website?: string };
}

interface TimelineEntry {
  key: string;
  blockNumber: number;
  logIndex: number;
  title: string;
  detail: string;
  actor?: string;
  timestamp?: bigint;
  isWarning?: boolean;
}

interface ConditionEntry {
  key: string;
  temperatureDeciC: number;
  humidityPercent: number;
  location: string;
  note: string;
  by: string;
  at: bigint;
  outOfRange: boolean;
}

const ZERO_ADDRESS = "0x0000000000000000000000000000000000000000";

function isEventLog(log: Log | EventLog): log is EventLog {
  return "args" in log && "fragment" in log;
}

function CopyableAddress({ address }: { address: string }) {
  const [copied, setCopied] = useState(false);

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(address);
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    } catch {
      // Bỏ qua nếu trình duyệt chặn clipboard
    }
  };

  return (
    <span className="inline-flex items-center gap-1.5">
      <span className="font-mono text-stone-900" title={address}>
        {formatShortAddress(address)}
      </span>
      <button
        type="button"
        onClick={() => void handleCopy()}
        className="cursor-pointer rounded border border-stone-300 px-1.5 py-0.5 text-[11px] font-medium text-stone-600 hover:bg-stone-100"
      >
        {copied ? "Đã chép" : "Chép"}
      </button>
    </span>
  );
}

export function BatchDetail() {
  const { batchId } = useParams<{ batchId: string }>();
  const {
    deployment,
    readContract,
    readProvider,
    isLoading: isContractLoading,
    error: contractError,
    reload: reloadContract,
  } = useContract();

  const [batch, setBatch] = useState<BatchData | null>(null);
  const [certs, setCerts] = useState<CertData[]>([]);
  const [metadata, setMetadata] = useState<OffchainMetadata | null>(null);
  const [metadataMatch, setMetadataMatch] = useState<"matched" | "mismatch" | "unavailable">(
    "unavailable",
  );
  const [recallReason, setRecallReason] = useState<string | null>(null);
  const [timeline, setTimeline] = useState<TimelineEntry[]>([]);
  const [conditions, setConditions] = useState<ConditionEntry[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [reloadToken, setReloadToken] = useState(0);

  const loadBatchDetail = useCallback(() => setReloadToken((v) => v + 1), []);

  useEffect(() => {
    let active = true;

    async function fetchDetail() {
      if (!readContract || !deployment) return;

      const rawId = batchId?.trim() ?? "";
      if (!/^\d+$/.test(rawId) || BigInt(rawId) <= 0n) {
        if (active) {
          setError("ID lô không hợp lệ. Vui lòng nhập số nguyên dương.");
          setBatch(null);
          setIsLoading(false);
        }
        return;
      }

      const numericId = BigInt(rawId);
      if (active) {
        setIsLoading(true);
        setError(null);
      }

      try {
      const b = await readContract.getBatch(numericId);
      const parsedBatch: BatchData = {
        id: BigInt(b.id),
        producer: String(b.producer),
        custodian: String(b.custodian),
        pendingCustodian: String(b.pendingCustodian),
        stage: Number(b.stage),
        recalled: Boolean(b.recalled),
        vintage: Number(b.vintage),
        abvDeciPercent: Number(b.abvDeciPercent),
        volumeMl: Number(b.volumeMl),
        totalBottles: Number(b.totalBottles),
        registeredBottles: Number(b.registeredBottles),
        createdAt: BigInt(b.createdAt),
        name: String(b.name),
        grapeVariety: String(b.grapeVariety),
        appellation: String(b.appellation),
        metadataURI: String(b.metadataURI),
        metadataHash: String(b.metadataHash),
      };
      setBatch(parsedBatch);

      // Tải danh sách chứng nhận + kiểm tra hiệu lực từng chứng nhận
      const rawCerts = (await readContract.getCertifications(numericId)) as Array<{
        certifier: string;
        name: string;
        docHash: string;
        issuedAt: bigint;
        expiresAt: bigint;
        revoked: boolean;
      }>;
      const certItems = await Promise.all(
        rawCerts.map(async (c, idx) => {
          const valid = (await readContract.isCertificationValid(numericId, BigInt(idx))) as boolean;
          return {
            index: idx,
            certifier: String(c.certifier),
            name: String(c.name),
            docHash: String(c.docHash),
            issuedAt: BigInt(c.issuedAt),
            expiresAt: BigInt(c.expiresAt),
            revoked: Boolean(c.revoked),
            isValid: valid,
          };
        }),
      );
      setCerts(certItems);

      // Tải metadata off-chain và đối chiếu keccak256 trên byte thô
      try {
        const res = await fetch(parsedBatch.metadataURI, { cache: "no-store" });
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const buffer = await res.arrayBuffer();
        const actualHash = keccak256(new Uint8Array(buffer));
        setMetadataMatch(
          actualHash.toLowerCase() === parsedBatch.metadataHash.toLowerCase()
            ? "matched"
            : "mismatch",
        );
        const text = new TextDecoder().decode(buffer);
        setMetadata(JSON.parse(text) as OffchainMetadata);
      } catch {
        setMetadata(null);
        setMetadataMatch("unavailable");
      }

      // Truy vấn event log theo batchId từ deploymentBlock
      const fromBlock = deployment.deploymentBlock;
      const eventNames = [
        "BatchRegistered",
        "StageAdvanced",
        "BottlesRegistered",
        "CertificationIssued",
        "CertificationRevoked",
        "ShipmentStarted",
        "ShipmentCancelled",
        "ShipmentReceived",
        "ConditionRecorded",
        "BatchRecalled",
      ] as const;

      const allLogsArrays = await Promise.all(
        eventNames.map(async (eventName) => {
          try {
            const filterFactory = readContract.filters[eventName];
            if (!filterFactory) return [];
            const filter = filterFactory(numericId);
            return await readContract.queryFilter(filter, fromBlock, "latest");
          } catch {
            return [];
          }
        }),
      );

      const merged = allLogsArrays
        .flat()
        .filter(isEventLog)
        .sort((a, b) =>
          a.blockNumber !== b.blockNumber
            ? a.blockNumber - b.blockNumber
            : a.index - b.index,
        );

      const blockTimestampCache = new Map<number, bigint>();
      const getBlockTimestamp = async (blockNumber: number): Promise<bigint> => {
        const cached = blockTimestampCache.get(blockNumber);
        if (cached !== undefined) return cached;
        const block = await readProvider.getBlock(blockNumber);
        const ts = block ? BigInt(block.timestamp) : 0n;
        blockTimestampCache.set(blockNumber, ts);
        return ts;
      };

      const entries: TimelineEntry[] = [];
      const conditionList: ConditionEntry[] = [];
      let foundRecallReason: string | null = null;

      for (const log of merged) {
        const name = log.fragment.name;
        const key = `${log.transactionHash}-${log.index}`;

        if (name === "BatchRegistered") {
          const ts = await getBlockTimestamp(log.blockNumber);
          entries.push({
            key,
            blockNumber: log.blockNumber,
            logIndex: log.index,
            title: "Đăng ký lô rượu",
            detail: `Khởi tạo lô "${String(log.args.name)}" niên vụ ${String(log.args.vintage)}.`,
            actor: String(log.args.producer),
            timestamp: ts,
          });
        } else if (name === "StageAdvanced") {
          entries.push({
            key,
            blockNumber: log.blockNumber,
            logIndex: log.index,
            title: `Chuyển giai đoạn → ${getStageLabel(log.args.newStage as bigint)}`,
            detail: "Cập nhật tiến độ sản xuất on-chain.",
            actor: String(log.args.by),
            timestamp: BigInt(log.args.getValue("at") as bigint),
          });
        } else if (name === "BottlesRegistered") {
          const ts = await getBlockTimestamp(log.blockNumber);
          const first = BigInt(log.args.firstBottleId as bigint);
          const count = BigInt(log.args.count as bigint);
          entries.push({
            key,
            blockNumber: log.blockNumber,
            logIndex: log.index,
            title: `Đăng ký ${count.toString()} chai rượu`,
            detail: `ID chai từ #${first.toString()} đến #${(first + count - 1n).toString()}.`,
            actor: String(log.args.by),
            timestamp: ts,
          });
        } else if (name === "CertificationIssued") {
          const ts = await getBlockTimestamp(log.blockNumber);
          entries.push({
            key,
            blockNumber: log.blockNumber,
            logIndex: log.index,
            title: `Cấp chứng nhận "${String(log.args.name)}"`,
            detail: `Hash tài liệu: ${formatShortHash(String(log.args.docHash))}.`,
            actor: String(log.args.certifier),
            timestamp: ts,
          });
        } else if (name === "CertificationRevoked") {
          const ts = await getBlockTimestamp(log.blockNumber);
          entries.push({
            key,
            blockNumber: log.blockNumber,
            logIndex: log.index,
            title: `Thu hồi chứng nhận #${String(log.args.index)}`,
            detail: `Lý do: ${String(log.args.reason)}.`,
            actor: String(log.args.by),
            timestamp: ts,
            isWarning: true,
          });
        } else if (name === "ShipmentStarted") {
          entries.push({
            key,
            blockNumber: log.blockNumber,
            logIndex: log.index,
            title: "Bắt đầu vận chuyển lô",
            detail: `Gửi tới ${formatShortAddress(String(log.args.to))} • Vị trí: ${String(log.args.location)}${log.args.note ? ` • Ghi chú: ${String(log.args.note)}` : ""}`,
            actor: String(log.args.from),
            timestamp: BigInt(log.args.getValue("at") as bigint),
          });
        } else if (name === "ShipmentCancelled") {
          entries.push({
            key,
            blockNumber: log.blockNumber,
            logIndex: log.index,
            title: "Hủy yêu cầu vận chuyển",
            detail: "Bên giữ hàng đã hủy lượt giao hàng đang chờ.",
            actor: String(log.args.by),
            timestamp: BigInt(log.args.getValue("at") as bigint),
            isWarning: true,
          });
        } else if (name === "ShipmentReceived") {
          entries.push({
            key,
            blockNumber: log.blockNumber,
            logIndex: log.index,
            title: "Xác nhận nhận hàng",
            detail: `Nhận từ ${formatShortAddress(String(log.args.from))} tại ${String(log.args.location)}.`,
            actor: String(log.args.to),
            timestamp: BigInt(log.args.getValue("at") as bigint),
          });
        } else if (name === "ConditionRecorded") {
          const tempDeci = Number(log.args.temperatureDeciC);
          const tempC = tempDeci / 10;
          const humidity = Number(log.args.humidityPercent);
          const outOfRange = tempC < TEMP_MIN_C || tempC > TEMP_MAX_C;
          const location = String(log.args.location);
          const note = String(log.args.note);
          const at = BigInt(log.args.getValue("at") as bigint);
          const by = String(log.args.by);

          conditionList.push({
            key,
            temperatureDeciC: tempDeci,
            humidityPercent: humidity,
            location,
            note,
            by,
            at,
            outOfRange,
          });
          entries.push({
            key,
            blockNumber: log.blockNumber,
            logIndex: log.index,
            title: `Ghi nhận điều kiện bảo quản (${formatTemperature(tempDeci)}, ${humidity}%)`,
            detail: `Vị trí: ${location}${note ? ` • ${note}` : ""}`,
            actor: by,
            timestamp: at,
            isWarning: outOfRange,
          });
        } else if (name === "BatchRecalled") {
          foundRecallReason = String(log.args.reason);
          entries.push({
            key,
            blockNumber: log.blockNumber,
            logIndex: log.index,
            title: "THU HỒI LÔ RƯỢU (RECALL)",
            detail: `Lý do: ${foundRecallReason}`,
            actor: String(log.args.by),
            timestamp: BigInt(log.args.getValue("at") as bigint),
            isWarning: true,
          });
        }
      }

      if (active) {
        setRecallReason(foundRecallReason);
        setTimeline(entries);
        setConditions(conditionList);
      }
    } catch (err) {
      const decoded = decodeContractError(err, deployment.abi);
      if (active) {
        setBatch(null);
        setError(decoded.message);
      }
    } finally {
      if (active) {
        setIsLoading(false);
      }
    }
    }

    void fetchDetail();
    return () => {
      active = false;
    };
  }, [batchId, deployment, readContract, readProvider, reloadToken]);

  if (isContractLoading) {
    return (
      <div className="rounded-xl border border-stone-200 bg-white p-6 text-sm text-stone-600">
        Đang tải cấu hình hợp đồng thông minh...
      </div>
    );
  }

  if (contractError || !deployment) {
    return (
      <div className="mx-auto max-w-xl rounded-2xl border border-red-200 bg-red-50 p-6 text-center">
        <h1 className="text-lg font-bold text-red-900">Chưa triển khai contract</h1>
        <p className="mt-2 text-sm text-red-800">
          {contractError ?? "Không tìm thấy tệp /deployment.json."}
        </p>
        <button
          type="button"
          onClick={reloadContract}
          className="mt-4 cursor-pointer rounded-lg bg-red-800 px-4 py-2 text-sm font-semibold text-white hover:bg-red-900"
        >
          Thử tải lại
        </button>
      </div>
    );
  }

  if (isLoading) {
    return (
      <div className="rounded-xl border border-stone-200 bg-white p-6 text-sm text-stone-600">
        Đang tải thông tin lô #{batchId}...
      </div>
    );
  }

  if (error || !batch) {
    return (
      <div className="mx-auto max-w-2xl space-y-4">
        <div role="alert" className="rounded-2xl border border-red-200 bg-red-50 p-6 text-center">
          <h1 className="text-lg font-bold text-red-900">Không tải được thông tin lô #{batchId}</h1>
          <p className="mt-2 text-sm text-red-800">{error ?? "Lô rượu không tồn tại."}</p>
          <div className="mt-4 flex flex-wrap justify-center gap-3">
            <Link
              to="/"
              className="rounded-lg bg-wine-800 px-4 py-2 text-sm font-semibold text-white hover:bg-wine-700"
            >
              Về trang chủ
            </Link>
            <button
              type="button"
              onClick={() => void loadBatchDetail()}
              className="cursor-pointer rounded-lg border border-stone-300 bg-white px-4 py-2 text-sm font-medium text-stone-700 hover:bg-stone-100"
            >
              Thử lại
            </button>
          </div>
        </div>
      </div>
    );
  }

  const hasTempAlert = conditions.some((c) => c.outOfRange);

  return (
    <div className="mx-auto max-w-4xl space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <p className="text-xs font-semibold uppercase tracking-wide text-wine-800">
            Chi tiết lô rượu #{batch.id.toString()}
          </p>
          <h1 className="text-2xl font-bold text-wine-950 sm:text-3xl">{batch.name}</h1>
        </div>
        <Link to="/" className="text-sm font-medium text-wine-800 hover:underline">
          ← Về trang chủ
        </Link>
      </div>

      {/* Cảnh báo recall */}
      {batch.recalled && (
        <div
          role="alert"
          className="rounded-2xl border-2 border-red-400 bg-red-50 p-5 text-red-950"
        >
          <p className="text-base font-bold">⚠ CẢNH BÁO: LÔ RƯỢU NÀY ĐÃ BỊ THU HỒI (RECALLED)</p>
          {recallReason && <p className="mt-1 text-sm">Lý do: {recallReason}</p>}
        </div>
      )}

      {/* Cảnh báo bổ sung: metadata & nhiệt độ */}
      {(metadataMatch === "mismatch" || hasTempAlert) && (
        <div className="space-y-2">
          {metadataMatch === "mismatch" && (
            <div
              role="alert"
              className="rounded-xl border border-red-300 bg-red-50 px-4 py-3 text-sm font-medium text-red-900"
            >
              ⚠ Dữ liệu mô tả off-chain (metadata) đã bị thay đổi — hash không khớp với blockchain.
            </div>
          )}
          {hasTempAlert && (
            <div
              role="alert"
              className="rounded-xl border border-amber-300 bg-amber-50 px-4 py-3 text-sm font-medium text-amber-950"
            >
              ⚠ Từng ghi nhận nhiệt độ bảo quản ngoài ngưỡng khuyến nghị ({TEMP_MIN_C}–{TEMP_MAX_C}{" "}
              °C).
            </div>
          )}
        </div>
      )}

      {/* Tiến độ sản xuất */}
      <section className="rounded-2xl border border-stone-200 bg-white p-5 shadow-sm">
        <h2 className="mb-3 text-sm font-semibold text-stone-700">Giai đoạn sản xuất</h2>
        <StageStepper currentStage={batch.stage} recalled={batch.recalled} />
      </section>

      {/* Thông tin lô & quyền giữ hàng */}
      <section className="grid gap-4 rounded-2xl border border-stone-200 bg-white p-5 shadow-sm sm:grid-cols-2">
        <dl className="space-y-2 text-sm">
          <div className="flex justify-between gap-2 border-b border-stone-100 pb-1.5">
            <dt className="text-stone-500">Niên vụ (Vintage)</dt>
            <dd className="font-semibold text-stone-900">{batch.vintage}</dd>
          </div>
          <div className="flex justify-between gap-2 border-b border-stone-100 pb-1.5">
            <dt className="text-stone-500">Giống nho</dt>
            <dd className="font-medium text-stone-900">{batch.grapeVariety}</dd>
          </div>
          <div className="flex justify-between gap-2 border-b border-stone-100 pb-1.5">
            <dt className="text-stone-500">Vùng xuất xứ</dt>
            <dd className="font-medium text-stone-900">{batch.appellation}</dd>
          </div>
          <div className="flex justify-between gap-2 border-b border-stone-100 pb-1.5">
            <dt className="text-stone-500">Nồng độ cồn (ABV)</dt>
            <dd className="font-medium text-stone-900">{formatAbv(batch.abvDeciPercent)}</dd>
          </div>
          <div className="flex justify-between gap-2">
            <dt className="text-stone-500">Dung tích / Số chai</dt>
            <dd className="font-medium text-stone-900">
              {batch.volumeMl} ml • {batch.registeredBottles}/{batch.totalBottles} chai đã đăng ký
            </dd>
          </div>
        </dl>

        <dl className="space-y-2 text-sm">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-stone-100 pb-1.5">
            <dt className="text-stone-500">Nhà sản xuất</dt>
            <dd>
              <CopyableAddress address={batch.producer} />
            </dd>
          </div>
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-stone-100 pb-1.5">
            <dt className="text-stone-500">Bên đang giữ hàng</dt>
            <dd>
              <CopyableAddress address={batch.custodian} />
            </dd>
          </div>
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-stone-100 pb-1.5">
            <dt className="text-stone-500">Trạng thái vận chuyển</dt>
            <dd className="font-medium text-stone-900">
              {batch.pendingCustodian === ZERO_ADDRESS ? (
                "Không đang vận chuyển"
              ) : (
                <span>
                  Đang gửi tới <CopyableAddress address={batch.pendingCustodian} />
                </span>
              )}
            </dd>
          </div>
          <div className="flex justify-between gap-2 border-b border-stone-100 pb-1.5">
            <dt className="text-stone-500">Ngày tạo lô</dt>
            <dd className="font-medium text-stone-900">{formatDateTime(batch.createdAt)}</dd>
          </div>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <dt className="text-stone-500">Toàn vẹn metadata</dt>
            <dd>
              <span
                className={`rounded-full border px-2 py-0.5 text-xs font-semibold ${
                  metadataMatch === "matched"
                    ? "border-emerald-200 bg-emerald-50 text-emerald-800"
                    : metadataMatch === "mismatch"
                      ? "border-red-200 bg-red-50 text-red-800"
                      : "border-stone-200 bg-stone-50 text-stone-600"
                }`}
              >
                {metadataMatch === "matched"
                  ? "Khớp hash on-chain"
                  : metadataMatch === "mismatch"
                    ? "Sai lệch hash"
                    : "Không tải được tệp"}
              </span>
            </dd>
          </div>
        </dl>

        {metadata?.tastingNotes && (
          <div className="border-t border-stone-100 pt-3 text-sm text-stone-700 sm:col-span-2">
            <p className="font-semibold text-stone-900">Ghi chú hương vị (off-chain metadata)</p>
            <p className="mt-1">{metadata.tastingNotes}</p>
          </div>
        )}
      </section>

      {/* Chứng nhận */}
      <section className="space-y-3 rounded-2xl border border-stone-200 bg-white p-5 shadow-sm">
        <h2 className="text-base font-bold text-wine-950">Chứng nhận ({certs.length})</h2>
        {certs.length === 0 ? (
          <p className="text-sm text-stone-500">Lô này chưa có chứng nhận kiểm định.</p>
        ) : (
          <div className="space-y-2.5">
            {certs.map((cert) => (
              <div
                key={cert.index}
                className="flex flex-wrap items-start justify-between gap-2 rounded-xl border border-stone-200 bg-cream/50 p-3.5 text-sm"
              >
                <div>
                  <p className="font-semibold text-stone-900">{cert.name}</p>
                  <p className="mt-0.5 text-xs text-stone-600">
                    Cơ quan cấp: <CopyableAddress address={cert.certifier} /> • Hash:{" "}
                    <span className="font-mono" title={cert.docHash}>
                      {formatShortHash(cert.docHash)}
                    </span>
                  </p>
                  <p className="mt-0.5 text-xs text-stone-600">
                    Ngày cấp: {formatDateTime(cert.issuedAt)} • Hạn:{" "}
                    {cert.expiresAt === 0n ? "Không hết hạn" : formatDateTime(cert.expiresAt)}
                  </p>
                </div>
                <span
                  className={`rounded-full border px-2.5 py-0.5 text-xs font-semibold ${
                    cert.revoked
                      ? "border-red-200 bg-red-50 text-red-800"
                      : cert.isValid
                        ? "border-emerald-200 bg-emerald-50 text-emerald-800"
                        : "border-amber-200 bg-amber-50 text-amber-800"
                  }`}
                >
                  {cert.revoked ? "Đã thu hồi" : cert.isValid ? "Còn hiệu lực" : "Đã hết hạn"}
                </span>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* Điều kiện bảo quản */}
      <section className="space-y-3 rounded-2xl border border-stone-200 bg-white p-5 shadow-sm">
        <h2 className="text-base font-bold text-wine-950">
          Lịch sử điều kiện bảo quản ({conditions.length})
        </h2>
        {conditions.length === 0 ? (
          <p className="text-sm text-stone-500">Chưa có bản ghi điều kiện bảo quản nào.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[520px] border-collapse text-left text-xs sm:text-sm">
              <thead>
                <tr className="border-b border-stone-200 text-stone-500">
                  <th className="py-2 pr-3 font-medium">Thời gian</th>
                  <th className="py-2 pr-3 font-medium">Nhiệt độ</th>
                  <th className="py-2 pr-3 font-medium">Độ ẩm</th>
                  <th className="py-2 pr-3 font-medium">Vị trí / Ghi chú</th>
                  <th className="py-2 font-medium">Người ghi</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-stone-100">
                {conditions.map((c) => (
                  <tr key={c.key} className={c.outOfRange ? "bg-amber-50/70" : ""}>
                    <td className="py-2 pr-3 whitespace-nowrap">{formatDateTime(c.at)}</td>
                    <td className="py-2 pr-3 font-semibold whitespace-nowrap">
                      <span className={c.outOfRange ? "text-amber-900" : "text-stone-900"}>
                        {formatTemperature(c.temperatureDeciC)}
                      </span>
                    </td>
                    <td className="py-2 pr-3 whitespace-nowrap">{c.humidityPercent}%</td>
                    <td className="py-2 pr-3">
                      {c.location}
                      {c.note ? ` — ${c.note}` : ""}
                    </td>
                    <td className="py-2 font-mono text-xs">{formatShortAddress(c.by)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {/* Timeline sự kiện */}
      <section className="space-y-3 rounded-2xl border border-stone-200 bg-white p-5 shadow-sm">
        <h2 className="text-base font-bold text-wine-950">
          Timeline sự kiện on-chain ({timeline.length})
        </h2>
        {timeline.length === 0 ? (
          <p className="text-sm text-stone-500">Chưa có sự kiện nào được ghi nhận.</p>
        ) : (
          <ol className="relative space-y-4 border-l-2 border-wine-100 pl-5">
            {timeline.map((item) => (
              <li key={item.key} className="relative">
                <span
                  className={`absolute -left-[25px] top-1.5 h-3 w-3 rounded-full border-2 border-white ${
                    item.isWarning ? "bg-red-600" : "bg-wine-800"
                  }`}
                />
                <div className="space-y-0.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <p
                      className={`text-sm font-semibold ${
                        item.isWarning ? "text-red-800" : "text-stone-900"
                      }`}
                    >
                      {item.title}
                    </p>
                    <span className="text-xs text-stone-500">
                      {item.timestamp ? formatDateTime(item.timestamp) : `Block #${item.blockNumber}`}
                    </span>
                  </div>
                  <p className="text-xs text-stone-600">{item.detail}</p>
                  {item.actor && (
                    <p className="text-xs text-stone-500">
                      Thực hiện bởi: <CopyableAddress address={item.actor} />
                    </p>
                  )}
                </div>
              </li>
            ))}
          </ol>
        )}
      </section>
    </div>
  );
}
