import React, { useState, useEffect } from 'react';
import { useAuth, PermissionAction } from '../context/AuthContext';
import { UserRole } from '../types/warehouse';
import { APP_SETTINGS_CHANGED_EVENT, warehouseDb } from '../db/storage';
import { GUEST_LOGIN_SETTING_KEY } from '../utils/guestMode';
import { SppgLogo } from './SppgLogo';
import {
  ChevronDown,
  CheckCircle2,
  Globe,
  LogOut,
  Menu,
  UserCheck,
  X,
  ScanLine,
  ClipboardList,
  ChefHat,
  PackagePlus,
  Boxes,
} from 'lucide-react';

interface NavbarProps {
  activeTab: string;
  onSelectTab: (tab: string) => void;
  onViewLanding?: () => void;
  /** Membuka pemindai QR label (barang, rak, tag, aset). */
  onOpenScanner?: () => void;
}

// Role switching and database reset are demo tools: any user could promote themselves or wipe stock.
// They only render in local development or when VITE_DEMO_MODE="true".
const DEMO_TOOLS_ENABLED = import.meta.env.DEV || import.meta.env.VITE_DEMO_MODE === 'true';

const ROLE_OPTIONS: { role: UserRole; label: string; shortLabel: string }[] = [
  { role: 'SUPERADMIN', label: 'Superadmin', shortLabel: 'Superadmin' },
  { role: 'KA_SPPG', label: 'Kepala SPPG', shortLabel: 'Ka SPPG' },
  { role: 'ADMIN', label: 'Admin Gudang', shortLabel: 'Admin' },
  { role: 'ASLAP', label: 'Asisten Lapangan', shortLabel: 'Aslap' },
  { role: 'AKUNTAN', label: 'Akuntan & Kasir', shortLabel: 'Akuntan' },
  { role: 'GUEST', label: 'Tamu (Hanya Baca)', shortLabel: 'Tamu' },
];

interface NavItem {
  id: string;
  label: string;
  // Menu disembunyikan bagi peran tanpa izin ini.
  permission?: PermissionAction;
  // Disembunyikan pada navigasi mobile (< lg).
  desktopOnly?: boolean;
}

// Urutan mengikuti alur kerja harian: rencana menu (H-1) → barang masuk → stok → barang keluar.
// Cetak Form berdiri sendiri karena dipakai setiap pagi; dropdown hanya untuk laporan dan data induk.
const DAILY_ITEMS: NavItem[] = [
  { id: 'dashboard', label: 'Ringkasan' },
  { id: 'menu_orders', label: 'Menu' },
  { id: 'receiving', label: 'Barang Masuk' },
  { id: 'inventory', label: 'Stok' },
  { id: 'daily_flow', label: 'Barang Keluar' },
  { id: 'tools_forms', label: 'Cetak Form', desktopOnly: true },
];

// Bilah bawah di HP dan tablet: empat halaman pertama alur harian dalam jangkauan jempol, sisanya di "Lainnya".
// Ikon membantu mengenali tujuan tanpa membaca: papan ringkasan, dapur, dus masuk, tumpukan stok.
const BOTTOM_ITEMS: { id: string; label: string; icon: React.ElementType }[] = [
  { id: 'dashboard', label: 'Ringkasan', icon: ClipboardList },
  { id: 'menu_orders', label: 'Menu', icon: ChefHat },
  { id: 'receiving', label: 'Masuk', icon: PackagePlus },
  { id: 'inventory', label: 'Stok', icon: Boxes },
];

const NAV_GROUPS: { id: 'laporan' | 'lainnya'; label: string; items: NavItem[] }[] = [
  {
    id: 'laporan',
    label: 'Laporan',
    items: [
      { id: 'daily_expenses', label: 'Pengeluaran' },
      { id: 'manual_nota', label: 'Nota Pesanan' },
      { id: 'waste_logs', label: 'Rekap Limbah' },
      { id: 'hedonic_recap', label: 'Rekap Uji Hedonik' },
      { id: 'ai_assistant', label: 'Asisten Data' },
      { id: 'audit', label: 'Riwayat Aktivitas', permission: 'VIEW_AUDIT' },
    ],
  },
  {
    id: 'lainnya',
    label: 'Data',
    items: [
      { id: 'suppliers', label: 'Supplier' },
      { id: 'employees', label: 'Karyawan' },
      { id: 'document_signers', label: 'Penanda Tangan' },
      { id: 'equipment', label: 'Aset Dapur' },
      { id: 'website_cms', label: 'Atur Website' },
    ],
  },
];

