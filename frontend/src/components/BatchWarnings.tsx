import {
  formatDateTime,
  formatTemperature,
  TEMP_MAX_C,
  TEMP_MIN_C,
} from "../lib/format";
import type { CertificationAlertItem, ConditionEntry } from "../lib/traceability";

interface BatchWarningsProps {
  bottleStatus?: number;
  metadataStatus: "matched" | "mismatch" | "unavailable";
  metadataURI: string;
  outOfRangeConditions: ConditionEntry[];
  invalidCerts: CertificationAlertItem[];
}

export function BatchWarnings({
  bottleStatus,
  metadataStatus,
  metadataURI,
  outOfRangeConditions,
  invalidCerts,
}: BatchWarningsProps) {
  const hasUnboughtWarning = bottleStatus === 0;
  const hasMetadataMismatch = metadataStatus === "mismatch";
  const hasMetadataUnavailable = metadataStatus === "unavailable";
  const hasTempWarning = outOfRangeConditions.length > 0;
  const hasCertWarning = invalidCerts.length > 0;

  if (
    !hasUnboughtWarning &&
    !hasMetadataMismatch &&
    !hasMetadataUnavailable &&
    !hasTempWarning &&
    !hasCertWarning
  ) {
    return null;
  }

  return (
    <section
      role="alert"
      className="space-y-2 rounded-2xl border-2 border-amber-300 bg-amber-50 p-4 text-sm text-amber-950"
    >
      <div className="flex items-center gap-2 font-bold">
        <span
          aria-hidden="true"
          className="inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-amber-700 text-xs font-bold text-white"
        >
          !
        </span>
        <h2>Cảnh báo bổ sung</h2>
      </div>
      <ul className="list-disc space-y-1.5 pl-6 text-xs sm:text-sm">
        {hasUnboughtWarning && (
          <li>Chai chưa được ghi nhận bán qua đại lý chính thức, hãy cẩn trọng.</li>
        )}
        {hasMetadataMismatch && (
          <li className="font-semibold text-red-900">
            Dữ liệu mô tả đã bị thay đổi (hash tệp metadata không khớp với hash lưu trên blockchain).
          </li>
        )}
        {hasMetadataUnavailable && (
          <li>
            Không tải được tệp metadata off-chain (<span className="font-mono">{metadataURI}</span>)
            để đối chiếu tính toàn vẹn.
          </li>
        )}
        {hasTempWarning && (
          <li>
            Từng ghi nhận bảo quản ngoài ngưỡng khuyến nghị ({TEMP_MIN_C}–{TEMP_MAX_C} °C):{" "}
            {outOfRangeConditions
              .map(
                (c) =>
                  `${formatTemperature(c.temperatureDeciC)} tại ${c.location} (${formatDateTime(c.at)})`,
              )
              .join("; ")}
            .
          </li>
        )}
        {invalidCerts.map((cert) => (
          <li key={cert.index}>
            Chứng nhận <strong>{cert.name}</strong>{" "}
            {cert.revoked ? "đã bị thu hồi" : `đã hết hạn (${formatDateTime(cert.expiresAt)})`}.
          </li>
        ))}
      </ul>
    </section>
  );
}
