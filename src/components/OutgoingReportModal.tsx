import React, { useEffect, useMemo, useState } from 'react';
import { Printer, X } from 'lucide-react';
import { ItemMaster, User } from '../types/warehouse';
import { warehouseDb, ISSUE_CORRECTION_PREFIX } from '../db/storage';
import { localDateIso } from '../utils/localDate';
import { PAPER_FORM_REF_PREFIX } from './PaperIssueFormDialog';
import { SppgLogo } from './SppgLogo';
import { KopText } from './common/KopText';
import { DocSignatureToggle, OfficerSignatureImg } from './common/OfficerSignatureImg';
import { Select } from './common/Select';
import { BTN_PRIMARY, FIELD_INPUT, FOCUS_RING } from './common/FormDialog';

export type OutgoingReportSection = 'ALL' | 'DAPUR' | 'OPERASIONAL';

interface OutgoingReportModalProps {
  isOpen: boolean;
  onClose: () => void;
  currentUser: User;
  initialSection?: OutgoingReportSection;
  initialDate?: string;
}

type ReportViewMode = 'SUMMARY' | 'DETAIL';
type PaperOrientation = 'portrait' | 'landscape';
type QuickPreset = 'TODAY' | 'LAST_7' | 'THIS_MONTH' | 'LAST_MONTH' | 'CUSTOM';

interface DapurDailyEntry {
  key: string;
  date: string;
  itemId: string;
  itemName: string;
  subType: 'Bahan basah' | 'Bahan kering';
  category: string;
  unit: string;
  location: string;
  qty: number;
  users: string[];
  notes: string[];
}

interface OperationalDetailEntry {
  id: string;
  date: string;
  timeLabel: string;
  itemId: string;
  itemName: string;
  category: string;
  unit: string;
  qty: number;
  originalQty: number;
  usedFor: string;
  notes: string;
  userName: string;
}

interface ItemSummaryRow {
  itemId: string;
  itemName: string;
  section: 'DAPUR' | 'OPERASIONAL';
  subType: string;
  category: string;
  unit: string;
  totalQty: number;
  txCount: number;
  dayCount: number;
  purposes: string[];
  currentStock: number;
}

const formatLongDate = (iso?: string): string => {
  if (!iso || !/^\d{4}-\d{2}-\d{2}/.test(iso)) return iso || '-';
  const [y, m, d] = iso.slice(0, 10).split('-').map(Number);
  return new Date(y, m - 1, d).toLocaleDateString('id-ID', {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  });
};

const formatDateWithDay = (iso?: string): string => {
  if (!iso || !/^\d{4}-\d{2}-\d{2}/.test(iso)) return iso || '-';
  const [y, m, d] = iso.slice(0, 10).split('-').map(Number);
  return new Date(y, m - 1, d).toLocaleDateString('id-ID', {
    weekday: 'long',
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  });
};

const formatNum = (n: number): string =>
  Number.isFinite(n) ? n.toLocaleString('id-ID', { maximumFractionDigits: 2 }) : '0';

const normalizeUnitForSummary = (qty: number, rawUnit: string): { qty: number; unit: string; priority: number } => {
  const u = (rawUnit || '').trim().toLowerCase();
  if (u === 'kg' || u === 'kilogram') return { qty, unit: 'kg', priority: 1 };
  if (u === 'gr' || u === 'g' || u === 'gram') return { qty: qty / 1000, unit: 'kg', priority: 1 };
  if (u === 'ons') return { qty: qty / 10, unit: 'kg', priority: 1 };
  if (u === 'l' || u === 'lt' || u === 'ltr' || u === 'liter') return { qty, unit: 'liter', priority: 2 };
  if (u === 'ml' || u === 'mililiter') return { qty: qty / 1000, unit: 'liter', priority: 2 };
  const clean = (rawUnit || 'unit').trim();
  return { qty, unit: clean.toLowerCase(), priority: 3 };
};

const accumulateUnits = (entries: Array<{ qty: number; unit: string }>): Array<{ unit: string; total: number }> => {
  const map = new Map<string, { label: string; total: number; priority: number }>();
  entries.forEach(({ qty, unit }) => {
    if (!Number.isFinite(qty) || qty <= 0) return;
    const norm = normalizeUnitForSummary(qty, unit);
    const key = norm.unit.toLowerCase();
    const prev = map.get(key);
    const label = norm.priority <= 2 ? norm.unit : (prev?.label || unit.trim() || norm.unit);
    map.set(key, {
      label,
      total: (prev?.total || 0) + norm.qty,
      priority: norm.priority,
    });
  });
  return Array.from(map.values())
    .map(v => ({ unit: v.label, total: Math.round(v.total * 1000) / 1000, priority: v.priority }))
    .sort((a, b) => a.priority - b.priority || b.total - a.total)
    .map(({ unit, total }) => ({ unit, total }));
};

const formatUnitSummary = (totals: Array<{ unit: string; total: number }>): string => {
  if (totals.length === 0) return '-';
  return totals.map(t => `${formatNum(t.total)} ${t.unit}`).join(', ');
};

const DATE_RANGE_INPUT = `${FIELD_INPUT.replace('w-full ', '')} w-[138px] !min-h-[36px] sm:!min-h-[32px] font-mono tabular-nums`;

const isDapurItem = (item?: ItemMaster) =>
  item?.itemType === 'FOOD_DAILY_FLOW' || item?.itemType === 'FOOD_CARRYING_STOCK';

const isOperationalItem = (item?: ItemMaster) => item?.itemType === 'OPERATIONAL_CONSUMABLE';

