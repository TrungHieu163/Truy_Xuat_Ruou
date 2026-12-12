import { useState } from "react";
import { formatShortAddress } from "../lib/chain";

interface AddressTextProps {
  address: string;
  roleLabel?: string;
}

export function AddressText({ address, roleLabel }: AddressTextProps) {
  const [copied, setCopied] = useState(false);

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(address);
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    } catch {
      // Bỏ qua nếu trình duyệt chặn quyền clipboard
    }
  };

  return (
    <span className="inline-flex flex-wrap items-center gap-1.5 text-xs">
      <span className="font-mono text-stone-900" title={address}>
        {formatShortAddress(address)}
      </span>
      {roleLabel && (
        <span className="rounded bg-stone-100 px-1.5 py-0.5 font-sans text-[11px] font-medium text-stone-700">
          {roleLabel}
        </span>
      )}
      <button
        type="button"
        onClick={() => void handleCopy()}
        aria-label={`Sao chép địa chỉ ${address}`}
        className="cursor-pointer rounded border border-stone-300 bg-white px-1.5 py-0.5 font-sans text-[11px] font-medium text-stone-600 hover:bg-stone-100"
      >
        {copied ? "Đã chép" : "Chép"}
      </button>
    </span>
  );
}
