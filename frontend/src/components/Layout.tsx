import { Link, NavLink, Outlet } from "react-router-dom";
import { NetworkBanner, WalletConnect } from "./WalletConnect";

export function Layout() {
  return (
    <div className="flex min-h-screen flex-col bg-cream text-stone-800">
      <header className="sticky top-0 z-30 border-b border-stone-200 bg-white/95 backdrop-blur">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-3 px-4 py-3 sm:px-6">
          <div className="flex items-center gap-6">
            <Link to="/" className="flex items-center gap-2.5">
              <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-wine-800 text-white">
                <svg
                  viewBox="0 0 24 24"
                  className="h-4 w-4"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  aria-hidden="true"
                >
                  <path d="M8 22h8M12 15v7M7 2h10l-1 7a4 4 0 0 1-8 0L7 2Z" />
                </svg>
              </span>
              <span className="text-base font-bold tracking-tight text-stone-900">VinoChain</span>
            </Link>

            <nav className="flex items-center gap-1">
              <NavLink
                to="/"
                end
                className={({ isActive }) =>
                  `rounded-lg px-3 py-1.5 text-sm font-medium transition ${
                    isActive
                      ? "bg-wine-100 text-wine-900"
                      : "text-stone-600 hover:bg-stone-100 hover:text-stone-900"
                  }`
                }
              >
                Tra cứu rượu
              </NavLink>
              <NavLink
                to="/dashboard"
                className={({ isActive }) =>
                  `rounded-lg px-3 py-1.5 text-sm font-medium transition ${
                    isActive
                      ? "bg-wine-100 text-wine-900"
                      : "text-stone-600 hover:bg-stone-100 hover:text-stone-900"
                  }`
                }
              >
                Quản lý
              </NavLink>
            </nav>
          </div>

          <WalletConnect />
        </div>
      </header>

      <NetworkBanner />

      <main className="mx-auto w-full max-w-6xl flex-1 px-4 py-6 sm:px-6 sm:py-8">
        <Outlet />
      </main>

      <footer className="mt-10 border-t border-stone-200 bg-white py-5 text-center text-xs text-stone-500">
        VinoChain — Hệ thống Truy xuất Nguồn gốc Rượu vang Cao cấp
      </footer>
    </div>
  );
}
