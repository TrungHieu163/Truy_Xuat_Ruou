import { useCallback, useEffect, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { AddressText } from "../components/AddressText";
import { BatchWarnings } from "../components/BatchWarnings";
import { StageStepper } from "../components/StageStepper";
import { Timeline } from "../components/Timeline";
import { WineBottleArt } from "../components/WineBottleArt";
import { useContract } from "../hooks/useContract";
import { formatShortAddress } from "../lib/chain";
import { decodeContractError } from "../lib/errors";
import {
  formatAbv,
  formatDateTime,
  formatShortHash,
  formatTemperature,
  getStageLabel,
} from "../lib/format";
import {
  fetchBatchHistory,
  verifyOffchainMetadata,
  type ConditionEntry,
  type OffchainMetadata,
  type TimelineEntry,
} from "../lib/traceability";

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
  issuedAt: number;
  expiresAt: number;
  revoked: boolean;
  isValid: boolean;
}

const ZERO_ADDRESS = "0x0000000000000000000000000000000000000000";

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
        if (!active) return;
        setBatch(parsedBatch);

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
            const valid = (await readContract.isCertificationValid(
              numericId,
              BigInt(idx),
            )) as boolean;
            return {
              index: idx,
              certifier: String(c.certifier),
              name: String(c.name),
              docHash: String(c.docHash),
              issuedAt: Number(c.issuedAt),
              expiresAt: Number(c.expiresAt),
              revoked: Boolean(c.revoked),
              isValid: valid,
            };
          }),
        );

        const [metadataResult, history] = await Promise.all([
          verifyOffchainMetadata(parsedBatch.metadataURI, parsedBatch.metadataHash),
          fetchBatchHistory(readContract, readProvider, deployment.deploymentBlock, numericId),
        ]);

        if (active) {
          setCerts(certItems);
          setMetadata(metadataResult.metadata);
          setMetadataMatch(metadataResult.status);
          setRecallReason(history.recallReason);
          setTimeline(history.timeline);
          setConditions(history.conditions);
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
      <div className="rounded-2xl border border-stone-200 bg-white p-6 text-sm text-stone-600">
        Đang tải cấu hình hợp đồng...
      </div>
    );
  }

  if (contractError || !deployment) {
    return (
      <div className="mx-auto max-w-lg rounded-2xl border border-red-200 bg-red-50 p-6 text-center">
        <h1 className="text-lg font-bold text-red-900">Chưa triển khai contract</h1>
        <p className="mt-2 text-sm text-red-800">
          {contractError ?? "Không tìm thấy tệp /deployment.json."}
        </p>
        <button
          type="button"
          onClick={reloadContract}
          className="mt-4 cursor-pointer rounded-lg bg-red-800 px-4 py-2 text-sm font-medium text-white"
        >
          Thử tải lại
        </button>
      </div>
    );
  }

  if (isLoading) {
    return (
      <div className="grid gap-6 lg:grid-cols-12">
        <div className="h-96 animate-pulse rounded-2xl bg-stone-200/70 lg:col-span-4" />
        <div className="h-96 animate-pulse rounded-2xl bg-stone-200/70 lg:col-span-8" />
      </div>
    );
  }

  if (error || !batch) {
    return (
      <div className="mx-auto max-w-lg rounded-2xl border border-red-200 bg-red-50 p-6 text-center">
        <h1 className="text-lg font-bold text-red-900">Không tải được lô #{batchId}</h1>
        <p className="mt-2 text-sm text-red-800">{error ?? "Lô rượu không tồn tại."}</p>
        <div className="mt-4 flex justify-center gap-3">
          <Link to="/" className="rounded-lg bg-wine-800 px-4 py-2 text-sm font-medium text-white">
            Về trang chủ
          </Link>
          <button
            type="button"
            onClick={() => void loadBatchDetail()}
            className="cursor-pointer rounded-lg border border-stone-300 bg-white px-4 py-2 text-sm font-medium text-stone-700"
          >
            Thử lại
          </button>
        </div>
      </div>
    );
  }

  const outOfRangeConditions = conditions.filter((c) => c.outOfRange);
  const invalidCerts = certs.filter((c) => !c.isValid);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
        <Link to="/" className="font-medium text-stone-600 hover:text-wine-800">
          ← Quay lại danh sách
        </Link>
        <span className="text-xs text-stone-500">Ngày tạo: {formatDateTime(batch.createdAt)}</span>
      </div>

      {batch.recalled && (
        <div role="alert" className="rounded-2xl border border-red-300 bg-red-50 p-4 text-red-950">
          <p className="font-bold">Lô rượu này đã bị thu hồi (Recalled)</p>
          {recallReason && <p className="mt-1 text-sm">Lý do: {recallReason}</p>}
        </div>
      )}

      <div className="grid items-start gap-6 lg:grid-cols-12">
        <div className="rounded-2xl border border-stone-200 bg-white p-3 lg:col-span-4">
          <WineBottleArt
            src={metadata?.images?.[0]}
            alt={batch.name}
            vintage={batch.vintage}
            appellation={batch.appellation}
            className="aspect-[3/3.6]"
          />
        </div>

        <div className="space-y-5 lg:col-span-8">
          <section className="space-y-5 rounded-2xl border border-stone-200 bg-white p-6">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <p className="text-xs font-medium text-stone-500">
                  Lô #{batch.id.toString()} • {batch.appellation}
                </p>
                <h1 className="mt-1 text-2xl font-bold text-stone-900">{batch.name}</h1>
                {metadata?.producer?.name && (
                  <p className="mt-1 text-sm text-stone-500">{metadata.producer.name}</p>
                )}
              </div>
              <span
                className={`rounded-lg px-3 py-1 text-xs font-semibold ${
                  batch.recalled
                    ? "bg-red-50 text-red-700"
                    : batch.stage === 3
                      ? "bg-emerald-50 text-emerald-700"
                      : "bg-amber-50 text-amber-800"
                }`}
              >
                {batch.recalled ? "Đã thu hồi" : getStageLabel(batch.stage)}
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
                <dt className="text-xs text-stone-500">Số chai</dt>
                <dd className="mt-0.5 font-semibold text-stone-900">
                  {batch.registeredBottles}/{batch.totalBottles}
                </dd>
              </div>
            </dl>

            <div>
              <p className="mb-2 text-xs font-medium text-stone-500">Giai đoạn sản xuất</p>
              <StageStepper currentStage={batch.stage} recalled={batch.recalled} />
            </div>

            <details className="rounded-xl bg-stone-50 px-4 py-3 text-xs text-stone-600">
              <summary className="cursor-pointer font-medium text-stone-700 hover:text-stone-900">
                Thông tin quyền giữ hàng &amp; bằng chứng Blockchain
              </summary>
              <dl className="mt-3 space-y-2 border-t border-stone-200/70 pt-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <dt>Nhà sản xuất:</dt>
                  <dd>
                    <AddressText address={batch.producer} roleLabel="Nhà sản xuất" />
                  </dd>
                </div>
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <dt>Bên đang giữ hàng:</dt>
                  <dd>
                    <AddressText address={batch.custodian} />
                  </dd>
                </div>
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <dt>Vận chuyển:</dt>
                  <dd>
                    {batch.pendingCustodian === ZERO_ADDRESS ? (
                      "Không đang vận chuyển"
                    ) : (
                      <span className="inline-flex flex-wrap items-center gap-1">
                        Đang gửi tới <AddressText address={batch.pendingCustodian} />
                      </span>
                    )}
                  </dd>
                </div>
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <dt>Hash metadata:</dt>
                  <dd className="font-mono" title={batch.metadataHash}>
                    {formatShortHash(batch.metadataHash)}
                  </dd>
                </div>
              </dl>
            </details>
          </section>

          <BatchWarnings
            metadataStatus={metadataMatch}
            metadataURI={batch.metadataURI}
            outOfRangeConditions={outOfRangeConditions}
            invalidCerts={invalidCerts}
          />
        </div>
      </div>

      <div className="grid gap-6 lg:grid-cols-12">
        <section className="space-y-3 rounded-2xl border border-stone-200 bg-white p-5 lg:col-span-5">
          <h2 className="text-base font-bold text-stone-900">
            Chứng nhận kiểm định ({certs.length})
          </h2>
          {certs.length === 0 ? (
            <p className="text-sm text-stone-500">Chưa có chứng nhận nào.</p>
          ) : (
            <div className="space-y-2.5">
              {certs.map((cert) => (
                <div
                  key={cert.index}
                  className="rounded-xl border border-stone-200/80 bg-stone-50/70 p-3.5 text-xs"
                >
                  <div className="flex items-start justify-between gap-2">
                    <p className="text-sm font-semibold text-stone-900">{cert.name}</p>
                    <span
                      className={`shrink-0 rounded-md px-2 py-0.5 font-medium ${
                        cert.revoked
                          ? "bg-red-50 text-red-700"
                          : cert.isValid
                            ? "bg-emerald-50 text-emerald-800"
                            : "bg-amber-50 text-amber-800"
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
                    {cert.expiresAt === 0 ? "Không hết hạn" : formatDateTime(cert.expiresAt)}
                  </p>
                </div>
              ))}
            </div>
          )}
        </section>

        <section className="space-y-3 rounded-2xl border border-stone-200 bg-white p-5 lg:col-span-7">
          <h2 className="text-base font-bold text-stone-900">
            Điều kiện bảo quản ({conditions.length})
          </h2>
          {conditions.length === 0 ? (
            <p className="text-sm text-stone-500">Chưa có bản ghi điều kiện bảo quản nào.</p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[480px] border-collapse text-left text-xs sm:text-sm">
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
      </div>

      <section className="space-y-3 rounded-2xl border border-stone-200 bg-white p-5">
        <h2 className="text-base font-bold text-stone-900">
          Lịch sử vòng đời ({timeline.length} sự kiện)
        </h2>
        <Timeline entries={timeline} />
      </section>
    </div>
  );
}
