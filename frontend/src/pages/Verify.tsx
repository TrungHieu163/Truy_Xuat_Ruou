import { useEffect, useState, type FormEvent } from "react";
import { keccak256, ZeroAddress } from "ethers";
import { Link, useParams } from "react-router-dom";
import { StageStepper } from "../components/StageStepper";
import { useContract } from "../hooks/useContract";
import { formatShortAddress } from "../lib/chain";
import { decodeContractError } from "../lib/errors";
import {
  formatAbv,
  formatDateTime,
  formatShortHash,
  formatTemperature,
  getBottleStatusLabel,
  getStageLabel,
  TEMP_MAX_C,
  TEMP_MIN_C,
} from "../lib/format";

interface BottleData {
  batchId: number;
  codeHash: string;
  status: number;
  soldAt: number;
  soldBy: string;
}

interface BatchData {
  id: number;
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
  createdAt: number;
  name: string;
  grapeVariety: string;
  appellation: string;
  metadataURI: string;
  metadataHash: string;
}

interface CertificationItem {
  index: number;
  certifier: string;
  name: string;
  docHash: string;
  issuedAt: number;
  expiresAt: number;
  revoked: boolean;
  isValid: boolean;
}

interface OffchainMetadata {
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

interface TimelineEntry {
  key: string;
  blockNumber: number;
  logIndex: number;
  title: string;
  detail: string;
  actor?: string;
  timestamp: number;
}

type VerifyState =
  | { kind: "idle" }
  | { kind: "loading" }
  | { kind: "result"; code: number }
  | { kind: "error"; message: string };

const VERIFY_RESULT_META: Record<
  number,
  { title: string; subtitle: string; icon: string; styleClass: string }
> = {
  3: {
    title: "Chính hãng",
    subtitle: "Mã bí mật trùng khớp với hash đã đăng ký trên blockchain.",
    icon: "✓",
    styleClass: "border-emerald-300 bg-emerald-50 text-emerald-950",
  },
  1: {
    title: "Nghi giả — mã không khớp",
    subtitle: "Mã bí mật bạn nhập không khớp với dữ liệu gốc của chai rượu này.",
    icon: "✕",
    styleClass: "border-red-300 bg-red-50 text-red-950",
  },
  2: {
    title: "Lô đã bị thu hồi",
    subtitle: "Chai thuộc lô rượu đã bị thu hồi khỏi thị trường.",
    icon: "!",
    styleClass: "border-red-400 bg-red-50 text-red-950",
  },
  0: {
    title: "Không tìm thấy chai",
    subtitle: "ID chai này chưa được đăng ký trên hợp đồng thông minh.",
    icon: "?",
    styleClass: "border-stone-300 bg-stone-100 text-stone-900",
  },
};

function CopyAddress({ address }: { address: string }) {
  const [copied, setCopied] = useState(false);

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(address);
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    } catch {
      // Bỏ qua nếu clipboard không khả dụng
    }
  };

  return (
    <span className="inline-flex items-center gap-1.5 font-mono text-xs">
      <span title={address}>{formatShortAddress(address)}</span>
      <button
        type="button"
        onClick={() => void handleCopy()}
        className="cursor-pointer rounded border border-stone-300 bg-white px-1.5 py-0.5 text-[10px] font-sans font-medium text-stone-600 hover:bg-stone-100"
      >
        {copied ? "Đã chép" : "Chép"}
      </button>
    </span>
  );
}

export function Verify() {
  const { bottleId } = useParams<{ bottleId: string }>();
  return <VerifyContent key={bottleId ?? "empty"} bottleId={bottleId} />;
}

