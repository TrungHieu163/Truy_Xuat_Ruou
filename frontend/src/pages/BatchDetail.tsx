import { Link, useParams } from "react-router-dom";

export function BatchDetail() {
  const { batchId } = useParams<{ batchId: string }>();

  return (
    <div className="mx-auto max-w-3xl space-y-4">
      <div className="flex items-center justify-between">
        <h1 className="text-2xl font-bold text-wine-950">Chi tiết lô #{batchId}</h1>
        <Link to="/" className="text-sm font-medium text-wine-800 hover:underline">
          ← Về trang chủ
        </Link>
      </div>

      <div className="rounded-xl border border-stone-200 bg-white p-6 text-sm text-stone-600">
        Trang chi tiết lô rượu <strong>#{batchId}</strong> (thông tin lô, chứng nhận, timeline, điều
        kiện bảo quản) sẽ được triển khai ở T5.6.
      </div>
    </div>
  );
}
