import { useEffect, useId, useRef, useState, type ChangeEvent } from "react";
import { Html5Qrcode } from "html5-qrcode";

interface QRScannerProps {
  onBottleDetected: (bottleId: string) => void;
}

function extractBottleIdFromQr(decodedText: string): string | null {
  const trimmed = decodedText.trim();
  if (/^\d+$/.test(trimmed) && BigInt(trimmed) > 0n) {
    return trimmed;
  }

  const verifyMatch = trimmed.match(/\/verify\/(\d+)(?:[/?#]|$)/i);
  if (verifyMatch && BigInt(verifyMatch[1]) > 0n) {
    return verifyMatch[1];
  }

  return null;
}

export function QRScanner({ onBottleDetected }: QRScannerProps) {
  const elementId = useId().replace(/:/g, "-");
  const scannerRef = useRef<Html5Qrcode | null>(null);
  const [isScanning, setIsScanning] = useState(false);
  const [isStarting, setIsStarting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const stopCamera = async () => {
    const scanner = scannerRef.current;
    if (!scanner) {
      setIsScanning(false);
      return;
    }
    try {
      if (scanner.isScanning) {
        await scanner.stop();
      }
      scanner.clear();
    } catch {
      // Bỏ qua lỗi dọn dẹp camera nếu đã dừng trước đó
    } finally {
      scannerRef.current = null;
      setIsScanning(false);
    }
  };

  useEffect(() => {
    return () => {
      const scanner = scannerRef.current;
      if (scanner) {
        void (async () => {
          try {
            if (scanner.isScanning) {
              await scanner.stop();
            }
            scanner.clear();
          } catch {
            // Bỏ qua khi unmount
          }
        })();
      }
    };
  }, []);

  const handleDecoded = async (decodedText: string) => {
    const bottleId = extractBottleIdFromQr(decodedText);
    if (!bottleId) {
      setError("Mã QR không thuộc định dạng tra cứu chai rượu hợp lệ (/verify/<ID>).");
      return;
    }
    await stopCamera();
    onBottleDetected(bottleId);
  };

  const startCamera = async () => {
    setError(null);
    setIsStarting(true);

    if (typeof window !== "undefined" && !window.isSecureContext) {
      setIsStarting(false);
      setError(
        "Trình duyệt chặn camera do trang không chạy trên localhost hoặc HTTPS. Vui lòng nhập ID chai thủ công.",
      );
      return;
    }

    try {
      const scanner = new Html5Qrcode(elementId);
      scannerRef.current = scanner;

      await scanner.start(
        { facingMode: "environment" },
        { fps: 10, qrbox: { width: 220, height: 220 } },
        (decodedText) => {
          void handleDecoded(decodedText);
        },
        () => {
          // Bỏ qua từng khung hình không có QR
        },
      );

      setIsScanning(true);
    } catch {
      scannerRef.current = null;
      setIsScanning(false);
      setError(
        "Không mở được camera (quyền bị từ chối hoặc thiết bị không có webcam). Bạn có thể quét từ ảnh QR hoặc nhập ID chai bên trên.",
      );
    } finally {
      setIsStarting(false);
    }
  };

  const handleFileScan = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (!file) return;
    setError(null);

    try {
      const tempScanner = new Html5Qrcode(elementId);
      const result = await tempScanner.scanFile(file, false);
      tempScanner.clear();
      await handleDecoded(result);
    } catch {
      setError("Không đọc được mã QR từ tệp ảnh đã chọn.");
    } finally {
      event.target.value = "";
    }
  };

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-2">
        {!isScanning ? (
          <button
            type="button"
            disabled={isStarting}
            onClick={() => void startCamera()}
            className="cursor-pointer rounded-lg border border-wine-800 bg-white px-4 py-2 text-sm font-semibold text-wine-900 transition hover:bg-wine-100/60 disabled:opacity-50"
          >
            {isStarting ? "Đang mở camera..." : "Quét QR bằng camera"}
          </button>
        ) : (
          <button
            type="button"
            onClick={() => void stopCamera()}
            className="cursor-pointer rounded-lg border border-stone-300 bg-white px-4 py-2 text-sm font-semibold text-stone-800 hover:bg-stone-100"
          >
            Dừng camera
          </button>
        )}

        <label className="cursor-pointer rounded-lg border border-stone-300 bg-white px-4 py-2 text-sm font-medium text-stone-700 hover:bg-stone-100">
          Hoặc chọn ảnh QR
          <input
            type="file"
            accept="image/*"
            onChange={(e) => void handleFileScan(e)}
            className="sr-only"
          />
        </label>
      </div>

      <div
        id={elementId}
        className={`overflow-hidden rounded-xl border border-stone-200 bg-stone-950/5 ${
          isScanning ? "min-h-[240px]" : "hidden"
        }`}
      />

      {error && (
        <div role="alert" className="rounded-lg border border-amber-200 bg-amber-50 p-3 text-xs text-amber-900">
          {error}
        </div>
      )}
    </div>
  );
}
