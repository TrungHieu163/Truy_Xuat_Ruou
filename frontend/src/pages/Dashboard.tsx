import { useState } from "react";
import { AdminPanel } from "../components/AdminPanel";
import { CertifierPanel } from "../components/CertifierPanel";
import { ProducerPanel } from "../components/ProducerPanel";
import { RoleBadge } from "../components/RoleBadge";
import { useContract } from "../hooks/useContract";
import { ROLE_LABELS, useRoles, type RoleKey } from "../hooks/useRoles";
import { useWallet } from "../hooks/useWallet";
import { formatShortAddress, getNetworkName, TARGET_CHAIN_ID } from "../lib/chain";

const ROLE_PANEL_DESCRIPTIONS: Record<RoleKey, string> = {
  admin: "Quản lý cấp/thu hồi vai trò và thu hồi lô rượu (triển khai ở T4.3 — thành viên B).",
  producer:
    "Tạo lô rượu, chuyển giai đoạn sản xuất, đăng ký chai, giao hàng và sinh QR (triển khai ở T4.4 — thành viên A).",
  certifier: "Cấp và thu hồi chứng nhận cho lô rượu (triển khai ở T4.5 — thành viên B).",
  distributor:
    "Xác nhận nhận hàng, ghi điều kiện bảo quản và chuyển tiếp lô (triển khai ở T4.6 — thành viên C).",
  retailer:
    "Nhận hàng, ghi điều kiện bảo quản và đánh dấu chai đã bán (triển khai ở T4.6 — thành viên C).",
};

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
  const activeTab: RoleKey | null =
    selectedTab && roles[selectedTab] ? selectedTab : (roleList[0] ?? null);

  if (!hasMetaMask) {
    return (
      <div className="mx-auto max-w-xl rounded-2xl border border-stone-200 bg-white p-6 text-center shadow-sm">
        <h1 className="text-xl font-bold text-wine-950">Cần ví MetaMask cho Bảng điều khiển</h1>
        <p className="mt-2 text-sm text-stone-600">
          Trình duyệt chưa cài đặt MetaMask. Bạn vẫn có thể sử dụng trang Tra cứu công khai bình
          thường, hoặc cài MetaMask để thực hiện thao tác ghi lên blockchain.
        </p>
        <a
          href="https://metamask.io/download/"
          target="_blank"
          rel="noreferrer"
          className="mt-4 inline-block rounded-lg bg-wine-800 px-4 py-2 text-sm font-semibold text-white hover:bg-wine-700"
        >
          Tải MetaMask
        </a>
      </div>
    );
  }

  if (!account) {
    return (
      <div className="mx-auto max-w-xl rounded-2xl border border-stone-200 bg-white p-6 text-center shadow-sm">
        <h1 className="text-xl font-bold text-wine-950">Kết nối ví để mở Bảng điều khiển</h1>
        <p className="mt-2 text-sm text-stone-600">
          Hệ thống sẽ tự động nhận diện vai trò (Admin, Producer, Certifier, Distributor, Retailer)
          của địa chỉ ví sau khi kết nối.
        </p>
        <button
          type="button"
          onClick={() => void connect()}
          disabled={isConnecting}
          className="mt-4 cursor-pointer rounded-lg bg-wine-800 px-5 py-2 text-sm font-semibold text-white hover:bg-wine-700 disabled:opacity-60"
        >
          {isConnecting ? "Đang kết nối..." : "Kết nối ví MetaMask"}
        </button>
      </div>
    );
  }

  if (isWrongNetwork) {
    return (
      <div className="mx-auto max-w-xl rounded-2xl border border-amber-300 bg-amber-50 p-6 text-center">
        <h1 className="text-xl font-bold text-amber-950">Sai mạng blockchain</h1>
        <p className="mt-2 text-sm text-amber-900">
          Vui lòng chuyển ví sang <strong>{getNetworkName(TARGET_CHAIN_ID)}</strong> (chainId{" "}
          {TARGET_CHAIN_ID}) để tiếp tục.
        </p>
        <button
          type="button"
          onClick={() => void switchNetwork()}
          className="mt-4 cursor-pointer rounded-lg bg-amber-800 px-5 py-2 text-sm font-semibold text-white hover:bg-amber-900"
        >
          Chuyển mạng ngay
        </button>
      </div>
    );
  }

  if (isContractLoading) {
    return (
      <div className="rounded-xl border border-stone-200 bg-white p-6 text-sm text-stone-600">
        Đang tải cấu hình hợp đồng thông minh...
      </div>
    );
  }

  if (contractError || !deployment) {
    return (
      <div className="mx-auto max-w-xl rounded-2xl border border-red-200 bg-red-50 p-6 text-center">
        <h1 className="text-lg font-bold text-red-900">Chưa triển khai contract</h1>
        <p className="mt-2 text-sm text-red-800">
          {contractError ?? "Không tìm thấy tệp /deployment.json."}
        </p>
        <button
          type="button"
          onClick={reloadContract}
          className="mt-4 cursor-pointer rounded-lg bg-red-800 px-4 py-2 text-sm font-semibold text-white hover:bg-red-900"
        >
          Thử tải lại
        </button>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <section className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-stone-200 bg-white p-5 shadow-sm">
        <div className="space-y-1">
          <h1 className="text-2xl font-bold text-wine-950">Bảng điều khiển</h1>
          <p className="text-xs text-stone-500">
            Ví: <span className="font-mono text-stone-800">{formatShortAddress(account)}</span> •
            Contract:{" "}
            <span className="font-mono text-stone-800">
              {formatShortAddress(deployment.address)}
            </span>
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {roleList.map((role) => (
            <RoleBadge key={role} role={role} />
          ))}
          <button
            type="button"
            onClick={() => void refreshRoles()}
            disabled={isRolesLoading}
            className="cursor-pointer rounded-lg border border-stone-300 px-3 py-1 text-xs font-medium text-stone-700 hover:bg-stone-100 disabled:opacity-50"
          >
            {isRolesLoading ? "Đang tải..." : "Làm mới quyền"}
          </button>
        </div>
      </section>

      {rolesError && (
        <div role="alert" className="rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-800">
          {rolesError}
        </div>
      )}

      {!isRolesLoading && !rolesError && !hasAnyRole && (
        <div className="rounded-2xl border border-stone-200 bg-white p-8 text-center">
          <h2 className="text-lg font-semibold text-stone-900">Ví này chưa được cấp quyền</h2>
          <p className="mt-2 text-sm text-stone-600">
            Địa chỉ <span className="font-mono">{account}</span> hiện chưa có vai trò nào trong hệ
            thống. Hãy liên hệ quản trị viên (Admin) để được cấp quyền, hoặc sử dụng trang Tra cứu
            công khai.
          </p>
        </div>
      )}

      {hasAnyRole && activeTab && (
        <section className="space-y-4">
          <div role="tablist" className="flex flex-wrap gap-2 border-b border-stone-200 pb-3">
            {roleList.map((role) => {
              const isSelected = role === activeTab;
              return (
                <button
                  key={role}
                  type="button"
                  role="tab"
                  aria-selected={isSelected}
                  onClick={() => setSelectedTab(role)}
                  className={`cursor-pointer rounded-lg px-4 py-2 text-sm font-semibold transition ${
                    isSelected
                      ? "bg-wine-800 text-white shadow-sm"
                      : "border border-stone-300 bg-white text-stone-700 hover:bg-stone-100"
                  }`}
                >
                  {ROLE_LABELS[role]}
                </button>
              );
            })}
          </div>

          <div
            role="tabpanel"
            className="rounded-2xl border border-stone-200 bg-white p-6 shadow-sm"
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
              <>
                <h2 className="text-lg font-bold text-wine-950">{ROLE_LABELS[activeTab]}</h2>
                <p className="mt-2 text-sm text-stone-600">{ROLE_PANEL_DESCRIPTIONS[activeTab]}</p>
              </>
            )}
          </div>
        </section>
      )}
    </div>
  );
}
