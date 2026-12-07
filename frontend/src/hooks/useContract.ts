import { useCallback, useEffect, useMemo, useState } from "react";
import { Contract, JsonRpcProvider, type InterfaceAbi } from "ethers";
import { RPC_URL } from "../lib/chain";
import { useWallet } from "./useWallet";

export interface DeploymentConfig {
  address: string;
  chainId: number;
  deploymentBlock: number;
  network?: string;
  deployedAt?: string;
  abi: InterfaceAbi;
}

interface UseContractResult {
  deployment: DeploymentConfig | null;
  readProvider: JsonRpcProvider;
  readContract: Contract | null;
  writeContract: Contract | null;
  isLoading: boolean;
  error: string | null;
  reload: () => void;
}

function isValidDeployment(data: unknown): data is DeploymentConfig {
  if (typeof data !== "object" || data === null) return false;
  const record = data as Record<string, unknown>;
  return (
    typeof record.address === "string" &&
    record.address.startsWith("0x") &&
    typeof record.chainId === "number" &&
    typeof record.deploymentBlock === "number" &&
    Array.isArray(record.abi)
  );
}

export function useContract(): UseContractResult {
  const { signer, isWrongNetwork } = useWallet();
  const [deployment, setDeployment] = useState<DeploymentConfig | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [reloadToken, setReloadToken] = useState(0);

  const readProvider = useMemo(() => new JsonRpcProvider(RPC_URL), []);

  useEffect(() => {
    let active = true;

    async function fetchDeployment() {
      setIsLoading(true);
      setError(null);
      try {
        const response = await fetch("/deployment.json", { cache: "no-store" });
        if (!response.ok) {
          throw new Error(`HTTP ${response.status}`);
        }
        const json: unknown = await response.json();
        if (!isValidDeployment(json)) {
          throw new Error("Cấu trúc deployment.json không hợp lệ.");
        }
        if (active) {
          setDeployment(json);
        }
      } catch {
        if (active) {
          setDeployment(null);
          setError(
            "Chưa triển khai contract hoặc không tải được /deployment.json. Hãy chạy node local và script deploy trước.",
          );
        }
      } finally {
        if (active) {
          setIsLoading(false);
        }
      }
    }

    void fetchDeployment();
    return () => {
      active = false;
    };
  }, [reloadToken]);

  const readContract = useMemo(() => {
    if (!deployment) return null;
    return new Contract(deployment.address, deployment.abi, readProvider);
  }, [deployment, readProvider]);

  const writeContract = useMemo(() => {
    if (!deployment || !signer || isWrongNetwork) return null;
    return new Contract(deployment.address, deployment.abi, signer);
  }, [deployment, signer, isWrongNetwork]);

  const reload = useCallback(() => {
    setReloadToken((prev) => prev + 1);
  }, []);

  return {
    deployment,
    readProvider,
    readContract,
    writeContract,
    isLoading,
    error,
    reload,
  };
}
