import { Interface, type InterfaceAbi } from "ethers";

export interface DecodedTxError {
  message: string;
  isUserRejected: boolean;
  technicalDetail?: string;
}

const FIELD_LABELS: Record<string, string> = {
  admin: "địa chỉ quản trị",
  name: "tên",
  grapeVariety: "giống nho",
  appellation: "vùng xuất xứ",
  metadataURI: "đường dẫn metadata",
  metadataHash: "hash metadata",
  vintage: "niên vụ (1900–2100)",
  abvDeciPercent: "nồng độ cồn (0.1%–25.0%)",
  volumeMl: "dung tích (ml)",
  totalBottles: "tổng số chai",
  codeHashes: "danh sách mã chai",
  codeHash: "hash mã chai",
  docHash: "hash tài liệu",
  expiresAt: "ngày hết hạn",
  reason: "lý do",
  location: "vị trí",
  humidityPercent: "độ ẩm (0–100%)",
};

const ROLE_NAMES_BY_HASH: Record<string, string> = {
  "0x0000000000000000000000000000000000000000000000000000000000000000": "Quản trị (Admin)",
};

const CUSTOM_ERROR_MESSAGES: Record<string, (args: readonly unknown[]) => string> = {
  BatchNotFound: (args) => `Không tìm thấy lô rượu #${String(args[0] ?? "")}.`,
  BottleNotFound: (args) => `Không tìm thấy chai rượu #${String(args[0] ?? "")}.`,
  NotBatchProducer: () => "Bạn không phải nhà sản xuất của lô này.",
  NotBatchCustodian: () => "Ví hiện tại không phải bên đang giữ lô hàng.",
  NotPendingCustodian: () => "Ví hiện tại không phải bên nhận hàng đang chờ.",
  InvalidInput: (args) => {
    const field = String(args[0] ?? "");
    const label = FIELD_LABELS[field] ?? field;
    return `Dữ liệu đầu vào không hợp lệ: ${label}.`;
  },
  InvalidStage: () => "Giai đoạn hiện tại của lô không cho phép thực hiện thao tác này.",
  BatchRecalledError: () => "Lô rượu này đã bị thu hồi, không thể thay đổi trạng thái.",
  BatchInTransit: () => "Lô rượu đang trong quá trình vận chuyển.",
  NotInTransit: () => "Lô rượu hiện không ở trạng thái đang vận chuyển.",
  InvalidRecipient: () => "Địa chỉ người nhận không hợp lệ hoặc không có vai trò phù hợp.",
  TooManyBottles: () => "Số lượng chai vượt quá giới hạn tối đa mỗi lần đăng ký (100 chai).",
  BottleCapExceeded: () => "Số chai đăng ký vượt quá tổng số chai đã khai báo của lô.",
  BottleNotActive: () => "Chai rượu này đã được đánh dấu bán trước đó.",
  CertificationNotFound: () => "Không tìm thấy chứng nhận tương ứng.",
  CertificationAlreadyRevoked: () => "Chứng nhận này đã bị thu hồi trước đó.",
  NotAuthorizedToRevoke: () => "Bạn không có quyền thu hồi chứng nhận này.",
  AccessControlUnauthorizedAccount: (args) => {
    const roleHash = String(args[1] ?? "").toLowerCase();
    const roleLabel = ROLE_NAMES_BY_HASH[roleHash] ?? "vai trò yêu cầu";
    return `Ví hiện tại không được cấp ${roleLabel} để thực hiện thao tác này.`;
  },
};

export function isActionRejectedError(err: unknown): boolean {
  if (typeof err !== "object" || err === null) return false;
  const record = err as {
    code?: unknown;
    info?: { error?: { code?: unknown } };
  };
  return (
    record.code === "ACTION_REJECTED" ||
    record.code === 4001 ||
    record.info?.error?.code === 4001
  );
}

function extractRevertData(err: unknown): string | null {
  if (typeof err !== "object" || err === null) return null;
  const record = err as {
    data?: unknown;
    error?: { data?: unknown };
    info?: { error?: { data?: unknown } };
  };

  const candidates = [record.data, record.error?.data, record.info?.error?.data];
  for (const item of candidates) {
    if (typeof item === "string" && item.startsWith("0x") && item.length >= 10) {
      return item;
    }
    if (typeof item === "object" && item !== null) {
      const nested = (item as { data?: unknown }).data;
      if (typeof nested === "string" && nested.startsWith("0x") && nested.length >= 10) {
        return nested;
      }
    }
  }
  return null;
}

function extractShortDetail(err: unknown): string | undefined {
  if (err instanceof Error) return err.message;
  if (typeof err === "string") return err;
  return undefined;
}

export function decodeContractError(err: unknown, abi?: InterfaceAbi): DecodedTxError {
  if (isActionRejectedError(err)) {
    return {
      message: "Bạn đã hủy xác nhận giao dịch trong ví.",
      isUserRejected: true,
    };
  }

  if (typeof err === "object" && err !== null) {
    const record = err as {
      revert?: { name?: unknown; args?: readonly unknown[] };
      reason?: unknown;
      shortMessage?: unknown;
    };

    if (record.revert && typeof record.revert.name === "string") {
      const mapper = CUSTOM_ERROR_MESSAGES[record.revert.name];
      if (mapper) {
        return {
          message: mapper(record.revert.args ?? []),
          isUserRejected: false,
        };
      }
    }
  }

  const revertData = extractRevertData(err);
  if (revertData && abi) {
    try {
      const iface = new Interface(abi);
      const parsed = iface.parseError(revertData);
      if (parsed) {
        const mapper = CUSTOM_ERROR_MESSAGES[parsed.name];
        if (mapper) {
          return {
            message: mapper(Array.from(parsed.args)),
            isUserRejected: false,
          };
        }
      }
    } catch {
      // Bỏ qua nếu ABI không khớp dữ liệu lỗi
    }
  }

  const rawDetail = extractShortDetail(err);
  if (
    rawDetail &&
    (rawDetail.includes("Failed to fetch") ||
      rawDetail.includes("ECONNREFUSED") ||
      rawDetail.includes("could not detect network"))
  ) {
    return {
      message: "Không kết nối được tới node blockchain. Hãy kiểm tra Hardhat local node đang chạy.",
      isUserRejected: false,
      technicalDetail: rawDetail,
    };
  }

  return {
    message: "Giao dịch thất bại.",
    isUserRejected: false,
    technicalDetail: rawDetail,
  };
}
