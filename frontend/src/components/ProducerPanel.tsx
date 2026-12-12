import { useCallback, useEffect, useState, type ChangeEvent } from "react";
import { isAddress, keccak256, ZeroAddress, type Contract, type InterfaceAbi } from "ethers";
import { Link } from "react-router-dom";
import { AddressText } from "./AddressText";
import { QRCard } from "./QRCard";
import { StageStepper } from "./StageStepper";
import { TxButton } from "./TxButton";
import { formatShortAddress } from "../lib/chain";
import { formatAbv, formatDateTime } from "../lib/format";
import { getUtf8ByteLength } from "../lib/traceability";

interface ProducerPanelProps {
  account: string;
  readContract: Contract | null;
  writeContract: Contract | null;
  abi?: InterfaceAbi;
  deploymentBlock: number;
}

interface ProducerBatchItem {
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
  bottleIds: number[];
}

const SAMPLE_METADATA_FILES = [
  { label: "Grand Reserve 2018 (/metadata/grand-cru-2018.json)", uri: "/metadata/grand-cru-2018.json" },
  { label: "Valmont Heritage 2020 (/metadata/valmont-heritage-2020.json)", uri: "/metadata/valmont-heritage-2020.json" },
  { label: "Solenne Reserve 2019 (/metadata/solenne-reserve-2019.json)", uri: "/metadata/solenne-reserve-2019.json" },
];

function parseCodeHashesInput(raw: string): { hashes: string[]; error: string | null } {
  const trimmed = raw.trim();
  if (!trimmed) {
    return { hashes: [], error: "Vui lòng nhập hoặc dán danh sách mã hash (bytes32)." };
  }

  let items: string[];
  if (trimmed.startsWith("[")) {
    try {
      const parsed: unknown = JSON.parse(trimmed);
      if (!Array.isArray(parsed) || !parsed.every((item) => typeof item === "string")) {
        return { hashes: [], error: "JSON phải là một mảng các chuỗi hash 0x..." };
      }
      items = parsed.map((item) => item.trim());
    } catch {
      return { hashes: [], error: "Không đọc được mảng JSON hash hợp lệ." };
    }
  } else {
    items = trimmed
      .split(/[\r\n,]+/)
      .map((s) => s.trim())
      .filter(Boolean);
  }

  if (items.length === 0) {
    return { hashes: [], error: "Danh sách hash đang trống." };
  }
  if (items.length > 100) {
    return { hashes: [], error: "Mỗi lần chỉ được đăng ký tối đa 100 chai." };
  }

  const invalid = items.find((h) => !/^0x[0-9a-fA-F]{64}$/.test(h));
  if (invalid) {
    return { hashes: [], error: `Hash không đúng định dạng bytes32 (64 hex): ${invalid}` };
  }

  return { hashes: items, error: null };
}

