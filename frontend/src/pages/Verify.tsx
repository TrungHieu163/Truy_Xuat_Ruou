import { useEffect, useState, type FormEvent } from "react";
import { ZeroAddress } from "ethers";
import { Link, useParams } from "react-router-dom";
import { AddressText } from "../components/AddressText";
import { BatchWarnings } from "../components/BatchWarnings";
import { StageStepper } from "../components/StageStepper";
import { Timeline } from "../components/Timeline";
import { WineBottleArt } from "../components/WineBottleArt";
import { useContract } from "../hooks/useContract";
import { decodeContractError } from "../lib/errors";
import {
  formatAbv,
  formatDateTime,
  formatShortHash,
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
    subtitle: "Mã bí mật trùng khớp với dữ liệu gốc trên blockchain.",
    icon: "✓",
    styleClass: "border-emerald-300 bg-emerald-50 text-emerald-950",
  },
  1: {
    title: "Nghi giả — mã không khớp",
    subtitle: "Mã bí mật không khớp với chai rượu này. Vui lòng kiểm tra lại.",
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
    subtitle: "ID chai này chưa được đăng ký trên hệ thống.",
    icon: "?",
    styleClass: "border-stone-300 bg-stone-100 text-stone-900",
  },
};

export function Verify() {
  const { bottleId } = useParams<{ bottleId: string }>();
  return <VerifyContent key={bottleId ?? "empty"} bottleId={bottleId} />;
}

