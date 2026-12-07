import { ROLE_LABELS, type RoleKey } from "../hooks/useRoles";

const ROLE_STYLES: Record<RoleKey, string> = {
  admin: "border-wine-700 bg-wine-100 text-wine-950",
  producer: "border-emerald-300 bg-emerald-50 text-emerald-900",
  certifier: "border-sky-300 bg-sky-50 text-sky-900",
  distributor: "border-amber-300 bg-amber-50 text-amber-900",
  retailer: "border-purple-300 bg-purple-50 text-purple-900",
};

export function RoleBadge({ role }: { role: RoleKey }) {
  return (
    <span
      className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-xs font-semibold ${ROLE_STYLES[role]}`}
    >
      {ROLE_LABELS[role]}
    </span>
  );
}
