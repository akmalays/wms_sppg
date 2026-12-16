import React, { Component, StrictMode, Suspense, lazy } from 'react';
import { createRoot } from 'react-dom/client';
import './index.css';

const CHUNK_RELOAD_KEY = 'sppg_chunk_recovery_ts';
const CHUNK_RELOAD_COOLDOWN_MS = 20_000;

const isChunkLoadError = (err: unknown): boolean => {
  const msg = String((err as { message?: string } | null)?.message || err || '');
  return /Failed to fetch dynamically imported module|Importing a module script failed|error loading dynamically imported module|Expected a JavaScript-or-Wasm module|Loading chunk [\d\w]+ failed/i.test(
    msg
  );
};

async function clearStaleCachesAndReload(): Promise<void> {
  try {
    if ('serviceWorker' in navigator) {
      const regs = await navigator.serviceWorker.getRegistrations();
      await Promise.all(regs.map(r => r.unregister().catch(() => false)));
    }
    if ('caches' in window) {
      const keys = await caches.keys();
      await Promise.all(keys.map(k => caches.delete(k).catch(() => false)));
    }
  } catch {
    // Abaikan kegagalan pembersihan cache; tetap lanjut muat ulang halaman.
  }
  window.location.reload();
}

function tryAutoRecoverChunkError(): boolean {
  try {
    const last = Number(sessionStorage.getItem(CHUNK_RELOAD_KEY) || '0');
    const now = Date.now();
    if (now - last < CHUNK_RELOAD_COOLDOWN_MS) return false;
    sessionStorage.setItem(CHUNK_RELOAD_KEY, String(now));
  } catch {
    // Jika sessionStorage tidak tersedia, jangan auto-reload agar tidak terjadi loop.
    return false;
  }
  void clearStaleCachesAndReload();
  return true;
}

// Tangkap kegagalan preload chunk Vite (mis. setelah deploy baru mengganti hash berkas di Vercel).
window.addEventListener('vite:preloadError', event => {
  if (tryAutoRecoverChunkError()) {
    event.preventDefault();
  }
});

function lazyWithRecovery<T extends React.ComponentType<any>>(
  importer: () => Promise<{ default: T }>
): React.LazyExoticComponent<T> {
  return lazy(async () => {
    try {
      return await importer();
    } catch (err) {
      if (isChunkLoadError(err) && tryAutoRecoverChunkError()) {
        // Tahan render sementara browser memuat ulang versi terbaru.
        return new Promise<{ default: T }>(() => {});
      }
      throw err;
    }
  });
}

class RootErrorBoundary extends Component<
  { children: React.ReactNode },
  { hasError: boolean; isChunkError: boolean }
> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { hasError: false, isChunkError: false };
  }

  static getDerivedStateFromError(error: unknown) {
    return { hasError: true, isChunkError: isChunkLoadError(error) };
  }

  render() {
    if (!this.state.hasError) return this.props.children;
    return (
      <div className="min-h-screen bg-[#faf8f4] text-[#141d18] flex items-center justify-center p-6">
        <div className="max-w-sm w-full bg-white border border-slate-200 rounded-xl p-6 text-center space-y-3 shadow-xs">
          <h1 className="text-base font-bold text-slate-900">
            {this.state.isChunkError ? 'Versi baru aplikasi tersedia' : 'Halaman gagal dimuat'}
          </h1>
          <p className="text-xs text-slate-600 leading-relaxed">
            {this.state.isChunkError
              ? 'Cache browser masih menyimpan berkas versi sebelumnya. Muat ulang untuk membuka versi terbaru.'
              : 'Terjadi kendala saat memuat halaman. Coba muat ulang browser Anda.'}
          </p>
          <button
            type="button"
            onClick={() => void clearStaleCachesAndReload()}
            className="w-full min-h-[44px] px-4 rounded-lg bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-semibold cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-600 focus-visible:ring-offset-2"
          >
            Muat ulang aplikasi
          </button>
        </div>
      </div>
    );
  }
}

// Halaman absen karyawan (/absen, dari QR di lobby) dimuat terpisah: aplikasi utama memuat seluruh
// data gudang saat dibuka, dan itu tidak boleh terjadi di HP karyawan setiap kali absen.
// Panduan area (/panduan/<area>, dari QR papan nama rak) juga terpisah dan tanpa login.
const isAttendancePage = /^\/absen\/?$/i.test(window.location.pathname);
const isAreaGuidePage = /^\/panduan(\/|$)/i.test(window.location.pathname);
// Uji hedonik diisi tanpa login: /nilai (dari QR di halaman menu hari ini, pilih sekolah dulu) atau /nilai/<kode>.
const isHedonicPage = /^\/nilai(\/|$)/i.test(window.location.pathname);

const App = lazyWithRecovery(() => import('./App.tsx'));
const AttendanceSelfCheckIn = lazyWithRecovery(() => import('./components/AttendanceSelfCheckIn'));
const AreaGuidePage = lazyWithRecovery(() => import('./components/AreaGuidePage'));
const HedonicFormPage = lazyWithRecovery(() => import('./components/HedonicFormPage'));

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <RootErrorBoundary>
      <Suspense fallback={<div className="min-h-screen bg-[#faf8f4]" />}>
        {isAttendancePage ? (
          <AttendanceSelfCheckIn />
        ) : isAreaGuidePage ? (
          <AreaGuidePage />
        ) : isHedonicPage ? (
          <HedonicFormPage />
        ) : (
          <App />
        )}
      </Suspense>
    </RootErrorBoundary>
  </StrictMode>
);
