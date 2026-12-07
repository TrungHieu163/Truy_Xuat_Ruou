import { Link, NavLink, Outlet } from "react-router-dom";
import { NetworkBanner, WalletConnect } from "./WalletConnect";

export function Layout() {
  return (
    <div className="flex min-h-screen flex-col bg-cream text-stone-900">
      <header className="border-b border-stone-200 bg-white/90 backdrop-blur">
        <div className="mx-auto flex max-w-5xl flex-wrap items-center justify-between gap-3 px-4 py-3">
          <div className="flex items-center gap-6">
            <Link to="/" className="text-lg font-bold tracking-tight text-wine-900">
              VinoChain
            </Link>
            <nav className="flex items-center gap-4 text-sm font-medium">
              <NavLink
                to="/"
                end
                className={({ isActive }) =>
                  isActive ? "text-wine-800 underline underline-offset-4" : "text-stone-600 hover:text-wine-800"
                }
              >
                Tra cứu
              </NavLink>
              <NavLink
                to="/dashboard"
                className={({ isActive }) =>
                  isActive ? "text-wine-800 underline underline-offset-4" : "text-stone-600 hover:text-wine-800"
                }
              >
                Bảng điều khiển
              </NavLink>
            </nav>
          </div>

          <WalletConnect />
        </div>
      </header>

      <NetworkBanner />

      <main className="mx-auto w-full max-w-5xl flex-1 px-4 py-6">
        <Outlet />
      </main>

      <footer className="border-t border-stone-200 bg-white/60 py-4 text-center text-xs text-stone-500">
        Hệ thống Truy xuất Nguồn gốc Rượu vang Cao cấp — Đồ án Lập trình Blockchain
      </footer>
    </div>
  );
}
