import { useCallback, useEffect, useState } from "react";
import { isAddress, ZeroAddress, type Contract, type ContractTransactionResponse, type InterfaceAbi } from "ethers";
import { Link } from "react-router-dom";
import { AddressText } from "./AddressText";
import { QRScanner } from "./QRScanner";
import { StageStepper } from "./StageStepper";
import { TxButton } from "./TxButton";
import { decodeContractError } from "../lib/errors";
import {
  formatDateTime,
  getBottleStatusLabel,
  TEMP_MAX_C,
  TEMP_MIN_C,
} from "../lib/format";
import { getUtf8ByteLength } from "../lib/traceability";

interface LogisticsPanelProps {
  role: "distributor" | "retailer";
  account: string;
  readContract: Contract | null;
  writeContract: Contract | null;
  abi: InterfaceAbi;
}

interface LogisticsBatchItem {
  id: number;
  producer: string;
  custodian: string;
  pendingCustodian: string;
  stage: number;
  recalled: boolean;
  vintage: number;
  totalBottles: number;
  registeredBottles: number;
  createdAt: number;
  name: string;
  appellation: string;
}

interface ConditionFormState {
  tempC: string;
  humidity: string;
  location: string;
  note: string;
}

interface ShipFormState {
  to: string;
  location: string;
  note: string;
  recipientHasRole: boolean | null;
  checkingRole: boolean;
}

interface BottlePreviewState {
  loading: boolean;
  error: string | null;
  bottleId?: number;
  batchId?: number;
  batchName?: string;
  custodian?: string;
  pendingCustodian?: string;
  recalled?: boolean;
  status?: number;
  soldAt?: number;
  soldBy?: string;
}

const DEFAULT_CONDITION_FORM: ConditionFormState = {
  tempC: "13.0",
  humidity: "68",
  location: "",
  note: "",
};

const DEFAULT_SHIP_FORM: ShipFormState = {
  to: "",
  location: "",
  note: "",
  recipientHasRole: null,
  checkingRole: false,
};

