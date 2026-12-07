import { Link, useParams } from "react-router-dom";

export function Verify() {
  const { bottleId } = useParams<{ bottleId: string }>();

  return (
    <div className="mx-auto max-w-3xl space-y-4">
      <div className="flex items-center justify-between">
        <h1 className="text-2xl font-bold text-wine-950">Tra cứu chai #{bottleId}</h1>
        <Link to="/" className="text-sm font-medium text-wine-800 hover:underline">
          ← Tra cứu chai khác
        </Link>
      </div>

      <div className="rounded-xl border border-stone-200 bg-white p-6 text-sm text-stone-600">
        Trang tra cứu công khai và xác thực mã bí mật cho chai <strong>#{bottleId}</strong> sẽ được
        triển khai ở Pha 5 (T5.1 – T5.4).
      </div>
    </div>
  );
}
