import { STAGE_LABELS } from "../lib/format";

interface StageStepperProps {
  currentStage: number;
  recalled?: boolean;
}

export function StageStepper({ currentStage, recalled = false }: StageStepperProps) {
  return (
    <div className="space-y-2">
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
        {STAGE_LABELS.map((label, index) => {
          const isCompleted = index < currentStage;
          const isCurrent = index === currentStage;

          return (
            <div
              key={label}
              className={`flex items-center gap-2 rounded-lg border px-3 py-2 text-xs font-medium ${
                recalled && isCurrent
                  ? "border-red-300 bg-red-50 text-red-900"
                  : isCurrent
                    ? "border-wine-800 bg-wine-100/70 text-wine-950"
                    : isCompleted
                      ? "border-emerald-200 bg-emerald-50 text-emerald-900"
                      : "border-stone-200 bg-stone-50 text-stone-500"
              }`}
            >
              <span
                className={`flex h-5 w-5 shrink-0 items-center justify-center rounded-full text-[11px] font-bold ${
                  recalled && isCurrent
                    ? "bg-red-700 text-white"
                    : isCurrent
                      ? "bg-wine-800 text-white"
                      : isCompleted
                        ? "bg-emerald-700 text-white"
                        : "bg-stone-300 text-stone-700"
                }`}
              >
                {isCompleted ? "✓" : index + 1}
              </span>
              <span className="truncate">{label}</span>
            </div>
          );
        })}
      </div>
      {recalled && (
        <p className="text-xs font-semibold text-red-700">
          Lô này đã bị thu hồi (Recalled) — mọi chuyển đổi giai đoạn đều bị khóa.
        </p>
      )}
    </div>
  );
}
