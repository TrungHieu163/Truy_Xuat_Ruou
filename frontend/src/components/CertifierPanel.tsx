import { useCallback, useEffect, useState, type ChangeEvent } from "react";
import { Link } from "react-router-dom";
import {
  keccak256,
  toUtf8Bytes,
  type Contract,
  type ContractTransactionResponse,
  type InterfaceAbi,
} from "ethers";
import { TxButton } from "./TxButton";
import { formatShortAddress } from "../lib/chain";
import { formatDateTime, formatShortHash, getStageLabel } from "../lib/format";

interface CertifierPanelProps {
  account: string;
  isAdmin: boolean;
  readContract: Contract | null;
  writeContract: Contract | null;
  abi: InterfaceAbi;
}

interface BatchOption {
  id: bigint;
  name: string;
  vintage: number;
  stage: number;
  recalled: boolean;
}

interface CertItem {
  index: number;
  certifier: string;
  name: string;
  docHash: string;
  issuedAt: bigint;
  expiresAt: bigint;
  revoked: boolean;
  isValid: boolean;
}

const BYTES32_REGEX = /^0x[0-9a-fA-F]{64}$/;

function getUtf8ByteLength(value: string): number {
  return new TextEncoder().encode(value).length;
}

export function CertifierPanel({
  account,
  isAdmin,
  readContract,
  writeContract,
  abi,
}: CertifierPanelProps) {
  const [batches, setBatches] = useState<BatchOption[]>([]);
  const [loadingBatches, setLoadingBatches] = useState(false);
  const [batchReloadToken, setBatchReloadToken] = useState(0);
  const [selectedBatchId, setSelectedBatchId] = useState("");

  const [certName, setCertName] = useState("");
  const [docHash, setDocHash] = useState("");
  const [expiresAtInput, setExpiresAtInput] = useState("");
  const [hashSourceNote, setHashSourceNote] = useState<string | null>(null);

  const [certs, setCerts] = useState<CertItem[]>([]);
  const [loadingCerts, setLoadingCerts] = useState(false);
  const [certReloadToken, setCertReloadToken] = useState(0);
  const [revokeReasons, setRevokeReasons] = useState<Record<number, string>>({});

  useEffect(() => {
    let active = true;

    async function fetchBatches() {
      if (!readContract) return;
      if (active) setLoadingBatches(true);
      try {
        const total = (await readContract.batchCount()) as bigint;
        const list: BatchOption[] = [];
        for (let id = 1n; id <= total; id++) {
          const b = await readContract.getBatch(id);
          list.push({
            id: BigInt(b.id),
            name: String(b.name),
            vintage: Number(b.vintage),
            stage: Number(b.stage),
            recalled: Boolean(b.recalled),
          });
        }
        if (active) {
          setBatches(list);
          setSelectedBatchId((prev) => prev || (list[0]?.id.toString() ?? ""));
        }
      } catch {
        if (active) setBatches([]);
      } finally {
        if (active) setLoadingBatches(false);
      }
    }

    void fetchBatches();
    return () => {
      active = false;
    };
  }, [readContract, batchReloadToken]);

  useEffect(() => {
    let active = true;

    async function fetchCertifications() {
      if (
        !readContract ||
        !/^\d+$/.test(selectedBatchId.trim()) ||
        BigInt(selectedBatchId.trim()) <= 0n
      ) {
        if (active) {
          setCerts([]);
          setLoadingCerts(false);
        }
        return;
      }

      const batchId = BigInt(selectedBatchId.trim());
      if (active) setLoadingCerts(true);
      try {
        const rawCerts = (await readContract.getCertifications(batchId)) as Array<{
          certifier: string;
          name: string;
          docHash: string;
          issuedAt: bigint;
          expiresAt: bigint;
          revoked: boolean;
        }>;

        const items = await Promise.all(
          rawCerts.map(async (c, idx) => {
            const valid = (await readContract.isCertificationValid(batchId, BigInt(idx))) as boolean;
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

        if (active) setCerts(items);
      } catch {
        if (active) setCerts([]);
      } finally {
        if (active) setLoadingCerts(false);
      }
    }

    void fetchCertifications();
    return () => {
      active = false;
    };
  }, [readContract, selectedBatchId, certReloadToken]);

  const loadBatches = useCallback(() => setBatchReloadToken((v) => v + 1), []);
  const loadCertifications = useCallback(() => setCertReloadToken((v) => v + 1), []);

  const handleFileHash = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (!file) return;
    const buffer = await file.arrayBuffer();
    const hash = keccak256(new Uint8Array(buffer));
    setDocHash(hash);
    setHashSourceNote(`Đã tính keccak256 từ tệp "${file.name}" (${file.size} bytes).`);
  };

  const selectedBatch = batches.find((b) => b.id.toString() === selectedBatchId.trim()) ?? null;
  const trimmedName = certName.trim();
  const nameByteLen = getUtf8ByteLength(trimmedName);
  const trimmedHash = docHash.trim();
  const isDocHashValid =
    BYTES32_REGEX.test(trimmedHash) &&
    trimmedHash !== "0x0000000000000000000000000000000000000000000000000000000000000000";

  const parsedExpiresAt = expiresAtInput
    ? BigInt(Math.floor(new Date(expiresAtInput).getTime() / 1000))
    : 0n;

  const canIssue =
    Boolean(writeContract) &&
    selectedBatch !== null &&
    !selectedBatch.recalled &&
    trimmedName.length > 0 &&
    nameByteLen <= 128 &&
    isDocHashValid;

  return (
    <div className="space-y-8">
      {/* Chọn lô rượu */}
      <section className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-lg font-bold text-wine-950">Quản lý chứng nhận lô rượu (FR-05)</h2>
            <p className="mt-1 text-sm text-stone-600">
              Chọn lô rượu để cấp chứng nhận mới hoặc thu hồi chứng nhận đã cấp.
            </p>
          </div>
          <button
            type="button"
            onClick={() => void loadBatches()}
            disabled={loadingBatches}
            className="cursor-pointer rounded-lg border border-stone-300 px-3 py-1.5 text-xs font-medium text-stone-700 hover:bg-stone-100 disabled:opacity-50"
          >
            {loadingBatches ? "Đang tải..." : "Tải lại lô"}
          </button>
        </div>

        {batches.length === 0 ? (
          <div className="rounded-xl border border-stone-200 bg-stone-50 p-4 text-sm text-stone-600">
            Chưa có lô rượu nào trên chain. Nhà sản xuất (Producer) cần tạo lô trước.
          </div>
        ) : (
          <div className="flex flex-wrap items-center gap-3">
            <select
              aria-label="Chọn lô rượu"
              value={selectedBatchId}
              onChange={(e) => setSelectedBatchId(e.target.value)}
              className="min-w-[260px] flex-1 rounded-lg border border-stone-300 bg-white px-3 py-2 text-sm text-stone-900 focus:border-wine-800 focus:outline-none focus:ring-2 focus:ring-wine-100"
            >
              {batches.map((b) => (
                <option key={b.id.toString()} value={b.id.toString()}>
                  #{b.id.toString()} — {b.name} ({b.vintage}) [
                  {b.recalled ? "ĐÃ THU HỒI" : getStageLabel(b.stage)}]
                </option>
              ))}
            </select>
            {selectedBatch && (
              <Link
                to={`/batch/${selectedBatch.id.toString()}`}
                className="text-sm font-medium text-wine-800 underline"
              >
                Xem chi tiết lô #{selectedBatch.id.toString()}
              </Link>
            )}
          </div>
        )}
      </section>

      {/* Form cấp chứng nhận */}
      {selectedBatch && (
        <section className="space-y-4 rounded-xl border border-stone-200 bg-cream/60 p-5">
          <h3 className="text-base font-bold text-wine-950">
            Cấp chứng nhận cho lô #{selectedBatch.id.toString()}
          </h3>

          {selectedBatch.recalled && (
            <div role="alert" className="rounded-lg border border-red-200 bg-red-50 p-3 text-xs font-medium text-red-800">
              Lô này đã bị thu hồi (recalled) nên không thể cấp thêm chứng nhận mới. Bạn vẫn có thể
              thu hồi các chứng nhận cũ bên dưới.
            </div>
          )}

          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label htmlFor="cert-name" className="block text-sm font-medium text-stone-800">
                Tên chứng nhận ({nameByteLen}/128 bytes)
              </label>
              <input
                id="cert-name"
                type="text"
                value={certName}
                onChange={(e) => setCertName(e.target.value)}
                placeholder='Ví dụ: "Organic", "Appellation Verified"'
                className="mt-1.5 w-full rounded-lg border border-stone-300 bg-white px-3 py-2 text-sm text-stone-900 focus:border-wine-800 focus:outline-none focus:ring-2 focus:ring-wine-100"
              />
            </div>

            <div>
              <label htmlFor="cert-expires" className="block text-sm font-medium text-stone-800">
                Ngày hết hạn (để trống = không hết hạn)
              </label>
              <input
                id="cert-expires"
                type="datetime-local"
                value={expiresAtInput}
                onChange={(e) => setExpiresAtInput(e.target.value)}
                className="mt-1.5 w-full rounded-lg border border-stone-300 bg-white px-3 py-2 text-sm text-stone-900 focus:border-wine-800 focus:outline-none focus:ring-2 focus:ring-wine-100"
              />
            </div>
          </div>

          <div className="space-y-2">
            <label htmlFor="cert-dochash" className="block text-sm font-medium text-stone-800">
              Hash tài liệu kiểm định (keccak256 — bytes32)
            </label>
            <input
              id="cert-dochash"
              type="text"
              value={docHash}
              onChange={(e) => {
                setDocHash(e.target.value);
                setHashSourceNote(null);
              }}
              placeholder="0x... (64 ký tự hex)"
              className="w-full rounded-lg border border-stone-300 bg-white px-3 py-2 font-mono text-xs text-stone-900 focus:border-wine-800 focus:outline-none focus:ring-2 focus:ring-wine-100"
            />
            <div className="flex flex-wrap items-center gap-3 text-xs">
              <label className="cursor-pointer font-medium text-wine-800 underline">
                Chọn tệp PDF/JSON để tự tính hash
                <input type="file" className="hidden" onChange={(e) => void handleFileHash(e)} />
              </label>
              <button
                type="button"
                onClick={() => {
                  const sample = keccak256(
                    toUtf8Bytes(`lab-report-batch-${selectedBatch.id.toString()}-${Date.now()}`),
                  );
                  setDocHash(sample);
                  setHashSourceNote("Đã sinh hash mẫu từ mã báo cáo kiểm định.");
                }}
                className="cursor-pointer text-stone-600 underline hover:text-stone-900"
              >
                Sinh hash mẫu nhanh
              </button>
            </div>
            {hashSourceNote && <p className="text-xs text-emerald-800">{hashSourceNote}</p>}
            {trimmedHash.length > 0 && !isDocHashValid && (
              <p className="text-xs font-medium text-red-700">
                Hash phải là bytes32 hợp lệ (0x + 64 ký tự hex, khác 0x00...00).
              </p>
            )}
          </div>

          <TxButton
            label="Cấp chứng nhận"
            pendingLabel="Đang cấp chứng nhận..."
            abi={abi}
            disabled={!canIssue}
            onExecute={async () => {
              if (!writeContract) throw new Error("Ví chưa sẵn sàng.");
              return writeContract.issueCertification(
                selectedBatch.id,
                trimmedName,
                trimmedHash,
                parsedExpiresAt,
              ) as Promise<ContractTransactionResponse>;
            }}
            onSuccess={async () => {
              setCertName("");
              setDocHash("");
              setExpiresAtInput("");
              setHashSourceNote(null);
              await loadCertifications();
            }}
          />
        </section>
      )}

      {/* Danh sách chứng nhận của lô & nút thu hồi */}
      {selectedBatch && (
        <section className="space-y-3">
          <h3 className="text-base font-bold text-wine-950">
            Chứng nhận đã cấp cho lô #{selectedBatch.id.toString()} ({certs.length})
          </h3>

          {loadingCerts ? (
            <p className="text-sm text-stone-600">Đang tải danh sách chứng nhận...</p>
          ) : certs.length === 0 ? (
            <p className="text-sm text-stone-500">Lô này chưa có chứng nhận nào.</p>
          ) : (
            <div className="space-y-3">
              {certs.map((cert) => {
                const canRevoke =
                  !cert.revoked &&
                  (cert.certifier.toLowerCase() === account.toLowerCase() || isAdmin);
                const reasonText = revokeReasons[cert.index] ?? "";
                const reasonValid =
                  reasonText.trim().length > 0 && getUtf8ByteLength(reasonText.trim()) <= 128;

                return (
                  <div
                    key={cert.index}
                    className="space-y-3 rounded-xl border border-stone-200 bg-white p-4"
                  >
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <div>
                        <p className="font-semibold text-stone-900">
                          #{cert.index} — {cert.name}
                        </p>
                        <p className="mt-0.5 text-xs text-stone-600">
                          Cơ quan cấp:{" "}
                          <span className="font-mono">{formatShortAddress(cert.certifier)}</span> •
                          Tài liệu:{" "}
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
                        {cert.revoked
                          ? "Đã thu hồi"
                          : cert.isValid
                            ? "Còn hiệu lực"
                            : "Đã hết hạn"}
                      </span>
                    </div>

                    {canRevoke && (
                      <div className="flex flex-col gap-2 border-t border-stone-100 pt-3 sm:flex-row sm:items-start">
                        <input
                          type="text"
                          value={reasonText}
                          onChange={(e) =>
                            setRevokeReasons((prev) => ({
                              ...prev,
                              [cert.index]: e.target.value,
                            }))
                          }
                          placeholder="Nhập lý do thu hồi chứng nhận..."
                          className="flex-1 rounded-lg border border-stone-300 px-3 py-1.5 text-xs text-stone-900 focus:border-wine-800 focus:outline-none focus:ring-2 focus:ring-wine-100"
                        />
                        <TxButton
                          label="Thu hồi"
                          pendingLabel="Đang thu hồi..."
                          variant="danger"
                          abi={abi}
                          disabled={!writeContract || !reasonValid}
                          onExecute={async () => {
                            if (!writeContract) throw new Error("Ví chưa sẵn sàng.");
                            return writeContract.revokeCertification(
                              selectedBatch.id,
                              BigInt(cert.index),
                              reasonText.trim(),
                            ) as Promise<ContractTransactionResponse>;
                          }}
                          onSuccess={async () => {
                            setRevokeReasons((prev) => ({ ...prev, [cert.index]: "" }));
                            await loadCertifications();
                          }}
                        />
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </section>
      )}
    </div>
  );
}
