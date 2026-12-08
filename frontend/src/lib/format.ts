export const STAGE_LABELS = [
  "Thu hoạch",
  "Lên men",
  "Ủ rượu",
  "Đóng chai",
] as const;

export const STAGE_CODES = [
  "Harvested",
  "Fermenting",
  "Aging",
  "Bottled",
] as const;

export const BOTTLE_STATUS_LABELS = [
  "Chưa ghi nhận bán",
  "Đã bán qua đại lý",
] as const;

export const TEMP_MIN_C = 5;
export const TEMP_MAX_C = 25;

export function getStageLabel(stageIndex: number | bigint): string {
  const idx = Number(stageIndex);
  return STAGE_LABELS[idx] ?? `Giai đoạn #${idx}`;
}

export function getBottleStatusLabel(statusIndex: number | bigint): string {
  const idx = Number(statusIndex);
  return BOTTLE_STATUS_LABELS[idx] ?? `Trạng thái #${idx}`;
}

export function formatDateTime(unixSeconds: number | bigint): string {
  const value = Number(unixSeconds);
  if (!Number.isFinite(value) || value <= 0) return "—";
  return new Date(value * 1000).toLocaleString("vi-VN", {
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
  });
}

export function formatAbv(abvDeciPercent: number | bigint): string {
  return `${(Number(abvDeciPercent) / 10).toFixed(1)}%`;
}

export function formatTemperature(tempDeciC: number | bigint): string {
  return `${(Number(tempDeciC) / 10).toFixed(1)} °C`;
}

export function formatShortHash(hash: string): string {
  if (hash.length <= 16) return hash;
  return `${hash.slice(0, 10)}...${hash.slice(-6)}`;
}
