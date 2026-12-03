import React, { useEffect, useMemo, useRef, useState } from 'react';
import { ChevronDown, ChevronLeft, ChevronRight, FileSpreadsheet, Printer, X } from 'lucide-react';
import { MenuOrder, SchoolBeneficiaryAllocation, User } from '../types/warehouse';
import { signerName } from '../db/storage';
import { useToast } from '../context/ToastContext';
import { useConfirm } from '../context/ConfirmContext';
import { exportToExcel } from '../lib/excelExport';
import { angkaTerbilang } from '../utils/numberToWords';
import { localDateIso } from '../utils/localDate';
import {
  ActivePeriodRow,
  BiweeklyPeriod,
  MAX_WEEK_ACTIVE_DAYS,
  clampDays,
  computeAutoPeriodData,
  getBiweeklyPeriodForDate,
  listBiweeklyPeriodsAround,
  resolveActivePeriodRows,
  saveActivePeriod,
  shiftBiweeklyPeriod,
} from '../utils/activePeriodIncentive';
import { SppgLogo } from './SppgLogo';
import { KopText } from './common/KopText';
import { DocSignatureToggle, OfficerSignatureImg } from './common/OfficerSignatureImg';
import { BTN_PRIMARY, BTN_SECONDARY, FOCUS_RING } from './common/FormDialog';

interface ActiveDaysIncentivePanelProps {
  masterSchools: SchoolBeneficiaryAllocation[];
  orders: MenuOrder[];
  recapVersion: number;
  currentUser?: User | null;
}

const formatRp = (amount: number) => `Rp ${Math.round(amount).toLocaleString('id-ID')}`;

const formatIndoDate = (iso: string) =>
  new Date(`${iso}T00:00:00`).toLocaleDateString('id-ID', {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  });

// Input sel tabel yang tenang: tidak ramai garis saat diam, jelas saat disentuh/diubah.
const CELL_NUM_INPUT =
  'w-full px-2 min-h-[44px] sm:min-h-[30px] rounded-md border border-slate-200/80 bg-slate-50/50 hover:bg-white hover:border-slate-300 focus:bg-white text-xs text-slate-900 font-mono tabular-nums focus:outline-none focus-visible:ring-2 focus-visible:ring-emerald-600';

const QUIET_ACTION = `text-xs font-medium text-emerald-800 hover:text-emerald-900 hover:underline cursor-pointer rounded-md min-h-[44px] sm:min-h-0 inline-flex items-center ${FOCUS_RING}`;

