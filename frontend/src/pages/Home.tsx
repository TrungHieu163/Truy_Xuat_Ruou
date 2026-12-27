import { useEffect, useState, type FormEvent } from "react";
import { Link, useNavigate } from "react-router-dom";
import type { EventLog, Log } from "ethers";
import { QRScanner } from "../components/QRScanner";
import { WineBottleArt } from "../components/WineBottleArt";
import { useContract } from "../hooks/useContract";
import { formatAbv, getStageLabel } from "../lib/format";
import type { OffchainMetadata } from "../lib/traceability";

interface ShowcaseBatch {
  id: number;
  name: string;
  grapeVariety: string;
  appellation: string;
  vintage: number;
  abvDeciPercent: number;
  volumeMl: number;
  stage: number;
  recalled: boolean;
  registeredBottles: number;
  totalBottles: number;
  firstBottleId: number | null;
  image?: string;
}

function isEventLog(log: Log | EventLog): log is EventLog {
  return "args" in log && "fragment" in log;
}

export function Home() {
  const [bottleId, setBottleId] = useState("");
  const [inputError, setInputError] = useState<string | null>(null);
  const [showScanner, setShowScanner] = useState(false);

  const { deployment, readContract, isLoading: isContractLoading } = useContract();
  const [batches, setBatches] = useState<ShowcaseBatch[]>([]);
  const [loadingBatches, setLoadingBatches] = useState(false);
  const navigate = useNavigate();

  useEffect(() => {
    if (!readContract || !deployment) return;
    let active = true;
    const contractRef = readContract;
    const fromBlock = deployment.deploymentBlock;

    async function loadShowcase() {
      setLoadingBatches(true);
      try {
        const total = Number(await (contractRef.batchCount() as Promise<bigint>));
        if (total === 0) {
          if (active) setBatches([]);
          return;
        }

        const firstBottleMap = new Map<number, number>();
        try {
          const filter = contractRef.filters.BottlesRegistered?.();
          if (filter) {
            const logs = await contractRef.queryFilter(filter, fromBlock, "latest");
            for (const log of logs) {
              if (!isEventLog(log)) continue;
              const bId = Number(log.args.batchId);
              const firstId = Number(log.args.firstBottleId);
              if (!firstBottleMap.has(bId) || firstId < (firstBottleMap.get(bId) ?? firstId)) {
                firstBottleMap.set(bId, firstId);
              }
            }
          }
        } catch {
          // Bỏ qua nếu queryFilter gặp lỗi
        }

        const items = await Promise.all(
          Array.from({ length: total }, async (_, idx) => {
            const id = idx + 1;
            const raw = await contractRef.getBatch(BigInt(id));

            let meta: OffchainMetadata | null = null;
            try {
              const res = await fetch(String(raw.metadataURI), { cache: "no-store" });
              if (res.ok) meta = (await res.json()) as OffchainMetadata;
            } catch {
              // Bỏ qua nếu không tải được metadata off-chain
            }

            return {
              id,
              name: String(raw.name),
              grapeVariety: String(raw.grapeVariety),
              appellation: String(raw.appellation),
              vintage: Number(raw.vintage),
              abvDeciPercent: Number(raw.abvDeciPercent),
              volumeMl: Number(raw.volumeMl),
              stage: Number(raw.stage),
              recalled: Boolean(raw.recalled),
              registeredBottles: Number(raw.registeredBottles),
              totalBottles: Number(raw.totalBottles),
              firstBottleId: firstBottleMap.get(id) ?? null,
              image: meta?.images?.[0],
            } satisfies ShowcaseBatch;
          }),
        );

        if (active) setBatches(items);
      } catch {
        if (active) setBatches([]);
      } finally {
        if (active) setLoadingBatches(false);
      }
    }

    void loadShowcase();
    return () => {
      active = false;
    };
  }, [deployment, readContract]);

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
    <div className="space-y-10">
      {/* Banner tìm kiếm gọn gàng, dễ đọc */}
      <section className="relative overflow-hidden rounded-2xl bg-wine-950">
        <img
          src="/images/hero-vineyard.jpg"
          alt="Hầm rượu vang"
          className="absolute inset-0 h-full w-full object-cover opacity-30"
        />
        <div className="absolute inset-0 bg-gradient-to-r from-wine-950/90 to-wine-900/70" />

        <div className="relative mx-auto max-w-3xl px-6 py-10 text-white sm:px-10 sm:py-12">
          <h1 className="text-2xl font-bold leading-snug sm:text-3xl">
            Truy xuất nguồn gốc &amp; xác thực rượu vang chính hãng
          </h1>
          <p className="mt-2.5 text-sm leading-relaxed text-stone-200">
            Nhập mã số chai hoặc quét mã QR trên nhãn để xem lịch sử sản xuất, kiểm định và xác
            thực tem bí mật — không cần cài ví.
          </p>

          <form onSubmit={handleSubmit} className="mt-6 flex flex-col gap-2.5 sm:flex-row">
            <input
              id="bottle-id"
              type="text"
              inputMode="numeric"
              aria-label="Nhập ID chai rượu"
              value={bottleId}
              onChange={(e) => {
                setBottleId(e.target.value);
                if (inputError) setInputError(null);
              }}
              placeholder="Nhập mã số chai (ví dụ: 1, 4, 13)..."
              className="flex-1 rounded-xl bg-white px-4 py-3 text-sm text-stone-900 placeholder:text-stone-400 focus:outline-none focus:ring-2 focus:ring-wine-100"
            />
            <button
              type="submit"
              className="cursor-pointer rounded-xl bg-white px-6 py-3 text-sm font-semibold text-wine-950 transition hover:bg-stone-100"
            >
              Tra cứu
            </button>
            <button
              type="button"
              onClick={() => setShowScanner((prev) => !prev)}
              className="cursor-pointer rounded-xl border border-white/30 bg-white/10 px-4 py-3 text-sm font-medium text-white transition hover:bg-white/20"
            >
              {showScanner ? "Đóng camera" : "Quét QR"}
            </button>
          </form>

          {inputError && <p className="mt-2 text-xs text-amber-200">{inputError}</p>}

          {showScanner && (
            <div className="mt-4 rounded-xl bg-white p-4 text-stone-900">
              <QRScanner onBottleDetected={(detectedId) => navigate(`/verify/${detectedId}`)} />
            </div>
          )}
        </div>
      </section>

      {/* Danh sách các lô rượu gọn gàng, không rối badge */}
      <section className="space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-xl font-bold text-stone-900">Các lô rượu trên hệ thống</h2>
          <Link to="/dashboard" className="text-sm font-medium text-wine-800 hover:underline">
            Cổng quản lý doanh nghiệp →
          </Link>
        </div>

        {isContractLoading || loadingBatches ? (
          <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
            {[1, 2, 3].map((i) => (
              <div
                key={i}
                className="h-88 animate-pulse rounded-2xl border border-stone-200 bg-white p-4"
              >
                <div className="h-56 rounded-xl bg-stone-100" />
                <div className="mt-4 h-4 w-2/3 rounded bg-stone-100" />
                <div className="mt-2 h-3 w-1/2 rounded bg-stone-100" />
              </div>
            ))}
          </div>
        ) : batches.length === 0 ? (
          <div className="rounded-2xl border border-stone-200 bg-white p-8 text-center text-sm text-stone-600">
            Chưa có lô rượu nào trên mạng hiện tại.
          </div>
        ) : (
          <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
            {batches.map((item) => (
              <article
                key={item.id}
                className="group flex flex-col rounded-2xl border border-stone-200 bg-white p-4 transition hover:border-stone-300 hover:shadow-sm"
              >
                <WineBottleArt
                  src={item.image}
                  alt={item.name}
                  vintage={item.vintage}
                  appellation={item.appellation}
                  className="aspect-[4/4.2]"
                />

                <div className="mt-4 flex flex-1 flex-col">
                  <div className="flex items-center justify-between gap-2 text-xs">
                    <span className="font-medium text-stone-500">
                      {item.vintage} • {item.appellation}
                    </span>
                    <span
                      className={`shrink-0 rounded-md px-2 py-0.5 font-medium ${
                        item.recalled
                          ? "bg-red-50 text-red-700"
                          : item.stage === 3
                            ? "bg-emerald-50 text-emerald-700"
                            : "bg-amber-50 text-amber-800"
                      }`}
                    >
                      {item.recalled ? "Đã thu hồi" : getStageLabel(item.stage)}
                    </span>
                  </div>

                  <h3 className="mt-1.5 text-base font-bold text-stone-900">{item.name}</h3>
                  <p className="mt-1 text-xs text-stone-500">
                    {item.grapeVariety} • {formatAbv(item.abvDeciPercent)} • {item.volumeMl} ml •{" "}
                    {item.registeredBottles}/{item.totalBottles} chai
                  </p>

                  <div className="mt-4 flex gap-2 pt-1">
                    <Link
                      to={`/batch/${item.id}`}
                      className="flex-1 rounded-lg border border-stone-300 px-3 py-2 text-center text-xs font-medium text-stone-700 transition hover:bg-stone-50"
                    >
                      Xem lô #{item.id}
                    </Link>
                    {item.firstBottleId !== null && (
                      <Link
                        to={`/verify/${item.firstBottleId}`}
                        className="flex-1 rounded-lg bg-wine-800 px-3 py-2 text-center text-xs font-medium text-white transition hover:bg-wine-700"
                      >
                        Thử chai #{item.firstBottleId}
                      </Link>
                    )}
                  </div>
                </div>
              </article>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
