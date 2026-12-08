import { useCallback, useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { isAddress, type Contract, type ContractTransactionResponse, type InterfaceAbi } from "ethers";
import { TxButton } from "./TxButton";
import { formatShortAddress } from "../lib/chain";
import { getStageLabel } from "../lib/format";

interface AdminPanelProps {
  readContract: Contract | null;
  writeContract: Contract | null;
  abi: InterfaceAbi;
  onRolesUpdated?: () => void;
}

type AssignableRole =
  | "PRODUCER_ROLE"
  | "CERTIFIER_ROLE"
  | "DISTRIBUTOR_ROLE"
  | "RETAILER_ROLE"
  | "DEFAULT_ADMIN_ROLE";

const ASSIGNABLE_ROLES: { key: AssignableRole; label: string }[] = [
  { key: "PRODUCER_ROLE", label: "Nhà sản xuất (PRODUCER_ROLE)" },
  { key: "CERTIFIER_ROLE", label: "Cơ quan kiểm định (CERTIFIER_ROLE)" },
  { key: "DISTRIBUTOR_ROLE", label: "Nhà phân phối (DISTRIBUTOR_ROLE)" },
  { key: "RETAILER_ROLE", label: "Nhà bán lẻ (RETAILER_ROLE)" },
  { key: "DEFAULT_ADMIN_ROLE", label: "Quản trị viên (DEFAULT_ADMIN_ROLE)" },
];

interface BatchSummary {
  id: bigint;
  name: string;
  vintage: number;
  stage: number;
  recalled: boolean;
  producer: string;
}

function getUtf8ByteLength(value: string): number {
  return new TextEncoder().encode(value).length;
}

export function AdminPanel({
  readContract,
  writeContract,
  abi,
  onRolesUpdated,
}: AdminPanelProps) {
  const [targetAddress, setTargetAddress] = useState("");
  const [selectedRole, setSelectedRole] = useState<AssignableRole>("PRODUCER_ROLE");
  const [targetHasRole, setTargetHasRole] = useState<boolean | null>(null);
  const [checkingRole, setCheckingRole] = useState(false);
  const [roleCheckToken, setRoleCheckToken] = useState(0);

  const [batches, setBatches] = useState<BatchSummary[]>([]);
  const [loadingBatches, setLoadingBatches] = useState(false);
  const [batchReloadToken, setBatchReloadToken] = useState(0);
  const [recallBatchId, setRecallBatchId] = useState("");
  const [recallReason, setRecallReason] = useState("");

  const trimmedAddress = targetAddress.trim();
  const isAddressValid = trimmedAddress.length > 0 && isAddress(trimmedAddress);

  useEffect(() => {
    let active = true;

    async function fetchRoleStatus() {
      if (!readContract || !isAddressValid) {
        if (active) {
          setTargetHasRole(null);
          setCheckingRole(false);
        }
        return;
      }

      if (active) setCheckingRole(true);
      try {
        const roleHash = (await readContract[selectedRole]()) as string;
        const has = (await readContract.hasRole(roleHash, trimmedAddress)) as boolean;
        if (active) setTargetHasRole(has);
      } catch {
        if (active) setTargetHasRole(null);
      } finally {
        if (active) setCheckingRole(false);
      }
    }

    void fetchRoleStatus();
    return () => {
      active = false;
    };
  }, [readContract, isAddressValid, selectedRole, trimmedAddress, roleCheckToken]);

  useEffect(() => {
    let active = true;

    async function fetchBatches() {
      if (!readContract) return;
      if (active) setLoadingBatches(true);
      try {
        const total = (await readContract.batchCount()) as bigint;
        const list: BatchSummary[] = [];
        for (let id = 1n; id <= total; id++) {
          const b = await readContract.getBatch(id);
          list.push({
            id: BigInt(b.id),
            name: String(b.name),
            vintage: Number(b.vintage),
            stage: Number(b.stage),
            recalled: Boolean(b.recalled),
            producer: String(b.producer),
          });
        }
        if (active) setBatches(list);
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

  const checkTargetRole = useCallback(() => setRoleCheckToken((v) => v + 1), []);
  const loadBatches = useCallback(() => setBatchReloadToken((v) => v + 1), []);

  const selectedBatch = batches.find((b) => b.id.toString() === recallBatchId.trim()) ?? null;
  const trimmedReason = recallReason.trim();
  const reasonByteLen = getUtf8ByteLength(trimmedReason);
  const isRecallBatchIdValid = /^\d+$/.test(recallBatchId.trim()) && BigInt(recallBatchId.trim()) > 0n;
  const canRecall =
    Boolean(writeContract) &&
    isRecallBatchIdValid &&
    trimmedReason.length > 0 &&
    reasonByteLen <= 128 &&
    !(selectedBatch?.recalled ?? false);

  return (
    <div className="space-y-8">
      {/* Phần 1: Cấp / Thu hồi vai trò (FR-01) */}
      <section className="space-y-4">
        <div>
          <h2 className="text-lg font-bold text-wine-950">Quản lý phân quyền (FR-01)</h2>
          <p className="mt-1 text-sm text-stone-600">
            Cấp hoặc thu hồi vai trò cho địa chỉ ví trên hợp đồng thông minh.
          </p>
        </div>

        <div className="grid gap-4 sm:grid-cols-2">
          <div>
            <label htmlFor="admin-target-address" className="block text-sm font-medium text-stone-800">
              Địa chỉ ví đích
            </label>
            <input
              id="admin-target-address"
              type="text"
              value={targetAddress}
              onChange={(e) => setTargetAddress(e.target.value)}
              placeholder="0x..."
              className="mt-1.5 w-full rounded-lg border border-stone-300 px-3 py-2 font-mono text-sm text-stone-900 focus:border-wine-800 focus:outline-none focus:ring-2 focus:ring-wine-100"
            />
            {trimmedAddress.length > 0 && !isAddressValid && (
              <p className="mt-1 text-xs font-medium text-red-700">
                Địa chỉ ví không đúng định dạng Ethereum (0x + 40 ký tự hex).
              </p>
            )}
          </div>

          <div>
            <label htmlFor="admin-role-select" className="block text-sm font-medium text-stone-800">
              Vai trò
            </label>
            <select
              id="admin-role-select"
              value={selectedRole}
              onChange={(e) => setSelectedRole(e.target.value as AssignableRole)}
              className="mt-1.5 w-full rounded-lg border border-stone-300 bg-white px-3 py-2 text-sm text-stone-900 focus:border-wine-800 focus:outline-none focus:ring-2 focus:ring-wine-100"
            >
              {ASSIGNABLE_ROLES.map((item) => (
                <option key={item.key} value={item.key}>
                  {item.label}
                </option>
              ))}
            </select>
            {isAddressValid && (
              <p className="mt-1 text-xs text-stone-600">
                {checkingRole
                  ? "Đang kiểm tra trạng thái quyền..."
                  : targetHasRole === true
                    ? "Trạng thái hiện tại: Đã có vai trò này."
                    : targetHasRole === false
                      ? "Trạng thái hiện tại: Chưa có vai trò này."
                      : ""}
              </p>
            )}
          </div>
        </div>

        <div className="flex flex-wrap gap-3">
          <TxButton
            label="Cấp vai trò"
            pendingLabel="Đang cấp vai trò..."
            abi={abi}
            disabled={!writeContract || !isAddressValid || targetHasRole === true}
            onExecute={async () => {
              if (!writeContract) throw new Error("Ví chưa sẵn sàng.");
              const roleHash = (await writeContract[selectedRole]()) as string;
              return writeContract.grantRole(roleHash, trimmedAddress) as Promise<ContractTransactionResponse>;
            }}
            onSuccess={async () => {
              await checkTargetRole();
              onRolesUpdated?.();
            }}
          />

          <TxButton
            label="Thu hồi vai trò"
            pendingLabel="Đang thu hồi..."
            variant="danger"
            abi={abi}
            disabled={!writeContract || !isAddressValid || targetHasRole === false}
            onExecute={async () => {
              if (!writeContract) throw new Error("Ví chưa sẵn sàng.");
              const roleHash = (await writeContract[selectedRole]()) as string;
              return writeContract.revokeRole(roleHash, trimmedAddress) as Promise<ContractTransactionResponse>;
            }}
            onSuccess={async () => {
              await checkTargetRole();
              onRolesUpdated?.();
            }}
          />
        </div>
      </section>

      <hr className="border-stone-200" />

      {/* Phần 2: Thu hồi lô rượu (FR-09) */}
      <section className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-lg font-bold text-wine-950">Thu hồi lô rượu (FR-09)</h2>
            <p className="mt-1 text-sm text-stone-600">
              Admin có quyền thu hồi (recall) bất kỳ lô rượu nào khi phát hiện sự cố chất lượng hoặc
              nghi vấn giả mạo. Thao tác này không thể hoàn tác.
            </p>
          </div>
          <button
            type="button"
            onClick={() => void loadBatches()}
            disabled={loadingBatches}
            className="cursor-pointer rounded-lg border border-stone-300 px-3 py-1.5 text-xs font-medium text-stone-700 hover:bg-stone-100 disabled:opacity-50"
          >
            {loadingBatches ? "Đang tải..." : "Tải lại danh sách lô"}
          </button>
        </div>

        <div className="grid gap-4 sm:grid-cols-2">
          <div>
            <label htmlFor="admin-recall-batch" className="block text-sm font-medium text-stone-800">
              Chọn hoặc nhập ID lô
            </label>
            {batches.length > 0 ? (
              <select
                id="admin-recall-batch"
                value={recallBatchId}
                onChange={(e) => setRecallBatchId(e.target.value)}
                className="mt-1.5 w-full rounded-lg border border-stone-300 bg-white px-3 py-2 text-sm text-stone-900 focus:border-wine-800 focus:outline-none focus:ring-2 focus:ring-wine-100"
              >
                <option value="">-- Chọn lô rượu --</option>
                {batches.map((batch) => (
                  <option key={batch.id.toString()} value={batch.id.toString()}>
                    #{batch.id.toString()} — {batch.name} ({batch.vintage}) [
                    {batch.recalled ? "ĐÃ THU HỒI" : getStageLabel(batch.stage)}]
                  </option>
                ))}
              </select>
            ) : (
              <input
                id="admin-recall-batch"
                type="text"
                inputMode="numeric"
                value={recallBatchId}
                onChange={(e) => setRecallBatchId(e.target.value)}
                placeholder="Ví dụ: 1"
                className="mt-1.5 w-full rounded-lg border border-stone-300 px-3 py-2 text-sm text-stone-900 focus:border-wine-800 focus:outline-none focus:ring-2 focus:ring-wine-100"
              />
            )}
            {selectedBatch && (
              <p className="mt-1 text-xs text-stone-600">
                Nhà sản xuất:{" "}
                <span className="font-mono">{formatShortAddress(selectedBatch.producer)}</span> •{" "}
                <Link
                  to={`/batch/${selectedBatch.id.toString()}`}
                  className="font-medium text-wine-800 underline"
                >
                  Xem chi tiết lô #{selectedBatch.id.toString()}
                </Link>
              </p>
            )}
            {selectedBatch?.recalled && (
              <p className="mt-1 text-xs font-semibold text-red-700">
                Lô này đã bị thu hồi trước đó.
              </p>
            )}
          </div>

          <div>
            <label htmlFor="admin-recall-reason" className="block text-sm font-medium text-stone-800">
              Lý do thu hồi ({reasonByteLen}/128 bytes)
            </label>
            <input
              id="admin-recall-reason"
              type="text"
              value={recallReason}
              onChange={(e) => setRecallReason(e.target.value)}
              placeholder="Ví dụ: Phát hiện lỗi nút chai / nghi vấn làm giả"
              className="mt-1.5 w-full rounded-lg border border-stone-300 px-3 py-2 text-sm text-stone-900 focus:border-wine-800 focus:outline-none focus:ring-2 focus:ring-wine-100"
            />
            {reasonByteLen > 128 && (
              <p className="mt-1 text-xs font-medium text-red-700">
                Lý do vượt quá 128 byte UTF-8 cho phép.
              </p>
            )}
          </div>
        </div>

        <TxButton
          label="Thu hồi lô (Recall)"
          pendingLabel="Đang thu hồi lô..."
          variant="danger"
          abi={abi}
          disabled={!canRecall}
          onExecute={async () => {
            if (!writeContract) throw new Error("Ví chưa sẵn sàng.");
            return writeContract.recallBatch(
              BigInt(recallBatchId.trim()),
              trimmedReason,
            ) as Promise<ContractTransactionResponse>;
          }}
          onSuccess={async () => {
            setRecallReason("");
            await loadBatches();
          }}
        />
      </section>
    </div>
  );
}