type OpenMenu = 'laporan' | 'lainnya' | 'user' | null;

const FOCUS = 'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-600 focus-visible:ring-offset-1';
const MENU_PANEL = 'absolute mt-2 bg-white border border-slate-200 rounded-xl shadow-lg py-1.5 z-50';
const MENU_ITEM = `w-full text-left flex items-center gap-2.5 px-3.5 py-2 text-xs cursor-pointer min-h-[40px] transition-colors ${FOCUS}`;

export const Navbar: React.FC<NavbarProps> = ({ activeTab, onSelectTab, onViewLanding, onOpenScanner }) => {
  const { currentUser, switchUser, logout, can } = useAuth();
  const allowed = (item: NavItem) => !item.permission || can(item.permission);
  const [openMenu, setOpenMenu] = useState<OpenMenu>(null);
  const [isMobileMenuOpen, setIsMobileMenuOpen] = useState(false);
  const [guestLoginEnabled, setGuestLoginEnabled] = useState<boolean>(() =>
    warehouseDb.getAppSetting<boolean>(GUEST_LOGIN_SETTING_KEY, true),
  );

  useEffect(() => {
    const syncSetting = () => {
      setGuestLoginEnabled(warehouseDb.getAppSetting<boolean>(GUEST_LOGIN_SETTING_KEY, true));
    };
    window.addEventListener(APP_SETTINGS_CHANGED_EVENT, syncSetting);
    return () => window.removeEventListener(APP_SETTINGS_CHANGED_EVENT, syncSetting);
  }, []);

  const handleToggleGuestLogin = () => {
    if (currentUser.role !== 'SUPERADMIN') return;
    const next = !guestLoginEnabled;
    setGuestLoginEnabled(next);
    warehouseDb.saveAppSetting(GUEST_LOGIN_SETTING_KEY, next, currentUser);
  };

  // Close menus on outside click or Escape. Each menu wraps itself in [data-menu].
  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      if (!(event.target as Element).closest('[data-menu]')) setOpenMenu(null);
    };
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setOpenMenu(null);
        setIsMobileMenuOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, []);

  // Date only; a ticking clock adds motion without helping any task. Refresh each minute for midnight rollover.
  const [now, setNow] = useState<Date>(new Date());
  useEffect(() => {
    const timer = setInterval(() => setNow(new Date()), 60_000);
    return () => clearInterval(timer);
  }, []);
  const dateLabel = now.toLocaleDateString('id-ID', { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' });

  const roleInfo = ROLE_OPTIONS.find(r => r.role === currentUser.role);

  const go = (tab: string) => {
    onSelectTab(tab);
    setOpenMenu(null);
    setIsMobileMenuOpen(false);
  };

  const toggle = (menu: OpenMenu) => setOpenMenu(prev => (prev === menu ? null : menu));

  const navButtonClass = (isActive: boolean) =>
    `inline-flex items-center gap-1 px-3 py-2 text-xs rounded-lg whitespace-nowrap transition-colors cursor-pointer ${FOCUS} ${
      isActive ? 'bg-emerald-50 text-emerald-800 font-semibold' : 'text-slate-700 hover:text-slate-900 hover:bg-slate-100 font-medium'
    }`;

  // Halaman di luar empat tombol bilah bawah ditandai lewat tombol "Lainnya"
  const isOtherPage = !BOTTOM_ITEMS.some(i => i.id === activeTab) && activeTab !== 'menu_portions';
  const bottomItemClass = (isActive: boolean) =>
    `flex flex-col items-center justify-center gap-0.5 min-h-[60px] rounded-lg text-[11px] cursor-pointer transition-colors ${FOCUS} ${
      isActive ? 'text-emerald-800 font-semibold' : 'text-slate-600 font-medium hover:text-slate-900'
    }`;
  const bottomIconClass = (isActive: boolean) =>
    `flex items-center justify-center w-12 h-7 rounded-md transition-colors ${isActive ? 'bg-emerald-100 text-emerald-800' : ''}`;

  return (
    <header className="bg-white border-b border-slate-200 sticky top-0 z-40 pt-[var(--safe-top)] print:hidden">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 h-14 flex items-center gap-4">
        {/* Identity */}
        <button
          type="button"
          onClick={() => go('dashboard')}
          className={`flex items-center gap-2.5 min-w-0 shrink-0 min-h-[44px] rounded-lg cursor-pointer ${FOCUS}`}
          aria-label="SPPG Tumpang Jeru, ke Ringkasan"
        >
          <SppgLogo size="sm" showText={false} />
          <span className="text-left leading-tight">
            <span className="block text-sm font-bold text-slate-900 tracking-tight">SPPG Tumpang Jeru</span>
            <span className="hidden sm:block text-[11px] text-slate-600">Gudang & Logistik</span>
          </span>
        </button>

        {/* Desktop navigation */}
        <nav aria-label="Navigasi utama" className="hidden lg:flex items-center gap-0.5 flex-1 min-w-0">
          {DAILY_ITEMS.map(item => (
            <button
              key={item.id}
              type="button"
              onClick={() => go(item.id)}
              aria-current={activeTab === item.id ? 'page' : undefined}
              className={navButtonClass(activeTab === item.id)}
            >
              {item.label}
            </button>
          ))}

          {NAV_GROUPS.map(group => {
            const activeChild = group.items.find(i => i.id === activeTab);
            const isOpen = openMenu === group.id;
            return (
              <div key={group.id} className="relative" data-menu>
                <button
                  type="button"
                  onClick={() => toggle(group.id)}
                  aria-expanded={isOpen}
                  aria-haspopup="menu"
                  title={activeChild ? `${group.label}: ${activeChild.label}` : undefined}
                  className={navButtonClass(!!activeChild)}
                >
                  {/* Label grup tetap pendek; halaman aktif ditandai warna dan terlihat di dropdown */}
                  {group.label}
                  <ChevronDown className={`w-3.5 h-3.5 transition-transform duration-150 ${isOpen ? 'rotate-180' : ''}`} />
                </button>
                {isOpen && (
                  <div role="menu" className={`${MENU_PANEL} left-0 w-56`}>
                    {group.items.filter(allowed).map(item => (
                      <button
                        key={item.id}
                        type="button"
                        role="menuitem"
                        onClick={() => go(item.id)}
                        className={`${MENU_ITEM} ${
                          activeTab === item.id ? 'bg-emerald-50 text-emerald-800 font-semibold' : 'text-slate-700 hover:bg-slate-50'
                        }`}
                      >
                        {item.label}
                      </button>
                    ))}
                  </div>
                )}
              </div>
            );
          })}
        </nav>

        {/* Right side */}
        <div className="flex items-center gap-2 ml-auto shrink-0">
          {onOpenScanner && (
            <button
              type="button"
              onClick={onOpenScanner}
              aria-label="Pindai QR label"
              title="Pindai QR label"
              className={`inline-flex items-center gap-1.5 px-2.5 min-h-[44px] lg:min-h-[40px] rounded-lg border border-slate-200 text-xs font-semibold text-slate-800 hover:bg-slate-50 cursor-pointer ${FOCUS}`}
            >
              <ScanLine className="w-4 h-4 text-emerald-700" />
              {/* Isi navbar dibatasi max-w-7xl, jadi di desktop teks ini tidak muat di breakpoint mana pun */}
              <span className="hidden sm:inline lg:hidden">Pindai</span>
            </button>
          )}

          <div className="relative" data-menu>
            <button
              type="button"
              onClick={() => toggle('user')}
              aria-expanded={openMenu === 'user'}
              aria-haspopup="menu"
              aria-label={`Menu akun ${currentUser.name}`}
              className={`flex items-center gap-2 p-1 pr-2 rounded-lg border border-slate-200 hover:bg-slate-50 cursor-pointer min-h-[44px] lg:min-h-[40px] ${FOCUS} ${
                openMenu === 'user' ? 'bg-slate-50' : 'bg-white'
              }`}
            >
              <span className="w-8 h-8 rounded-md bg-emerald-700 text-white flex items-center justify-center font-bold text-xs shrink-0">
                {currentUser.name.charAt(0)}
              </span>
              {/* 1024–1279px: avatar saja agar enam menu langsung muat; nama tampil lagi di xl. */}
              <span className="hidden md:block lg:hidden xl:block text-left leading-tight">
                <span className="block text-xs font-semibold text-slate-900 truncate max-w-[120px]">{currentUser.name}</span>
                <span className="block text-[11px] text-slate-600">{roleInfo?.shortLabel || currentUser.role}</span>
              </span>
              <ChevronDown className="w-3.5 h-3.5 text-slate-500 shrink-0" />
            </button>

            {openMenu === 'user' && (
              <div role="menu" className={`${MENU_PANEL} right-0 w-72 max-h-[calc(100vh-5rem)] overflow-y-auto`}>
                <div className="px-3.5 py-2.5 border-b border-slate-100">
                  <div className="text-sm font-semibold text-slate-900 truncate">{currentUser.name}</div>
                  {currentUser.email && <div className="text-[11px] text-slate-600 truncate">{currentUser.email}</div>}
                  <div className="text-[11px] text-slate-600 mt-0.5">{roleInfo?.label || currentUser.role}</div>
                  <div className="text-[11px] text-slate-500 mt-0.5 tabular-nums">{dateLabel}</div>
                </div>

                <div className="py-1">
                  <button type="button" role="menuitem" onClick={() => go('profile')} className={`${MENU_ITEM} text-slate-700 hover:bg-slate-50`}>
                    <UserCheck className="w-4 h-4 text-slate-500" />
                    Profil & Checklist Tugas
                  </button>
                  {onViewLanding && (
                    <button
                      type="button"
                      role="menuitem"
                      onClick={() => {
                        setOpenMenu(null);
                        onViewLanding();
                      }}
                      className={`${MENU_ITEM} text-slate-700 hover:bg-slate-50`}
                    >
                      <Globe className="w-4 h-4 text-slate-500" />
                      Lihat Website Publik
                    </button>
                  )}
                </div>

                {currentUser.role === 'SUPERADMIN' && (
                  <div className="py-1.5 px-3.5 border-t border-slate-100">
                    <button
                      type="button"
                      role="switch"
                      aria-checked={guestLoginEnabled}
                      onClick={handleToggleGuestLogin}
                      className={`w-full flex items-center justify-between gap-3 py-1.5 text-left rounded-lg cursor-pointer min-h-[40px] ${FOCUS}`}
                    >
                      <span className="min-w-0">
                        <span className="block text-xs font-medium text-slate-800">Tombol Tamu di Login</span>
                        <span className="block text-[11px] text-slate-500">
                          {guestLoginEnabled ? 'Aktif (masuk demo tanpa login)' : 'Nonaktif (tamu otomatis keluar)'}
                        </span>
                      </span>
                      <span
                        aria-hidden="true"
                        className={`relative inline-flex h-5 w-9 shrink-0 items-center rounded-full transition-colors ${
                          guestLoginEnabled ? 'bg-emerald-700' : 'bg-slate-300'
                        }`}
                      >
                        <span
                          className={`inline-block h-3.5 w-3.5 rounded-full bg-white shadow-xs transition-transform ${
                            guestLoginEnabled ? 'translate-x-[18px]' : 'translate-x-1'
                          }`}
                        />
                      </span>
                    </button>
                  </div>
                )}

                {DEMO_TOOLS_ENABLED && (
                  <div className="py-1 border-t border-slate-100">
                    <div className="px-3.5 pt-1.5 pb-1 text-[11px] font-semibold text-slate-600">Mode demo: ganti peran</div>
                    {ROLE_OPTIONS.map(opt => {
                      const isSelected = opt.role === currentUser.role;
                      return (
                        <button
                          key={opt.role}
                          type="button"
                          role="menuitemradio"
                          aria-checked={isSelected}
                          onClick={() => {
                            switchUser(opt.role);
                            setOpenMenu(null);
                          }}
                          className={`${MENU_ITEM} justify-between ${
                            isSelected ? 'text-emerald-800 font-semibold bg-emerald-50' : 'text-slate-700 hover:bg-slate-50'
                          }`}
                        >
                          {opt.label}
                          {isSelected && <CheckCircle2 className="w-4 h-4 text-emerald-700" />}
                        </button>
                      );
                    })}
                  </div>
                )}

                <div className="pt-1 border-t border-slate-100">
                  <button type="button" role="menuitem" onClick={logout} className={`${MENU_ITEM} text-slate-700 hover:bg-slate-50`}>
                    <LogOut className="w-4 h-4 text-slate-500" />
                    Keluar
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Mobile & tablet navigation drawer */}
      {isMobileMenuOpen && (
        // Tinggi = layar dikurangi header (56px) dan bilah bawah (61px), supaya daftar menu menutup halaman tepat sampai bilah
        <nav
          id="semua-menu"
          aria-label="Semua menu"
          className="lg:hidden border-t border-slate-200 bg-white h-[calc(100dvh_-_117px_-_var(--safe-top)_-_var(--safe-bottom))] overflow-y-auto overscroll-contain"
        >
          <div className="max-w-7xl mx-auto px-4 sm:px-6 py-3 space-y-3">
            <p className="text-[11px] text-slate-600 sm:hidden">{dateLabel}</p>
            {[{ id: 'harian', label: 'Harian', items: DAILY_ITEMS }, ...NAV_GROUPS].map(group => (
              <div key={group.id}>
                <div className="text-[11px] font-semibold text-slate-600 mb-1 px-1">{group.label}</div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-1">
                  {group.items.filter(item => allowed(item) && !item.desktopOnly).map(item => {
                    const isActive = activeTab === item.id;
                    return (
                      <button
                        key={item.id}
                        type="button"
                        onClick={() => go(item.id)}
                        aria-current={isActive ? 'page' : undefined}
                        className={`w-full text-left px-3 py-2.5 rounded-lg text-sm cursor-pointer min-h-[44px] transition-colors ${FOCUS} ${
                          isActive ? 'bg-emerald-50 text-emerald-800 font-semibold' : 'text-slate-700 hover:bg-slate-50'
                        }`}
                      >
                        {item.label}
                      </button>
                    );
                  })}
                </div>
              </div>
            ))}
          </div>
        </nav>
      )}

      {/* Bilah navigasi bawah (HP & tablet) */}
      <nav
        aria-label="Navigasi utama"
        className="lg:hidden print:hidden fixed bottom-0 inset-x-0 z-40 bg-white border-t border-slate-200 pb-[var(--safe-bottom)]"
      >
        <div className="max-w-xl mx-auto grid grid-cols-5 px-1">
          {BOTTOM_ITEMS.map(item => {
            const isActive = !isMobileMenuOpen && (activeTab === item.id || (item.id === 'menu_orders' && activeTab === 'menu_portions'));
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => go(item.id)}
                aria-current={isActive ? 'page' : undefined}
                className={bottomItemClass(isActive)}
              >
                <span className={bottomIconClass(isActive)}>
                  <item.icon className="w-5 h-5" aria-hidden="true" />
                </span>
                {item.label}
              </button>
            );
          })}
          <button
            type="button"
            onClick={() => {
              setOpenMenu(null);
              setIsMobileMenuOpen(open => !open);
            }}
            aria-expanded={isMobileMenuOpen}
            aria-controls="semua-menu"
            aria-label={isMobileMenuOpen ? 'Tutup daftar menu' : 'Buka semua menu'}
            className={bottomItemClass(isMobileMenuOpen || isOtherPage)}
          >
            <span className={bottomIconClass(isMobileMenuOpen || isOtherPage)}>
              {isMobileMenuOpen ? <X className="w-5 h-5" aria-hidden="true" /> : <Menu className="w-5 h-5" aria-hidden="true" />}
            </span>
            {isMobileMenuOpen ? 'Tutup' : 'Lainnya'}
          </button>
        </div>
      </nav>
    </header>
  );
};
