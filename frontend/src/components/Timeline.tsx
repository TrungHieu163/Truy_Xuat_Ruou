import { AddressText } from "./AddressText";
import { formatDateTime } from "../lib/format";
import type { TimelineEntry } from "../lib/traceability";

interface TimelineProps {
  entries: TimelineEntry[];
  emptyText?: string;
}

export function Timeline({
  entries,
  emptyText = "Chưa ghi nhận sự kiện nào.",
}: TimelineProps) {
  if (entries.length === 0) {
    return <p className="text-xs text-stone-500">{emptyText}</p>;
  }

  return (
    <ol className="relative space-y-4 border-l-2 border-wine-100 pl-5">
      {entries.map((item) => (
        <li key={item.key} className="relative space-y-1">
          <span
            aria-hidden="true"
            className={`absolute -left-[25px] top-1.5 h-3 w-3 rounded-full border-2 border-white ${
              item.isWarning ? "bg-red-600" : "bg-wine-800"
            }`}
          />
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3
              className={`text-sm font-semibold ${
                item.isWarning ? "text-red-800" : "text-stone-900"
              }`}
            >
              {item.isWarning && (
                <span aria-hidden="true" className="mr-1">
                  ⚠
                </span>
              )}
              {item.title}
            </h3>
            <span className="text-xs text-stone-500">
              {item.timestamp ? formatDateTime(item.timestamp) : `Block #${item.blockNumber}`}
            </span>
          </div>
          <p className="break-words text-xs text-stone-700">{item.detail}</p>
          {item.actor && (
            <div className="flex flex-wrap items-center gap-1.5 text-xs text-stone-500">
              <span>Thực hiện bởi:</span>
              <AddressText address={item.actor} roleLabel={item.actorRole} />
            </div>
          )}
        </li>
      ))}
    </ol>
  );
}