export function LogisticsPanel({
  role,
  account,
  readContract,
  writeContract,
  abi,
}: LogisticsPanelProps) {
  const [batches, setBatches] = useState<LogisticsBatchItem[]>([]);
  const [isLoading, setIsLoading] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [refreshToken, setRefreshToken] = useState(0);

  const [receiveLocations, setReceiveLocations] = useState<Record<number, string>>({});
  const [conditionForms, setConditionForms] = useState<Record<number, ConditionFormState>>({});
  const [shipForms, setShipForms] = useState<Record<number, ShipFormState>>({});

  // Phần bán lẻ (FR-08)
  const [bottleIdInput, setBottleIdInput] = useState("");
  const [showQrScanner, setShowQrScanner] = useState(false);
  const [bottlePreview, setBottlePreview] = useState<BottlePreviewState>({
    loading: false,
    error: null,
  });
  const [bottleRefreshToken, setBottleRefreshToken] = useState(0);

  const refreshBatches = useCallback(() => {
    setRefreshToken((prev) => prev + 1);
  }, []);

  useEffect(() => {
    if (!readContract) return;
    let active = true;
    const contractRef = readContract;

    async function loadBatches() {
      setIsLoading(true);
      setLoadError(null);
      try {
        const total = Number(await (contractRef.batchCount() as Promise<bigint>));
        const list: LogisticsBatchItem[] = [];
        for (let id = total; id >= 1; id--) {
          const b = await contractRef.getBatch(BigInt(id));
          list.push({
            id: Number(b.id),
            producer: String(b.producer),
            custodian: String(b.custodian),
            pendingCustodian: String(b.pendingCustodian),
            stage: Number(b.stage),
            recalled: Boolean(b.recalled),
            vintage: Number(b.vintage),
            totalBottles: Number(b.totalBottles),
            registeredBottles: Number(b.registeredBottles),
            createdAt: Number(b.createdAt),
            name: String(b.name),
            appellation: String(b.appellation),
          });
        }
        if (active) setBatches(list);
      } catch {
        if (active) setLoadError("Không tải được danh sách lô rượu từ smart contract.");
      } finally {
        if (active) setIsLoading(false);
      }
    }

    void loadBatches();
    return () => {
      active = false;
    };
  }, [readContract, refreshToken]);

  // Kiểm tra quyền của địa chỉ người nhận khi nhập form shipBatch
  const checkRecipientRole = useCallback(
    async (batchId: number, recipient: string) => {
      const trimmed = recipient.trim();
      if (!readContract || !isAddress(trimmed)) {
        setShipForms((prev) => ({
          ...prev,
          [batchId]: {
            ...(prev[batchId] ?? DEFAULT_SHIP_FORM),
            to: recipient,
            recipientHasRole: null,
            checkingRole: false,
          },
        }));
        return;
      }

      setShipForms((prev) => ({
        ...prev,
        [batchId]: {
          ...(prev[batchId] ?? DEFAULT_SHIP_FORM),
          to: recipient,
          checkingRole: true,
        },
      }));

      try {
        const [distRole, retRole] = await Promise.all([
          readContract.DISTRIBUTOR_ROLE() as Promise<string>,
          readContract.RETAILER_ROLE() as Promise<string>,
        ]);
        const [isDist, isRet] = await Promise.all([
          readContract.hasRole(distRole, trimmed) as Promise<boolean>,
          readContract.hasRole(retRole, trimmed) as Promise<boolean>,
        ]);
        setShipForms((prev) => ({
          ...prev,
          [batchId]: {
            ...(prev[batchId] ?? DEFAULT_SHIP_FORM),
            to: recipient,
            recipientHasRole: isDist || isRet,
            checkingRole: false,
          },
        }));
      } catch {
        setShipForms((prev) => ({
          ...prev,
          [batchId]: {
            ...(prev[batchId] ?? DEFAULT_SHIP_FORM),
            to: recipient,
            recipientHasRole: null,
            checkingRole: false,
          },
        }));
      }
    },
    [readContract],
  );

  // Tải thông tin chai để xác nhận trước khi markBottleSold (FR-08)
  const trimmedBottleId = bottleIdInput.trim();
  const isBottleIdSyntaxValid =
    trimmedBottleId.length > 0 && /^\d+$/.test(trimmedBottleId) && BigInt(trimmedBottleId) > 0n;

  useEffect(() => {
    if (role !== "retailer" || !readContract || !isBottleIdSyntaxValid) return;

    let active = true;
    const contractRef = readContract;
    const parsedId = BigInt(trimmedBottleId);

    async function fetchBottlePreview() {
      await Promise.resolve();
      if (!active) return;
      setBottlePreview({ loading: true, error: null });
      try {
        const [bottle, batch] = await contractRef.getBottleReport(parsedId);
        if (!active) return;
        setBottlePreview({
          loading: false,
          error: null,
          bottleId: Number(parsedId),
          batchId: Number(bottle.batchId),
          batchName: String(batch.name),
          custodian: String(batch.custodian),
          pendingCustodian: String(batch.pendingCustodian),
          recalled: Boolean(batch.recalled),
          status: Number(bottle.status),
          soldAt: Number(bottle.soldAt),
          soldBy: String(bottle.soldBy),
        });
      } catch (err) {
        if (!active) return;
        const decoded = decodeContractError(err, abi);
        setBottlePreview({ loading: false, error: decoded.message });
      }
    }

    void fetchBottlePreview();
    return () => {
      active = false;
    };
  }, [abi, bottleRefreshToken, isBottleIdSyntaxValid, readContract, role, trimmedBottleId]);

  const lowerAccount = account.toLowerCase();
  const incomingBatches = batches.filter(
    (b) => b.pendingCustodian.toLowerCase() === lowerAccount,
  );
  const heldBatches = batches.filter((b) => b.custodian.toLowerCase() === lowerAccount);

  const canMarkSold =
    role === "retailer" &&
    Boolean(writeContract) &&
    bottlePreview.bottleId !== undefined &&
    bottlePreview.status === 0 &&
    bottlePreview.recalled === false &&
    bottlePreview.pendingCustodian === ZeroAddress &&
    bottlePreview.custodian?.toLowerCase() === lowerAccount;

  const markSoldBlockReason = (() => {
    if (bottlePreview.bottleId === undefined) return null;
    if (bottlePreview.recalled) return "Lô chứa chai này đã bị thu hồi (recalled).";
    if (bottlePreview.custodian?.toLowerCase() !== lowerAccount) {
      return "Ví hiện tại không phải bên đang giữ lô chứa chai này.";
    }
    if (bottlePreview.pendingCustodian !== ZeroAddress) {
      return "Lô đang trong quá trình vận chuyển, không thể đánh dấu bán.";
    }
    if (bottlePreview.status !== 0) {
      return "Chai này đã được đánh dấu bán trước đó.";
    }
    return null;
  })();

  return (
    <div className="space-y-8">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="text-lg font-bold text-wine-950">
            {role === "distributor"
              ? "Quản lý vận chuyển & bảo quản (Distributor)"
              : "Quản lý nhận hàng, bảo quản & bán lẻ (Retailer)"}
          </h2>
          <p className="mt-1 text-xs text-stone-600">
            Xác nhận nhận lô hàng, ghi nhận điều kiện bảo quản, chuyển giao tiếp hoặc đánh dấu chai đã bán.
          </p>
        </div>
        <button
          type="button"
          onClick={refreshBatches}
          disabled={isLoading}
          className="cursor-pointer rounded-lg border border-stone-300 px-3 py-1.5 text-xs font-medium text-stone-700 hover:bg-stone-100 disabled:opacity-50"
        >
          {isLoading ? "Đang tải..." : "Tải lại lô"}
        </button>
      </div>

      {loadError && (
        <div role="alert" className="rounded-lg border border-red-200 bg-red-50 p-3 text-xs text-red-800">
          {loadError}
        </div>
      )}

      {/* Phần bán lẻ FR-08 (chỉ hiển thị cho Retailer) */}
      {role === "retailer" && (
        <section className="space-y-4 rounded-xl border border-wine-100 bg-cream/50 p-4 sm:p-5">
          <div>
            <h3 className="text-base font-bold text-wine-950">Đánh dấu chai đã bán (FR-08)</h3>
            <p className="mt-0.5 text-xs text-stone-600">
              Nhập ID chai hoặc quét QR trên chai thuộc lô bạn đang giữ để ghi nhận đã bán tới người tiêu dùng.
            </p>
          </div>

          <div className="flex flex-col gap-2 sm:flex-row">
            <input
              type="text"
              inputMode="numeric"
              aria-label="ID chai cần đánh dấu bán"
              value={bottleIdInput}
              onChange={(e) => setBottleIdInput(e.target.value)}
              placeholder="Nhập ID chai (ví dụ: 4)..."
              className="flex-1 rounded-lg border border-stone-300 bg-white px-3 py-2 text-sm text-stone-900 focus:border-wine-800 focus:outline-none focus:ring-2 focus:ring-wine-100"
            />
            <button
              type="button"
              onClick={() => setShowQrScanner((prev) => !prev)}
              className="cursor-pointer rounded-lg border border-stone-300 bg-white px-4 py-2 text-xs font-semibold text-stone-800 hover:bg-stone-100"
            >
              {showQrScanner ? "Đóng quét QR" : "Quét QR chai"}
            </button>
          </div>

          {showQrScanner && (
            <div className="rounded-xl border border-stone-200 bg-white p-3">
              <QRScanner
                onBottleDetected={(detectedId) => {
                  setBottleIdInput(detectedId);
                  setShowQrScanner(false);
                }}
              />
            </div>
          )}

          {trimmedBottleId.length > 0 && !isBottleIdSyntaxValid && (
            <div role="alert" className="rounded-lg border border-red-200 bg-red-50 p-3 text-xs text-red-800">
              ID chai phải là số nguyên dương (ví dụ: 1).
            </div>
          )}

          {isBottleIdSyntaxValid && bottlePreview.loading && (
            <p className="text-xs text-stone-600">Đang kiểm tra trạng thái chai trên chain...</p>
          )}

          {isBottleIdSyntaxValid && bottlePreview.error && (
            <div role="alert" className="rounded-lg border border-red-200 bg-red-50 p-3 text-xs text-red-800">
              {bottlePreview.error}
            </div>
          )}

          {isBottleIdSyntaxValid && bottlePreview.bottleId !== undefined && !bottlePreview.error && (
            <div className="space-y-3 rounded-xl border border-stone-200 bg-white p-4 text-xs">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <p className="text-sm font-bold text-stone-900">
                    Chai #{bottlePreview.bottleId} — Lô #{bottlePreview.batchId} ({bottlePreview.batchName})
                  </p>
                  <p className="mt-0.5 text-stone-600">
                    Đang giữ:{" "}
                    {bottlePreview.custodian && <AddressText address={bottlePreview.custodian} />}
                  </p>
                </div>
                <span
                  className={`rounded-full px-2.5 py-1 font-semibold ${
                    bottlePreview.status === 1
                      ? "bg-emerald-100 text-emerald-900"
                      : "bg-amber-100 text-amber-900"
                  }`}
                >
                  {getBottleStatusLabel(bottlePreview.status ?? 0)}
                </span>
              </div>

              {bottlePreview.status === 1 && bottlePreview.soldAt && (
                <p className="text-stone-600">
                  Đã bán lúc {formatDateTime(bottlePreview.soldAt)} bởi{" "}
                  {bottlePreview.soldBy && <AddressText address={bottlePreview.soldBy} />}
                </p>
              )}

              {markSoldBlockReason && (
                <p className="font-medium text-red-700">{markSoldBlockReason}</p>
              )}

              <TxButton
                label={`Xác nhận đã bán chai #${bottlePreview.bottleId}`}
                pendingLabel="Đang ghi nhận bán..."
                abi={abi}
                disabled={!canMarkSold}
                onExecute={async () => {
                  if (!writeContract || bottlePreview.bottleId === undefined) {
                    throw new Error("Ví chưa sẵn sàng.");
                  }
                  return writeContract.markBottleSold(
                    BigInt(bottlePreview.bottleId),
                  ) as Promise<ContractTransactionResponse>;
                }}
                onSuccess={() => {
                  setBottleRefreshToken((v) => v + 1);
                  refreshBatches();
                }}
              />
            </div>
          )}
        </section>
      )}

      {/* Phần 1: Lô đang chờ xác nhận nhận hàng (FR-06 receiveBatch) */}
      <section className="space-y-3">
        <h3 className="text-base font-bold text-wine-950">
          Lô chờ xác nhận nhận hàng ({incomingBatches.length})
        </h3>

        {incomingBatches.length === 0 ? (
          <div className="rounded-xl border border-dashed border-stone-300 p-5 text-center text-xs text-stone-500">
            Hiện không có lô rượu nào đang chuyển tới ví của bạn.
          </div>
        ) : (
          <div className="space-y-4">
            {incomingBatches.map((batch) => {
              const locationValue = receiveLocations[batch.id] ?? "";
              const locationBytes = getUtf8ByteLength(locationValue.trim());
              const canReceive =
                Boolean(writeContract) &&
                !batch.recalled &&
                locationBytes > 0 &&
                locationBytes <= 128;

              return (
                <article
                  key={batch.id}
                  className="space-y-3 rounded-xl border border-amber-300 bg-amber-50/40 p-4 sm:p-5"
                >
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div>
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="rounded-md bg-wine-100 px-2 py-0.5 text-xs font-bold text-wine-900">
                          Lô #{batch.id}
                        </span>
                        <h4 className="text-base font-bold text-stone-900">
                          {batch.name} ({batch.vintage})
                        </h4>
                        {batch.recalled && (
                          <span className="rounded-full bg-red-100 px-2.5 py-0.5 text-xs font-bold text-red-800">
                            Đã thu hồi
                          </span>
                        )}
                      </div>
                      <p className="mt-1 text-xs text-stone-600">
                        Gửi từ: <AddressText address={batch.custodian} /> • {batch.registeredBottles}/
                        {batch.totalBottles} chai
                      </p>
                    </div>
                    <Link
                      to={`/batch/${batch.id}`}
                      className="text-xs font-semibold text-wine-800 hover:underline"
                    >
                      Xem chi tiết →
                    </Link>
                  </div>

                  {batch.recalled ? (
                    <p className="text-xs font-medium text-red-700">
                      Lô đã bị thu hồi nên không thể xác nhận nhận hàng.
                    </p>
                  ) : (
                    <div className="space-y-2">
                      <label
                        htmlFor={`receive-loc-${batch.id}`}
                        className="block text-xs font-semibold text-stone-700"
                      >
                        Vị trí nhận hàng * ({locationBytes}/128 bytes)
                      </label>
                      <input
                        id={`receive-loc-${batch.id}`}
                        type="text"
                        value={locationValue}
                        onChange={(e) =>
                          setReceiveLocations((prev) => ({ ...prev, [batch.id]: e.target.value }))
                        }
                        placeholder="Ví dụ: Kho trung chuyển Cát Lái / Cửa hàng Quận 1"
                        className="w-full rounded-lg border border-stone-300 bg-white px-3 py-2 text-sm text-stone-900 focus:border-wine-800 focus:outline-none"
                      />
                      {locationBytes > 128 && (
                        <p className="text-xs font-medium text-red-700">
                          Vị trí vượt quá 128 byte UTF-8.
                        </p>
                      )}
                      <TxButton
                        label="Xác nhận nhận hàng"
                        pendingLabel="Đang xác nhận nhận..."
                        abi={abi}
                        disabled={!canReceive}
                        onExecute={async () => {
                          if (!writeContract) throw new Error("Ví chưa sẵn sàng.");
                          return writeContract.receiveBatch(
                            BigInt(batch.id),
                            locationValue.trim(),
                          ) as Promise<ContractTransactionResponse>;
                        }}
                        onSuccess={() => {
                          setReceiveLocations((prev) => ({ ...prev, [batch.id]: "" }));
                          refreshBatches();
                        }}
                      />
                    </div>
                  )}
                </article>
              );
            })}
          </div>
        )}
      </section>

      {/* Phần 2: Lô hiện đang giữ (FR-07 recordCondition + FR-06 shipBatch/cancelShipment) */}
      <section className="space-y-4">
        <h3 className="text-base font-bold text-wine-950">
          Lô hiện đang giữ ({heldBatches.length})
        </h3>

        {heldBatches.length === 0 ? (
          <div className="rounded-xl border border-dashed border-stone-300 p-5 text-center text-xs text-stone-500">
            Ví hiện tại chưa giữ lô rượu nào.
          </div>
        ) : (
          <div className="space-y-5">
            {heldBatches.map((batch) => {
              const inTransit = batch.pendingCustodian !== ZeroAddress;
              const cond = conditionForms[batch.id] ?? DEFAULT_CONDITION_FORM;
              const parsedTemp = Number(cond.tempC);
              const parsedHumidity = Number(cond.humidity);
              const tempDeciC = Math.round(parsedTemp * 10);
              const condLocBytes = getUtf8ByteLength(cond.location.trim());
              const condNoteBytes = getUtf8ByteLength(cond.note.trim());
              const isTempOutOfRecommended =
                Number.isFinite(parsedTemp) && (parsedTemp < TEMP_MIN_C || parsedTemp > TEMP_MAX_C);

              const canRecordCondition =
                Boolean(writeContract) &&
                !batch.recalled &&
                cond.tempC.trim() !== "" &&
                Number.isFinite(parsedTemp) &&
                tempDeciC >= -32768 &&
                tempDeciC <= 32767 &&
                cond.humidity.trim() !== "" &&
                Number.isInteger(parsedHumidity) &&
                parsedHumidity >= 0 &&
                parsedHumidity <= 100 &&
                condLocBytes > 0 &&
                condLocBytes <= 128 &&
                condNoteBytes <= 128;

              const ship = shipForms[batch.id] ?? DEFAULT_SHIP_FORM;
              const trimmedTo = ship.to.trim();
              const isToValid = isAddress(trimmedTo);
              const isSelfRecipient = isToValid && trimmedTo.toLowerCase() === lowerAccount;
              const shipLocBytes = getUtf8ByteLength(ship.location.trim());
              const shipNoteBytes = getUtf8ByteLength(ship.note.trim());
              const canShip =
                Boolean(writeContract) &&
                !batch.recalled &&
                !inTransit &&
                batch.stage === 3 &&
                isToValid &&
                !isSelfRecipient &&
                ship.recipientHasRole !== false &&
                shipLocBytes > 0 &&
                shipLocBytes <= 128 &&
                shipNoteBytes <= 128;

              return (
                <article
                  key={batch.id}
                  className="space-y-4 rounded-xl border border-stone-200 bg-white p-4 shadow-xs sm:p-5"
                >
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div>
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="rounded-md bg-wine-100 px-2 py-0.5 text-xs font-bold text-wine-900">
                          Lô #{batch.id}
                        </span>
                        <h4 className="text-base font-bold text-stone-900">
                          {batch.name} ({batch.vintage})
                        </h4>
                        {batch.recalled && (
                          <span className="rounded-full bg-red-100 px-2.5 py-0.5 text-xs font-bold text-red-800">
                            Đã thu hồi
                          </span>
                        )}
                        {inTransit && (
                          <span className="rounded-full bg-amber-100 px-2.5 py-0.5 text-xs font-semibold text-amber-900">
                            Đang chờ bàn giao
                          </span>
                        )}
                      </div>
                      <p className="mt-1 text-xs text-stone-500">
                        {batch.appellation} • {batch.registeredBottles}/{batch.totalBottles} chai đã đăng ký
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

                  {!batch.recalled && (
                    <div className="grid gap-4 border-t border-stone-100 pt-4 lg:grid-cols-2">
                      {/* Form FR-07: Ghi điều kiện bảo quản */}
                      <div className="space-y-3 rounded-lg border border-stone-200 bg-stone-50/70 p-3.5">
                        <h5 className="text-sm font-bold text-wine-950">
                          Ghi điều kiện bảo quản (FR-07)
                        </h5>

                        <div className="grid grid-cols-2 gap-2.5">
                          <div>
                            <label
                              htmlFor={`cond-temp-${batch.id}`}
                              className="block text-xs font-medium text-stone-700"
                            >
                              Nhiệt độ (°C) *
                            </label>
                            <input
                              id={`cond-temp-${batch.id}`}
                              type="number"
                              step="0.1"
                              value={cond.tempC}
                              onChange={(e) =>
                                setConditionForms((prev) => ({
                                  ...prev,
                                  [batch.id]: { ...cond, tempC: e.target.value },
                                }))
                              }
                              className="mt-1 w-full rounded-lg border border-stone-300 bg-white px-2.5 py-1.5 text-sm focus:border-wine-800 focus:outline-none"
                            />
                          </div>
                          <div>
                            <label
                              htmlFor={`cond-hum-${batch.id}`}
                              className="block text-xs font-medium text-stone-700"
                            >
                              Độ ẩm (0–100%) *
                            </label>
                            <input
                              id={`cond-hum-${batch.id}`}
                              type="number"
                              min={0}
                              max={100}
                              value={cond.humidity}
                              onChange={(e) =>
                                setConditionForms((prev) => ({
                                  ...prev,
                                  [batch.id]: { ...cond, humidity: e.target.value },
                                }))
                              }
                              className="mt-1 w-full rounded-lg border border-stone-300 bg-white px-2.5 py-1.5 text-sm focus:border-wine-800 focus:outline-none"
                            />
                          </div>
                        </div>

                        {isTempOutOfRecommended && (
                          <p className="text-xs font-medium text-amber-800">
                            Lưu ý: Nhiệt độ ngoài ngưỡng khuyến nghị ({TEMP_MIN_C}–{TEMP_MAX_C} °C) sẽ kích hoạt cảnh báo trên trang tra cứu.
                          </p>
                        )}

                        <div>
                          <label
                            htmlFor={`cond-loc-${batch.id}`}
                            className="block text-xs font-medium text-stone-700"
                          >
                            Vị trí đo * ({condLocBytes}/128 bytes)
                          </label>
                          <input
                            id={`cond-loc-${batch.id}`}
                            type="text"
                            value={cond.location}
                            onChange={(e) =>
                              setConditionForms((prev) => ({
                                ...prev,
                                [batch.id]: { ...cond, location: e.target.value },
                              }))
                            }
                            placeholder="Ví dụ: Kho lạnh Cát Lái #2"
                            className="mt-1 w-full rounded-lg border border-stone-300 bg-white px-2.5 py-1.5 text-xs focus:border-wine-800 focus:outline-none"
                          />
                        </div>

                        <div>
                          <label
                            htmlFor={`cond-note-${batch.id}`}
                            className="block text-xs font-medium text-stone-700"
                          >
                            Ghi chú ({condNoteBytes}/128 bytes)
                          </label>
                          <input
                            id={`cond-note-${batch.id}`}
                            type="text"
                            value={cond.note}
                            onChange={(e) =>
                              setConditionForms((prev) => ({
                                ...prev,
                                [batch.id]: { ...cond, note: e.target.value },
                              }))
                            }
                            placeholder="Tình trạng xe lạnh / hầm bảo quản..."
                            className="mt-1 w-full rounded-lg border border-stone-300 bg-white px-2.5 py-1.5 text-xs focus:border-wine-800 focus:outline-none"
                          />
                        </div>

                        <TxButton
                          label="Ghi nhận điều kiện"
                          pendingLabel="Đang ghi điều kiện..."
                          variant="secondary"
                          abi={abi}
                          disabled={!canRecordCondition}
                          onExecute={async () => {
                            if (!writeContract) throw new Error("Ví chưa sẵn sàng.");
                            return writeContract.recordCondition(
                              BigInt(batch.id),
                              tempDeciC,
                              parsedHumidity,
                              cond.location.trim(),
                              cond.note.trim(),
                            ) as Promise<ContractTransactionResponse>;
                          }}
                          onSuccess={() => {
                            setConditionForms((prev) => ({
                              ...prev,
                              [batch.id]: { ...cond, location: "", note: "" },
                            }));
                          }}
                        />
                      </div>

                      {/* Form FR-06: Gửi tiếp hoặc Hủy gửi */}
                      <div className="space-y-3 rounded-lg border border-stone-200 bg-stone-50/70 p-3.5">
                        <h5 className="text-sm font-bold text-wine-950">
                          Chuyển giao lô hàng (FR-06)
                        </h5>

                        {batch.stage !== 3 ? (
                          <p className="text-xs text-stone-600">
                            Lô chỉ có thể chuyển giao sau khi đã đạt giai đoạn Đóng chai (Bottled).
                          </p>
                        ) : inTransit ? (
                          <div className="space-y-3">
                            <p className="text-xs text-stone-700">
                              Đang chờ xác nhận nhận hàng từ:{" "}
                              <AddressText address={batch.pendingCustodian} />
                            </p>
                            <TxButton
                              label="Hủy lệnh gửi hàng"
                              pendingLabel="Đang hủy gửi..."
                              variant="danger"
                              abi={abi}
                              disabled={!writeContract}
                              onExecute={async () => {
                                if (!writeContract) throw new Error("Ví chưa sẵn sàng.");
                                return writeContract.cancelShipment(
                                  BigInt(batch.id),
                                ) as Promise<ContractTransactionResponse>;
                              }}
                              onSuccess={refreshBatches}
                            />
                          </div>
                        ) : (
                          <>
                            <div>
                              <label
                                htmlFor={`ship-to-${batch.id}`}
                                className="block text-xs font-medium text-stone-700"
                              >
                                Địa chỉ ví người nhận (Distributor/Retailer) *
                              </label>
                              <input
                                id={`ship-to-${batch.id}`}
                                type="text"
                                value={ship.to}
                                onChange={(e) => void checkRecipientRole(batch.id, e.target.value)}
                                placeholder="0x..."
                                className="mt-1 w-full rounded-lg border border-stone-300 bg-white px-2.5 py-1.5 font-mono text-xs focus:border-wine-800 focus:outline-none"
                              />
                              {trimmedTo.length > 0 && !isToValid && (
                                <p className="mt-1 text-xs font-medium text-red-700">
                                  Địa chỉ ví không hợp lệ.
                                </p>
                              )}
                              {isSelfRecipient && (
                                <p className="mt-1 text-xs font-medium text-red-700">
                                  Không thể gửi lô hàng cho chính ví đang giữ.
                                </p>
                              )}
                              {isToValid && !isSelfRecipient && (
                                <p className="mt-1 text-xs text-stone-600">
                                  {ship.checkingRole
                                    ? "Đang kiểm tra vai trò người nhận..."
                                    : ship.recipientHasRole === true
                                      ? "Hợp lệ: ví nhận đã có quyền Distributor hoặc Retailer."
                                      : ship.recipientHasRole === false
                                        ? "Cảnh báo: ví nhận chưa có DISTRIBUTOR_ROLE hoặc RETAILER_ROLE."
                                        : ""}
                                </p>
                              )}
                            </div>

                            <div>
                              <label
                                htmlFor={`ship-loc-${batch.id}`}
                                className="block text-xs font-medium text-stone-700"
                              >
                                Vị trí xuất kho * ({shipLocBytes}/128 bytes)
                              </label>
                              <input
                                id={`ship-loc-${batch.id}`}
                                type="text"
                                value={ship.location}
                                onChange={(e) =>
                                  setShipForms((prev) => ({
                                    ...prev,
                                    [batch.id]: { ...ship, location: e.target.value },
                                  }))
                                }
                                placeholder="Ví dụ: Kho trung chuyển Cát Lái"
                                className="mt-1 w-full rounded-lg border border-stone-300 bg-white px-2.5 py-1.5 text-xs focus:border-wine-800 focus:outline-none"
                              />
                            </div>

                            <div>
                              <label
                                htmlFor={`ship-note-${batch.id}`}
                                className="block text-xs font-medium text-stone-700"
                              >
                                Ghi chú vận chuyển ({shipNoteBytes}/128 bytes)
                              </label>
                              <input
                                id={`ship-note-${batch.id}`}
                                type="text"
                                value={ship.note}
                                onChange={(e) =>
                                  setShipForms((prev) => ({
                                    ...prev,
                                    [batch.id]: { ...ship, note: e.target.value },
                                  }))
                                }
                                placeholder="Số vận đơn / xe lạnh..."
                                className="mt-1 w-full rounded-lg border border-stone-300 bg-white px-2.5 py-1.5 text-xs focus:border-wine-800 focus:outline-none"
                              />
                            </div>

                            <TxButton
                              label="Gửi hàng (Ship)"
                              pendingLabel="Đang gửi hàng..."
                              abi={abi}
                              disabled={!canShip}
                              onExecute={async () => {
                                if (!writeContract) throw new Error("Ví chưa sẵn sàng.");
                                return writeContract.shipBatch(
                                  BigInt(batch.id),
                                  trimmedTo,
                                  ship.location.trim(),
                                  ship.note.trim(),
                                ) as Promise<ContractTransactionResponse>;
                              }}
                              onSuccess={() => {
                                setShipForms((prev) => ({
                                  ...prev,
                                  [batch.id]: DEFAULT_SHIP_FORM,
                                }));
                                refreshBatches();
                              }}
                            />
                          </>
                        )}
                      </div>
                    </div>
                  )}
                </article>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
}
