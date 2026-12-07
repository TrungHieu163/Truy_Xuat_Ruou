import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from "react";
import { BrowserProvider, type JsonRpcSigner } from "ethers";
import { RPC_URL, TARGET_CHAIN_HEX, TARGET_CHAIN_ID, getNetworkName } from "../lib/chain";

interface WalletState {
  account: string | null;
  chainId: number | null;
  provider: BrowserProvider | null;
  signer: JsonRpcSigner | null;
  hasMetaMask: boolean;
  isConnecting: boolean;
  isWrongNetwork: boolean;
  error: string | null;
  connect: () => Promise<void>;
  disconnect: () => void;
  switchNetwork: () => Promise<void>;
  clearError: () => void;
}

const WalletContext = createContext<WalletState | undefined>(undefined);

function isUserRejectedError(err: unknown): boolean {
  if (typeof err !== "object" || err === null) return false;
  const record = err as { code?: unknown; info?: { error?: { code?: unknown } } };
  return (
    record.code === "ACTION_REJECTED" ||
    record.code === 4001 ||
    record.info?.error?.code === 4001
  );
}

function getRpcErrorCode(err: unknown): number | null {
  if (typeof err !== "object" || err === null) return null;
  const record = err as { code?: unknown; info?: { error?: { code?: unknown } } };
  if (typeof record.code === "number") return record.code;
  if (typeof record.info?.error?.code === "number") return record.info.error.code;
  return null;
}

export function WalletProvider({ children }: { children: ReactNode }) {
  const hasMetaMask = typeof window !== "undefined" && Boolean(window.ethereum);
  const [account, setAccount] = useState<string | null>(null);
  const [chainId, setChainId] = useState<number | null>(null);
  const [provider, setProvider] = useState<BrowserProvider | null>(null);
  const [signer, setSigner] = useState<JsonRpcSigner | null>(null);
  const [isConnecting, setIsConnecting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const syncFromProvider = useCallback(async (accounts: string[]) => {
    if (!window.ethereum || accounts.length === 0) {
      setAccount(null);
      setSigner(null);
      setProvider(null);
      setChainId(null);
      return;
    }

    const browserProvider = new BrowserProvider(window.ethereum);
    const network = await browserProvider.getNetwork();
    const nextSigner = await browserProvider.getSigner();
    const nextAddress = await nextSigner.getAddress();

    setProvider(browserProvider);
    setSigner(nextSigner);
    setAccount(nextAddress);
    setChainId(Number(network.chainId));
  }, []);

  // Khôi phục kết nối nếu ví đã từng cấp quyền cho trang trước đó
  useEffect(() => {
    if (!window.ethereum) return;
    let active = true;

    window.ethereum
      .request({ method: "eth_accounts" })
      .then((res) => {
        if (!active || !Array.isArray(res)) return;
        const accounts = res.filter((item): item is string => typeof item === "string");
        if (accounts.length > 0) {
          void syncFromProvider(accounts);
        }
      })
      .catch(() => {
        // Không làm gián đoạn trang tra cứu công khai nếu đọc eth_accounts lỗi
      });

    const handleAccountsChanged = (accountsArg: unknown) => {
      const accounts = Array.isArray(accountsArg)
        ? accountsArg.filter((item): item is string => typeof item === "string")
        : [];
      void syncFromProvider(accounts);
    };

    const handleChainChanged = () => {
      if (!window.ethereum) return;
      window.ethereum
        .request({ method: "eth_accounts" })
        .then((res) => {
          const accounts = Array.isArray(res)
            ? res.filter((item): item is string => typeof item === "string")
            : [];
          void syncFromProvider(accounts);
        })
        .catch(() => undefined);
    };

    window.ethereum.on("accountsChanged", handleAccountsChanged);
    window.ethereum.on("chainChanged", handleChainChanged);

    return () => {
      active = false;
      window.ethereum?.removeListener("accountsChanged", handleAccountsChanged);
      window.ethereum?.removeListener("chainChanged", handleChainChanged);
    };
  }, [syncFromProvider]);

  const connect = useCallback(async () => {
    if (!window.ethereum) {
      setError("Chưa phát hiện MetaMask. Hãy cài đặt extension MetaMask trên trình duyệt.");
      return;
    }

    setIsConnecting(true);
    setError(null);
    try {
      const res = await window.ethereum.request({ method: "eth_requestAccounts" });
      const accounts = Array.isArray(res)
        ? res.filter((item): item is string => typeof item === "string")
        : [];
      await syncFromProvider(accounts);
    } catch (err) {
      if (isUserRejectedError(err)) {
        setError("Bạn đã hủy yêu cầu kết nối ví.");
      } else {
        setError("Không thể kết nối ví MetaMask. Vui lòng thử lại.");
      }
    } finally {
      setIsConnecting(false);
    }
  }, [syncFromProvider]);

  const disconnect = useCallback(() => {
    setAccount(null);
    setSigner(null);
    setProvider(null);
    setChainId(null);
    setError(null);
  }, []);

  const switchNetwork = useCallback(async () => {
    if (!window.ethereum) return;
    setError(null);

    try {
      await window.ethereum.request({
        method: "wallet_switchEthereumChain",
        params: [{ chainId: TARGET_CHAIN_HEX }],
      });
    } catch (err) {
      if (isUserRejectedError(err)) {
        setError("Bạn đã hủy chuyển mạng.");
        return;
      }

      // Mã 4902: mạng chưa có trong MetaMask → đề xuất thêm mạng local
      if (getRpcErrorCode(err) === 4902) {
        try {
          await window.ethereum.request({
            method: "wallet_addEthereumChain",
            params: [
              {
                chainId: TARGET_CHAIN_HEX,
                chainName: getNetworkName(TARGET_CHAIN_ID),
                nativeCurrency: { name: "Ether", symbol: "ETH", decimals: 18 },
                rpcUrls: [RPC_URL],
              },
            ],
          });
        } catch (addErr) {
          if (isUserRejectedError(addErr)) {
            setError("Bạn đã hủy thêm mạng mới.");
          } else {
            setError("Không thể tự thêm mạng vào MetaMask. Hãy thêm thủ công theo hướng dẫn.");
          }
        }
      } else {
        setError("Không thể chuyển mạng tự động. Hãy đổi mạng trong MetaMask.");
      }
    }
  }, []);

  const clearError = useCallback(() => setError(null), []);
  const isWrongNetwork = account !== null && chainId !== null && chainId !== TARGET_CHAIN_ID;

  return (
    <WalletContext.Provider
      value={{
        account,
        chainId,
        provider,
        signer,
        hasMetaMask,
        isConnecting,
        isWrongNetwork,
        error,
        connect,
        disconnect,
        switchNetwork,
        clearError,
      }}
    >
      {children}
    </WalletContext.Provider>
  );
}

// eslint-disable-next-line react-refresh/only-export-components
export function useWallet(): WalletState {
  const ctx = useContext(WalletContext);
  if (!ctx) {
    throw new Error("useWallet phải được dùng bên trong WalletProvider.");
  }
  return ctx;
}
