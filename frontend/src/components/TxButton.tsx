import { useState } from "react";
import type { ContractTransactionReceipt, ContractTransactionResponse, InterfaceAbi } from "ethers";
import { decodeContractError } from "../lib/errors";
import { formatShortHash } from "../lib/format";

type TxStatus = "idle" | "signing" | "confirming" | "success" | "error" | "cancelled";

interface TxButtonProps {
  label: string;
  pendingLabel?: string;
  disabled?: boolean;
  variant?: "primary" | "secondary" | "danger";
  className?: string;
  abi?: InterfaceAbi;
  onExecute: () => Promise<ContractTransactionResponse>;
  onSuccess?: (receipt: ContractTransactionReceipt | null) => void | Promise<void>;
}

const VARIANT_CLASSES: Record<NonNullable<TxButtonProps["variant"]>, string> = {
  primary: "bg-wine-800 text-white hover:bg-wine-700",
  secondary: "border border-stone-300 bg-white text-stone-800 hover:bg-stone-100",
  danger: "bg-red-700 text-white hover:bg-red-800",
};

export function TxButton({
  label,
  pendingLabel,
  disabled = false,
  variant = "primary",
  className = "",
  abi,
  onExecute,
  onSuccess,
}: TxButtonProps) {
  const [status, setStatus] = useState<TxStatus>("idle");
  const [txHash, setTxHash] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [technicalDetail, setTechnicalDetail] = useState<string | null>(null);

  const isBusy = status === "signing" || status === "confirming";

  const handleClick = async () => {
    setStatus("signing");
    setTxHash(null);
    setMessage("Vui lòng xác nhận giao dịch trong MetaMask...");
    setTechnicalDetail(null);

    try {
      const tx = await onExecute();
      setTxHash(tx.hash);
      setStatus("confirming");
      setMessage("Đang chờ xác nhận giao dịch trên blockchain...");

      const receipt = await tx.wait();
      setStatus("success");
      setMessage("Giao dịch đã xác nhận thành công.");

      if (onSuccess) {
        await onSuccess(receipt);
      }
    } catch (err) {
      const decoded = decodeContractError(err, abi);
      setStatus(decoded.isUserRejected ? "cancelled" : "error");
      setMessage(decoded.message);
      setTechnicalDetail(decoded.technicalDetail ?? null);
    }
  };

  return (
    <div className="space-y-2">
      <button
        type="button"
        disabled={disabled || isBusy}
        onClick={() => void handleClick()}
        className={`inline-flex cursor-pointer items-center justify-center rounded-lg px-4 py-2 text-sm font-semibold transition disabled:cursor-not-allowed disabled:opacity-50 ${VARIANT_CLASSES[variant]} ${className}`}
      >
        {status === "signing"
          ? "Đang chờ ký..."
          : status === "confirming"
            ? (pendingLabel ?? "Đang xác nhận...")
            : label}
      </button>

      {status !== "idle" && message && (
        <div
          role={status === "error" ? "alert" : "status"}
          className={`rounded-lg border px-3 py-2 text-xs ${
            status === "success"
              ? "border-emerald-200 bg-emerald-50 text-emerald-900"
              : status === "error"
                ? "border-red-200 bg-red-50 text-red-900"
                : status === "cancelled"
                  ? "border-stone-200 bg-stone-50 text-stone-700"
                  : "border-amber-200 bg-amber-50 text-amber-900"
          }`}
        >
          <p className="font-medium">{message}</p>
          {txHash && (
            <p className="mt-1 font-mono text-[11px] opacity-80">
              Tx: <span title={txHash}>{formatShortHash(txHash)}</span>
            </p>
          )}
          {technicalDetail && (
            <details className="mt-1">
              <summary className="cursor-pointer font-medium opacity-80">
                Chi tiết kỹ thuật
              </summary>
              <p className="mt-1 break-all font-mono text-[11px] opacity-80">{technicalDetail}</p>
            </details>
          )}
        </div>
      )}
    </div>
  );
}
