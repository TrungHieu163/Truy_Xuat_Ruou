import { BrowserRouter, Navigate, Route, Routes } from "react-router-dom";
import { Layout } from "./components/Layout";
import { WalletProvider } from "./hooks/useWallet";
import { BatchDetail } from "./pages/BatchDetail";
import { Dashboard } from "./pages/Dashboard";
import { Home } from "./pages/Home";
import { Verify } from "./pages/Verify";

export default function App() {
  return (
    <WalletProvider>
      <BrowserRouter>
        <Routes>
          <Route element={<Layout />}>
            <Route path="/" element={<Home />} />
            <Route path="/verify/:bottleId" element={<Verify />} />
            <Route path="/batch/:batchId" element={<BatchDetail />} />
            <Route path="/dashboard" element={<Dashboard />} />
            <Route path="*" element={<Navigate to="/" replace />} />
          </Route>
        </Routes>
      </BrowserRouter>
    </WalletProvider>
  );
}
