import { useCallback, useEffect, useState } from "react";
import type { Contract } from "ethers";

export type RoleKey = "admin" | "producer" | "certifier" | "distributor" | "retailer";

export interface RoleFlags {
  admin: boolean;
  producer: boolean;
  certifier: boolean;
  distributor: boolean;
  retailer: boolean;
}

export const ROLE_LABELS: Record<RoleKey, string> = {
  admin: "Quản trị (Admin)",
  producer: "Nhà sản xuất (Producer)",
  certifier: "Cơ quan kiểm định (Certifier)",
  distributor: "Nhà phân phối (Distributor)",
  retailer: "Nhà bán lẻ (Retailer)",
};

const EMPTY_ROLES: RoleFlags = {
  admin: false,
  producer: false,
  certifier: false,
  distributor: false,
  retailer: false,
};

interface UseRolesResult {
  roles: RoleFlags;
  roleList: RoleKey[];
  hasAnyRole: boolean;
  isLoading: boolean;
  error: string | null;
  refresh: () => void;
}

export function useRoles(contract: Contract | null, account: string | null): UseRolesResult {
  const [roles, setRoles] = useState<RoleFlags>(EMPTY_ROLES);
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [refreshToken, setRefreshToken] = useState(0);

  useEffect(() => {
    let active = true;

    async function fetchRoles() {
      if (!contract || !account) {
        if (active) {
          setRoles(EMPTY_ROLES);
          setError(null);
          setIsLoading(false);
        }
        return;
      }

      if (active) {
        setIsLoading(true);
        setError(null);
      }

      try {
        const [adminRole, producerRole, certifierRole, distributorRole, retailerRole] =
          await Promise.all([
            contract.DEFAULT_ADMIN_ROLE() as Promise<string>,
            contract.PRODUCER_ROLE() as Promise<string>,
            contract.CERTIFIER_ROLE() as Promise<string>,
            contract.DISTRIBUTOR_ROLE() as Promise<string>,
            contract.RETAILER_ROLE() as Promise<string>,
          ]);

        const [admin, producer, certifier, distributor, retailer] = await Promise.all([
          contract.hasRole(adminRole, account) as Promise<boolean>,
          contract.hasRole(producerRole, account) as Promise<boolean>,
          contract.hasRole(certifierRole, account) as Promise<boolean>,
          contract.hasRole(distributorRole, account) as Promise<boolean>,
          contract.hasRole(retailerRole, account) as Promise<boolean>,
        ]);

        if (active) {
          setRoles({ admin, producer, certifier, distributor, retailer });
        }
      } catch {
        if (active) {
          setRoles(EMPTY_ROLES);
          setError(
            "Không đọc được vai trò từ smart contract. Hãy kiểm tra node local đang chạy và contract đã được triển khai.",
          );
        }
      } finally {
        if (active) {
          setIsLoading(false);
        }
      }
    }

    void fetchRoles();
    return () => {
      active = false;
    };
  }, [contract, account, refreshToken]);

  const refresh = useCallback(() => {
    setRefreshToken((prev) => prev + 1);
  }, []);

  const roleList = (Object.keys(roles) as RoleKey[]).filter((key) => roles[key]);

  return {
    roles,
    roleList,
    hasAnyRole: roleList.length > 0,
    isLoading,
    error,
    refresh,
  };
}
