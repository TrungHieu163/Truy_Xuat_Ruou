import { useState, type FormEvent } from "react";
import { useNavigate } from "react-router-dom";

export function Home() {
  const [bottleId, setBottleId] = useState("");
  const [inputError, setInputError] = useState<string | null>(null);
  const navigate = useNavigate();

  const handleSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const trimmed = bottleId.trim();
    if (!/^\d+$/.test(trimmed) || BigInt(trimmed) <= 0n) {
      setInputError("Vui lòng nhập ID chai là số nguyên dương (ví dụ: 1).");
      return;
    }
    setInputError(null);
    navigate(`/verify/${trimmed}`);
  };

  return (
    <div className="mx-auto max-w-2xl space-y-8 py-6">
      <section className="space-y-3 text-center">
        <span className="inline-block rounded-full bg-wine-100 px-3 py-1 text-xs font-semibold text-wine-900">
          Blockchain Traceability
        </span>
        <h1 className="text-3xl font-bold tracking-tight text-wine-950 sm:text-4xl">
          Truy xuất nguồn gốc &amp; xác thực rượu vang cao cấp
        </h1>
        <p className="text-sm text-stone-600 sm:text-base">
          Tra cứu công khai toàn bộ vòng đời chai rượu từ thu hoạch, kiểm định, vận chuyển đến bán
          lẻ và xác thực chai chính hãng — không cần cài ví.
        </p>
      </section>

      <section className="rounded-2xl border border-stone-200 bg-white p-6 shadow-sm">
        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label htmlFor="bottle-id" className="block text-sm font-medium text-stone-800">
              Nhập ID chai rượu
            </label>
            <div className="mt-2 flex flex-col gap-2 sm:flex-row">
              <input
                id="bottle-id"
                type="text"
                inputMode="numeric"
                value={bottleId}
                onChange={(e) => {
                  setBottleId(e.target.value);
                  if (inputError) setInputError(null);
                }}
                placeholder="Ví dụ: 1"
                className="flex-1 rounded-lg border border-stone-300 px-3.5 py-2 text-sm text-stone-900 focus:border-wine-800 focus:outline-none focus:ring-2 focus:ring-wine-100"
              />
              <button
                type="submit"
                className="cursor-pointer rounded-lg bg-wine-800 px-5 py-2 text-sm font-semibold text-white transition hover:bg-wine-700"
              >
                Tra cứu chai
              </button>
            </div>
            {inputError && <p className="mt-2 text-xs font-medium text-red-700">{inputError}</p>}
          </div>
        </form>

        <div className="mt-6 border-t border-stone-100 pt-4 text-xs text-stone-500">
          Tính năng quét mã QR bằng camera sẽ được bổ sung ở bước tiếp theo (T5.5). Hiện tại bạn có
          thể nhập trực tiếp ID chai để kiểm tra.
        </div>
      </section>
    </div>
  );
}