export function ProducerPanel({
  account,
  readContract,
  writeContract,
  abi,
  deploymentBlock,
}: ProducerPanelProps) {
  const [batches, setBatches] = useState<ProducerBatchItem[]>([]);
  const [isLoadingBatches, setIsLoadingBatches] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [refreshToken, setRefreshToken] = useState(0);

  // Form đăng ký lô mới
  const [name, setName] = useState("Chateau Aurelia Grand Reserve");
  const [grapeVariety, setGrapeVariety] = useState("Cabernet Sauvignon, Merlot");
  const [appellation, setAppellation] = useState("Pauillac AOC");
  const [vintage, setVintage] = useState("2018");
  const [abvPercent, setAbvPercent] = useState("13.5");
  const [volumeMl, setVolumeMl] = useState("750");
  const [totalBottles, setTotalBottles] = useState("10");
  const [metadataURI, setMetadataURI] = useState("/metadata/grand-cru-2018.json");
  const [metadataHash, setMetadataHash] = useState("");
  const [hashStatus, setHashStatus] = useState<string | null>(null);

  // State thao tác theo từng lô
  const [selectedBatchForBottles, setSelectedBatchForBottles] = useState<number | null>(null);
  const [hashInputText, setHashInputText] = useState("");
  const [recallReasons, setRecallReasons] = useState<Record<number, string>>({});
  const [expandedQrBatch, setExpandedQrBatch] = useState<number | null>(null);
  const [shipForms, setShipForms] = useState<
    Record<number, { to: string; location: string; note: string }>
  >({});

  const computeHashFromUri = useCallback(async (uri: string) => {
    if (!uri.trim()) return;
    setHashStatus("Đang tải file metadata và tính keccak256...");
    try {
      const response = await fetch(uri.trim(), { cache: "no-store" });
      if (!response.ok) {
        throw new Error(`HTTP ${response.status}`);
      }
      // Tính hash trên byte thô, không serialize lại JSON
      const buffer = await response.arrayBuffer();
      const computed = keccak256(new Uint8Array(buffer));
      setMetadataHash(computed);
      setHashStatus("Đã tính hash thành công từ byte thô của file.");
    } catch {
      setHashStatus("Không tải được file từ URI trên. Bạn có thể chọn file JSON trực tiếp hoặc nhập hash thủ công.");
    }
  }, []);

  useEffect(() => {
    let active = true;
    async function initDefaultMetadataHash() {
      try {
        const response = await fetch("/metadata/grand-cru-2018.json", { cache: "no-store" });
        if (!response.ok) return;
        const buffer = await response.arrayBuffer();
        const computed = keccak256(new Uint8Array(buffer));
        if (active) {
          setMetadataHash(computed);
          setHashStatus("Đã tính hash thành công từ byte thô của file.");
        }
      } catch {
        // Bỏ qua nếu không tải được file mẫu khi khởi tạo
      }
    }
    void initDefaultMetadataHash();
    return () => {
      active = false;
    };
  }, []);

  const handleMetadataFileUpload = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (!file) return;
    const buffer = await file.arrayBuffer();
    const computed = keccak256(new Uint8Array(buffer));
    setMetadataHash(computed);
    setMetadataURI(`/metadata/${file.name}`);
    setHashStatus(`Đã tính hash từ tệp "${file.name}". Hãy đảm bảo tệp nằm trong frontend/public/metadata/.`);
  };

  const fetchProducerBatches = useCallback(() => {
    setRefreshToken((prev) => prev + 1);
  }, []);

  useEffect(() => {
    if (!readContract) return;
    let active = true;
    const contractRef = readContract;

    async function loadBatches() {
      setIsLoadingBatches(true);
      setLoadError(null);
      try {
        const total = Number(await (contractRef.batchCount() as Promise<bigint>));
        const results: ProducerBatchItem[] = [];

        for (let batchId = total; batchId >= 1; batchId--) {
          const batch = await (contractRef.getBatch(BigInt(batchId)) as Promise<{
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
          }>);

          if (batch.producer.toLowerCase() !== account.toLowerCase()) continue;

          const filter = contractRef.filters.BottlesRegistered(BigInt(batchId));
          const logs = await contractRef.queryFilter(filter, deploymentBlock, "latest");
          const bottleIds: number[] = [];
          for (const log of logs) {
            if ("args" in log && log.args) {
              const firstId = Number(log.args.firstBottleId as bigint);
              const count = Number(log.args.count as bigint);
              for (let i = 0; i < count; i++) {
                bottleIds.push(firstId + i);
              }
            }
          }

          results.push({
            id: Number(batch.id),
            producer: batch.producer,
            custodian: batch.custodian,
            pendingCustodian: batch.pendingCustodian,
            stage: Number(batch.stage),
            recalled: batch.recalled,
            vintage: Number(batch.vintage),
            abvDeciPercent: Number(batch.abvDeciPercent),
            volumeMl: Number(batch.volumeMl),
            totalBottles: Number(batch.totalBottles),
            registeredBottles: Number(batch.registeredBottles),
            createdAt: Number(batch.createdAt),
            name: batch.name,
            grapeVariety: batch.grapeVariety,
            appellation: batch.appellation,
            metadataURI: batch.metadataURI,
            metadataHash: batch.metadataHash,
            bottleIds,
          });
        }

        if (active) {
          setBatches(results);
        }
      } catch {
        if (active) {
          setLoadError("Không tải được danh sách lô rượu từ smart contract.");
        }
      } finally {
        if (active) {
          setIsLoadingBatches(false);
        }
      }
    }

    void loadBatches();
    return () => {
      active = false;
    };
  }, [account, deploymentBlock, readContract, refreshToken]);

  const parsedVintage = Number(vintage);
  const parsedAbvDeci = Math.round(Number(abvPercent) * 10);
  const parsedVolume = Number(volumeMl);
  const parsedTotalBottles = Number(totalBottles);

  const isCreateFormValid =
    Boolean(writeContract) &&
    name.trim().length > 0 &&
    grapeVariety.trim().length > 0 &&
    appellation.trim().length > 0 &&
    metadataURI.trim().length > 0 &&
    /^0x[0-9a-fA-F]{64}$/.test(metadataHash.trim()) &&
    Number.isInteger(parsedVintage) &&
    parsedVintage >= 1900 &&
    parsedVintage <= 2100 &&
    Number.isInteger(parsedAbvDeci) &&
    parsedAbvDeci >= 1 &&
    parsedAbvDeci <= 250 &&
    Number.isInteger(parsedVolume) &&
    parsedVolume > 0 &&
    Number.isInteger(parsedTotalBottles) &&
    parsedTotalBottles > 0;

  const parsedHashesResult = parseCodeHashesInput(hashInputText);
  const hasShipBatch =
    Boolean(readContract) && readContract!.interface.hasFunction("shipBatch");

  return (
    <div className="space-y-8">
      {/* Form đăng ký lô mới (FR-02) */}
      <section className="space-y-4 rounded-xl border border-stone-200 bg-cream/40 p-5">
        <div>
          <h3 className="text-base font-bold text-wine-950">Tạo lô rượu mới</h3>
          <p className="text-xs text-stone-600">
            Thông tin mô tả chi tiết lưu trong JSON off-chain; chỉ đường dẫn và mã băm{" "}
            <code className="font-mono">keccak256</code> được ghi lên blockchain.
          </p>
        </div>

        <div className="grid gap-4 sm:grid-cols-2">
          <div>
            <label htmlFor="batch-name" className="block text-xs font-semibold text-stone-700">
              Tên lô rượu *
            </label>
            <input
              id="batch-name"
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              maxLength={128}
              className="mt-1 w-full rounded-lg border border-stone-300 bg-white px-3 py-2 text-sm focus:border-wine-800 focus:outline-none"
            />
          </div>

          <div>
            <label htmlFor="batch-grape" className="block text-xs font-semibold text-stone-700">
              Giống nho *
            </label>
            <input
              id="batch-grape"
              type="text"
              value={grapeVariety}
              onChange={(e) => setGrapeVariety(e.target.value)}
              maxLength={128}
              className="mt-1 w-full rounded-lg border border-stone-300 bg-white px-3 py-2 text-sm focus:border-wine-800 focus:outline-none"
            />
          </div>

          <div>
            <label htmlFor="batch-appellation" className="block text-xs font-semibold text-stone-700">
              Vùng xuất xứ (Appellation) *
            </label>
            <input
              id="batch-appellation"
              type="text"
              value={appellation}
              onChange={(e) => setAppellation(e.target.value)}
              maxLength={128}
              className="mt-1 w-full rounded-lg border border-stone-300 bg-white px-3 py-2 text-sm focus:border-wine-800 focus:outline-none"
            />
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label htmlFor="batch-vintage" className="block text-xs font-semibold text-stone-700">
                Niên vụ (1900–2100) *
              </label>
              <input
                id="batch-vintage"
                type="number"
                min={1900}
                max={2100}
                value={vintage}
                onChange={(e) => setVintage(e.target.value)}
                className="mt-1 w-full rounded-lg border border-stone-300 bg-white px-3 py-2 text-sm focus:border-wine-800 focus:outline-none"
              />
            </div>
            <div>
              <label htmlFor="batch-abv" className="block text-xs font-semibold text-stone-700">
                Nồng độ cồn (%) *
              </label>
              <input
                id="batch-abv"
                type="number"
                step="0.1"
                min={0.1}
                max={25}
                value={abvPercent}
                onChange={(e) => setAbvPercent(e.target.value)}
                className="mt-1 w-full rounded-lg border border-stone-300 bg-white px-3 py-2 text-sm focus:border-wine-800 focus:outline-none"
              />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label htmlFor="batch-volume" className="block text-xs font-semibold text-stone-700">
                Dung tích (ml) *
              </label>
              <input
                id="batch-volume"
                type="number"
                min={1}
                value={volumeMl}
                onChange={(e) => setVolumeMl(e.target.value)}
                className="mt-1 w-full rounded-lg border border-stone-300 bg-white px-3 py-2 text-sm focus:border-wine-800 focus:outline-none"
              />
            </div>
            <div>
              <label htmlFor="batch-total-bottles" className="block text-xs font-semibold text-stone-700">
                Tổng số chai *
              </label>
              <input
                id="batch-total-bottles"
                type="number"
                min={1}
                value={totalBottles}
                onChange={(e) => setTotalBottles(e.target.value)}
                className="mt-1 w-full rounded-lg border border-stone-300 bg-white px-3 py-2 text-sm focus:border-wine-800 focus:outline-none"
              />
            </div>
          </div>

          <div>
            <label htmlFor="sample-metadata" className="block text-xs font-semibold text-stone-700">
              Chọn nhanh metadata mẫu
            </label>
            <select
              id="sample-metadata"
              value={SAMPLE_METADATA_FILES.some((s) => s.uri === metadataURI) ? metadataURI : ""}
              onChange={(e) => {
                if (e.target.value) {
                  setMetadataURI(e.target.value);
                  void computeHashFromUri(e.target.value);
                }
              }}
              className="mt-1 w-full rounded-lg border border-stone-300 bg-white px-3 py-2 text-sm focus:border-wine-800 focus:outline-none"
            >
              <option value="">-- Tùy chỉnh --</option>
              {SAMPLE_METADATA_FILES.map((item) => (
                <option key={item.uri} value={item.uri}>
                  {item.label}
                </option>
              ))}
            </select>
          </div>
        </div>

        <div className="grid gap-4 sm:grid-cols-2">
          <div>
            <label htmlFor="metadata-uri" className="block text-xs font-semibold text-stone-700">
              Metadata URI *
            </label>
            <div className="mt-1 flex gap-2">
              <input
                id="metadata-uri"
                type="text"
                value={metadataURI}
                onChange={(e) => setMetadataURI(e.target.value)}
                className="flex-1 rounded-lg border border-stone-300 bg-white px-3 py-2 font-mono text-xs focus:border-wine-800 focus:outline-none"
              />
              <button
                type="button"
                onClick={() => void computeHashFromUri(metadataURI)}
                className="cursor-pointer rounded-lg border border-stone-300 bg-white px-3 py-2 text-xs font-medium text-stone-700 hover:bg-stone-100"
              >
                Tính hash
              </button>
            </div>
          </div>

          <div>
            <label htmlFor="metadata-file" className="block text-xs font-semibold text-stone-700">
              Hoặc chọn file JSON từ máy để tính hash
            </label>
            <input
              id="metadata-file"
              type="file"
              accept=".json,application/json"
              onChange={(e) => void handleMetadataFileUpload(e)}
              className="mt-1 block w-full text-xs text-stone-600 file:mr-3 file:cursor-pointer file:rounded-lg file:border file:border-stone-300 file:bg-white file:px-3 file:py-1.5 file:text-xs file:font-medium file:text-stone-700 hover:file:bg-stone-100"
            />
          </div>
        </div>

        <div>
          <label htmlFor="metadata-hash" className="block text-xs font-semibold text-stone-700">
            Metadata Hash (bytes32) *
          </label>
          <input
            id="metadata-hash"
            type="text"
            value={metadataHash}
            onChange={(e) => setMetadataHash(e.target.value)}
            placeholder="0x..."
            className="mt-1 w-full rounded-lg border border-stone-300 bg-white px-3 py-2 font-mono text-xs focus:border-wine-800 focus:outline-none"
          />
          {hashStatus && <p className="mt-1 text-xs text-stone-600">{hashStatus}</p>}
        </div>

        <TxButton
          label="Đăng ký lô rượu"
          pendingLabel="Đang tạo lô..."
          disabled={!isCreateFormValid}
          abi={abi}
          onExecute={async () => {
            if (!writeContract) throw new Error("Chưa kết nối ví ghi.");
            return writeContract.registerBatch({
              name: name.trim(),
              grapeVariety: grapeVariety.trim(),
              appellation: appellation.trim(),
              vintage: parsedVintage,
              abvDeciPercent: parsedAbvDeci,
              volumeMl: parsedVolume,
              totalBottles: parsedTotalBottles,
              metadataURI: metadataURI.trim(),
              metadataHash: metadataHash.trim(),
            });
          }}
          onSuccess={async () => {
            await fetchProducerBatches();
          }}
        />
      </section>

      {/* Danh sách lô của Producer */}
      <section className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="text-base font-bold text-wine-950">
            Danh sách lô của tôi ({batches.length})
          </h3>
          <button
            type="button"
            onClick={() => void fetchProducerBatches()}
            disabled={isLoadingBatches}
            className="cursor-pointer rounded-lg border border-stone-300 px-3 py-1.5 text-xs font-medium text-stone-700 hover:bg-stone-100 disabled:opacity-50"
          >
            {isLoadingBatches ? "Đang tải..." : "Tải lại danh sách"}
          </button>
        </div>

        {loadError && (
          <div role="alert" className="rounded-lg border border-red-200 bg-red-50 p-3 text-xs text-red-800">
            {loadError}
          </div>
        )}

        {!isLoadingBatches && batches.length === 0 && (
          <div className="rounded-xl border border-dashed border-stone-300 p-6 text-center text-sm text-stone-500">
            Bạn chưa tạo lô rượu nào trên hợp đồng hiện tại.
          </div>
        )}

        <div className="space-y-4">
          {batches.map((batch) => {
            const isBottled = batch.stage === 3;
            const inTransit = batch.pendingCustodian !== ZeroAddress;
            const remainingBottles = batch.totalBottles - batch.registeredBottles;
            const canAdvance = !batch.recalled && !inTransit && !isBottled;
            const canRegisterBottles =
              !batch.recalled && isBottled && remainingBottles > 0;
            const isRegisterOpen = selectedBatchForBottles === batch.id;
            const isQrOpen = expandedQrBatch === batch.id;
            const recallReason = recallReasons[batch.id] ?? "";

            return (
              <article
                key={batch.id}
                className="space-y-4 rounded-xl border border-stone-200 bg-white p-5 shadow-xs"
              >
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="rounded-md bg-wine-100 px-2 py-0.5 text-xs font-bold text-wine-900">
                        Lô #{batch.id}
                      </span>
                      <h4 className="text-base font-bold text-stone-900">{batch.name}</h4>
                      {batch.recalled && (
                        <span className="rounded-full bg-red-100 px-2.5 py-0.5 text-xs font-bold text-red-800">
                          Đã thu hồi
                        </span>
                      )}
                      {inTransit && (
                        <span className="rounded-full bg-amber-100 px-2.5 py-0.5 text-xs font-semibold text-amber-900">
                          Đang vận chuyển
                        </span>
                      )}
                    </div>
                    <p className="mt-1 text-xs text-stone-600">
                      {batch.grapeVariety} • {batch.appellation} • Niên vụ {batch.vintage} •{" "}
                      {formatAbv(batch.abvDeciPercent)} • {batch.volumeMl} ml
                    </p>
                    <p className="mt-0.5 text-xs text-stone-500">
                      Tạo lúc {formatDateTime(batch.createdAt)} • Đang giữ:{" "}
                      <span className="font-mono">{formatShortAddress(batch.custodian)}</span> • Đã
                      đăng ký chai:{" "}
                      <strong>
                        {batch.registeredBottles}/{batch.totalBottles}
                      </strong>
                    </p>
                  </div>

                  <Link
                    to={`/batch/${batch.id}`}
                    className="text-xs font-semibold text-wine-800 hover:underline"
                  >
                    Xem chi tiết lô →
                  </Link>
                </div>

                <StageStepper currentStage={batch.stage} recalled={batch.recalled} />

                <div className="flex flex-wrap items-start gap-3 border-t border-stone-100 pt-3">
                  {/* FR-03: Chuyển giai đoạn tiếp theo */}
                  {canAdvance && (
                    <TxButton
                      label="Chuyển giai đoạn tiếp theo"
                      pendingLabel="Đang chuyển giai đoạn..."
                      disabled={!writeContract}
                      abi={abi}
                      onExecute={async () => {
                        if (!writeContract) throw new Error("Chưa kết nối ví ghi.");
                        return writeContract.advanceStage(BigInt(batch.id));
                      }}
                      onSuccess={async () => {
                        await fetchProducerBatches();
                      }}
                    />
                  )}

                  {/* FR-04: Mở form đăng ký chai */}
                  {canRegisterBottles && (
                    <button
                      type="button"
                      onClick={() =>
                        setSelectedBatchForBottles(isRegisterOpen ? null : batch.id)
                      }
                      className="cursor-pointer rounded-lg border border-wine-800 px-4 py-2 text-sm font-semibold text-wine-900 hover:bg-wine-100/50"
                    >
                      {isRegisterOpen ? "Đóng form đăng ký chai" : `Đăng ký chai (còn ${remainingBottles})`}
                    </button>
                  )}

                  {/* FR-13: Sinh và in QR */}
                  {batch.bottleIds.length > 0 && (
                    <button
                      type="button"
                      onClick={() => setExpandedQrBatch(isQrOpen ? null : batch.id)}
                      className="cursor-pointer rounded-lg border border-stone-300 bg-white px-4 py-2 text-sm font-semibold text-stone-800 hover:bg-stone-100"
                    >
                      {isQrOpen ? "Ẩn mã QR" : `Sinh & in QR (${batch.bottleIds.length} chai)`}
                    </button>
                  )}
                </div>

                {!hasShipBatch && isBottled && !batch.recalled && (
                  <p className="text-xs text-stone-500">
                    Lưu ý: Chức năng gửi hàng cho nhà phân phối (<code className="font-mono">shipBatch</code>)
                    sẽ khả dụng sau khi tích hợp module Logistics (T1.5).
                  </p>
                )}

                {/* FR-06: Gửi hàng / Hủy gửi khi Producer đang giữ lô đã đóng chai */}
                {hasShipBatch &&
                  isBottled &&
                  !batch.recalled &&
                  batch.custodian.toLowerCase() === account.toLowerCase() && (
                    <details className="rounded-lg border border-stone-200 bg-stone-50/70 p-3">
                      <summary className="cursor-pointer text-xs font-semibold text-wine-950">
                        {inTransit
                          ? "Quản lý vận chuyển (đang chờ bên nhận xác nhận)"
                          : "Gửi lô hàng tới Nhà phân phối / Bán lẻ (FR-06)"}
                      </summary>
                      {inTransit ? (
                        <div className="mt-3 space-y-2">
                          <p className="text-xs text-stone-700">
                            Đang gửi tới: <AddressText address={batch.pendingCustodian} />
                          </p>
                          <TxButton
                            label="Hủy lệnh gửi hàng"
                            pendingLabel="Đang hủy gửi..."
                            variant="danger"
                            disabled={!writeContract}
                            abi={abi}
                            onExecute={async () => {
                              if (!writeContract) throw new Error("Chưa kết nối ví ghi.");
                              return writeContract.cancelShipment(BigInt(batch.id));
                            }}
                            onSuccess={fetchProducerBatches}
                          />
                        </div>
                      ) : (
                        (() => {
                          const ship = shipForms[batch.id] ?? { to: "", location: "", note: "" };
                          const trimmedTo = ship.to.trim();
                          const validTo =
                            isAddress(trimmedTo) &&
                            trimmedTo.toLowerCase() !== account.toLowerCase();
                          const locBytes = getUtf8ByteLength(ship.location.trim());
                          const noteBytes = getUtf8ByteLength(ship.note.trim());
                          const canShip =
                            Boolean(writeContract) &&
                            validTo &&
                            locBytes > 0 &&
                            locBytes <= 128 &&
                            noteBytes <= 128;

                          return (
                            <div className="mt-3 space-y-2.5">
                              <div className="grid gap-2.5 sm:grid-cols-2">
                                <input
                                  type="text"
                                  value={ship.to}
                                  onChange={(e) =>
                                    setShipForms((prev) => ({
                                      ...prev,
                                      [batch.id]: { ...ship, to: e.target.value },
                                    }))
                                  }
                                  placeholder="Địa chỉ ví nhận (0x...)"
                                  className="rounded-lg border border-stone-300 bg-white px-3 py-1.5 font-mono text-xs focus:border-wine-800 focus:outline-none"
                                />
                                <input
                                  type="text"
                                  value={ship.location}
                                  onChange={(e) =>
                                    setShipForms((prev) => ({
                                      ...prev,
                                      [batch.id]: { ...ship, location: e.target.value },
                                    }))
                                  }
                                  placeholder="Vị trí xuất kho *"
                                  className="rounded-lg border border-stone-300 bg-white px-3 py-1.5 text-xs focus:border-wine-800 focus:outline-none"
                                />
                              </div>
                              <input
                                type="text"
                                value={ship.note}
                                onChange={(e) =>
                                  setShipForms((prev) => ({
                                    ...prev,
                                    [batch.id]: { ...ship, note: e.target.value },
                                  }))
                                }
                                placeholder="Ghi chú vận chuyển (tùy chọn)"
                                className="w-full rounded-lg border border-stone-300 bg-white px-3 py-1.5 text-xs focus:border-wine-800 focus:outline-none"
                              />
                              <TxButton
                                label="Gửi hàng (Ship)"
                                pendingLabel="Đang gửi hàng..."
                                disabled={!canShip}
                                abi={abi}
                                onExecute={async () => {
                                  if (!writeContract) throw new Error("Chưa kết nối ví ghi.");
                                  return writeContract.shipBatch(
                                    BigInt(batch.id),
                                    trimmedTo,
                                    ship.location.trim(),
                                    ship.note.trim(),
                                  );
                                }}
                                onSuccess={async () => {
                                  setShipForms((prev) => ({
                                    ...prev,
                                    [batch.id]: { to: "", location: "", note: "" },
                                  }));
                                  await fetchProducerBatches();
                                }}
                              />
                            </div>
                          );
                        })()
                      )}
                    </details>
                  )}

                {/* Form dán danh sách hash đăng ký chai (FR-04) */}
                {isRegisterOpen && canRegisterBottles && (
                  <div className="space-y-3 rounded-lg border border-stone-200 bg-stone-50 p-4">
                    <p className="text-xs text-stone-700">
                      Chạy <code className="font-mono">node scripts/generate-bottle-codes.ts --count {Math.min(remainingBottles, 100)} --batch {batch.id}</code>{" "}
                      để sinh mã bí mật vào thư mục <code className="font-mono">private/</code> và
                      dán mảng <code className="font-mono">codeHashes</code> (tối đa 100 chai/lần,
                      còn lại {remainingBottles} chai) vào bên dưới:
                    </p>
                    <textarea
                      rows={4}
                      value={hashInputText}
                      onChange={(e) => setHashInputText(e.target.value)}
                      placeholder='["0x...", "0x..."] hoặc mỗi dòng một hash 0x...'
                      className="w-full rounded-lg border border-stone-300 bg-white p-2.5 font-mono text-xs focus:border-wine-800 focus:outline-none"
                    />
                    {hashInputText.trim() && parsedHashesResult.error && (
                      <p className="text-xs font-medium text-red-700">{parsedHashesResult.error}</p>
                    )}
                    {!parsedHashesResult.error &&
                      parsedHashesResult.hashes.length > remainingBottles && (
                        <p className="text-xs font-medium text-red-700">
                          Số lượng hash ({parsedHashesResult.hashes.length}) vượt quá số chai còn lại ({remainingBottles}).
                        </p>
                      )}
                    <TxButton
                      label={`Đăng ký ${parsedHashesResult.hashes.length || 0} chai lên chain`}
                      pendingLabel="Đang đăng ký chai..."
                      disabled={
                        !writeContract ||
                        Boolean(parsedHashesResult.error) ||
                        parsedHashesResult.hashes.length === 0 ||
                        parsedHashesResult.hashes.length > remainingBottles
                      }
                      abi={abi}
                      onExecute={async () => {
                        if (!writeContract) throw new Error("Chưa kết nối ví ghi.");
                        return writeContract.registerBottles(
                          BigInt(batch.id),
                          parsedHashesResult.hashes,
                        );
                      }}
                      onSuccess={async () => {
                        setHashInputText("");
                        setSelectedBatchForBottles(null);
                        await fetchProducerBatches();
                      }}
                    />
                  </div>
                )}

                {/* Lưới QRCard cho các chai đã đăng ký (FR-13) */}
                {isQrOpen && batch.bottleIds.length > 0 && (
                  <div className="space-y-3 rounded-lg border border-stone-200 bg-white p-4">
                    <p className="text-xs text-stone-600">
                      Mỗi tem QR trỏ tới đường dẫn tra cứu công khai. Mã bí mật được quản lý riêng
                      trong <code className="font-mono">private/</code> để in dưới lớp tem cào.
                    </p>
                    <div className="grid gap-3 sm:grid-cols-2 md:grid-cols-3">
                      {batch.bottleIds.map((bottleId) => (
                        <QRCard key={bottleId} bottleId={bottleId} batchName={batch.name} />
                      ))}
                    </div>
                  </div>
                )}

                {/* Thu hồi lô (FR-09) */}
                {!batch.recalled && (
                  <details className="rounded-lg border border-stone-200 bg-stone-50/70 p-3">
                    <summary className="cursor-pointer text-xs font-semibold text-red-800">
                      Thu hồi lô khẩn cấp (Recall)
                    </summary>
                    <div className="mt-3 space-y-2">
                      <input
                        type="text"
                        value={recallReason}
                        onChange={(e) =>
                          setRecallReasons((prev) => ({ ...prev, [batch.id]: e.target.value }))
                        }
                        maxLength={128}
                        placeholder="Nhập lý do thu hồi lô..."
                        className="w-full rounded-lg border border-stone-300 bg-white px-3 py-2 text-xs focus:border-red-700 focus:outline-none"
                      />
                      <TxButton
                        label="Xác nhận thu hồi lô"
                        pendingLabel="Đang thu hồi..."
                        variant="danger"
                        disabled={!writeContract || recallReason.trim().length === 0}
                        abi={abi}
                        onExecute={async () => {
                          if (!writeContract) throw new Error("Chưa kết nối ví ghi.");
                          return writeContract.recallBatch(BigInt(batch.id), recallReason.trim());
                        }}
                        onSuccess={async () => {
                          await fetchProducerBatches();
                        }}
                      />
                    </div>
                  </details>
                )}
              </article>
            );
          })}
        </div>
      </section>
    </div>
  );
}