export const OutgoingReportModal: React.FC<OutgoingReportModalProps> = ({
  isOpen,
  onClose,
  currentUser,
  initialSection = 'ALL',
  initialDate,
}) => {
  const todayIso = useMemo(() => localDateIso(), []);
  const monthStartIso = useMemo(() => {
    const d = new Date();
    return localDateIso(new Date(d.getFullYear(), d.getMonth(), 1));
  }, []);

  const [dateFrom, setDateFrom] = useState<string>(monthStartIso);
  const [dateTo, setDateTo] = useState<string>(todayIso);
  const [activePreset, setActivePreset] = useState<QuickPreset>('THIS_MONTH');
  const [sectionScope, setSectionScope] = useState<OutgoingReportSection>(initialSection);
  const [selectedCategory, setSelectedCategory] = useState<string>('ALL');
  const [viewMode, setViewMode] = useState<ReportViewMode>('SUMMARY');
  const [orientation, setOrientation] = useState<PaperOrientation>('portrait');
  const [dataVersion, setDataVersion] = useState(0);

  useEffect(() => {
    if (!isOpen) return;
    setSectionScope(initialSection);
    setSelectedCategory('ALL');
    // Bila petugas sedang melihat tanggal lampau spesifik, tetap buka di bulan ini agar langsung terlihat tren,
    // kecuali tanggal tersebut di luar bulan ini.
    if (initialDate && (initialDate < monthStartIso || initialDate > todayIso)) {
      setDateFrom(initialDate);
      setDateTo(initialDate);
      setActivePreset('CUSTOM');
    } else {
      setDateFrom(monthStartIso);
      setDateTo(todayIso);
      setActivePreset('THIS_MONTH');
    }
    setDataVersion(v => v + 1);
  }, [isOpen, initialSection, initialDate, monthStartIso, todayIso]);

  useEffect(() => {
    if (!isOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    const onSync = () => setDataVersion(v => v + 1);
    window.addEventListener('keydown', onKey);
    window.addEventListener('sppg_storage_items_changed', onSync);
    window.addEventListener('sppg_warehouse_sync', onSync);
    return () => {
      window.removeEventListener('keydown', onKey);
      window.removeEventListener('sppg_storage_items_changed', onSync);
      window.removeEventListener('sppg_warehouse_sync', onSync);
    };
  }, [isOpen, onClose]);

  const applyPreset = (preset: Exclude<QuickPreset, 'CUSTOM'>) => {
    const now = new Date();
    setActivePreset(preset);
    if (preset === 'TODAY') {
      const iso = localDateIso(now);
      setDateFrom(iso);
      setDateTo(iso);
      return;
    }
    if (preset === 'LAST_7') {
      const start = new Date(now);
      start.setDate(start.getDate() - 6);
      setDateFrom(localDateIso(start));
      setDateTo(localDateIso(now));
      return;
    }
    if (preset === 'THIS_MONTH') {
      setDateFrom(localDateIso(new Date(now.getFullYear(), now.getMonth(), 1)));
      setDateTo(localDateIso(now));
      return;
    }
    const prevStart = new Date(now.getFullYear(), now.getMonth() - 1, 1);
    const prevEnd = new Date(now.getFullYear(), now.getMonth(), 0);
    setDateFrom(localDateIso(prevStart));
    setDateTo(localDateIso(prevEnd));
  };

  const displayStart = dateFrom <= dateTo ? dateFrom : dateTo;
  const displayEnd = dateFrom <= dateTo ? dateTo : dateFrom;

  const rawData = useMemo(() => {
    if (!isOpen) {
      return {
        dapurDaily: [] as DapurDailyEntry[],
        opDetails: [] as OperationalDetailEntry[],
        itemById: new Map<string, ItemMaster>(),
      };
    }

    const allItems = warehouseDb.getItems();
    const itemById = new Map(allItems.map(i => [i.id, i]));
    const transactions = warehouseDb.getTransactions();

    // 1. Bahan dapur: gabungkan ISSUE_CONSUMPTION (termasuk koreksinya) per tanggal + barang.
    const dapurBucket = new Map<
      string,
      {
        date: string;
        itemId: string;
        itemName: string;
        subType: 'Bahan basah' | 'Bahan kering';
        category: string;
        unit: string;
        location: string;
        signedSum: number;
        users: Set<string>;
        notes: Set<string>;
      }
    >();

    // 2. Operasional: tiap catatan barang keluar non-koreksi dihitung jumlah bersihnya via getNetIssuedQuantity.
    const opDetails: OperationalDetailEntry[] = [];

    for (const tx of transactions) {
      if (tx.transactionType !== 'ISSUE_CONSUMPTION') continue;
      const txDate = (tx.timestamp || '').slice(0, 10);
      if (!txDate || txDate < displayStart || txDate > displayEnd) continue;

      const item = itemById.get(tx.itemId);
      if (isDapurItem(item)) {
        const key = `${txDate}|${tx.itemId}`;
        const existing = dapurBucket.get(key);
        const cleanNote =
          tx.notes && tx.notes !== 'Pemakaian dapur harian' && tx.notes !== 'Koreksi pemakaian dapur harian'
            ? tx.notes.trim()
            : '';
        if (existing) {
          existing.signedSum += tx.quantity;
          if (tx.userName) existing.users.add(tx.userName);
          if (cleanNote) existing.notes.add(cleanNote);
        } else {
          dapurBucket.set(key, {
            date: txDate,
            itemId: tx.itemId,
            itemName: item?.name || tx.itemName,
            subType: item?.itemType === 'FOOD_DAILY_FLOW' ? 'Bahan basah' : 'Bahan kering',
            category: item?.category || 'Bahan Makanan',
            unit: item?.baseUnit || tx.unit || 'Kg',
            location: tx.location || item?.location || 'Dapur SPPG',
            signedSum: tx.quantity,
            users: new Set(tx.userName ? [tx.userName] : []),
            notes: new Set(cleanNote ? [cleanNote] : []),
          });
        }
      } else if (
        isOperationalItem(item) &&
        tx.quantity < 0 &&
        !tx.referenceDocument?.startsWith(ISSUE_CORRECTION_PREFIX)
      ) {
        const net = warehouseDb.getNetIssuedQuantity(tx);
        if (net <= 0) continue;
        const isPaperForm = Boolean(tx.referenceDocument?.startsWith(PAPER_FORM_REF_PREFIX));
        opDetails.push({
          id: tx.id,
          date: txDate,
          timeLabel: isPaperForm ? 'Form' : (tx.timestamp || '').slice(11, 16) || '-',
          itemId: tx.itemId,
          itemName: item?.name || tx.itemName,
          category: item?.category || 'Operasional & Keperluan Lain',
          unit: item?.baseUnit || tx.unit || 'Pcs',
          qty: net,
          originalQty: Math.abs(tx.quantity),
          usedFor: tx.location || '-',
          notes: tx.notes && tx.notes !== 'Barang keluar operasional' ? tx.notes : '',
          userName: tx.userName || '-',
        });
      }
    }

    const dapurDaily: DapurDailyEntry[] = Array.from(dapurBucket.entries())
      .map(([key, b]) => ({
        key,
        date: b.date,
        itemId: b.itemId,
        itemName: b.itemName,
        subType: b.subType,
        category: b.category,
        unit: b.unit,
        location: b.location,
        qty: Number((-b.signedSum).toFixed(2)),
        users: Array.from(b.users),
        notes: Array.from(b.notes),
      }))
      .filter(entry => entry.qty > 0)
      .sort((a, b) => a.date.localeCompare(b.date) || a.itemName.localeCompare(b.itemName, 'id'));

    opDetails.sort((a, b) => a.date.localeCompare(b.date) || a.timeLabel.localeCompare(b.timeLabel) || a.itemName.localeCompare(b.itemName, 'id'));

    return { dapurDaily, opDetails, itemById };
  }, [isOpen, displayStart, displayEnd, dataVersion]);

  const categoryOptions = useMemo(() => {
    const set = new Set<string>();
    if (sectionScope === 'ALL' || sectionScope === 'DAPUR') {
      rawData.dapurDaily.forEach(e => set.add(e.category));
    }
    if (sectionScope === 'ALL' || sectionScope === 'OPERASIONAL') {
      rawData.opDetails.forEach(e => set.add(e.category));
    }
    return Array.from(set).sort((a, b) => a.localeCompare(b, 'id'));
  }, [rawData, sectionScope]);

  const activeCategory = selectedCategory !== 'ALL' && categoryOptions.includes(selectedCategory) ? selectedCategory : 'ALL';

  const filteredDapurDaily = useMemo(() => {
    if (sectionScope === 'OPERASIONAL') return [];
    return rawData.dapurDaily.filter(e => activeCategory === 'ALL' || e.category === activeCategory);
  }, [rawData.dapurDaily, sectionScope, activeCategory]);

  const filteredOpDetails = useMemo(() => {
    if (sectionScope === 'DAPUR') return [];
    return rawData.opDetails.filter(e => activeCategory === 'ALL' || e.category === activeCategory);
  }, [rawData.opDetails, sectionScope, activeCategory]);

  const dapurSummary = useMemo<ItemSummaryRow[]>(() => {
    const map = new Map<string, ItemSummaryRow & { days: Set<string>; purposeSet: Set<string> }>();
    filteredDapurDaily.forEach(e => {
      const existing = map.get(e.itemId);
      if (existing) {
        existing.totalQty = Number((existing.totalQty + e.qty).toFixed(2));
        existing.txCount += 1;
        existing.days.add(e.date);
        if (e.location) existing.purposeSet.add(e.location);
      } else {
        const master = rawData.itemById.get(e.itemId);
        map.set(e.itemId, {
          itemId: e.itemId,
          itemName: e.itemName,
          section: 'DAPUR',
          subType: e.subType,
          category: e.category,
          unit: e.unit,
          totalQty: e.qty,
          txCount: 1,
          dayCount: 1,
          purposes: [],
          currentStock: master ? master.currentStock : 0,
          days: new Set([e.date]),
          purposeSet: new Set(e.location ? [e.location] : []),
        });
      }
    });
    return Array.from(map.values())
      .map(({ days, purposeSet, ...rest }) => ({
        ...rest,
        dayCount: days.size,
        purposes: Array.from(purposeSet),
      }))
      .sort((a, b) => a.subType.localeCompare(b.subType, 'id') || a.itemName.localeCompare(b.itemName, 'id'));
  }, [filteredDapurDaily, rawData.itemById]);

  const opSummary = useMemo<ItemSummaryRow[]>(() => {
    const map = new Map<string, ItemSummaryRow & { days: Set<string>; purposeSet: Set<string> }>();
    filteredOpDetails.forEach(e => {
      const existing = map.get(e.itemId);
      if (existing) {
        existing.totalQty = Number((existing.totalQty + e.qty).toFixed(2));
        existing.txCount += 1;
        existing.days.add(e.date);
        if (e.usedFor && e.usedFor !== '-') existing.purposeSet.add(e.usedFor);
      } else {
        const master = rawData.itemById.get(e.itemId);
        map.set(e.itemId, {
          itemId: e.itemId,
          itemName: e.itemName,
          section: 'OPERASIONAL',
          subType: 'Operasional',
          category: e.category,
          unit: e.unit,
          totalQty: e.qty,
          txCount: 1,
          dayCount: 1,
          purposes: [],
          currentStock: master ? master.currentStock : 0,
          days: new Set([e.date]),
          purposeSet: new Set(e.usedFor && e.usedFor !== '-' ? [e.usedFor] : []),
        });
      }
    });
    return Array.from(map.values())
      .map(({ days, purposeSet, ...rest }) => ({
        ...rest,
        dayCount: days.size,
        purposes: Array.from(purposeSet),
      }))
      .sort((a, b) => a.category.localeCompare(b.category, 'id') || a.itemName.localeCompare(b.itemName, 'id'));
  }, [filteredOpDetails, rawData.itemById]);

  const dapurByDate = useMemo(() => {
    const map = new Map<string, DapurDailyEntry[]>();
    filteredDapurDaily.forEach(e => {
      const list = map.get(e.date);
      if (list) list.push(e);
      else map.set(e.date, [e]);
    });
    return Array.from(map.entries()).sort((a, b) => a[0].localeCompare(b[0]));
  }, [filteredDapurDaily]);

  const opByDate = useMemo(() => {
    const map = new Map<string, OperationalDetailEntry[]>();
    filteredOpDetails.forEach(e => {
      const list = map.get(e.date);
      if (list) list.push(e);
      else map.set(e.date, [e]);
    });
    return Array.from(map.entries()).sort((a, b) => a[0].localeCompare(b[0]));
  }, [filteredOpDetails]);

  const stats = useMemo(() => {
    const activeDates = new Set<string>();
    filteredDapurDaily.forEach(e => activeDates.add(e.date));
    filteredOpDetails.forEach(e => activeDates.add(e.date));
    return {
      totalUniqueItems: dapurSummary.length + opSummary.length,
      totalRecords: filteredDapurDaily.length + filteredOpDetails.length,
      activeDays: activeDates.size,
      dapurUnits: accumulateUnits(dapurSummary.map(r => ({ qty: r.totalQty, unit: r.unit }))),
      opUnits: accumulateUnits(opSummary.map(r => ({ qty: r.totalQty, unit: r.unit }))),
    };
  }, [filteredDapurDaily, filteredOpDetails, dapurSummary, opSummary]);

  if (!isOpen) return null;

  const periodLabel =
    displayStart === displayEnd
      ? formatLongDate(displayStart)
      : `${formatLongDate(displayStart)} s/d ${formatLongDate(displayEnd)}`;

  const reportTitle =
    sectionScope === 'DAPUR'
      ? 'Laporan Pemakaian Bahan Dapur'
      : sectionScope === 'OPERASIONAL'
      ? 'Laporan Barang Keluar Operasional'
      : 'Laporan Barang Keluar (Bahan Dapur & Operasional)';

  const scopeLabel =
    sectionScope === 'DAPUR'
      ? 'Bahan dapur (basah & kering)'
      : sectionScope === 'OPERASIONAL'
      ? 'Barang operasional (non-food)'
      : 'Bahan dapur & Barang operasional';

  const hasData = stats.totalRecords > 0;
  const accountantName = warehouseDb.getSignerName('AKUNTAN');
  const headOfficeName = warehouseDb.getSignerName('KEPALA_SPPG');

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-900/55 flex items-center justify-center p-2 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="outgoing-report-title"
    >
      {/* Isolasi cetak A4 multi-halaman: margin @page 0 menghilangkan header/footer bawaan browser (tanggal, judul tab, URL localhost),
          sedangkan margin kertas 10mm di setiap halaman dijaga lewat tabel pembungkus cetak (.print-page-shell). */}
      <style>{`
        @media print {
          @page {
            size: A4 ${orientation};
            margin: 0;
          }
          html, body {
            overflow: visible !important;
            height: auto !important;
            background: #ffffff !important;
            margin: 0 !important;
            padding: 0 !important;
          }
          body *:not(:has(#print-outgoing-report)):not(#print-outgoing-report):not(#print-outgoing-report *) {
            display: none !important;
          }
          body *:has(#print-outgoing-report) {
            position: static !important;
            display: block !important;
            overflow: visible !important;
            height: auto !important;
            max-height: none !important;
            min-height: 0 !important;
            width: 100% !important;
            max-width: none !important;
            margin: 0 !important;
            padding: 0 !important;
            border: 0 !important;
            border-radius: 0 !important;
            background: #ffffff !important;
            box-shadow: none !important;
            animation: none !important;
            transform: none !important;
          }
          #print-outgoing-report {
            position: static !important;
            width: 100% !important;
            max-width: none !important;
            margin: 0 !important;
            padding: 0 !important;
            border: 0 !important;
            border-radius: 0 !important;
            box-shadow: none !important;
            background: #ffffff !important;
            color: #0f172a !important;
            print-color-adjust: exact !important;
            -webkit-print-color-adjust: exact !important;
          }
          #print-outgoing-report .print-page-shell {
            width: 100% !important;
            border-collapse: collapse !important;
          }
          #print-outgoing-report .print-page-shell > thead {
            display: table-header-group !important;
          }
          #print-outgoing-report .print-page-shell > tfoot {
            display: table-footer-group !important;
          }
          #print-outgoing-report table:not(.print-page-shell) thead {
            display: table-header-group;
          }
          #print-outgoing-report table:not(.print-page-shell) tfoot {
            display: table-row-group;
          }
          #print-outgoing-report table:not(.print-page-shell) tr,
          #print-outgoing-report .report-avoid-break {
            break-inside: avoid;
            page-break-inside: avoid;
          }
        }
      `}</style>

      <div className="bg-white rounded-xl border border-slate-200 shadow-xl max-w-6xl w-full max-h-[94dvh] flex flex-col overflow-hidden">
        {/* Header & Kontrol Filter (tidak ikut tercetak) */}
        <div className="no-print border-b border-slate-200 bg-white shrink-0">
          <div className="px-4 sm:px-5 py-3 flex items-center justify-between gap-3">
            <div className="min-w-0">
              <h2 id="outgoing-report-title" className="text-sm font-bold text-slate-900">
                Laporan Barang Keluar
              </h2>
              <p className="text-xs text-slate-600 mt-0.5 truncate">
                {hasData
                  ? `${stats.totalUniqueItems} jenis barang · ${stats.totalRecords} catatan keluar · ${stats.activeDays} hari aktif`
                  : 'Pilih rentang tanggal dan cakupan untuk mencetak laporan PDF'}
              </p>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() => window.print()}
                disabled={!hasData}
                className={`${BTN_PRIMARY} disabled:opacity-50 disabled:cursor-not-allowed`}
              >
                <Printer className="w-4 h-4" />
                <span>Cetak / PDF</span>
              </button>
              <button
                type="button"
                onClick={onClose}
                aria-label="Tutup laporan"
                className={`inline-flex items-center justify-center w-11 h-11 sm:w-9 sm:h-9 rounded-lg text-slate-600 hover:bg-slate-100 cursor-pointer ${FOCUS_RING}`}
              >
                <X className="w-5 h-5" />
              </button>
            </div>
          </div>

          {/* Bilah Filter: preset, date range, cakupan Dapur/Operasional, kategori, tampilan, orientasi */}
          <div className="px-4 sm:px-5 py-2.5 bg-slate-50 border-t border-slate-200 space-y-2.5 text-xs">
            <div className="flex flex-wrap items-center gap-2">
              <div className="inline-flex p-0.5 rounded-lg bg-slate-200/70">
                {([
                  ['TODAY', 'Hari ini'],
                  ['LAST_7', '7 hari'],
                  ['THIS_MONTH', 'Bulan ini'],
                  ['LAST_MONTH', 'Bulan lalu'],
                ] as const).map(([key, label]) => (
                  <button
                    key={key}
                    type="button"
                    onClick={() => applyPreset(key)}
                    className={`px-2.5 min-h-[36px] sm:min-h-[30px] rounded-md text-[11px] font-semibold transition-colors cursor-pointer ${FOCUS_RING} ${
                      activePreset === key
                        ? 'bg-white text-slate-900 shadow-xs'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>

              <div className="inline-flex items-center gap-1.5 shrink-0">
                <input
                  id="out-rep-from"
                  type="date"
                  aria-label="Dari tanggal"
                  value={dateFrom}
                  max={todayIso}
                  onChange={e => {
                    setDateFrom(e.target.value || todayIso);
                    setActivePreset('CUSTOM');
                  }}
                  className={DATE_RANGE_INPUT}
                />
                <span className="text-slate-500 text-[11px] font-medium px-0.5 shrink-0">s/d</span>
                <input
                  id="out-rep-to"
                  type="date"
                  aria-label="Sampai tanggal"
                  value={dateTo}
                  max={todayIso}
                  onChange={e => {
                    setDateTo(e.target.value || todayIso);
                    setActivePreset('CUSTOM');
                  }}
                  className={DATE_RANGE_INPUT}
                />
              </div>

              <div className="inline-flex p-0.5 rounded-lg bg-slate-200/70" role="tablist" aria-label="Cakupan barang keluar">
                {([
                  ['ALL', 'Semua'],
                  ['DAPUR', 'Bahan dapur'],
                  ['OPERASIONAL', 'Operasional'],
                ] as const).map(([id, label]) => (
                  <button
                    key={id}
                    type="button"
                    role="tab"
                    aria-selected={sectionScope === id}
                    onClick={() => setSectionScope(id)}
                    className={`px-2.5 min-h-[36px] sm:min-h-[30px] rounded-md text-[11px] font-semibold cursor-pointer ${FOCUS_RING} ${
                      sectionScope === id ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>

              {categoryOptions.length > 1 && (
                <Select
                  size="sm"
                  aria-label="Filter kategori barang"
                  value={activeCategory}
                  onChange={e => setSelectedCategory(e.target.value)}
                >
                  <option value="ALL">Semua kategori ({categoryOptions.length})</option>
                  {categoryOptions.map(cat => (
                    <option key={cat} value={cat}>
                      {cat}
                    </option>
                  ))}
                </Select>
              )}
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 pt-1.5 border-t border-slate-200/70">
              <div className="flex flex-wrap items-center gap-2">
                <div className="inline-flex p-0.5 rounded-lg bg-slate-200/70" role="tablist" aria-label="Mode tampilan laporan">
                  {([
                    ['SUMMARY', 'Rekap per barang'],
                    ['DETAIL', 'Rinci per tanggal'],
                  ] as const).map(([mode, label]) => (
                    <button
                      key={mode}
                      type="button"
                      role="tab"
                      aria-selected={viewMode === mode}
                      onClick={() => setViewMode(mode)}
                      className={`px-2.5 min-h-[36px] sm:min-h-[28px] rounded-md text-[11px] font-semibold cursor-pointer ${FOCUS_RING} ${
                        viewMode === mode ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600 hover:text-slate-900'
                      }`}
                    >
                      {label}
                    </button>
                  ))}
                </div>

                <div className="inline-flex p-0.5 rounded-lg bg-slate-200/70" role="tablist" aria-label="Orientasi kertas">
                  {([
                    ['portrait', 'A4 Tegak'],
                    ['landscape', 'A4 Mendatar'],
                  ] as const).map(([orient, label]) => (
                    <button
                      key={orient}
                      type="button"
                      role="tab"
                      aria-selected={orientation === orient}
                      onClick={() => setOrientation(orient)}
                      className={`px-2.5 min-h-[36px] sm:min-h-[28px] rounded-md text-[11px] font-semibold cursor-pointer ${FOCUS_RING} ${
                        orientation === orient ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600 hover:text-slate-900'
                      }`}
                    >
                      {label}
                    </button>
                  ))}
                </div>
              </div>

              <DocSignatureToggle doc="laporan-barang-keluar" />
            </div>
          </div>
        </div>

        {/* Pratinjau Kertas A4 */}
        <div className="flex-1 overflow-auto bg-slate-200/70 p-3 sm:p-6">
          <div
            id="print-outgoing-report"
            className={`bg-white mx-auto border border-slate-300 shadow-xs p-6 sm:p-9 text-slate-900 ${
              orientation === 'landscape' ? 'max-w-[1040px]' : 'max-w-[800px]'
            }`}
          >
            <table className="print-page-shell w-full border-collapse">
              <thead className="hidden print:table-header-group">
                <tr>
                  <td className="h-[10mm] p-0 border-0" />
                </tr>
              </thead>
              <tbody>
                <tr>
                  <td className="p-0 print:px-[10mm] border-0 align-top">
            {/* Kop Surat Resmi SPPG */}
            <div className="flex items-center justify-between gap-4 border-b-2 border-slate-900 pb-3 mb-4">
              <div className="flex items-center gap-3">
                <SppgLogo size="md" variant="color" showText={false} />
                <KopText />
              </div>
              <div className="text-right text-[10px] font-mono text-slate-600 shrink-0 leading-relaxed">
                <div>Laporan Barang Keluar</div>
                <div>Dicetak {formatLongDate(todayIso)}</div>
              </div>
            </div>

            {/* Judul Dokumen */}
            <div className="text-center mb-4">
              <h3 className="text-sm font-bold text-slate-900">{reportTitle}</h3>
              <p className="text-xs text-slate-700 mt-0.5">
                Periode {periodLabel}
                {activeCategory !== 'ALL' ? ` · Kategori: ${activeCategory}` : ''}
              </p>
            </div>

            {!hasData ? (
              <div className="border border-slate-300 py-10 px-6 text-center my-6">
                <p className="text-sm font-semibold text-slate-800">Tidak ada barang keluar pada rentang tanggal ini.</p>
                <p className="text-xs text-slate-600 mt-1">
                  Perluas rentang tanggal atau ubah cakupan ke &ldquo;Semua&rdquo; untuk menampilkan data bahan dapur dan operasional.
                </p>
              </div>
            ) : (
              <div className="space-y-5">
                {/* Ringkasan Dokumen bergaya ledger resmi */}
                <table className="w-full text-xs border-collapse border border-slate-800 report-avoid-break">
                  <tbody>
                    <tr className="border-b border-slate-300">
                      <td className="py-1.5 px-2.5 bg-slate-50 font-semibold text-slate-700 w-36 border-r border-slate-300">
                        Periode laporan
                      </td>
                      <td className="py-1.5 px-2.5 text-slate-900 border-r border-slate-300">
                        {periodLabel} ({stats.activeDays} hari aktif)
                      </td>
                      <td className="py-1.5 px-2.5 bg-slate-50 font-semibold text-slate-700 w-36 border-r border-slate-300">
                        Jumlah barang
                      </td>
                      <td className="py-1.5 px-2.5 text-right font-mono tabular-nums font-bold text-slate-900">
                        {stats.totalUniqueItems} jenis ({stats.totalRecords} catatan)
                      </td>
                    </tr>
                    <tr className="border-b border-slate-300">
                      <td className="py-1.5 px-2.5 bg-slate-50 font-semibold text-slate-700 border-r border-slate-300">
                        Cakupan data
                      </td>
                      <td className="py-1.5 px-2.5 text-slate-900 border-r border-slate-300">
                        {scopeLabel}
                        {activeCategory !== 'ALL' ? ` · ${activeCategory}` : ''}
                      </td>
                      <td className="py-1.5 px-2.5 bg-slate-50 font-semibold text-slate-700 border-r border-slate-300">
                        Format tampilan
                      </td>
                      <td className="py-1.5 px-2.5 text-right text-slate-900">
                        {viewMode === 'SUMMARY' ? 'Rekap per barang' : 'Rinci per tanggal'}
                      </td>
                    </tr>
                    {(sectionScope === 'ALL' || sectionScope === 'DAPUR') && (
                      <tr className={sectionScope === 'ALL' ? 'border-b border-slate-300' : ''}>
                        <td className="py-1.5 px-2.5 bg-slate-50 font-semibold text-slate-700 border-r border-slate-300">
                          Total bahan dapur
                        </td>
                        <td colSpan={3} className="py-1.5 px-2.5 text-slate-900">
                          <span className="font-semibold">{dapurSummary.length} jenis</span>
                          {stats.dapurUnits.length > 0 && (
                            <>
                              {' '}· <span className="font-mono font-semibold">{formatUnitSummary(stats.dapurUnits)}</span>
                            </>
                          )}
                        </td>
                      </tr>
                    )}
                    {(sectionScope === 'ALL' || sectionScope === 'OPERASIONAL') && (
                      <tr>
                        <td className="py-1.5 px-2.5 bg-slate-50 font-semibold text-slate-700 border-r border-slate-300">
                          Total operasional
                        </td>
                        <td colSpan={3} className="py-1.5 px-2.5 text-slate-900">
                          <span className="font-semibold">{opSummary.length} jenis</span>
                          {stats.opUnits.length > 0 && (
                            <>
                              {' '}· <span className="font-mono font-semibold">{formatUnitSummary(stats.opUnits)}</span>
                            </>
                          )}
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>

                {/* MODE 1: REKAP PER BARANG */}
                {viewMode === 'SUMMARY' && (
                  <div className="space-y-5">
                    {(sectionScope === 'ALL' || sectionScope === 'DAPUR') && dapurSummary.length > 0 && (
                      <section className="space-y-2">
                        <div className="flex items-baseline justify-between gap-2 border-b border-slate-800 pb-1">
                          <h4 className="text-xs font-bold text-slate-900">
                            {sectionScope === 'ALL' ? 'A. Rekap Pemakaian Bahan Dapur' : 'Rekap Pemakaian Bahan Dapur'}
                          </h4>
                          <span className="text-[11px] text-slate-600 font-mono tabular-nums">
                            {dapurSummary.length} barang
                          </span>
                        </div>
                        <table className="w-full text-[11px] border-collapse border border-slate-800">
                          <thead>
                            <tr className="bg-slate-100 border-b border-slate-800 text-slate-800">
                              <th className="py-1.5 px-2 text-center w-9 border-r border-slate-300">No</th>
                              <th className="py-1.5 px-2 text-left border-r border-slate-300">Nama Bahan</th>
                              <th className="py-1.5 px-2 text-left w-28 border-r border-slate-300">Jenis</th>
                              <th className="py-1.5 px-2 text-center w-20 border-r border-slate-300">Hari Dipakai</th>
                              <th className="py-1.5 px-2 text-right w-28 border-r border-slate-300">Total Dipakai</th>
                              <th className="py-1.5 px-2 text-right w-28">Stok Saat Ini</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-slate-200">
                            {dapurSummary.map((row, idx) => (
                              <tr key={row.itemId}>
                                <td className="py-1.5 px-2 text-center font-mono text-slate-600 border-r border-slate-200">
                                  {idx + 1}
                                </td>
                                <td className="py-1.5 px-2 border-r border-slate-200">
                                  <div className="font-semibold text-slate-900">{row.itemName}</div>
                                  <div className="text-[10px] text-slate-600">{row.category}</div>
                                </td>
                                <td className="py-1.5 px-2 text-slate-700 border-r border-slate-200">{row.subType}</td>
                                <td className="py-1.5 px-2 text-center font-mono tabular-nums text-slate-700 border-r border-slate-200">
                                  {row.dayCount} hari
                                </td>
                                <td className="py-1.5 px-2 text-right font-mono tabular-nums font-bold text-slate-900 whitespace-nowrap border-r border-slate-200">
                                  {formatNum(row.totalQty)} <span className="font-sans font-normal text-slate-700">{row.unit}</span>
                                </td>
                                <td className="py-1.5 px-2 text-right font-mono tabular-nums text-slate-700 whitespace-nowrap">
                                  {formatNum(row.currentStock)} <span className="font-sans text-slate-600">{row.unit}</span>
                                </td>
                              </tr>
                            ))}
                          </tbody>
                          <tfoot>
                            <tr className="bg-slate-50 border-t border-slate-400 font-semibold text-slate-900">
                              <td colSpan={4} className="py-1.5 px-2 text-right border-r border-slate-300">
                                Ringkasan volume &amp; jumlah bahan dapur
                              </td>
                              <td colSpan={2} className="py-1.5 px-2 text-right font-mono tabular-nums">
                                {formatUnitSummary(stats.dapurUnits)}
                              </td>
                            </tr>
                          </tfoot>
                        </table>
                      </section>
                    )}

                    {(sectionScope === 'ALL' || sectionScope === 'OPERASIONAL') && opSummary.length > 0 && (
                      <section className="space-y-2">
                        <div className="flex items-baseline justify-between gap-2 border-b border-slate-800 pb-1">
                          <h4 className="text-xs font-bold text-slate-900">
                            {sectionScope === 'ALL'
                              ? dapurSummary.length > 0
                                ? 'B. Rekap Barang Keluar Operasional'
                                : 'A. Rekap Barang Keluar Operasional'
                              : 'Rekap Barang Keluar Operasional'}
                          </h4>
                          <span className="text-[11px] text-slate-600 font-mono tabular-nums">
                            {opSummary.length} barang
                          </span>
                        </div>
                        <table className="w-full text-[11px] border-collapse border border-slate-800">
                          <thead>
                            <tr className="bg-slate-100 border-b border-slate-800 text-slate-800">
                              <th className="py-1.5 px-2 text-center w-9 border-r border-slate-300">No</th>
                              <th className="py-1.5 px-2 text-left border-r border-slate-300">Nama Barang</th>
                              <th className="py-1.5 px-2 text-left border-r border-slate-300">Dipakai Untuk / Oleh</th>
                              <th className="py-1.5 px-2 text-center w-16 border-r border-slate-300">Kali</th>
                              <th className="py-1.5 px-2 text-right w-28 border-r border-slate-300">Total Keluar</th>
                              <th className="py-1.5 px-2 text-right w-28">Stok Saat Ini</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-slate-200">
                            {opSummary.map((row, idx) => (
                              <tr key={row.itemId}>
                                <td className="py-1.5 px-2 text-center font-mono text-slate-600 border-r border-slate-200">
                                  {idx + 1}
                                </td>
                                <td className="py-1.5 px-2 border-r border-slate-200">
                                  <div className="font-semibold text-slate-900">{row.itemName}</div>
                                  <div className="text-[10px] text-slate-600">{row.category}</div>
                                </td>
                                <td className="py-1.5 px-2 text-slate-700 border-r border-slate-200">
                                  {row.purposes.length > 0 ? row.purposes.join(', ') : '-'}
                                </td>
                                <td className="py-1.5 px-2 text-center font-mono tabular-nums text-slate-700 border-r border-slate-200">
                                  {row.txCount}x
                                </td>
                                <td className="py-1.5 px-2 text-right font-mono tabular-nums font-bold text-slate-900 whitespace-nowrap border-r border-slate-200">
                                  {formatNum(row.totalQty)} <span className="font-sans font-normal text-slate-700">{row.unit}</span>
                                </td>
                                <td className="py-1.5 px-2 text-right font-mono tabular-nums text-slate-700 whitespace-nowrap">
                                  {formatNum(row.currentStock)} <span className="font-sans text-slate-600">{row.unit}</span>
                                </td>
                              </tr>
                            ))}
                          </tbody>
                          <tfoot>
                            <tr className="bg-slate-50 border-t border-slate-400 font-semibold text-slate-900">
                              <td colSpan={4} className="py-1.5 px-2 text-right border-r border-slate-300">
                                Ringkasan jumlah barang operasional
                              </td>
                              <td colSpan={2} className="py-1.5 px-2 text-right font-mono tabular-nums">
                                {formatUnitSummary(stats.opUnits)}
                              </td>
                            </tr>
                          </tfoot>
                        </table>
                      </section>
                    )}
                  </div>
                )}

                {/* MODE 2: RINCI PER TANGGAL */}
                {viewMode === 'DETAIL' && (
                  <div className="space-y-5">
                    {(sectionScope === 'ALL' || sectionScope === 'DAPUR') && dapurByDate.length > 0 && (
                      <section className="space-y-3">
                        <div className="flex items-baseline justify-between gap-2 border-b border-slate-800 pb-1">
                          <h4 className="text-xs font-bold text-slate-900">
                            {sectionScope === 'ALL' ? 'A. Rincian Harian Bahan Dapur' : 'Rincian Harian Bahan Dapur'}
                          </h4>
                          <span className="text-[11px] text-slate-600 font-mono tabular-nums">
                            {dapurByDate.length} hari · {filteredDapurDaily.length} baris
                          </span>
                        </div>
                        {dapurByDate.map(([date, entries]) => (
                          <div key={date} className="space-y-1">
                            <div className="text-[11px] font-semibold text-slate-800 bg-slate-100 border border-slate-300 px-2.5 py-1 flex items-center justify-between">
                              <span>{formatDateWithDay(date)}</span>
                              <span className="font-mono text-slate-600">{entries.length} bahan dipakai</span>
                            </div>
                            <table className="w-full text-[11px] border-collapse border border-slate-800">
                              <thead>
                                <tr className="bg-slate-50 border-b border-slate-400 text-slate-800">
                                  <th className="py-1 px-2 text-center w-9 border-r border-slate-300">No</th>
                                  <th className="py-1 px-2 text-left border-r border-slate-300">Nama Bahan</th>
                                  <th className="py-1 px-2 text-left w-28 border-r border-slate-300">Jenis</th>
                                  <th className="py-1 px-2 text-right w-28 border-r border-slate-300">Jumlah Dipakai</th>
                                  <th className="py-1 px-2 text-left w-36">Dicatat Oleh</th>
                                </tr>
                              </thead>
                              <tbody className="divide-y divide-slate-200">
                                {entries.map((entry, idx) => (
                                  <tr key={entry.key}>
                                    <td className="py-1 px-2 text-center font-mono text-slate-600 border-r border-slate-200">
                                      {idx + 1}
                                    </td>
                                    <td className="py-1 px-2 border-r border-slate-200">
                                      <div className="font-semibold text-slate-900">{entry.itemName}</div>
                                      {entry.notes.length > 0 && (
                                        <div className="text-[10px] text-slate-600">{entry.notes.join('; ')}</div>
                                      )}
                                    </td>
                                    <td className="py-1 px-2 text-slate-700 border-r border-slate-200">{entry.subType}</td>
                                    <td className="py-1 px-2 text-right font-mono tabular-nums font-semibold text-slate-900 whitespace-nowrap border-r border-slate-200">
                                      {formatNum(entry.qty)} <span className="font-sans font-normal text-slate-700">{entry.unit}</span>
                                    </td>
                                    <td className="py-1 px-2 text-slate-700">
                                      {entry.users.length > 0 ? entry.users.join(', ') : '-'}
                                    </td>
                                  </tr>
                                ))}
                              </tbody>
                            </table>
                          </div>
                        ))}
                      </section>
                    )}

                    {(sectionScope === 'ALL' || sectionScope === 'OPERASIONAL') && opByDate.length > 0 && (
                      <section className="space-y-3">
                        <div className="flex items-baseline justify-between gap-2 border-b border-slate-800 pb-1">
                          <h4 className="text-xs font-bold text-slate-900">
                            {sectionScope === 'ALL'
                              ? dapurByDate.length > 0
                                ? 'B. Rincian Harian Barang Operasional'
                                : 'A. Rincian Harian Barang Operasional'
                              : 'Rincian Harian Barang Operasional'}
                          </h4>
                          <span className="text-[11px] text-slate-600 font-mono tabular-nums">
                            {opByDate.length} hari · {filteredOpDetails.length} catatan
                          </span>
                        </div>
                        {opByDate.map(([date, entries]) => (
                          <div key={date} className="space-y-1">
                            <div className="text-[11px] font-semibold text-slate-800 bg-slate-100 border border-slate-300 px-2.5 py-1 flex items-center justify-between">
                              <span>{formatDateWithDay(date)}</span>
                              <span className="font-mono text-slate-600">{entries.length} catatan</span>
                            </div>
                            <table className="w-full text-[11px] border-collapse border border-slate-800">
                              <thead>
                                <tr className="bg-slate-50 border-b border-slate-400 text-slate-800">
                                  <th className="py-1 px-2 text-center w-9 border-r border-slate-300">No</th>
                                  <th className="py-1 px-2 text-center w-14 border-r border-slate-300">Jam</th>
                                  <th className="py-1 px-2 text-left border-r border-slate-300">Nama Barang</th>
                                  <th className="py-1 px-2 text-right w-24 border-r border-slate-300">Jumlah</th>
                                  <th className="py-1 px-2 text-left border-r border-slate-300">Dipakai Untuk</th>
                                  <th className="py-1 px-2 text-left w-32">Dicatat Oleh</th>
                                </tr>
                              </thead>
                              <tbody className="divide-y divide-slate-200">
                                {entries.map((entry, idx) => (
                                  <tr key={entry.id}>
                                    <td className="py-1 px-2 text-center font-mono text-slate-600 border-r border-slate-200">
                                      {idx + 1}
                                    </td>
                                    <td className="py-1 px-2 text-center font-mono tabular-nums text-slate-700 border-r border-slate-200">
                                      {entry.timeLabel}
                                    </td>
                                    <td className="py-1 px-2 border-r border-slate-200">
                                      <div className="font-semibold text-slate-900">{entry.itemName}</div>
                                      {entry.notes && <div className="text-[10px] text-slate-600">{entry.notes}</div>}
                                    </td>
                                    <td className="py-1 px-2 text-right font-mono tabular-nums font-semibold text-slate-900 whitespace-nowrap border-r border-slate-200">
                                      {formatNum(entry.qty)} <span className="font-sans font-normal text-slate-700">{entry.unit}</span>
                                    </td>
                                    <td className="py-1 px-2 text-slate-800 border-r border-slate-200">{entry.usedFor}</td>
                                    <td className="py-1 px-2 text-slate-700">{entry.userName}</td>
                                  </tr>
                                ))}
                              </tbody>
                            </table>
                          </div>
                        ))}
                      </section>
                    )}
                  </div>
                )}

                {/* Blok Tanda Tangan Resmi */}
                <div className="grid grid-cols-3 gap-4 pt-5 text-center text-xs report-avoid-break">
                  <div>
                    <p className="text-slate-600">Dibuat oleh,</p>
                    <p className="font-semibold text-slate-900 mt-0.5">Petugas Gudang / Logistik</p>
                    <div className="h-20 flex items-center justify-center">
                      <OfficerSignatureImg doc="laporan-barang-keluar" officer="ASLAP" forName={currentUser.name} className="h-16" />
                    </div>
                    <p className="font-bold text-slate-900 underline underline-offset-4">
                      {currentUser.name || '...........................'}
                    </p>
                  </div>

                  <div>
                    <p className="text-slate-600">Diperiksa oleh,</p>
                    <p className="font-semibold text-slate-900 mt-0.5">Akuntan SPPG</p>
                    <div className="h-20 flex items-center justify-center">
                      <OfficerSignatureImg doc="laporan-barang-keluar" officer="AKUNTAN" forName={accountantName} className="h-16" />
                    </div>
                    <p className="font-bold text-slate-900 underline underline-offset-4">
                      {accountantName || '...........................'}
                    </p>
                  </div>

                  <div>
                    <p className="text-slate-600">Malang, {formatLongDate(todayIso)}</p>
                    <p className="font-semibold text-slate-900 mt-0.5">Kepala SPPG</p>
                    <div className="h-20 flex items-center justify-center">
                      <OfficerSignatureImg doc="laporan-barang-keluar" officer="KEPALA_SPPG" forName={headOfficeName} className="h-16" />
                    </div>
                    <p className="font-bold text-slate-900 underline underline-offset-4">
                      {headOfficeName || '...........................'}
                    </p>
                  </div>
                </div>
              </div>
            )}
                  </td>
                </tr>
              </tbody>
              <tfoot className="hidden print:table-footer-group">
                <tr>
                  <td className="h-[10mm] p-0 border-0" />
                </tr>
              </tfoot>
            </table>
          </div>
        </div>
      </div>
    </div>
  );
};
