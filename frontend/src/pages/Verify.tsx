import { useEffect, useState, type FormEvent } from "react";
import { ZeroAddress } from "ethers";
import { Link, useParams } from "react-router-dom";
import { AddressText } from "../components/AddressText";
import { BatchWarnings } from "../components/BatchWarnings";
import { StageStepper } from "../components/StageStepper";
import { Timeline } from "../components/Timeline";
import { useContract } from "../hooks/useContract";
import { decodeContractError } from "../lib/errors";
import {
  formatAbv,
  formatDateTime,
  getBottleStatusLabel,
} from "../lib/format";
import {
  fetchBatchHistory,
  verifyOffchainMetadata,
  type ConditionEntry,
  type OffchainMetadata,
  type TimelineEntry,
} from "../lib/traceability";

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
  const [metadataStatus, setMetadataStatus] = useState<"matched" | "mismatch" | "unavailable">(
    "unavailable",
  );
  const [recallReason, setRecallReason] = useState<string | null>(null);
  const [conditions, setConditions] = useState<ConditionEntry[]>([]);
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
      setMetadataStatus("unavailable");
      setRecallReason(null);
      setConditions([]);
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

        const [metadataCheck, history] = await Promise.all([
          verifyOffchainMetadata(batchInfo.metadataURI, batchInfo.metadataHash),
          fetchBatchHistory(
            contractRef,
            readProvider,
            deploymentRef.deploymentBlock,
            batchIdBn,
            Number(parsedId),
          ),
        ]);

        if (active) {
          setBottle(bottleInfo);
          setBatch(batchInfo);
          setCertifications(certItems);
          setMetadata(metadataCheck.metadata);
          setMetadataStatus(metadataCheck.status);
          setConditions(history.conditions);
          setRecallReason(history.recallReason);
          setTimeline(history.timeline);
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
  const outOfRangeConditions = conditions.filter((c) => c.outOfRange);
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
          {/* 3. Cảnh báo bổ sung (T5.4) */}
          <BatchWarnings
            bottleStatus={bottle.status}
            metadataStatus={metadataStatus}
            metadataURI={batch.metadataURI}
            outOfRangeConditions={outOfRangeConditions}
            invalidCerts={invalidCerts}
          />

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
                <dd className="mt-0.5 flex flex-wrap items-center gap-2">
                  <AddressText address={batch.custodian} />
                  {batch.pendingCustodian !== ZeroAddress && (
                    <span className="inline-flex flex-wrap items-center gap-1 text-xs text-amber-800">
                      (Đang chuyển tới <AddressText address={batch.pendingCustodian} />)
                    </span>
                  )}
                </dd>
              </div>
              {bottle.status === 1 && (
                <div className="col-span-2 sm:col-span-3">
                  <dt className="text-stone-500">Thông tin bán lẻ</dt>
                  <dd className="mt-0.5 flex flex-wrap items-center gap-1.5 text-stone-800">
                    <span>Bán lúc {formatDateTime(bottle.soldAt)} bởi</span>
                    <AddressText address={bottle.soldBy} roleLabel="Nhà bán lẻ" />
                  </dd>
                </div>
              )}
            </dl>

            {metadata && (
              <div className="space-y-2 border-t border-stone-100 pt-4 text-xs sm:text-sm">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h3 className="font-semibold text-stone-800">Thông tin mô tả (off-chain)</h3>
                  <span
                    className={`rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${
                      metadataStatus === "mismatch"
                        ? "bg-red-100 text-red-800"
                        : "bg-emerald-100 text-emerald-800"
                    }`}
                  >
                    {metadataStatus === "mismatch" ? "Sai lệch hash" : "Hash toàn vẹn"}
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
                      <div className="flex flex-wrap items-center gap-1.5 text-stone-600">
                        <span>Cơ quan cấp:</span>
                        <AddressText address={cert.certifier} roleLabel="Cơ quan kiểm định" />
                      </div>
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

          {/* 6. Timeline vòng đời (T5.3) */}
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

            <Timeline entries={timeline} />
          </section>
        </>
      )}
    </div>
  );
}
