const parsedChainId = Number(import.meta.env.VITE_CHAIN_ID ?? "31337");

export const TARGET_CHAIN_ID: number = Number.isFinite(parsedChainId) ? parsedChainId : 31337;
export const TARGET_CHAIN_HEX: string = `0x${TARGET_CHAIN_ID.toString(16)}`;
export const RPC_URL: string =
  (import.meta.env.VITE_RPC_URL as string | undefined) || "http://127.0.0.1:8545";

export const NETWORK_NAMES: Record<number, string> = {
  31337: "Hardhat Local",
  11155111: "Sepolia Testnet",
};

export function getNetworkName(chainId: number | null): string {
  if (chainId === null) return "Chưa kết nối";
  return NETWORK_NAMES[chainId] ?? `Mạng #${chainId}`;
}

export function formatShortAddress(address: string): string {
  if (address.length < 10) return address;
  return `${address.slice(0, 6)}...${address.slice(-4)}`;
}