function VerifyContent({ bottleId }: { bottleId?: string }) {
  const { deployment, readContract, readProvider, isLoading: isContractLoading, error: contractError } =
    useContract();

  const [bottle, setBottle] = useState<BottleData | null>(null);
  const [batch, setBatch] = useState<BatchData | null>(null);
  const [certifications, setCertifications] = useState<CertificationItem[]>([]);
  const [metadata, setMetadata] = useState<OffchainMetadata | null>(null);
  const [metadataMismatch, setMetadataMismatch] = useState(false);
  const [metadataLoadError, setMetadataLoadError] = useState(false);
  const [recallReason, setRecallReason] = useState<string | null>(null);
  const [hasOutOfRangeTemp, setHasOutOfRangeTemp] = useState(false);
  const [timeline, setTimeline] = useState<TimelineEntry[]>([]);

  const [isLoadingReport, setIsLoadingReport] = useState(true);
  const [notFound, setNotFound] = useState(false);
  const [reportError, setReportError] = useState<string | null>(null);

  const [secretInput, setSecretInput] = useState("");
  const [verifyState, setVerifyState] = useState<VerifyState>({ kind: "idle" });

  const isValidBottleId = Boolean(bottleId && /^\d+$/.test(bottleId) && BigInt(bottleId) > 0n);

  useEffect(() => {
    if (!readContract || !deployment || !bottleId || !isValidBottleId) return;
    let active = true;
    const contractRef = readContract;
    const deploymentRef = deployment;
    const targetBottleId = bottleId;

    async function loadBottleData() {
      setIsLoadingReport(true);
      setNotFound(false);
      setReportError(null);
      setMetadata(null);
      setMetadataMismatch(false);
      setMetadataLoadError(false);
      setRecallReason(null);
      setHasOutOfRangeTemp(false);
      setTimeline([]);

      try {
        const parsedId = BigInt(targetBottleId);
        const [rawBottle, rawBatch] = (await contractRef.getBottleReport(parsedId)) as [
          {
            batchId: bigint;
            codeHash: string;
            status: bigint;
            soldAt: bigint;
            soldBy: string;
          },
          {
            id: bigint;
            producer: string;
            custodian: string;
            pendingCustodian: string;
            stage: bigint;
            recalled: boolean;
            vintage: bigint;
            abvDeciPercent: bigint;
            volumeMl: bigint;
            totalBottles: bigint;
            registeredBottles: bigint;
            createdAt: bigint;
            name: string;
            grapeVariety: string;
            appellation: string;
            metadataURI: string;
            metadataHash: string;
          },
        ];

        const bottleInfo: BottleData = {
          batchId: Number(rawBottle.batchId),
          codeHash: rawBottle.codeHash,
          status: Number(rawBottle.status),
          soldAt: Number(rawBottle.soldAt),
          soldBy: rawBottle.soldBy,
        };
        const batchInfo: BatchData = {
          id: Number(rawBatch.id),
          producer: rawBatch.producer,
          custodian: rawBatch.custodian,
          pendingCustodian: rawBatch.pendingCustodian,
          stage: Number(rawBatch.stage),
          recalled: rawBatch.recalled,
          vintage: Number(rawBatch.vintage),
          abvDeciPercent: Number(rawBatch.abvDeciPercent),
          volumeMl: Number(rawBatch.volumeMl),
          totalBottles: Number(rawBatch.totalBottles),
          registeredBottles: Number(rawBatch.registeredBottles),
          createdAt: Number(rawBatch.createdAt),
          name: rawBatch.name,
          grapeVariety: rawBatch.grapeVariety,
          appellation: rawBatch.appellation,
          metadataURI: rawBatch.metadataURI,
          metadataHash: rawBatch.metadataHash,
        };

        const batchIdBn = rawBatch.id;
        const rawCerts = (await contractRef.getCertifications(batchIdBn)) as Array<{
          certifier: string;
          name: string;
          docHash: string;
          issuedAt: bigint;
          expiresAt: bigint;
          revoked: boolean;
        }>;
        const certItems = await Promise.all(
          rawCerts.map(async (cert, index) => {
            const valid = (await contractRef.isCertificationValid(
              batchIdBn,
              BigInt(index),
            )) as boolean;
            return {
              index,
              certifier: cert.certifier,
              name: cert.name,
              docHash: cert.docHash,
              issuedAt: Number(cert.issuedAt),
              expiresAt: Number(cert.expiresAt),
              revoked: cert.revoked,
              isValid: valid,
            };
          }),
        );

        let loadedMetadata: OffchainMetadata | null = null;
        let hasMetadataMismatch = false;
        let hasMetadataError = false;
        // Tải metadata off-chain và đối chiếu keccak256 trên byte thô
        try {
          const res = await fetch(batchInfo.metadataURI, { cache: "no-store" });
          if (!res.ok) throw new Error(`HTTP ${res.status}`);
          const buffer = await res.arrayBuffer();
          const computedHash = keccak256(new Uint8Array(buffer));
          if (computedHash.toLowerCase() !== batchInfo.metadataHash.toLowerCase()) {
            hasMetadataMismatch = true;
          }
          const decodedText = new TextDecoder().decode(buffer);
          loadedMetadata = JSON.parse(decodedText) as OffchainMetadata;
        } catch {
          hasMetadataError = true;
        }

        // Truy vấn toàn bộ event của lô để dựng timeline
        const fromBlock = deploymentRef.deploymentBlock;
        const queryIfExists = async (filterName: string, indexedArg: bigint) => {
          const filterFactory = contractRef.filters[filterName];
          if (!filterFactory) return [];
          return contractRef.queryFilter(filterFactory(indexedArg), fromBlock, "latest");
        };

        const [
          regLogs,
          stageLogs,
          bottleLogs,
          certIssuedLogs,
          certRevokedLogs,
          shipStartedLogs,
          shipCancelledLogs,
          shipReceivedLogs,
          conditionLogs,
          soldLogs,
          recallLogs,
        ] = await Promise.all([
          queryIfExists("BatchRegistered", batchIdBn),
          queryIfExists("StageAdvanced", batchIdBn),
          queryIfExists("BottlesRegistered", batchIdBn),
          queryIfExists("CertificationIssued", batchIdBn),
          queryIfExists("CertificationRevoked", batchIdBn),
          queryIfExists("ShipmentStarted", batchIdBn),
          queryIfExists("ShipmentCancelled", batchIdBn),
          queryIfExists("ShipmentReceived", batchIdBn),
          queryIfExists("ConditionRecorded", batchIdBn),
          queryIfExists("BottleSold", batchIdBn),
          queryIfExists("BatchRecalled", batchIdBn),
        ]);

        const allRawLogs = [
          ...regLogs.map((l) => ({ type: "BatchRegistered", log: l })),
          ...stageLogs.map((l) => ({ type: "StageAdvanced", log: l })),
          ...bottleLogs.map((l) => ({ type: "BottlesRegistered", log: l })),
          ...certIssuedLogs.map((l) => ({ type: "CertificationIssued", log: l })),
          ...certRevokedLogs.map((l) => ({ type: "CertificationRevoked", log: l })),
          ...shipStartedLogs.map((l) => ({ type: "ShipmentStarted", log: l })),
          ...shipCancelledLogs.map((l) => ({ type: "ShipmentCancelled", log: l })),
          ...shipReceivedLogs.map((l) => ({ type: "ShipmentReceived", log: l })),
          ...conditionLogs.map((l) => ({ type: "ConditionRecorded", log: l })),
          ...soldLogs.map((l) => ({ type: "BottleSold", log: l })),
          ...recallLogs.map((l) => ({ type: "BatchRecalled", log: l })),
        ];

        const blockTimestamps = new Map<number, number>();
        const uniqueBlocks = Array.from(new Set(allRawLogs.map((item) => item.log.blockNumber)));
        await Promise.all(
          uniqueBlocks.map(async (bn) => {
            const blk = await readProvider.getBlock(bn);
            if (blk) blockTimestamps.set(bn, Number(blk.timestamp));
          }),
        );

        const entries: TimelineEntry[] = [];
        let foundBadTemp = false;
        let foundRecallReason: string | null = null;

        for (const item of allRawLogs) {
          const { type, log } = item;
          if (!("args" in log) || !log.args) continue;
          const args = log.args;
          const blockTs = blockTimestamps.get(log.blockNumber) ?? 0;
          const key = `${log.transactionHash}-${log.index}`;

          if (type === "BatchRegistered") {
            entries.push({
              key,
              blockNumber: log.blockNumber,
              logIndex: log.index,
              title: "Khởi tạo lô rượu",
              detail: `Lô "${String(args.name)}" (niên vụ ${String(args.vintage)}) được đăng ký ở giai đoạn Thu hoạch.`,
              actor: String(args.producer),
              timestamp: blockTs,
            });
          } else if (type === "StageAdvanced") {
            entries.push({
              key,
              blockNumber: log.blockNumber,
              logIndex: log.index,
              title: `Chuyển giai đoạn: ${getStageLabel(args.newStage as bigint)}`,
              detail: "Nhà sản xuất cập nhật tiến độ sản xuất.",
              actor: String(args.by),
              timestamp: Number(args.getValue("at") as bigint) || blockTs,
            });
          } else if (type === "BottlesRegistered") {
            const first = Number(args.firstBottleId as bigint);
            const count = Number(args.count as bigint);
            entries.push({
              key,
              blockNumber: log.blockNumber,
              logIndex: log.index,
              title: `Đăng ký ${count} chai`,
              detail: `Dải ID chai từ #${first} đến #${first + count - 1}.`,
              actor: String(args.by),
              timestamp: blockTs,
            });
          } else if (type === "CertificationIssued") {
            entries.push({
              key,
              blockNumber: log.blockNumber,
              logIndex: log.index,
              title: `Cấp chứng nhận: ${String(args.name)}`,
              detail: `Tài liệu hash ${formatShortHash(String(args.docHash))}.`,
              actor: String(args.certifier),
              timestamp: blockTs,
            });
          } else if (type === "CertificationRevoked") {
            entries.push({
              key,
              blockNumber: log.blockNumber,
              logIndex: log.index,
              title: `Thu hồi chứng nhận #${Number(args.getValue("index") as bigint) + 1}`,
              detail: `Lý do: ${String(args.reason)}`,
              actor: String(args.by),
              timestamp: blockTs,
            });
          } else if (type === "ShipmentStarted") {
            entries.push({
              key,
              blockNumber: log.blockNumber,
              logIndex: log.index,
              title: "Bắt đầu vận chuyển",
              detail: `Gửi tới ${formatShortAddress(String(args.to))} tại ${String(args.location)}${args.note ? ` (${String(args.note)})` : ""}.`,
              actor: String(args.from),
              timestamp: Number(args.getValue("at") as bigint) || blockTs,
            });
          } else if (type === "ShipmentCancelled") {
            entries.push({
              key,
              blockNumber: log.blockNumber,
              logIndex: log.index,
              title: "Hủy vận chuyển",
              detail: "Bên giữ hàng đã hủy lượt chuyển giao đang chờ.",
              actor: String(args.by),
              timestamp: Number(args.getValue("at") as bigint) || blockTs,
            });
          } else if (type === "ShipmentReceived") {
            entries.push({
              key,
              blockNumber: log.blockNumber,
              logIndex: log.index,
              title: "Xác nhận nhận hàng",
              detail: `Đã nhận lô tại ${String(args.location)}.`,
              actor: String(args.to),
              timestamp: Number(args.getValue("at") as bigint) || blockTs,
            });
          } else if (type === "ConditionRecorded") {
            const tempDeci = Number(args.temperatureDeciC as bigint);
            const tempC = tempDeci / 10;
            if (tempC < TEMP_MIN_C || tempC > TEMP_MAX_C) {
              foundBadTemp = true;
            }
            entries.push({
              key,
              blockNumber: log.blockNumber,
              logIndex: log.index,
              title: "Ghi nhận điều kiện bảo quản",
              detail: `Nhiệt độ ${formatTemperature(tempDeci)}, độ ẩm ${String(args.humidityPercent)}% tại ${String(args.location)}${args.note ? ` — ${String(args.note)}` : ""}.`,
              actor: String(args.by),
              timestamp: Number(args.getValue("at") as bigint) || blockTs,
            });
          } else if (type === "BottleSold") {
            const soldBottleId = Number(args.bottleId as bigint);
            if (soldBottleId === Number(parsedId)) {
              entries.push({
                key,
                blockNumber: log.blockNumber,
                logIndex: log.index,
                title: `Chai #${soldBottleId} đã được bán`,
                detail: "Đại lý chính thức xác nhận bán tới tay người tiêu dùng.",
                actor: String(args.retailer),
                timestamp: Number(args.getValue("at") as bigint) || blockTs,
              });
            }
          } else if (type === "BatchRecalled") {
            foundRecallReason = String(args.reason);
            entries.push({
              key,
              blockNumber: log.blockNumber,
              logIndex: log.index,
              title: "THU HỒI LÔ RƯỢU",
              detail: `Lý do: ${foundRecallReason}`,
              actor: String(args.by),
              timestamp: Number(args.getValue("at") as bigint) || blockTs,
            });
          }
        }

        entries.sort((a, b) =>
          a.blockNumber !== b.blockNumber ? a.blockNumber - b.blockNumber : a.logIndex - b.logIndex,
        );

        if (active) {
          setBottle(bottleInfo);
          setBatch(batchInfo);
          setCertifications(certItems);
          setMetadata(loadedMetadata);
          setMetadataMismatch(hasMetadataMismatch);
          setMetadataLoadError(hasMetadataError);
          setHasOutOfRangeTemp(foundBadTemp);
          setRecallReason(foundRecallReason);
          setTimeline(entries);
        }
      } catch (err) {
        if (active) {
          const decoded = decodeContractError(err, deploymentRef.abi);
          if (decoded.message.includes("Không tìm thấy chai")) {
            setNotFound(true);
          } else {
            setReportError(decoded.message);
          }
        }
      } finally {
        if (active) {
          setIsLoadingReport(false);
        }
      }
    }

    void loadBottleData();
    return () => {
      active = false;
    };
  }, [bottleId, deployment, isValidBottleId, readContract, readProvider]);

  // FR-11: Xác thực bằng hàm view (không tạo giao dịch, không ghi log/localStorage mã bí mật)
  const handleVerifySecret = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!readContract || !bottleId || !isValidBottleId) return;

    setVerifyState({ kind: "loading" });
    try {
      const result = Number(
        await (readContract.verifyBottle(BigInt(bottleId), secretInput) as Promise<bigint>),
      );
      setVerifyState({ kind: "result", code: result });
    } catch (err) {
      const decoded = decodeContractError(err, deployment?.abi);
      setVerifyState({ kind: "error", message: decoded.message });
    }
  };

  if (!isValidBottleId) {
    return (
      <div className="mx-auto max-w-2xl rounded-2xl border border-stone-200 bg-white p-6 text-center">
        <h1 className="text-lg font-bold text-stone-900">ID chai không hợp lệ</h1>
        <p className="mt-2 text-sm text-stone-600">
          Vui lòng nhập ID chai là số nguyên dương (ví dụ: 1).
        </p>
        <Link
          to="/"
          className="mt-4 inline-block rounded-lg bg-wine-800 px-4 py-2 text-sm font-semibold text-white"
        >
          Về trang chủ
        </Link>
      </div>
    );
  }

  if (isContractLoading) {
    return (
      <div className="mx-auto max-w-3xl rounded-2xl border border-stone-200 bg-white p-6 text-sm text-stone-600">
        Đang kết nối hợp đồng thông minh qua RPC công khai...
      </div>
    );
  }

  if (contractError || !deployment) {
    return (
      <div className="mx-auto max-w-2xl rounded-2xl border border-red-200 bg-red-50 p-6 text-center">
        <h1 className="text-lg font-bold text-red-900">Chưa triển khai contract</h1>
        <p className="mt-2 text-sm text-red-800">
          {contractError ?? "Không tìm thấy cấu hình /deployment.json."}
        </p>
      </div>
    );
  }

  const invalidCerts = certifications.filter((c) => !c.isValid);
  const resultBanner =
    verifyState.kind === "result"
      ? VERIFY_RESULT_META[verifyState.code]
      : batch?.recalled
        ? VERIFY_RESULT_META[2]
        : notFound
          ? VERIFY_RESULT_META[0]
          : null;

  return (
    <div className="mx-auto max-w-3xl space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h1 className="text-xl font-bold text-wine-950 sm:text-2xl">
          Tra cứu &amp; Xác thực Chai #{bottleId}
        </h1>
        <Link to="/" className="text-sm font-medium text-wine-800 hover:underline">
          ← Tra cứu chai khác
        </Link>
      </div>

      {/* 1. Banner kết quả xác thực */}
      {resultBanner ? (
        <section
          role="status"
          className={`flex items-start gap-3 rounded-2xl border-2 p-4 sm:p-5 ${resultBanner.styleClass}`}
        >
          <span
            aria-hidden="true"
            className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full border border-current text-lg font-bold"
          >
            {resultBanner.icon}
          </span>
          <div className="space-y-1">
            <h2 className="text-lg font-bold">{resultBanner.title}</h2>
            <p className="text-sm">{resultBanner.subtitle}</p>
            {((verifyState.kind === "result" && verifyState.code === 2) || batch?.recalled) &&
              recallReason && (
                <p className="text-sm font-semibold">Lý do thu hồi: {recallReason}</p>
              )}
          </div>
        </section>
      ) : (
        <section className="flex items-start gap-3 rounded-2xl border border-stone-300 bg-white p-4 sm:p-5">
          <span
            aria-hidden="true"
            className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-stone-100 text-sm font-bold text-stone-700"
          >
            i
          </span>
          <div>
            <h2 className="text-base font-bold text-stone-900">
              Nhập mã bí mật dưới tem để xác thực
            </h2>
            <p className="mt-0.5 text-xs text-stone-600">
              Kiểm tra bằng hàm đọc <code className="font-mono">view</code> — hoàn toàn miễn phí,
              không cần ví MetaMask và không gửi mã bí mật lên giao dịch công khai.
            </p>
          </div>
        </section>
      )}

      {reportError && (
        <div role="alert" className="rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-800">
          {reportError}
        </div>
      )}

      {/* 2. Form nhập mã bí mật */}
      {!notFound && !isLoadingReport && bottle && (
        <section className="rounded-2xl border border-stone-200 bg-white p-4 shadow-xs sm:p-5">
          <form onSubmit={(e) => void handleVerifySecret(e)} className="space-y-3">
            <label htmlFor="secret-code" className="block text-sm font-semibold text-stone-800">
              Mã bí mật trên tem chai
            </label>
            <div className="flex flex-col gap-2 sm:flex-row">
              <input
                id="secret-code"
                type="text"
                autoComplete="off"
                value={secretInput}
                onChange={(e) => setSecretInput(e.target.value)}
                placeholder="Nhập chuỗi mã bí mật in dưới tem cào..."
                className="flex-1 rounded-lg border border-stone-300 px-3.5 py-2.5 font-mono text-sm focus:border-wine-800 focus:outline-none focus:ring-2 focus:ring-wine-100"
              />
              <button
                type="submit"
                disabled={verifyState.kind === "loading" || secretInput.length === 0}
                className="cursor-pointer rounded-lg bg-wine-800 px-5 py-2.5 text-sm font-semibold text-white transition hover:bg-wine-700 disabled:cursor-not-allowed disabled:opacity-50"
              >
                {verifyState.kind === "loading" ? "Đang kiểm tra..." : "Xác thực"}
              </button>
            </div>
            {verifyState.kind === "error" && (
              <p className="text-xs font-medium text-red-700">{verifyState.message}</p>
            )}
          </form>
        </section>
      )}

      {isLoadingReport && (
        <div className="rounded-2xl border border-stone-200 bg-white p-6 text-sm text-stone-600">
          Đang tải thông tin chai, chứng nhận và lịch sử sự kiện...
        </div>
      )}

      {!isLoadingReport && !notFound && bottle && batch && (
        <>
          {/* 3. Cảnh báo bổ sung */}
          {(bottle.status === 0 ||
            invalidCerts.length > 0 ||
            metadataMismatch ||
            metadataLoadError ||
            hasOutOfRangeTemp) && (
            <section className="space-y-2 rounded-2xl border border-amber-300 bg-amber-50 p-4 text-sm text-amber-950">
              <h2 className="font-bold">Cảnh báo bổ sung</h2>
              <ul className="list-disc space-y-1 pl-5 text-xs sm:text-sm">
                {bottle.status === 0 && (
                  <li>Chai chưa được ghi nhận bán qua đại lý chính thức, hãy cẩn trọng.</li>
                )}
                {metadataMismatch && (
                  <li className="font-semibold text-red-800">
                    Dữ liệu mô tả đã bị thay đổi (hash tệp metadata không khớp với hash lưu trên
                    blockchain).
                  </li>
                )}
                {metadataLoadError && (
                  <li>
                    Không tải được tệp metadata off-chain ({batch.metadataURI}) để đối chiếu tính
                    toàn vẹn.
                  </li>
                )}
                {hasOutOfRangeTemp && (
                  <li>
                    Từng ghi nhận bảo quản ngoài ngưỡng khuyến nghị ({TEMP_MIN_C}–{TEMP_MAX_C} °C).
                  </li>
                )}
                {invalidCerts.map((cert) => (
                  <li key={cert.index}>
                    Chứng nhận <strong>{cert.name}</strong>{" "}
                    {cert.revoked ? "đã bị thu hồi" : `đã hết hạn (${formatDateTime(cert.expiresAt)})`}.
                  </li>
                ))}
              </ul>
            </section>
          )}

          {/* 4. Thông tin rượu & trạng thái chai */}
          <section className="space-y-4 rounded-2xl border border-stone-200 bg-white p-4 shadow-xs sm:p-5">
            <div className="flex flex-wrap items-start justify-between gap-2">
              <div>
                <span className="inline-block rounded-md bg-wine-100 px-2 py-0.5 text-xs font-bold text-wine-900">
                  Lô #{batch.id}
                </span>
                <h2 className="mt-1 text-lg font-bold text-wine-950">{batch.name}</h2>
              </div>
              <span
                className={`rounded-full px-3 py-1 text-xs font-semibold ${
                  bottle.status === 1
                    ? "bg-emerald-100 text-emerald-900"
                    : "bg-amber-100 text-amber-900"
                }`}
              >
                {getBottleStatusLabel(bottle.status)}
              </span>
            </div>

            <StageStepper currentStage={batch.stage} recalled={batch.recalled} />

            <dl className="grid grid-cols-2 gap-3 border-t border-stone-100 pt-4 text-xs sm:grid-cols-3 sm:text-sm">
              <div>
                <dt className="text-stone-500">Niên vụ</dt>
                <dd className="font-semibold text-stone-900">{batch.vintage}</dd>
              </div>
              <div>
                <dt className="text-stone-500">Giống nho</dt>
                <dd className="font-semibold text-stone-900">{batch.grapeVariety}</dd>
              </div>
              <div>
                <dt className="text-stone-500">Vùng xuất xứ</dt>
                <dd className="font-semibold text-stone-900">{batch.appellation}</dd>
              </div>
              <div>
                <dt className="text-stone-500">Nồng độ cồn (ABV)</dt>
                <dd className="font-semibold text-stone-900">
                  {formatAbv(batch.abvDeciPercent)}
                </dd>
              </div>
              <div>
                <dt className="text-stone-500">Dung tích</dt>
                <dd className="font-semibold text-stone-900">{batch.volumeMl} ml</dd>
              </div>
              <div>
                <dt className="text-stone-500">Số chai trong lô</dt>
                <dd className="font-semibold text-stone-900">
                  {batch.registeredBottles}/{batch.totalBottles}
                </dd>
              </div>
              <div className="col-span-2 sm:col-span-3">
                <dt className="text-stone-500">Bên đang giữ hàng (Custodian)</dt>
                <dd className="mt-0.5">
                  <CopyAddress address={batch.custodian} />
                  {batch.pendingCustodian !== ZeroAddress && (
                    <span className="ml-2 text-xs text-amber-800">
                      (Đang chuyển tới <CopyAddress address={batch.pendingCustodian} />)
                    </span>
                  )}
                </dd>
              </div>
              {bottle.status === 1 && (
                <div className="col-span-2 sm:col-span-3">
                  <dt className="text-stone-500">Thông tin bán lẻ</dt>
                  <dd className="mt-0.5 text-stone-800">
                    Bán lúc {formatDateTime(bottle.soldAt)} bởi{" "}
                    <CopyAddress address={bottle.soldBy} />
                  </dd>
                </div>
              )}
            </dl>

            {metadata && (
              <div className="space-y-2 border-t border-stone-100 pt-4 text-xs sm:text-sm">
                <div className="flex items-center justify-between">
                  <h3 className="font-semibold text-stone-800">Thông tin mô tả (off-chain)</h3>
                  <span
                    className={`rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${
                      metadataMismatch
                        ? "bg-red-100 text-red-800"
                        : "bg-emerald-100 text-emerald-800"
                    }`}
                  >
                    {metadataMismatch ? "Sai lệch hash" : "Hash toàn vẹn"}
                  </span>
                </div>
                {metadata.tastingNotes && (
                  <p className="text-stone-700">{metadata.tastingNotes}</p>
                )}
                {metadata.producer?.name && (
                  <p className="text-xs text-stone-500">Nhà sản xuất: {metadata.producer.name}</p>
                )}
                {metadata.images && metadata.images.length > 0 && (
                  <div className="grid gap-2 pt-1 sm:grid-cols-2">
                    {metadata.images.map((imgSrc) => (
                      <img
                        key={imgSrc}
                        src={imgSrc.startsWith("/") ? imgSrc : `/metadata/${imgSrc}`}
                        alt={batch.name}
                        className="max-h-48 w-full rounded-lg border border-stone-200 object-cover"
                      />
                    ))}
                  </div>
                )}
              </div>
            )}
          </section>

          {/* 5. Chứng nhận */}
          <section className="space-y-3 rounded-2xl border border-stone-200 bg-white p-4 shadow-xs sm:p-5">
            <h2 className="text-base font-bold text-wine-950">
              Chứng nhận kiểm định ({certifications.length})
            </h2>
            {certifications.length === 0 ? (
              <p className="text-xs text-stone-500">Chưa có chứng nhận nào được cấp cho lô này.</p>
            ) : (
              <div className="space-y-2.5">
                {certifications.map((cert) => (
                  <div
                    key={cert.index}
                    className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-stone-200 bg-cream/40 p-3 text-xs"
                  >
                    <div className="space-y-1">
                      <p className="text-sm font-semibold text-stone-900">{cert.name}</p>
                      <p className="text-stone-600">
                        Cơ quan cấp: <CopyAddress address={cert.certifier} />
                      </p>
                      <p className="text-stone-500">
                        Ngày cấp: {formatDateTime(cert.issuedAt)} • Hết hạn:{" "}
                        {cert.expiresAt === 0 ? "Không thời hạn" : formatDateTime(cert.expiresAt)}
                      </p>
                    </div>
                    <span
                      className={`rounded-full px-2.5 py-1 font-semibold ${
                        cert.isValid
                          ? "bg-emerald-100 text-emerald-900"
                          : "bg-red-100 text-red-800"
                      }`}
                    >
                      {cert.revoked ? "Đã thu hồi" : cert.isValid ? "Còn hiệu lực" : "Hết hạn"}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </section>

          {/* 6. Timeline vòng đời */}
          <section className="space-y-3 rounded-2xl border border-stone-200 bg-white p-4 shadow-xs sm:p-5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-base font-bold text-wine-950">
                Lịch sử vòng đời trên Blockchain ({timeline.length})
              </h2>
              <Link
                to={`/batch/${batch.id}`}
                className="text-xs font-semibold text-wine-800 hover:underline"
              >
                Trang lô #{batch.id} →
              </Link>
            </div>

            {timeline.length === 0 ? (
              <p className="text-xs text-stone-500">Chưa ghi nhận sự kiện nào.</p>
            ) : (
              <ol className="space-y-3 border-l-2 border-wine-100 pl-4">
                {timeline.map((item) => (
                  <li key={item.key} className="relative space-y-1">
                    <span
                      aria-hidden="true"
                      className="absolute -left-[21px] top-1.5 h-2.5 w-2.5 rounded-full bg-wine-800"
                    />
                    <div className="flex flex-wrap items-center justify-between gap-1">
                      <h3 className="text-sm font-semibold text-stone-900">{item.title}</h3>
                      <span className="text-[11px] text-stone-500">
                        {formatDateTime(item.timestamp)}
                      </span>
                    </div>
                    <p className="text-xs text-stone-700">{item.detail}</p>
                    {item.actor && (
                      <div className="text-[11px] text-stone-500">
                        Thực hiện bởi: <CopyAddress address={item.actor} />
                      </div>
                    )}
                  </li>
                ))}
              </ol>
            )}
          </section>
        </>
      )}
    </div>
  );
}
