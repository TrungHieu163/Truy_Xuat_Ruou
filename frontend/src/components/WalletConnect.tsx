import { useWallet } from "../hooks/useWallet";
import { formatShortAddress, getNetworkName, TARGET_CHAIN_ID } from "../lib/chain";

export function WalletConnect() {
  const { account, chainId, hasMetaMask, isConnecting, isWrongNetwork, connect, disconnect } =
    useWallet();

  if (!hasMetaMask) {
    return (
      <a
        href="https://metamask.io/download/"
        target="_blank"
        rel="noreferrer"
        className="inline-flex items-center rounded-lg border border-wine-700 bg-wine-900 px-3 py-1.5 text-sm font-medium text-white hover:bg-wine-800"
      >
        Cài MetaMask
      </a>
    );
  }

  if (!account) {
    return (
      <button
        type="button"
        onClick={() => void connect()}
        disabled={isConnecting}
        className="inline-flex cursor-pointer items-center rounded-lg bg-wine-800 px-4 py-1.5 text-sm font-medium text-white transition hover:bg-wine-700 disabled:cursor-not-allowed disabled:opacity-60"
      >
        {isConnecting ? "Đang kết nối..." : "Kết nối ví"}
      </button>
    );
  }

  return (
    <div className="flex flex-wrap items-center gap-2">
      <span
        className={`rounded-full px-2.5 py-1 text-xs font-medium ${
          isWrongNetwork
            ? "border border-amber-300 bg-amber-100 text-amber-900"
            : "border border-emerald-200 bg-emerald-50 text-emerald-800"
        }`}
      >
        {isWrongNetwork ? `Sai mạng (#${chainId})` : getNetworkName(chainId)}
      </span>
      <span
        title={account}
        className="rounded-lg border border-stone-300 bg-white px-2.5 py-1 font-mono text-xs text-stone-800"
      >
        {formatShortAddress(account)}
      </span>
      <button
        type="button"
        onClick={disconnect}
        className="cursor-pointer rounded-lg border border-stone-300 px-2.5 py-1 text-xs font-medium text-stone-700 hover:bg-stone-100"
      >
        Ngắt
      </button>
    </div>
  );
}

export function NetworkBanner() {
  const { isWrongNetwork, chainId, switchNetwork, error, clearError } = useWallet();

  return (
    <>
      {isWrongNetwork && (
        <div
          role="alert"
          className="border-b border-amber-300 bg-amber-50 px-4 py-2.5 text-sm text-amber-950"
        >
          <div className="mx-auto flex max-w-5xl flex-wrap items-center justify-between gap-2">
            <span>
              <strong>Cảnh báo sai mạng:</strong> Ví đang ở mạng #{chainId}, hệ thống yêu cầu{" "}
              <strong>
                {getNetworkName(TARGET_CHAIN_ID)} (chainId {TARGET_CHAIN_ID})
              </strong>
              .
            </span>
            <button
              type="button"
              onClick={() => void switchNetwork()}
              className="cursor-pointer rounded-md bg-amber-800 px-3 py-1 text-xs font-semibold text-white hover:bg-amber-900"
            >
              Chuyển mạng
            </button>
          </div>
        </div>
      )}

      {error && (
        <div
          role="status"
          className="border-b border-wine-100 bg-wine-100/70 px-4 py-2 text-sm text-wine-950"
        >
          <div className="mx-auto flex max-w-5xl items-center justify-between gap-2">
            <span>{error}</span>
            <button
              type="button"
              onClick={clearError}
              className="cursor-pointer text-xs font-semibold underline"
            >
              Đóng
            </button>
          </div>
        </div>
      )}
    </>
  );
}
