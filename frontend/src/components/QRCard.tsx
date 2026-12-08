import { useRef } from "react";
import { QRCodeCanvas } from "qrcode.react";

interface QRCardProps {
  bottleId: number | string;
  batchName?: string;
}

export function QRCard({ bottleId, batchName }: QRCardProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const origin = typeof window !== "undefined" ? window.location.origin : "http://localhost:5173";
  // QR chỉ chứa URL tra cứu công khai, tuyệt đối không chứa mã bí mật
  const verifyUrl = `${origin}/verify/${bottleId}`;

  const handleDownload = () => {
    const canvas = containerRef.current?.querySelector("canvas");
    if (!canvas) return;
    const dataUrl = canvas.toDataURL("image/png");
    const link = document.createElement("a");
    link.href = dataUrl;
    link.download = `wine-bottle-${bottleId}-qr.png`;
    link.click();
  };

  const handlePrint = () => {
    const canvas = containerRef.current?.querySelector("canvas");
    if (!canvas) {
      window.print();
      return;
    }
    const dataUrl = canvas.toDataURL("image/png");
    const printWin = window.open("", "_blank", "width=420,height=520");
    if (!printWin) {
      window.print();
      return;
    }
    const safeTitle = batchName ? batchName.replace(/</g, "&lt;") : "Rượu vang cao cấp";
    printWin.document.write(`<!doctype html>
<html lang="vi">
  <head>
    <meta charset="utf-8" />
    <title>Nhãn QR Chai #${bottleId}</title>
    <style>
      body { font-family: system-ui, sans-serif; text-align: center; padding: 24px; color: #1c1917; }
      .card { display: inline-block; border: 1px solid #d6d3d1; border-radius: 12px; padding: 20px; }
      img { display: block; margin: 12px auto; width: 180px; height: 180px; }
      .id { font-size: 18px; font-weight: 700; color: #5c1f2b; }
      .url { font-size: 11px; color: #57534e; word-break: break-all; margin-top: 8px; }
    </style>
  </head>
  <body>
    <div class="card">
      <div class="id">Chai #${bottleId}</div>
      <div>${safeTitle}</div>
      <img src="${dataUrl}" alt="QR chai #${bottleId}" />
      <div class="url">${verifyUrl}</div>
    </div>
    <script>window.onload = function() { window.print(); };</script>
  </body>
</html>`);
    printWin.document.close();
  };

  return (
    <div className="flex flex-col items-center rounded-xl border border-stone-200 bg-cream/60 p-4 text-center">
      <p className="text-sm font-bold text-wine-950">Chai #{String(bottleId)}</p>
      {batchName && <p className="mt-0.5 line-clamp-1 text-xs text-stone-600">{batchName}</p>}

      <div
        ref={containerRef}
        className="mt-3 rounded-lg border border-stone-200 bg-white p-2.5 shadow-xs"
      >
        <QRCodeCanvas value={verifyUrl} size={140} level="M" includeMargin />
      </div>

      <p className="mt-2 break-all font-mono text-[11px] text-stone-500">{verifyUrl}</p>

      <div className="mt-3 flex flex-wrap justify-center gap-2">
        <button
          type="button"
          onClick={handleDownload}
          className="cursor-pointer rounded-md border border-stone-300 bg-white px-3 py-1.5 text-xs font-medium text-stone-800 hover:bg-stone-100"
        >
          Tải PNG
        </button>
        <button
          type="button"
          onClick={handlePrint}
          className="cursor-pointer rounded-md bg-wine-800 px-3 py-1.5 text-xs font-medium text-white hover:bg-wine-700"
        >
          In nhãn
        </button>
      </div>
    </div>
  );
}