export const ActiveDaysIncentivePanel: React.FC<ActiveDaysIncentivePanelProps> = ({
  masterSchools,
  orders,
  recapVersion,
  currentUser,
}) => {
  const toast = useToast();
  const askConfirm = useConfirm();
  const todayIso = localDateIso();
  const currentPeriod = useMemo(() => getBiweeklyPeriodForDate(todayIso), [todayIso]);

  const [periodStart, setPeriodStart] = useState<string>(currentPeriod.startDate);
  const [localSaveVersion, setLocalSaveVersion] = useState(0);
  const [draftRows, setDraftRows] = useState<ActivePeriodRow[]>([]);
  const [isDirty, setIsDirty] = useState(false);

  // Pratinjau cetak
  const [isPrintOpen, setIsPrintOpen] = useState(false);
  const [printOrientation, setPrintOrientation] = useState<'landscape' | 'portrait'>('portrait');
  const [includeSignColumn, setIncludeSignColumn] = useState(true);

  const period: BiweeklyPeriod = useMemo(
    () => getBiweeklyPeriodForDate(periodStart),
    [periodStart],
  );

  const periodOptions = useMemo(
    () => listBiweeklyPeriodsAround(currentPeriod.startDate, 8, 4),
    [currentPeriod.startDate],
  );

  const resolved = useMemo(
    () => resolveActivePeriodRows(period, masterSchools, orders),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [period, masterSchools, orders, recapVersion, localSaveVersion],
  );

  const isDirtyRef = useRef(isDirty);
  isDirtyRef.current = isDirty;
  const loadedKeyRef = useRef('');

  useEffect(() => {
    const key = `${period.key}|${localSaveVersion}`;
    if (loadedKeyRef.current === key && isDirtyRef.current) return;
    loadedKeyRef.current = key;
    setDraftRows(resolved.rows);
    setIsDirty(false);
  }, [period.key, localSaveVersion, resolved.rows]);

  // Tutup modal cetak dengan Escape
  useEffect(() => {
    if (!isPrintOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setIsPrintOpen(false);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [isPrintOpen]);

  const switchPeriod = async (nextStartIso: string) => {
    if (nextStartIso === period.startDate) return;
    if (isDirty) {
      const ok = await askConfirm({
        title: 'Perubahan belum disimpan',
        message: 'Ada angka hari aktif atau tarif yang belum disimpan pada periode ini. Pindah periode dan buang perubahan?',
        confirmText: 'Pindah periode',
        variant: 'warning',
      });
      if (!ok) return;
    }
    loadedKeyRef.current = '';
    setIsDirty(false);
    setPeriodStart(nextStartIso);
  };

  const updateRow = (
    rowId: string,
    patch: Partial<Pick<ActivePeriodRow, 'dailyRate' | 'week1Days' | 'week2Days'>>,
  ) => {
    setDraftRows(prev =>
      prev.map(row => {
        if (row.rowId !== rowId) return row;
        const dailyRate = patch.dailyRate !== undefined ? Math.max(0, Math.round(patch.dailyRate)) : row.dailyRate;
        const week1Days = patch.week1Days !== undefined ? clampDays(patch.week1Days) : row.week1Days;
        const week2Days = patch.week2Days !== undefined ? clampDays(patch.week2Days) : row.week2Days;
        const totalDays = week1Days + week2Days;
        return {
          ...row,
          dailyRate,
          week1Days,
          week2Days,
          totalDays,
          totalNominal: totalDays * dailyRate,
          totalPortionsPeriod: row.pmCount * totalDays,
        };
      }),
    );
    setIsDirty(true);
  };

  const handleSave = () => {
    saveActivePeriod(period, draftRows, currentUser || undefined);
    setIsDirty(false);
    setLocalSaveVersion(v => v + 1);
    toast.success(`Rekap hari aktif periode ${period.shortLabel} tersimpan.`, 'Tersimpan');
  };

  const handleSyncFromDailyPortions = () => {
    const fresh = computeAutoPeriodData(period, masterSchools, orders);
    if (fresh.recordedTotalDays === 0) {
      toast.warning('Belum ada catatan Porsi hari ini pada periode ini.', 'Data Harian Kosong');
      return;
    }
    const currentRates = new Map(draftRows.map(r => [r.rowId, r.dailyRate]));
    const synced = fresh.rows.map(r => {
      const rate = currentRates.get(r.rowId) ?? r.dailyRate;
      const totalDays = r.week1Days + r.week2Days;
      return {
        ...r,
        dailyRate: rate,
        totalDays,
        totalNominal: totalDays * rate,
      };
    });
    setDraftRows(synced);
    setIsDirty(true);
    toast.success(`Hari masuk diisi ulang dari ${fresh.recordedTotalDays} hari kerja yang tercatat.`, 'Tersinkron');
  };

  const handleFillFullAttendance = () => {
    setDraftRows(prev =>
      prev.map(r => {
        const w1 = MAX_WEEK_ACTIVE_DAYS;
        const w2 = MAX_WEEK_ACTIVE_DAYS;
        const totalDays = w1 + w2;
        return {
          ...r,
          week1Days: w1,
          week2Days: w2,
          totalDays,
          totalNominal: totalDays * r.dailyRate,
          totalPortionsPeriod: r.pmCount * totalDays,
        };
      }),
    );
    setIsDirty(true);
  };

  const totals = useMemo(() => {
    const totalPm = draftRows.reduce((s, r) => s + r.pmCount, 0);
    const totalW1 = draftRows.reduce((s, r) => s + r.week1Days, 0);
    const totalW2 = draftRows.reduce((s, r) => s + r.week2Days, 0);
    const totalDays = draftRows.reduce((s, r) => s + r.totalDays, 0);
    const totalNominal = draftRows.reduce((s, r) => s + r.totalNominal, 0);
    const totalPortionsPeriod = draftRows.reduce((s, r) => s + r.totalPortionsPeriod, 0);
    const fullCount = draftRows.filter(r => r.totalDays === MAX_WEEK_ACTIVE_DAYS * 2).length;
    return {
      totalPm,
      totalW1,
      totalW2,
      totalDays,
      totalNominal,
      totalPortionsPeriod,
      fullCount,
    };
  }, [draftRows]);

  const handleExportExcel = () => {
    const exportRows: Record<string, string | number>[] = draftRows.map((r, idx) => ({
      No: idx + 1,
      'Nama Sekolah / Lembaga': r.subtitle ? `${r.schoolName} (${r.subtitle})` : r.schoolName,
      'Nama PIC': r.picName || '-',
      PM: r.pmCount,
      'Tarif / Hari (Rp)': r.dailyRate,
      [`M1 (${period.week1Label})`]: r.week1Days,
      [`M2 (${period.week2Label})`]: r.week2Days,
      'Total Hari': r.totalDays,
      'Total Nominal (Rp)': r.totalNominal,
    }));

    exportRows.push({
      No: '',
      'Nama Sekolah / Lembaga': 'TOTAL KESELURUHAN',
      'Nama PIC': '',
      PM: totals.totalPm,
      'Tarif / Hari (Rp)': '',
      [`M1 (${period.week1Label})`]: totals.totalW1,
      [`M2 (${period.week2Label})`]: totals.totalW2,
      'Total Hari': totals.totalDays,
      'Total Nominal (Rp)': totals.totalNominal,
    });

    exportToExcel(
      exportRows,
      `Rekap_Hari_Aktif_Insentif_SPPG_${period.startDate}_sd_${period.endDate}.xlsx`,
      'Hari Aktif & Insentif',
    );
  };

  const isCurrentPeriod = period.startDate === currentPeriod.startDate;
  const periodOptionInList = periodOptions.some(p => p.startDate === period.startDate);

  const statusText = isDirty
    ? 'Perubahan belum disimpan'
    : resolved.saved
    ? `Tersimpan${resolved.saved.updatedBy ? ` oleh ${resolved.saved.updatedBy}` : ''}`
    : resolved.autoSummary.recordedTotalDays > 0
    ? `Dari Porsi hari ini (${resolved.autoSummary.recordedTotalDays}/10 hari)`
    : 'Belum dicatat';

  return (
    <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
      {/* Header kontrol periode & aksi */}
      <div className="p-4 sm:px-5 space-y-3 border-b border-slate-200">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2">
            <div className="inline-flex items-stretch rounded-lg border border-slate-300 bg-white overflow-hidden shrink-0">
              <button
                type="button"
                onClick={() => void switchPeriod(shiftBiweeklyPeriod(period.startDate, -1).startDate)}
                aria-label="Periode sebelumnya"
                title="Periode 2 minggu sebelumnya"
                className={`inline-flex items-center justify-center w-9 min-h-[44px] sm:min-h-[34px] text-slate-600 hover:bg-slate-50 hover:text-slate-900 cursor-pointer ${FOCUS_RING}`}
              >
                <ChevronLeft className="w-4 h-4" />
              </button>
              <div className="relative flex items-center border-x border-slate-200">
                <select
                  aria-label="Pilih periode 2 mingguan"
                  value={period.startDate}
                  onChange={e => void switchPeriod(e.target.value)}
                  className="appearance-none pl-2.5 pr-7 min-h-[44px] sm:min-h-[34px] text-xs font-semibold text-slate-900 bg-white cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-emerald-600"
                >
                  {!periodOptionInList && (
                    <option value={period.startDate}>{period.shortLabel}</option>
                  )}
                  {periodOptions.map(opt => (
                    <option key={opt.startDate} value={opt.startDate}>
                      {opt.shortLabel}
                    </option>
                  ))}
                </select>
                <ChevronDown
                  aria-hidden="true"
                  className="pointer-events-none absolute right-2 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-slate-500"
                />
              </div>
              <button
                type="button"
                onClick={() => void switchPeriod(shiftBiweeklyPeriod(period.startDate, 1).startDate)}
                aria-label="Periode berikutnya"
                title="Periode 2 minggu berikutnya"
                className={`inline-flex items-center justify-center w-9 min-h-[44px] sm:min-h-[34px] text-slate-600 hover:bg-slate-50 hover:text-slate-900 cursor-pointer ${FOCUS_RING}`}
              >
                <ChevronRight className="w-4 h-4" />
              </button>
            </div>

            {!isCurrentPeriod && (
              <button
                type="button"
                onClick={() => void switchPeriod(currentPeriod.startDate)}
                className={BTN_SECONDARY}
              >
                Periode ini
              </button>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button type="button" onClick={handleExportExcel} className={BTN_SECONDARY}>
              <FileSpreadsheet className="w-4 h-4 text-slate-500" />
              Excel
            </button>
            <button type="button" onClick={() => setIsPrintOpen(true)} className={BTN_SECONDARY}>
              <Printer className="w-4 h-4 text-slate-500" />
              Cetak / PDF
            </button>
            <button type="button" onClick={handleSave} className={BTN_PRIMARY}>
              Simpan
            </button>
          </div>
        </div>

        {/* Ringkasan nominal utama + pintasan isi cepat */}
        <div className="pt-3 border-t border-slate-100 flex flex-col sm:flex-row sm:items-end justify-between gap-2">
          <div>
            <div className="flex flex-wrap items-baseline gap-x-2.5 gap-y-0.5">
              <span className="text-xl font-bold text-slate-900 font-mono tabular-nums">
                {formatRp(totals.totalNominal)}
              </span>
              <span className="text-xs text-slate-600 font-mono tabular-nums">
                {totals.totalDays} hari aktif · {totals.fullCount}/{draftRows.length} penuh · {totals.totalPm.toLocaleString('id-ID')} PM
              </span>
            </div>
            <p className="text-[11px] text-slate-600 mt-0.5">
              {totals.totalNominal > 0 ? `${angkaTerbilang(totals.totalNominal)} · ` : ''}
              <span className={isDirty ? 'font-semibold text-amber-800' : ''}>{statusText}</span>
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-3 shrink-0">
            {resolved.autoSummary.recordedTotalDays > 0 && (
              <button type="button" onClick={handleSyncFromDailyPortions} className={QUIET_ACTION}>
                Ambil dari Porsi hari ini
              </button>
            )}
            <button type="button" onClick={handleFillFullAttendance} className={QUIET_ACTION}>
              Isi penuh 5-5
            </button>
          </div>
        </div>
      </div>

      {/* Tabel rekap 8 kolom ringkas */}
      <div className="overflow-x-auto">
        <table className="w-full min-w-[640px] text-left text-xs border-collapse">
          <thead>
            <tr className="bg-slate-50 border-b border-slate-200 text-slate-600 font-semibold">
              <th className="py-2.5 px-3 w-10 text-center">No</th>
              <th className="py-2.5 px-3">Nama Sekolah / Lembaga</th>
              <th className="py-2.5 px-3 w-20 text-right">PM</th>
              <th className="py-2.5 px-2.5 w-32 text-right">Rp / Hari</th>
              <th className="py-2.5 px-2 w-20 text-center">
                <div>M1</div>
                <div className="text-[10px] font-normal text-slate-500 whitespace-nowrap">{period.week1Label}</div>
              </th>
              <th className="py-2.5 px-2 w-20 text-center">
                <div>M2</div>
                <div className="text-[10px] font-normal text-slate-500 whitespace-nowrap">{period.week2Label}</div>
              </th>
              <th className="py-2.5 px-3 w-20 text-center">Total</th>
              <th className="py-2.5 px-4 w-36 text-right">Nominal</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {draftRows.map((row, idx) => {
              const isPartial = row.totalDays > 0 && row.totalDays < MAX_WEEK_ACTIVE_DAYS * 2;
              const meta = [row.subtitle, row.picName ? `PIC: ${row.picName}` : '', row.autoSkipSummary]
                .filter(Boolean)
                .join(' · ');

              return (
                <tr key={row.rowId} className="hover:bg-slate-50/70">
                  <td className="py-2.5 px-3 text-center font-mono text-slate-500">{idx + 1}</td>
                  <td className="py-2.5 px-3">
                    <div className="font-medium text-slate-900">{row.schoolName}</div>
                    {meta && <div className="text-[11px] text-slate-500 mt-0.5">{meta}</div>}
                  </td>
                  <td className="py-2.5 px-3 text-right font-mono tabular-nums text-slate-700">
                    {row.pmCount.toLocaleString('id-ID')}
                  </td>
                  <td className="py-2 px-2">
                    <input
                      type="number"
                      min={0}
                      step={5000}
                      inputMode="numeric"
                      aria-label={`Tarif harian ${row.schoolName}`}
                      value={row.dailyRate}
                      onChange={e => updateRow(row.rowId, { dailyRate: Number(e.target.value) })}
                      className={`${CELL_NUM_INPUT} text-right`}
                    />
                  </td>
                  <td className="py-2 px-1.5">
                    <input
                      type="number"
                      min={0}
                      max={MAX_WEEK_ACTIVE_DAYS}
                      inputMode="numeric"
                      aria-label={`Hari aktif minggu 1 ${row.schoolName}`}
                      value={row.week1Days}
                      onChange={e => updateRow(row.rowId, { week1Days: Number(e.target.value) })}
                      className={`${CELL_NUM_INPUT} text-center font-semibold`}
                    />
                  </td>
                  <td className="py-2 px-1.5">
                    <input
                      type="number"
                      min={0}
                      max={MAX_WEEK_ACTIVE_DAYS}
                      inputMode="numeric"
                      aria-label={`Hari aktif minggu 2 ${row.schoolName}`}
                      value={row.week2Days}
                      onChange={e => updateRow(row.rowId, { week2Days: Number(e.target.value) })}
                      className={`${CELL_NUM_INPUT} text-center font-semibold`}
                    />
                  </td>
                  <td className="py-2.5 px-3 text-center font-mono tabular-nums">
                    <span
                      className={
                        row.totalDays === 0
                          ? 'text-slate-500 font-normal'
                          : isPartial
                          ? 'text-amber-800 font-bold'
                          : 'text-slate-900 font-bold'
                      }
                    >
                      {row.totalDays}
                    </span>
                  </td>
                  <td className="py-2.5 px-4 text-right font-mono tabular-nums font-semibold text-slate-900 whitespace-nowrap">
                    {formatRp(row.totalNominal)}
                  </td>
                </tr>
              );
            })}
          </tbody>
          <tfoot className="bg-slate-50 border-t-2 border-slate-200 font-bold text-slate-900">
            <tr>
              <td colSpan={2} className="py-3 px-3 text-right">
                Total
              </td>
              <td className="py-3 px-3 text-right font-mono tabular-nums">
                {totals.totalPm.toLocaleString('id-ID')}
              </td>
              <td className="py-3 px-2.5 text-right text-slate-500 font-normal">-</td>
              <td className="py-3 px-2 text-center font-mono tabular-nums">{totals.totalW1}</td>
              <td className="py-3 px-2 text-center font-mono tabular-nums">{totals.totalW2}</td>
              <td className="py-3 px-3 text-center font-mono tabular-nums">{totals.totalDays}</td>
              <td className="py-3 px-4 text-right font-mono tabular-nums text-emerald-800 whitespace-nowrap">
                {formatRp(totals.totalNominal)}
              </td>
            </tr>
          </tfoot>
        </table>
      </div>

      {/* Modal Pratinjau Cetak / Simpan PDF (bebas header & footer browser) */}
      {isPrintOpen && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 flex items-center justify-center p-2 sm:p-4 overflow-y-auto">
          <style>{`
            @media print {
              @page { size: A4 ${printOrientation}; margin: 0; }
              html, body { overflow: visible !important; height: auto !important; background: #ffffff !important; }
              body *:not(:has(#print-active-days-paper)):not(#print-active-days-paper):not(#print-active-days-paper *) { display: none !important; }
              body *:has(#print-active-days-paper) {
                position: static !important;
                display: block !important;
                overflow: visible !important;
                height: auto !important;
                max-height: none !important;
                min-height: 0 !important;
                max-width: none !important;
                margin: 0 !important;
                padding: 0 !important;
                border: 0 !important;
                background: #ffffff !important;
                box-shadow: none !important;
                animation: none !important;
                transform: none !important;
              }
              #print-active-days-paper {
                width: 100% !important;
                max-width: none !important;
                margin: 0 !important;
                padding: 0 !important;
                border: 0 !important;
                border-radius: 0 !important;
                box-shadow: none !important;
                print-color-adjust: exact;
                -webkit-print-color-adjust: exact;
              }
              #print-active-days-paper .print-page-shell {
                width: 100%;
                border-collapse: collapse;
              }
              #print-active-days-paper .print-page-shell > thead { display: table-header-group; }
              #print-active-days-paper .print-page-shell > tfoot { display: table-footer-group; }
              #print-active-days-paper .print-margin-top { height: 10mm; }
              #print-active-days-paper .print-margin-bottom { height: 10mm; }
              #print-active-days-paper .print-content-cell { padding: 0 10mm; }
              #print-active-days-paper .print-data-table tr { break-inside: avoid; }
              #print-active-days-paper .print-data-table thead { display: table-header-group; }
              #print-active-days-paper .print-data-table tfoot { display: table-row-group; }
              #print-active-days-paper .no-print { display: none !important; }
            }
          `}</style>

          <div
            role="dialog"
            aria-modal="true"
            aria-label="Cetak rekap hari aktif dan nominal insentif"
            className="bg-white rounded-xl border border-slate-200 max-w-4xl w-full max-h-[92dvh] flex flex-col overflow-hidden"
          >
            {/* Header & pengaturan cetak */}
            <div className="px-4 sm:px-5 py-3 border-b border-slate-200 flex items-center justify-between gap-3 shrink-0">
              <div className="min-w-0">
                <h2 className="text-sm font-semibold text-slate-900">Cetak Rekap Hari Aktif & Insentif</h2>
                <p className="text-[11px] text-slate-600 mt-0.5 truncate">
                  {period.label} · {formatRp(totals.totalNominal)}
                </p>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <button type="button" onClick={() => window.print()} className={BTN_PRIMARY}>
                  <Printer className="w-4 h-4" />
                  Cetak / PDF
                </button>
                <button
                  type="button"
                  onClick={() => setIsPrintOpen(false)}
                  aria-label="Tutup"
                  className={`inline-flex items-center justify-center shrink-0 w-11 h-11 sm:w-9 sm:h-9 rounded-lg text-slate-600 hover:bg-slate-100 cursor-pointer ${FOCUS_RING}`}
                >
                  <X className="w-5 h-5" />
                </button>
              </div>
            </div>

            <div className="px-4 sm:px-5 py-2 border-b border-slate-200 bg-slate-50 flex flex-wrap items-center justify-between gap-3 text-xs shrink-0">
              <div className="flex flex-wrap items-center gap-3">
                <div role="radiogroup" aria-label="Orientasi kertas" className="inline-flex gap-1 p-0.5 bg-slate-200/70 rounded-lg">
                  {([
                    { id: 'portrait', label: 'A4 Tegak' },
                    { id: 'landscape', label: 'A4 Mendatar' },
                  ] as const).map(opt => (
                    <button
                      key={opt.id}
                      type="button"
                      role="radio"
                      aria-checked={printOrientation === opt.id}
                      onClick={() => setPrintOrientation(opt.id)}
                      className={`px-2.5 py-1 min-h-[36px] sm:min-h-0 rounded-md font-medium cursor-pointer ${FOCUS_RING} ${
                        printOrientation === opt.id ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600 hover:text-slate-900'
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>

                <label className="inline-flex items-center gap-2 text-slate-700 cursor-pointer select-none min-h-[36px] sm:min-h-0">
                  <input
                    type="checkbox"
                    checked={includeSignColumn}
                    onChange={e => setIncludeSignColumn(e.target.checked)}
                    className="rounded border-slate-300 text-emerald-700 focus:ring-emerald-600"
                  />
                  <span>Kolom paraf penerima</span>
                </label>
              </div>

              <DocSignatureToggle doc="rekap-hari-aktif" />
            </div>

            {/* Pratinjau kertas */}
            <div className="flex-1 overflow-y-auto p-4 sm:p-6 bg-slate-100">
              <div
                id="print-active-days-paper"
                className={`bg-white p-6 sm:p-8 rounded-xl border border-slate-200 mx-auto text-slate-900 ${
                  printOrientation === 'landscape' ? 'max-w-4xl' : 'max-w-3xl'
                }`}
              >
                <table className="print-page-shell w-full border-collapse">
                  <thead>
                    <tr>
                      <td className="print-margin-top" />
                    </tr>
                  </thead>
                  <tbody>
                    <tr>
                      <td className="print-content-cell">
                        {/* Kop surat */}
                        <div className="flex items-center justify-between border-b-2 border-slate-900 pb-3 mb-4 gap-4">
                          <div className="flex items-center gap-3">
                            <SppgLogo size="md" variant="color" showText={false} />
                            <KopText />
                          </div>
                          <div className="text-right text-[10px] font-mono text-slate-600 shrink-0">
                            <div>Periode 2 Mingguan</div>
                            <div>Dicetak: {formatIndoDate(todayIso)}</div>
                          </div>
                        </div>

                        {/* Judul dokumen */}
                        <div className="text-center mb-4">
                          <h3 className="text-sm font-bold text-slate-900">
                            Rekapitulasi Hari Aktif Sekolah & Insentif Harian PIC
                          </h3>
                          <p className="text-xs text-slate-700 mt-0.5">
                            Periode: <strong>{period.label}</strong> (M1: {period.week1Label} · M2: {period.week2Label} · 5 hari aktif/minggu)
                          </p>
                        </div>

                        {/* Tabel cetak */}
                        <table className="print-data-table w-full text-left text-[11px] border-collapse border border-slate-900">
                          <thead>
                            <tr className="bg-slate-100 text-slate-900 font-bold">
                              <th className="py-1.5 px-2 border border-slate-900 w-7 text-center">No</th>
                              <th className="py-1.5 px-2 border border-slate-900">Nama Sekolah / Lembaga</th>
                              <th className="py-1.5 px-2 border border-slate-900 text-right w-12">PM</th>
                              <th className="py-1.5 px-2 border border-slate-900 text-right w-22">Tarif/Hari</th>
                              <th className="py-1.5 px-1.5 border border-slate-900 text-center w-11">M1</th>
                              <th className="py-1.5 px-1.5 border border-slate-900 text-center w-11">M2</th>
                              <th className="py-1.5 px-1.5 border border-slate-900 text-center w-12">Total</th>
                              <th className="py-1.5 px-2 border border-slate-900 text-right w-26">Nominal</th>
                              {includeSignColumn && (
                                <th className="py-1.5 px-2 border border-slate-900 text-center w-20">Paraf</th>
                              )}
                            </tr>
                          </thead>
                          <tbody>
                            {draftRows.map((row, idx) => (
                              <tr key={row.rowId}>
                                <td className="py-1.5 px-2 border border-slate-900/70 text-center font-mono">{idx + 1}</td>
                                <td className="py-1.5 px-2 border border-slate-900/70">
                                  <div className="font-semibold text-slate-900">{row.schoolName}</div>
                                  {(row.subtitle || row.picName) && (
                                    <div className="text-[9.5px] text-slate-600">
                                      {[row.subtitle, row.picName ? `PIC: ${row.picName}` : ''].filter(Boolean).join(' · ')}
                                    </div>
                                  )}
                                </td>
                                <td className="py-1.5 px-2 border border-slate-900/70 text-right font-mono tabular-nums">
                                  {row.pmCount.toLocaleString('id-ID')}
                                </td>
                                <td className="py-1.5 px-2 border border-slate-900/70 text-right font-mono tabular-nums whitespace-nowrap">
                                  {formatRp(row.dailyRate)}
                                </td>
                                <td className="py-1.5 px-1.5 border border-slate-900/70 text-center font-mono tabular-nums">
                                  {row.week1Days}
                                </td>
                                <td className="py-1.5 px-1.5 border border-slate-900/70 text-center font-mono tabular-nums">
                                  {row.week2Days}
                                </td>
                                <td className="py-1.5 px-1.5 border border-slate-900/70 text-center font-mono tabular-nums font-bold">
                                  {row.totalDays}
                                </td>
                                <td className="py-1.5 px-2 border border-slate-900/70 text-right font-mono tabular-nums font-bold whitespace-nowrap">
                                  {formatRp(row.totalNominal)}
                                </td>
                                {includeSignColumn && (
                                  <td className="py-1.5 px-2 border border-slate-900/70 text-[9px] text-slate-500">
                                    {idx + 1}.
                                  </td>
                                )}
                              </tr>
                            ))}
                          </tbody>
                          <tfoot>
                            <tr className="bg-slate-100 font-bold">
                              <td colSpan={2} className="py-2 px-2 border border-slate-900 text-right">
                                Total
                              </td>
                              <td className="py-2 px-2 border border-slate-900 text-right font-mono tabular-nums">
                                {totals.totalPm.toLocaleString('id-ID')}
                              </td>
                              <td className="py-2 px-2 border border-slate-900 text-right">-</td>
                              <td className="py-2 px-1.5 border border-slate-900 text-center font-mono tabular-nums">
                                {totals.totalW1}
                              </td>
                              <td className="py-2 px-1.5 border border-slate-900 text-center font-mono tabular-nums">
                                {totals.totalW2}
                              </td>
                              <td className="py-2 px-1.5 border border-slate-900 text-center font-mono tabular-nums">
                                {totals.totalDays}
                              </td>
                              <td className="py-2 px-2 border border-slate-900 text-right font-mono tabular-nums whitespace-nowrap">
                                {formatRp(totals.totalNominal)}
                              </td>
                              {includeSignColumn && <td className="py-2 px-2 border border-slate-900" />}
                            </tr>
                          </tfoot>
                        </table>

                        {/* Terbilang */}
                        <p className="mt-3 text-[11px] text-slate-800">
                          Terbilang: <strong className="italic">{angkaTerbilang(totals.totalNominal)}</strong>
                        </p>

                        {/* Blok tanda tangan */}
                        <div className="mt-8 grid grid-cols-2 text-center text-xs break-inside-avoid">
                          <div>
                            <div className="text-slate-600 text-[11px]">Mengetahui,</div>
                            <div className="font-semibold text-slate-800">Kepala SPPG Malang Tumpang Jeru</div>
                            <div className="h-20 flex items-center justify-center">
                              <OfficerSignatureImg doc="rekap-hari-aktif" officer="KEPALA_SPPG" />
                            </div>
                            <div className="font-bold underline text-slate-900">( {signerName('KEPALA_SPPG')} )</div>
                          </div>

                          <div>
                            <div className="text-slate-600 text-[11px]">Disusun oleh,</div>
                            <div className="font-semibold text-slate-800">Akuntan SPPG Malang Tumpang Jeru</div>
                            <div className="h-20 flex items-center justify-center">
                              <OfficerSignatureImg doc="rekap-hari-aktif" officer="AKUNTAN" />
                            </div>
                            <div className="font-bold underline text-slate-900">( {signerName('AKUNTAN')} )</div>
                          </div>
                        </div>
                      </td>
                    </tr>
                  </tbody>
                  <tfoot>
                    <tr>
                      <td className="print-margin-bottom" />
                    </tr>
                  </tfoot>
                </table>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