function VerifyContent({ bottleId }: { bottleId?: string }) {
  const {
    deployment,
    readContract,
    readProvider,
    isLoading: isContractLoading,
    error: contractError,
  } = useContract();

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

  const handleVerifySecret = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!readContract || !bottleId || !isValidBottleId) return;

    setVerifyState({ kind: "loading" });
    try {
      const result = Number(
        await (readContract.verifyBottle(
          BigInt(bottleId),
          secretInput.trim().toLowerCase(),
        ) as Promise<bigint>),
      );
      setVerifyState({ kind: "result", code: result });
    } catch (err) {
      const decoded = decodeContractError(err, deployment?.abi);
      setVerifyState({ kind: "error", message: decoded.message });
    }
  };

  if (!isValidBottleId) {
    return (
      <div className="mx-auto max-w-lg rounded-2xl border border-stone-200 bg-white p-6 text-center">
        <h1 className="text-lg font-bold text-stone-900">ID chai không hợp lệ</h1>
        <p className="mt-2 text-sm text-stone-600">
          Vui lòng nhập ID chai là số nguyên dương (ví dụ: 1).
        </p>
        <Link
          to="/"
          className="mt-4 inline-block rounded-lg bg-wine-800 px-4 py-2 text-sm font-medium text-white"
        >
          Về trang chủ
        </Link>
      </div>
    );
  }

  if (isContractLoading) {
    return (
      <div className="rounded-2xl border border-stone-200 bg-white p-6 text-sm text-stone-600">
        Đang tải dữ liệu...
      </div>
    );
  }

  if (contractError || !deployment) {
    return (
      <div className="mx-auto max-w-lg rounded-2xl border border-red-200 bg-red-50 p-6 text-center">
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
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
        <Link to="/" className="font-medium text-stone-600 hover:text-wine-800">
          ← Quay lại danh sách
        </Link>
        {batch && (
          <Link to={`/batch/${batch.id}`} className="font-medium text-wine-800 hover:underline">
            Xem hồ sơ lô #{batch.id} →
          </Link>
        )}
      </div>

      {resultBanner && (
        <section
          role="status"
          className={`flex items-start gap-3.5 rounded-2xl border p-4 sm:p-5 ${resultBanner.styleClass}`}
        >
          <span
            aria-hidden="true"
            className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full border border-current text-base font-bold"
          >
            {resultBanner.icon}
          </span>
          <div className="space-y-1">
            <h1 className="text-lg font-bold">{resultBanner.title}</h1>
            <p className="text-sm">{resultBanner.subtitle}</p>
            {((verifyState.kind === "result" && verifyState.code === 2) || batch?.recalled) &&
              recallReason && (
                <p className="text-sm font-semibold">Lý do thu hồi: {recallReason}</p>
              )}
          </div>
        </section>
      )}

      {reportError && (
        <div role="alert" className="rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-800">
          {reportError}
        </div>
      )}

      {isLoadingReport && (
        <div className="grid gap-6 lg:grid-cols-12">
          <div className="h-96 animate-pulse rounded-2xl bg-stone-200/70 lg:col-span-4" />
          <div className="h-96 animate-pulse rounded-2xl bg-stone-200/70 lg:col-span-8" />
        </div>
      )}

      {!isLoadingReport && !notFound && bottle && batch && (
        <>
          <div className="grid items-start gap-6 lg:grid-cols-12">
            {/* Cột trái: Ảnh sạch + ô nhập mã bí mật */}
            <div className="space-y-4 lg:col-span-4">
              <div className="rounded-2xl border border-stone-200 bg-white p-3">
                <WineBottleArt
                  src={metadata?.images?.[0]}
                  alt={batch.name}
                  vintage={batch.vintage}
                  appellation={batch.appellation}
                  className="aspect-[3/3.6]"
                />
              </div>

              <section className="rounded-2xl border border-stone-200 bg-white p-5">
                <h2 className="text-sm font-bold text-stone-900">Xác thực mã bí mật</h2>
                <p className="mt-1 text-xs text-stone-500">
                  Nhập mã in dưới tem cào trên chai để kiểm tra chính hãng (miễn phí, không cần ví).
                </p>
                <form onSubmit={(e) => void handleVerifySecret(e)} className="mt-3 space-y-2.5">
                  <input
                    id="secret-code"
                    type="text"
                    autoComplete="off"
                    aria-label="Mã bí mật trên tem chai"
                    value={secretInput}
                    onChange={(e) => setSecretInput(e.target.value)}
                    placeholder="Nhập mã dưới tem..."
                    className="w-full rounded-lg border border-stone-300 bg-white px-3.5 py-2 font-mono text-sm text-stone-900 focus:border-wine-800 focus:outline-none focus:ring-2 focus:ring-wine-100"
                  />
                  <button
                    type="submit"
                    disabled={verifyState.kind === "loading" || secretInput.length === 0}
                    className="w-full cursor-pointer rounded-lg bg-wine-800 px-4 py-2.5 text-sm font-medium text-white transition hover:bg-wine-700 disabled:opacity-50"
                  >
                    {verifyState.kind === "loading" ? "Đang kiểm tra..." : "Kiểm tra chính hãng"}
                  </button>
                  {verifyState.kind === "error" && (
                    <p className="text-xs font-medium text-red-700">{verifyState.message}</p>
                  )}
                </form>
              </section>
            </div>

            {/* Cột phải: Thông tin rượu rõ ràng */}
            <div className="space-y-5 lg:col-span-8">
              <section className="space-y-5 rounded-2xl border border-stone-200 bg-white p-6">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <p className="text-xs font-medium text-stone-500">
                      Chai #{bottleId} • Lô #{batch.id} • {batch.appellation}
                    </p>
                    <h2 className="mt-1 text-2xl font-bold text-stone-900">{batch.name}</h2>
                    {metadata?.producer?.name && (
                      <p className="mt-1 text-sm text-stone-500">{metadata.producer.name}</p>
                    )}
                  </div>
                  <span
                    className={`rounded-lg px-3 py-1 text-xs font-semibold ${
                      bottle.status === 1
                        ? "bg-emerald-50 text-emerald-800"
                        : "bg-amber-50 text-amber-800"
                    }`}
                  >
                    {getBottleStatusLabel(bottle.status)}
                  </span>
                </div>

                {metadata?.tastingNotes && (
                  <p className="text-sm leading-relaxed text-stone-600">{metadata.tastingNotes}</p>
                )}

                <dl className="grid grid-cols-2 gap-4 border-y border-stone-100 py-4 text-sm sm:grid-cols-4">
                  <div>
                    <dt className="text-xs text-stone-500">Niên vụ</dt>
                    <dd className="mt-0.5 font-semibold text-stone-900">{batch.vintage}</dd>
                  </div>
                  <div>
                    <dt className="text-xs text-stone-500">Nồng độ cồn</dt>
                    <dd className="mt-0.5 font-semibold text-stone-900">
                      {formatAbv(batch.abvDeciPercent)}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-xs text-stone-500">Dung tích</dt>
                    <dd className="mt-0.5 font-semibold text-stone-900">{batch.volumeMl} ml</dd>
                  </div>
                  <div>
                    <dt className="text-xs text-stone-500">Giống nho</dt>
                    <dd className="mt-0.5 font-semibold text-stone-900">{batch.grapeVariety}</dd>
                  </div>
                </dl>

                <div>
                  <p className="mb-2 text-xs font-medium text-stone-500">Tiến độ sản xuất</p>
                  <StageStepper currentStage={batch.stage} recalled={batch.recalled} />
                </div>

                <details className="rounded-xl bg-stone-50 px-4 py-3 text-xs text-stone-600">
                  <summary className="cursor-pointer font-medium text-stone-700 hover:text-stone-900">
                    Bằng chứng kỹ thuật trên Blockchain
                  </summary>
                  <dl className="mt-3 space-y-2 border-t border-stone-200/70 pt-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <dt>Bên đang giữ hàng:</dt>
                      <dd className="flex flex-wrap items-center gap-1.5">
                        <AddressText address={batch.custodian} />
                        {batch.pendingCustodian !== ZeroAddress && (
                          <span className="text-amber-800">
                            (đang chuyển tới <AddressText address={batch.pendingCustodian} />)
                          </span>
                        )}
                      </dd>
                    </div>
                    {bottle.status === 1 && (
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <dt>Bán lẻ:</dt>
                        <dd className="flex flex-wrap items-center gap-1.5">
                          <span>{formatDateTime(bottle.soldAt)} bởi</span>
                          <AddressText address={bottle.soldBy} roleLabel="Nhà bán lẻ" />
                        </dd>
                      </div>
                    )}
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <dt>Hash mã bí mật:</dt>
                      <dd className="font-mono" title={bottle.codeHash}>
                        {formatShortHash(bottle.codeHash)}
                      </dd>
                    </div>
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <dt>Toàn vẹn metadata:</dt>
                      <dd>
                        {metadataStatus === "matched"
                          ? "Khớp hash on-chain"
                          : metadataStatus === "mismatch"
                            ? "Sai lệch hash"
                            : "Không tải được"}
                      </dd>
                    </div>
                  </dl>
                </details>
              </section>

              <BatchWarnings
                bottleStatus={bottle.status}
                metadataStatus={metadataStatus}
                metadataURI={batch.metadataURI}
                outOfRangeConditions={outOfRangeConditions}
                invalidCerts={invalidCerts}
              />
            </div>
          </div>

          <div className="grid gap-6 lg:grid-cols-12">
            <section className="space-y-3 rounded-2xl border border-stone-200 bg-white p-5 lg:col-span-5">
              <h2 className="text-base font-bold text-stone-900">
                Chứng nhận kiểm định ({certifications.length})
              </h2>
              {certifications.length === 0 ? (
                <p className="text-sm text-stone-500">Chưa có chứng nhận nào.</p>
              ) : (
                <div className="space-y-2.5">
                  {certifications.map((cert) => (
                    <div
                      key={cert.index}
                      className="rounded-xl border border-stone-200/80 bg-stone-50/70 p-3.5 text-xs"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <p className="text-sm font-semibold text-stone-900">{cert.name}</p>
                        <span
                          className={`shrink-0 rounded-md px-2 py-0.5 font-medium ${
                            cert.isValid
                              ? "bg-emerald-50 text-emerald-800"
                              : "bg-red-50 text-red-700"
                          }`}
                        >
                          {cert.revoked ? "Đã thu hồi" : cert.isValid ? "Còn hiệu lực" : "Hết hạn"}
                        </span>
                      </div>
                      <div className="mt-1.5 flex flex-wrap items-center gap-1 text-stone-600">
                        <span>Cấp bởi:</span>
                        <AddressText address={cert.certifier} roleLabel="Kiểm định" />
                      </div>
                      <p className="mt-1 text-stone-500">
                        {formatDateTime(cert.issuedAt)} • Hạn:{" "}
                        {cert.expiresAt === 0 ? "Không thời hạn" : formatDateTime(cert.expiresAt)}
                      </p>
                    </div>
                  ))}
                </div>
              )}
            </section>

            <section className="space-y-3 rounded-2xl border border-stone-200 bg-white p-5 lg:col-span-7">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 className="text-base font-bold text-stone-900">
                  Lịch sử vòng đời ({timeline.length})
                </h2>
                <Link
                  to={`/batch/${batch.id}`}
                  className="text-xs font-medium text-wine-800 hover:underline"
                >
                  Xem điều kiện bảo quản →
                </Link>
              </div>
              <Timeline entries={timeline} />
            </section>
          </div>
        </>
      )}
    </div>
  );
}
