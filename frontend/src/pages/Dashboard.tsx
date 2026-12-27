import { useEffect, useState } from "react";
import { AdminPanel } from "../components/AdminPanel";
import { CertifierPanel } from "../components/CertifierPanel";
import { LogisticsPanel } from "../components/LogisticsPanel";
import { ProducerPanel } from "../components/ProducerPanel";
import { RoleBadge } from "../components/RoleBadge";
import { useContract } from "../hooks/useContract";
import { ROLE_LABELS, useRoles, type RoleKey } from "../hooks/useRoles";
import { useWallet } from "../hooks/useWallet";
import { formatShortAddress, getNetworkName, TARGET_CHAIN_ID } from "../lib/chain";

export function Dashboard() {
  const { account, hasMetaMask, isWrongNetwork, isConnecting, connect, switchNetwork } =
    useWallet();
  const {
    deployment,
    readContract,
    writeContract,
    isLoading: isContractLoading,
    error: contractError,
    reload: reloadContract,
  } = useContract();
  const {
    roles,
    roleList,
    hasAnyRole,
    isLoading: isRolesLoading,
    error: rolesError,
    refresh: refreshRoles,
  } = useRoles(readContract, !isWrongNetwork ? account : null);

  const [selectedTab, setSelectedTab] = useState<RoleKey | null>(null);
  const [stats, setStats] = useState<{ batches: number; bottles: number } | null>(null);
  const [statsToken, setStatsToken] = useState(0);

  const activeTab: RoleKey | null =
    selectedTab && roles[selectedTab] ? selectedTab : (roleList[0] ?? null);

  useEffect(() => {
    if (!readContract) return;
    let active = true;
    const contractRef = readContract;

    async function loadStats() {
      try {
        const [batchTotal, bottleTotal] = await Promise.all([
          contractRef.batchCount() as Promise<bigint>,
          contractRef.bottleCount() as Promise<bigint>,
        ]);
        if (active) {
          setStats({ batches: Number(batchTotal), bottles: Number(bottleTotal) });
        }
      } catch {
        if (active) setStats(null);
      }
    }

    void loadStats();
    return () => {
      active = false;
    };
  }, [readContract, statsToken]);

  if (!hasMetaMask) {
    return (
      <div className="mx-auto max-w-lg rounded-2xl border border-stone-200 bg-white p-6 text-center">
        <h1 className="text-lg font-bold text-stone-900">Cần ví MetaMask để quản lý</h1>
        <p className="mt-2 text-sm text-stone-600">
          Trình duyệt chưa cài đặt MetaMask. Bạn vẫn có thể tra cứu rượu công khai bình thường.
        </p>
        <a
          href="https://metamask.io/download/"
          target="_blank"
          rel="noreferrer"
          className="mt-4 inline-block rounded-lg bg-wine-800 px-4 py-2 text-sm font-medium text-white hover:bg-wine-700"
        >
          Tải MetaMask
        </a>
      </div>
    );
  }

  if (!account) {
    return (
      <div className="mx-auto max-w-lg rounded-2xl border border-stone-200 bg-white p-6 text-center">
        <h1 className="text-lg font-bold text-stone-900">Kết nối ví MetaMask</h1>
        <p className="mt-2 text-sm text-stone-600">
          Hệ thống sẽ tự động hiển thị các chức năng phù hợp với vai trò của ví sau khi kết nối.
        </p>
        <button
          type="button"
          onClick={() => void connect()}
          disabled={isConnecting}
          className="mt-4 cursor-pointer rounded-lg bg-wine-800 px-5 py-2 text-sm font-medium text-white hover:bg-wine-700 disabled:opacity-60"
        >
          {isConnecting ? "Đang kết nối..." : "Kết nối ví"}
        </button>
      </div>
    );
  }

  if (isWrongNetwork) {
    return (
      <div className="mx-auto max-w-lg rounded-2xl border border-amber-300 bg-amber-50 p-6 text-center">
        <h1 className="text-lg font-bold text-amber-950">Sai mạng blockchain</h1>
        <p className="mt-2 text-sm text-amber-900">
          Vui lòng chuyển ví sang <strong>{getNetworkName(TARGET_CHAIN_ID)}</strong> (chainId{" "}
          {TARGET_CHAIN_ID}).
        </p>
        <button
          type="button"
          onClick={() => void switchNetwork()}
          className="mt-4 cursor-pointer rounded-lg bg-amber-800 px-5 py-2 text-sm font-medium text-white hover:bg-amber-900"
        >
          Chuyển mạng
        </button>
      </div>
    );
  }

  if (isContractLoading) {
    return (
      <div className="rounded-2xl border border-stone-200 bg-white p-6 text-sm text-stone-600">
        Đang tải cấu hình hợp đồng...
      </div>
    );
  }

  if (contractError || !deployment) {
    return (
      <div className="mx-auto max-w-lg rounded-2xl border border-red-200 bg-red-50 p-6 text-center">
        <h1 className="text-lg font-bold text-red-900">Chưa triển khai contract</h1>
        <p className="mt-2 text-sm text-red-800">
          {contractError ?? "Không tìm thấy tệp /deployment.json."}
        </p>
        <button
          type="button"
          onClick={reloadContract}
          className="mt-4 cursor-pointer rounded-lg bg-red-800 px-4 py-2 text-sm font-medium text-white"
        >
          Thử tải lại
        </button>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Thanh tóm tắt sạch, nền trắng thoáng mắt */}
      <section className="rounded-2xl border border-stone-200 bg-white p-5">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h1 className="text-xl font-bold text-stone-900">Bảng điều khiển vận hành</h1>
            <p className="mt-0.5 text-xs text-stone-500">
              Ví: <span className="font-mono text-stone-800">{formatShortAddress(account)}</span> •{" "}
              {getNetworkName(TARGET_CHAIN_ID)}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {roleList.map((role) => (
              <RoleBadge key={role} role={role} />
            ))}
            <button
              type="button"
              onClick={() => {
                refreshRoles();
                setStatsToken((v) => v + 1);
              }}
              disabled={isRolesLoading}
              className="cursor-pointer rounded-lg border border-stone-300 px-3 py-1 text-xs font-medium text-stone-700 hover:bg-stone-50 disabled:opacity-50"
            >
              {isRolesLoading ? "Đang tải..." : "Làm mới"}
            </button>
          </div>
        </div>

        <div className="mt-4 grid grid-cols-2 gap-4 border-t border-stone-100 pt-4 text-sm sm:grid-cols-3">
          <div>
            <p className="text-xs text-stone-500">Tổng số lô rượu</p>
            <p className="mt-0.5 text-lg font-bold text-stone-900">
              {stats ? stats.batches : "—"}
            </p>
          </div>
          <div>
            <p className="text-xs text-stone-500">Tổng số chai đã đăng ký</p>
            <p className="mt-0.5 text-lg font-bold text-stone-900">
              {stats ? stats.bottles : "—"}
            </p>
          </div>
          <div className="col-span-2 sm:col-span-1">
            <p className="text-xs text-stone-500">Hợp đồng đang kết nối</p>
            <p className="mt-0.5 font-mono text-sm font-medium text-stone-700">
              {formatShortAddress(deployment.address)}
            </p>
          </div>
        </div>
      </section>

      {rolesError && (
        <div
          role="alert"
          className="rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-800"
        >
          {rolesError}
        </div>
      )}

      {!isRolesLoading && !rolesError && !hasAnyRole && (
        <div className="rounded-2xl border border-stone-200 bg-white p-8 text-center">
          <h2 className="text-base font-bold text-stone-900">Ví này chưa được cấp quyền</h2>
          <p className="mt-2 text-sm text-stone-600">
            Địa chỉ <span className="font-mono text-stone-800">{account}</span> hiện chưa có vai trò
            nào trong hệ thống. Hãy liên hệ quản trị viên (Admin) để được cấp quyền.
          </p>
        </div>
      )}

      {hasAnyRole && activeTab && (
        <section className="space-y-4">
          <div role="tablist" className="flex flex-wrap gap-2">
            {roleList.map((role) => {
              const isSelected = role === activeTab;
              return (
                <button
                  key={role}
                  type="button"
                  role="tab"
                  aria-selected={isSelected}
                  onClick={() => setSelectedTab(role)}
                  className={`cursor-pointer rounded-lg px-4 py-2 text-sm font-medium transition ${
                    isSelected
                      ? "bg-wine-800 text-white"
                      : "border border-stone-200 bg-white text-stone-700 hover:bg-stone-50"
                  }`}
                >
                  {ROLE_LABELS[role]}
                </button>
              );
            })}
          </div>

          <div
            role="tabpanel"
            className="rounded-2xl border border-stone-200 bg-white p-5 sm:p-6"
          >
            {activeTab === "admin" ? (
              <AdminPanel
                readContract={readContract}
                writeContract={writeContract}
                abi={deployment.abi}
                onRolesUpdated={refreshRoles}
              />
            ) : activeTab === "producer" ? (
              <ProducerPanel
                account={account}
                readContract={readContract}
                writeContract={writeContract}
                abi={deployment.abi}
                deploymentBlock={deployment.deploymentBlock}
              />
            ) : activeTab === "certifier" ? (
              <CertifierPanel
                account={account}
                isAdmin={roles.admin}
                readContract={readContract}
                writeContract={writeContract}
                abi={deployment.abi}
              />
            ) : (
              <LogisticsPanel
                role={activeTab === "retailer" ? "retailer" : "distributor"}
                account={account}
                readContract={readContract}
                writeContract={writeContract}
                abi={deployment.abi}
              />
            )}
          </div>
        </section>
      )}
    </div>
  );
}
