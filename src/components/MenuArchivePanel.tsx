import React, { useMemo, useRef, useState } from 'react';
import { ImagePlus, Plus, Search, Trash2, Upload } from 'lucide-react';
import { MenuOrder, MenuPosterNutrition, User } from '../types/warehouse';
import { uploadCmsMedia } from '../db/websiteConfigStorage';
import { isSupabaseConfigured } from '../lib/supabase';
import { useToast } from '../context/ToastContext';
import { useConfirm } from '../context/ConfirmContext';
import { localDateIso } from '../utils/localDate';
import {
  EMPTY_NUTRITION,
  MergedMenuArchiveItem,
  NUTRITION_FIELDS,
  buildMenuArchiveList,
  deleteStandaloneMenuArchive,
  hasAnyNutrition,
  normalizeNutrition,
  parseNutritionBlock,
  saveMenuArchiveEntry,
} from '../utils/menuArchive';
import { Select } from './common/Select';
import {
  BTN_GHOST,
  BTN_PRIMARY,
  BTN_SECONDARY,
  DialogShell,
  FIELD_INPUT,
  FIELD_LABEL,
  FOCUS_RING,
  TABLE_INPUT,
} from './common/FormDialog';

interface MenuArchivePanelProps {
  orders: MenuOrder[];
  recapVersion: number;
  currentUser?: User | null;
  onSaved?: () => void;
  onOpenPoster?: () => void;
}

type StatusFilter = 'ALL' | 'HAS_PHOTO' | 'HAS_NUTRITION' | 'INCOMPLETE';
type EditorTab = 'SCHOOL' | 'B3';

const MAX_EXTRA_PHOTOS = 4;

const formatIndoDate = (iso: string) =>
  new Date(`${iso}T00:00:00`).toLocaleDateString('id-ID', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  });

const formatMonthLabel = (ym: string) => {
  const [y, m] = ym.split('-').map(Number);
  if (!y || !m) return ym;
  return new Date(y, m - 1, 1).toLocaleDateString('id-ID', { month: 'long', year: 'numeric' });
};

const NutritionMiniTable: React.FC<{
  large: MenuPosterNutrition;
  small: MenuPosterNutrition;
}> = ({ large, small }) => {
  const hasLarge = hasAnyNutrition(large);
  const hasSmall = hasAnyNutrition(small);
  if (!hasLarge && !hasSmall) return null;

  const rows: { label: string; data: MenuPosterNutrition; primary: boolean }[] = [];
  if (hasLarge) rows.push({ label: 'Besar', data: large, primary: true });
  if (hasSmall) rows.push({ label: 'Kecil', data: small, primary: false });

  return (
    <div className="rounded-lg border border-slate-200/90 bg-slate-50/40 overflow-x-auto">
      <table className="w-full text-xs border-collapse">
        <thead>
          <tr className="bg-slate-100/70 border-b border-slate-200/80 text-[10px] text-slate-600">
            <th className="py-1.5 px-2 text-left font-semibold">Porsi</th>
            {NUTRITION_FIELDS.map(f => (
              <th key={f.key} className="py-1.5 px-1.5 text-right font-semibold whitespace-nowrap">
                <div>{f.shortLabel}</div>
                <div className="text-[9px] font-normal text-slate-500">{f.unit}</div>
              </th>
            ))}
          </tr>
        </thead>
        <tbody className="divide-y divide-slate-200/60 bg-white">
          {rows.map(r => (
            <tr key={r.label}>
              <td className={`py-1.5 px-2 text-[11px] whitespace-nowrap ${r.primary ? 'font-semibold text-slate-900' : 'font-medium text-slate-600'}`}>
                {r.label}
              </td>
              {NUTRITION_FIELDS.map(f => {
                const val = r.data[f.key];
                const isEnergy = f.key === 'energy';
                return (
                  <td
                    key={f.key}
                    className={`py-1.5 px-1.5 text-right font-mono tabular-nums text-[11px] whitespace-nowrap ${
                      !val
                        ? 'text-slate-500'
                        : isEnergy
                        ? r.primary
                          ? 'font-bold text-emerald-900'
                          : 'font-semibold text-slate-900'
                        : r.primary
                        ? 'font-medium text-slate-900'
                        : 'text-slate-700'
                    }`}
                  >
                    {val || '-'}
                  </td>
                );
              })}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
};

interface MenuArchiveCardProps {
  item: MergedMenuArchiveItem;
  onEdit: (item: MergedMenuArchiveItem) => void;
  onOpenPoster?: () => void;
}

const MenuArchiveCard: React.FC<MenuArchiveCardProps> = ({ item, onEdit, onOpenPoster }) => {
  const hasSchoolNutrition = hasAnyNutrition(item.schoolLarge) || hasAnyNutrition(item.schoolSmall);
  const hasB3Nutrition = hasAnyNutrition(item.b3Large) || hasAnyNutrition(item.b3Small);
  const canToggleB3 = item.hasB3Data && (Boolean(item.b3Photo) || hasB3Nutrition);
  const [view, setView] = useState<'SCHOOL' | 'B3'>(() =>
    !item.schoolPhoto && !hasSchoolNutrition && canToggleB3 ? 'B3' : 'SCHOOL',
  );

  const isB3View = view === 'B3' && canToggleB3;
  const coverPhoto = isB3View
    ? item.b3Photo || item.schoolPhoto || item.extraPhotos[0] || null
    : item.schoolPhoto || item.b3Photo || item.extraPhotos[0] || null;
  const coverIsCutout = isB3View
    ? Boolean(item.b3Photo ? item.b3PhotoIsCutout : item.schoolPhoto ? item.schoolPhotoIsCutout : false)
    : Boolean(item.schoolPhoto ? item.schoolPhotoIsCutout : item.b3Photo ? item.b3PhotoIsCutout : false);
  const totalPhotos = (item.schoolPhoto ? 1 : 0) + (item.b3Photo ? 1 : 0) + item.extraPhotos.length;

  const activeLarge = isB3View ? item.b3Large : item.schoolLarge;
  const activeSmall = isB3View ? item.b3Small : item.schoolSmall;
  const activeTitle = isB3View && item.b3Title ? item.b3Title : item.title;

  const missingNote = !item.hasAnyPhoto && !item.hasAnyNutrition
    ? 'Foto & gizi belum diisi'
    : !item.hasAnyPhoto
    ? 'Belum ada foto'
    : !item.hasAnyNutrition
    ? 'Gizi belum diisi'
    : null;

  return (
    <article className="bg-white border border-slate-200 rounded-xl overflow-hidden flex flex-col sm:flex-row">
      {/* Area foto */}
      <button
        type="button"
        onClick={() => onEdit(item)}
        aria-label={`Buka foto dan gizi menu ${formatIndoDate(item.date)}`}
        className={`relative sm:w-44 md:w-48 aspect-4/3 sm:aspect-auto shrink-0 bg-slate-50 border-b sm:border-b-0 sm:border-r border-slate-200 overflow-hidden text-left cursor-pointer group ${FOCUS_RING}`}
      >
        {coverPhoto ? (
          <img
            src={coverPhoto}
            alt={`Foto menu ${activeTitle}`}
            loading="lazy"
            className={`w-full h-full transition-transform duration-150 group-hover:scale-[1.02] ${
              coverIsCutout ? 'object-contain p-2.5' : 'object-cover'
            }`}
          />
        ) : (
          <div className="w-full h-full min-h-[120px] flex items-center justify-center px-4 text-center">
            <span className="text-xs text-slate-500 group-hover:text-emerald-800 transition-colors">
              Belum ada foto
            </span>
          </div>
        )}
        {totalPhotos > 1 && (
          <span className="absolute bottom-2 right-2 px-1.5 py-0.5 rounded-md bg-slate-900/75 text-white text-[10px] font-mono tabular-nums">
            {totalPhotos} foto
          </span>
        )}
      </button>

      {/* Detail menu & tabel gizi */}
      <div className="p-3.5 sm:p-4 flex-1 min-w-0 flex flex-col justify-between gap-3">
        <div className="space-y-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <time dateTime={item.date} className="text-[11px] font-medium text-slate-600">
              {formatIndoDate(item.date)}
            </time>
            {canToggleB3 ? (
              <div
                role="tablist"
                aria-label="Pilih tampilan menu sekolah atau 3B"
                className="inline-flex gap-0.5 p-0.5 bg-slate-100 rounded-md text-[11px]"
              >
                {([
                  { id: 'SCHOOL', label: 'Sekolah' },
                  { id: 'B3', label: '3B' },
                ] as const).map(opt => (
                  <button
                    key={opt.id}
                    type="button"
                    role="tab"
                    aria-selected={view === opt.id}
                    onClick={() => setView(opt.id)}
                    className={`px-2 py-0.5 rounded cursor-pointer ${FOCUS_RING} ${
                      view === opt.id
                        ? 'bg-white text-slate-900 font-semibold shadow-2xs'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            ) : missingNote ? (
              <span className="text-[11px] font-medium text-amber-800">{missingNote}</span>
            ) : null}
          </div>

          <h3 className="text-sm font-semibold text-slate-900 leading-snug line-clamp-2">
            {activeTitle}
          </h3>

          <NutritionMiniTable large={activeLarge} small={activeSmall} />

          {item.nutritionistNotes && (
            <p className="text-[11px] text-slate-600 line-clamp-1">
              Catatan: {item.nutritionistNotes}
            </p>
          )}
        </div>

        <div className="pt-2 border-t border-slate-100 flex items-center justify-between gap-3 text-xs">
          <button
            type="button"
            onClick={() => onEdit(item)}
            className={`font-semibold text-emerald-800 hover:text-emerald-900 hover:underline cursor-pointer rounded-md min-h-[36px] sm:min-h-0 inline-flex items-center ${FOCUS_RING}`}
          >
            {item.hasAnyPhoto || item.hasAnyNutrition ? 'Lihat & ubah' : 'Isi foto & gizi'}
          </button>
          {onOpenPoster && item.hasOrder && (
            <button
              type="button"
              onClick={onOpenPoster}
              className={`text-slate-600 hover:text-slate-900 hover:underline cursor-pointer rounded-md min-h-[36px] sm:min-h-0 inline-flex items-center ${FOCUS_RING}`}
            >
              Poster menu
            </button>
          )}
        </div>
      </div>
    </article>
  );
};

interface EditorDraft {
  date: string;
  title: string;
  schoolDishesText: string;
  schoolPhoto: string | null;
  schoolPhotoIsCutout: boolean;
  schoolLarge: MenuPosterNutrition;
  schoolSmall: MenuPosterNutrition;
  b3DishesText: string;
  b3Photo: string | null;
  b3PhotoIsCutout: boolean;
  b3Large: MenuPosterNutrition;
  b3Small: MenuPosterNutrition;
  extraPhotos: string[];
  nutritionistNotes: string;
  isStandaloneExisting: boolean;
}

function draftFromItem(item: MergedMenuArchiveItem): EditorDraft {
  return {
    date: item.date,
    title: item.title === 'Menu tanpa judul' ? '' : item.title,
    schoolDishesText: item.schoolDishes.join(', '),
    schoolPhoto: item.schoolPhoto,
    schoolPhotoIsCutout: item.schoolPhotoIsCutout,
    schoolLarge: normalizeNutrition(item.schoolLarge),
    schoolSmall: normalizeNutrition(item.schoolSmall),
    b3DishesText: item.b3Dishes.join(', '),
    b3Photo: item.b3Photo,
    b3PhotoIsCutout: item.b3PhotoIsCutout,
    b3Large: normalizeNutrition(item.b3Large),
    b3Small: normalizeNutrition(item.b3Small),
    extraPhotos: [...item.extraPhotos],
    nutritionistNotes: item.nutritionistNotes,
    isStandaloneExisting: !item.hasOrder && item.hasExtra,
  };
}

function emptyDraftForDate(date: string, existingItem?: MergedMenuArchiveItem): EditorDraft {
  if (existingItem) return draftFromItem(existingItem);
  return {
    date,
    title: '',
    schoolDishesText: '',
    schoolPhoto: null,
    schoolPhotoIsCutout: false,
    schoolLarge: { ...EMPTY_NUTRITION },
    schoolSmall: { ...EMPTY_NUTRITION },
    b3DishesText: '',
    b3Photo: null,
    b3PhotoIsCutout: false,
    b3Large: { ...EMPTY_NUTRITION },
    b3Small: { ...EMPTY_NUTRITION },
    extraPhotos: [],
    nutritionistNotes: '',
    isStandaloneExisting: false,
  };
}

const splitDishInput = (text: string): string[] =>
  text
    .split(/[\n,]+/)
    .map(s => s.replace(/^[-•*·]\s*/, '').trim())
    .filter(Boolean);

export const MenuArchivePanel: React.FC<MenuArchivePanelProps> = ({
  orders,
  recapVersion,
  currentUser,
  onSaved,
  onOpenPoster,
}) => {
  const toast = useToast();
  const askConfirm = useConfirm();

  const [localVersion, setLocalVersion] = useState(0);
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('ALL');
  const [monthFilter, setMonthFilter] = useState<string>('ALL');

  // Editor state
  const [draft, setDraft] = useState<EditorDraft | null>(null);
  const [editorTab, setEditorTab] = useState<EditorTab>('SCHOOL');
  const [uploading, setUploading] = useState(false);
  const [uploadError, setUploadError] = useState('');
  const [showWaPaste, setShowWaPaste] = useState(false);
  const [waPasteText, setWaPasteText] = useState('');

  const mainPhotoInputRef = useRef<HTMLInputElement>(null);
  const extraPhotoInputRef = useRef<HTMLInputElement>(null);

  const archiveItems = useMemo(
    () => buildMenuArchiveList(orders),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [orders, recapVersion, localVersion],
  );

  const archiveByDate = useMemo(() => {
    const map = new Map<string, MergedMenuArchiveItem>();
    archiveItems.forEach(item => map.set(item.date, item));
    return map;
  }, [archiveItems]);

  const availableMonths = useMemo(() => {
    const months = new Set<string>();
    archiveItems.forEach(item => {
      if (item.date.length >= 7) months.add(item.date.slice(0, 7));
    });
    return Array.from(months).sort((a, b) => b.localeCompare(a));
  }, [archiveItems]);

  const counts = useMemo(() => {
    let withPhoto = 0;
    let withNutrition = 0;
    archiveItems.forEach(item => {
      if (item.hasAnyPhoto) withPhoto += 1;
      if (item.hasAnyNutrition) withNutrition += 1;
    });
    return { total: archiveItems.length, withPhoto, withNutrition };
  }, [archiveItems]);

  const filteredItems = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return archiveItems.filter(item => {
      if (monthFilter !== 'ALL' && !item.date.startsWith(monthFilter)) return false;
      if (statusFilter === 'HAS_PHOTO' && !item.hasAnyPhoto) return false;
      if (statusFilter === 'HAS_NUTRITION' && !item.hasAnyNutrition) return false;
      if (statusFilter === 'INCOMPLETE' && item.hasAnyPhoto && item.hasAnyNutrition) return false;
      if (!q) return true;
      const haystack = [
        item.title,
        item.b3Title,
        item.schoolDishes.join(' '),
        item.b3Dishes.join(' '),
        item.nutritionistNotes,
        item.date,
      ]
        .join(' ')
        .toLowerCase();
      return haystack.includes(q);
    });
  }, [archiveItems, monthFilter, statusFilter, searchQuery]);

  const openEditorForItem = (item: MergedMenuArchiveItem) => {
    setDraft(draftFromItem(item));
    setEditorTab('SCHOOL');
    setUploadError('');
    setShowWaPaste(false);
    setWaPasteText('');
  };

  const openNewEditor = () => {
    const today = localDateIso();
    setDraft(emptyDraftForDate(today, archiveByDate.get(today)));
    setEditorTab('SCHOOL');
    setUploadError('');
    setShowWaPaste(false);
    setWaPasteText('');
  };

  const handleDateChange = (nextDate: string) => {
    if (!nextDate || !draft) return;
    const existing = archiveByDate.get(nextDate);
    if (existing) {
      setDraft(draftFromItem(existing));
    } else {
      setDraft(prev => (prev ? { ...prev, date: nextDate, isStandaloneExisting: false } : prev));
    }
    setUploadError('');
  };

  const uploadImageFile = async (file: File): Promise<string> => {
    const res = await uploadCmsMedia(file, 'menu');
    if (!res.isCloudStorage && isSupabaseConfigured()) {
      throw new Error(res.warning || 'Foto gagal diunggah ke penyimpanan.');
    }
    return res.url;
  };

  const handleMainPhotoUpload = async (files: FileList | null) => {
    if (!files || files.length === 0 || !draft) return;
    const file = files[0];
    setUploading(true);
    setUploadError('');
    try {
      const url = await uploadImageFile(file);
      const isTransparentLikely = file.type === 'image/png' || file.type === 'image/webp';
      setDraft(prev => {
        if (!prev) return prev;
        return editorTab === 'SCHOOL'
          ? { ...prev, schoolPhoto: url, schoolPhotoIsCutout: isTransparentLikely }
          : { ...prev, b3Photo: url, b3PhotoIsCutout: isTransparentLikely };
      });
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Foto gagal diunggah.';
      setUploadError(msg);
    } finally {
      setUploading(false);
      if (mainPhotoInputRef.current) mainPhotoInputRef.current.value = '';
    }
  };

  const handleExtraPhotoUpload = async (files: FileList | null) => {
    if (!files || files.length === 0 || !draft) return;
    const remaining = MAX_EXTRA_PHOTOS - draft.extraPhotos.length;
    if (remaining <= 0) return;

    const picked = Array.from(files).slice(0, remaining);
    setUploading(true);
    setUploadError('');
    const uploadedUrls: string[] = [];
    const failed: string[] = [];

    for (const file of picked) {
      try {
        uploadedUrls.push(await uploadImageFile(file));
      } catch (err: unknown) {
        failed.push(err instanceof Error ? err.message : file.name);
      }
    }

    if (uploadedUrls.length > 0) {
      setDraft(prev => (prev ? { ...prev, extraPhotos: [...prev.extraPhotos, ...uploadedUrls] } : prev));
    }
    if (failed.length > 0) {
      setUploadError(`Sebagian foto gagal diunggah: ${failed.join(', ')}`);
    }
    setUploading(false);
    if (extraPhotoInputRef.current) extraPhotoInputRef.current.value = '';
  };

  const updateNutritionField = (
    targetTab: EditorTab,
    portion: 'large' | 'small',
    field: keyof MenuPosterNutrition,
    value: string,
  ) => {
    setDraft(prev => {
      if (!prev) return prev;
      if (targetTab === 'SCHOOL') {
        return portion === 'large'
          ? { ...prev, schoolLarge: { ...prev.schoolLarge, [field]: value } }
          : { ...prev, schoolSmall: { ...prev.schoolSmall, [field]: value } };
      }
      return portion === 'large'
        ? { ...prev, b3Large: { ...prev.b3Large, [field]: value } }
        : { ...prev, b3Small: { ...prev.b3Small, [field]: value } };
    });
  };

  const applyWaPaste = (portion: 'large' | 'small') => {
    if (!waPasteText.trim()) return;
    const parsed = parseNutritionBlock(waPasteText);
    if (!hasAnyNutrition(parsed)) {
      setUploadError('Tidak ada angka gizi yang terbaca dari teks tersebut.');
      return;
    }
    setUploadError('');
    setDraft(prev => {
      if (!prev) return prev;
      if (editorTab === 'SCHOOL') {
        return portion === 'large'
          ? { ...prev, schoolLarge: parsed }
          : { ...prev, schoolSmall: parsed };
      }
      return portion === 'large'
        ? { ...prev, b3Large: parsed }
        : { ...prev, b3Small: parsed };
    });
    setWaPasteText('');
    setShowWaPaste(false);
  };

  const handleSaveDraft = (e: React.FormEvent) => {
    e.preventDefault();
    if (!draft || uploading) return;

    const matchingOrder = orders.find(o => o.date === draft.date && o.status !== 'CANCELLED');
    const schoolDishes = splitDishInput(draft.schoolDishesText);
    const b3Dishes = splitDishInput(draft.b3DishesText);

    saveMenuArchiveEntry(
      {
        date: draft.date,
        title: draft.title.trim() || matchingOrder?.menuTitle || schoolDishes.join(', '),
        schoolDishes,
        schoolPhoto: draft.schoolPhoto,
        schoolPhotoIsCutout: draft.schoolPhotoIsCutout,
        schoolLarge: draft.schoolLarge,
        schoolSmall: draft.schoolSmall,
        b3Dishes,
        b3Photo: draft.b3Photo,
        b3PhotoIsCutout: draft.b3PhotoIsCutout,
        b3Large: draft.b3Large,
        b3Small: draft.b3Small,
        extraPhotos: draft.extraPhotos,
        nutritionistNotes: draft.nutritionistNotes,
      },
      matchingOrder,
      currentUser || undefined,
    );

    setLocalVersion(v => v + 1);
    setDraft(null);
    onSaved?.();
    toast.success(
      matchingOrder
        ? 'Foto dan nilai gizi tersimpan serta ikut diperbarui di Poster Menu.'
        : 'Arsip foto dan nilai gizi tersimpan.',
      'Tersimpan',
    );
  };

  const handleDeleteStandalone = async () => {
    if (!draft || !draft.isStandaloneExisting) return;
    const ok = await askConfirm({
      title: 'Hapus arsip menu ini?',
      message: `Catatan foto dan nilai gizi untuk ${formatIndoDate(draft.date)} akan dihapus.`,
      confirmText: 'Hapus',
      variant: 'danger',
    });
    if (!ok) return;
    deleteStandaloneMenuArchive(draft.date, currentUser || undefined);
    setLocalVersion(v => v + 1);
    setDraft(null);
    toast.success('Arsip menu dihapus.', 'Terhapus');
  };

  const activePhoto = draft ? (editorTab === 'SCHOOL' ? draft.schoolPhoto : draft.b3Photo) : null;
  const activeIsCutout = draft ? (editorTab === 'SCHOOL' ? draft.schoolPhotoIsCutout : draft.b3PhotoIsCutout) : false;
  const activeLarge = draft ? (editorTab === 'SCHOOL' ? draft.schoolLarge : draft.b3Large) : EMPTY_NUTRITION;
  const activeSmall = draft ? (editorTab === 'SCHOOL' ? draft.schoolSmall : draft.b3Small) : EMPTY_NUTRITION;
  const activeDishesText = draft ? (editorTab === 'SCHOOL' ? draft.schoolDishesText : draft.b3DishesText) : '';
  const matchingOrderForDraft = draft
    ? orders.find(o => o.date === draft.date && o.status !== 'CANCELLED')
    : undefined;

  return (
    <div className="space-y-4">
      {/* Bilah pencarian, filter, dan aksi utama */}
      <div className="bg-white border border-slate-200 rounded-xl p-4 space-y-3">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2">
            <div className="relative w-full sm:w-64">
              <Search className="w-3.5 h-3.5 absolute left-2.5 top-1/2 -translate-y-1/2 text-slate-500" aria-hidden="true" />
              <input
                type="search"
                aria-label="Cari arsip menu atau hidangan"
                placeholder="Cari nama menu, lauk, catatan..."
                value={searchQuery}
                onChange={e => setSearchQuery(e.target.value)}
                className={`${FIELD_INPUT} pl-8`}
              />
            </div>

            <Select
              aria-label="Filter kelengkapan arsip"
              value={statusFilter}
              onChange={e => setStatusFilter(e.target.value as StatusFilter)}
            >
              <option value="ALL">Semua arsip</option>
              <option value="HAS_PHOTO">Sudah ada foto</option>
              <option value="HAS_NUTRITION">Sudah ada gizi</option>
              <option value="INCOMPLETE">Belum lengkap</option>
            </Select>

            {availableMonths.length > 0 && (
              <Select
                aria-label="Filter bulan"
                value={monthFilter}
                onChange={e => setMonthFilter(e.target.value)}
              >
                <option value="ALL">Semua bulan</option>
                {availableMonths.map(ym => (
                  <option key={ym} value={ym}>
                    {formatMonthLabel(ym)}
                  </option>
                ))}
              </Select>
            )}
          </div>

          <button type="button" onClick={openNewEditor} className={`${BTN_PRIMARY} shrink-0`}>
            <Plus className="w-4 h-4" />
            Simpan foto & gizi
          </button>
        </div>

        <p className="text-xs text-slate-600 font-mono tabular-nums">
          {counts.total} menu tercatat · {counts.withPhoto} berfoto · {counts.withNutrition} berisi nilai gizi
        </p>
      </div>

      {/* Daftar arsip menu: tata letak kartu horizontal 2 kolom agar foto dan gizi langsung terbaca */}
      {filteredItems.length === 0 ? (
        <div className="bg-white border border-slate-200 rounded-xl py-12 px-4 text-center space-y-2">
          <p className="text-sm font-semibold text-slate-900">
            {archiveItems.length === 0
              ? 'Belum ada arsip foto menu atau kandungan gizi.'
              : 'Tidak ada menu yang cocok dengan pencarian atau filter.'}
          </p>
          <p className="text-xs text-slate-600 max-w-md mx-auto">
            {archiveItems.length === 0
              ? 'Simpan foto ompreng, nilai gizi porsi besar/kecil, dan catatan ahli gizi di sini. Foto dari Poster Menu juga otomatis masuk ke daftar ini.'
              : 'Coba ubah kata kunci pencarian atau pilih filter Semua arsip.'}
          </p>
          <div className="pt-2 flex justify-center gap-2">
            {archiveItems.length > 0 && (searchQuery || statusFilter !== 'ALL' || monthFilter !== 'ALL') ? (
              <button
                type="button"
                onClick={() => {
                  setSearchQuery('');
                  setStatusFilter('ALL');
                  setMonthFilter('ALL');
                }}
                className={BTN_SECONDARY}
              >
                Reset filter
              </button>
            ) : (
              <button type="button" onClick={openNewEditor} className={BTN_PRIMARY}>
                <Plus className="w-4 h-4" />
                Simpan foto & gizi pertama
              </button>
            )}
          </div>
        </div>
      ) : (
        <div className="grid grid-cols-1 xl:grid-cols-2 gap-3.5">
          {filteredItems.map(item => (
            <MenuArchiveCard
              key={item.date}
              item={item}
              onEdit={openEditorForItem}
              onOpenPoster={onOpenPoster}
            />
          ))}
        </div>
      )}

      {/* Dialog Editor Foto & Kandungan Gizi */}
      {draft && (
        <DialogShell
          title="Foto Menu & Kandungan Gizi"
          description={
            matchingOrderForDraft
              ? `Terhubung dengan Order #${matchingOrderForDraft.id} (${formatIndoDate(draft.date)}). Perubahan ikut tersinkron ke Poster Menu.`
              : `Arsip mandiri untuk ${formatIndoDate(draft.date)}.`
          }
          onClose={() => !uploading && setDraft(null)}
          onSubmit={handleSaveDraft}
          size="lg"
          footer={
            <>
              {draft.isStandaloneExisting && (
                <button
                  type="button"
                  onClick={() => void handleDeleteStandalone()}
                  disabled={uploading}
                  className={`${BTN_SECONDARY} border-transparent bg-transparent text-rose-700 hover:bg-rose-50 mr-auto`}
                >
                  Hapus arsip
                </button>
              )}
              <button
                type="button"
                onClick={() => setDraft(null)}
                disabled={uploading}
                className={`${BTN_SECONDARY} ${BTN_GHOST}`}
              >
                Batal
              </button>
              <button type="submit" disabled={uploading} className={BTN_PRIMARY}>
                {uploading ? 'Mengunggah...' : 'Simpan'}
              </button>
            </>
          }
        >
          {uploadError && (
            <p role="alert" className="px-3 py-2 rounded-lg bg-rose-50 border border-rose-200 text-xs text-rose-900">
              {uploadError}
            </p>
          )}

          {/* Tanggal & Judul Menu */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label htmlFor="archive-date" className={FIELD_LABEL}>
                Tanggal menu
              </label>
              <input
                id="archive-date"
                type="date"
                required
                value={draft.date}
                onChange={e => handleDateChange(e.target.value)}
                className={`${FIELD_INPUT} font-mono`}
              />
            </div>
            <div className="sm:col-span-2">
              <label htmlFor="archive-title" className={FIELD_LABEL}>
                Nama menu
              </label>
              <input
                id="archive-title"
                type="text"
                value={draft.title}
                onChange={e => setDraft(prev => (prev ? { ...prev, title: e.target.value } : prev))}
                placeholder="Contoh: Nasi Putih, Ayam Pok Pok, Tahu Mentega, Tumis Kol Wortel"
                className={FIELD_INPUT}
              />
            </div>
          </div>

          {/* Pilih Menu Sekolah atau Menu 3B */}
          <div className="pt-2 border-t border-slate-200 space-y-3">
            <div
              role="tablist"
              aria-label="Jenis menu"
              className="inline-flex gap-1 p-1 bg-slate-100 rounded-lg text-xs"
            >
              {([
                { id: 'SCHOOL', label: 'Menu Sekolah' },
                { id: 'B3', label: 'Menu 3B (Busui, Bumil, Balita)' },
              ] as const).map(tab => (
                <button
                  key={tab.id}
                  type="button"
                  role="tab"
                  aria-selected={editorTab === tab.id}
                  onClick={() => {
                    setEditorTab(tab.id);
                    setShowWaPaste(false);
                  }}
                  className={`px-3 rounded-md min-h-[40px] sm:min-h-[30px] cursor-pointer ${FOCUS_RING} ${
                    editorTab === tab.id
                      ? 'bg-white text-slate-900 font-semibold shadow-xs'
                      : 'text-slate-600 hover:text-slate-900 font-medium'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>

            {/* Foto utama menu */}
            <div className="flex flex-col sm:flex-row gap-3 items-start">
              <div className="w-full sm:w-44 aspect-4/3 rounded-lg border border-slate-200 bg-slate-50 overflow-hidden shrink-0 flex items-center justify-center">
                {activePhoto ? (
                  <a
                    href={activePhoto}
                    target="_blank"
                    rel="noopener noreferrer"
                    title="Buka foto ukuran penuh"
                    className={`w-full h-full block ${FOCUS_RING}`}
                  >
                    <img
                      src={activePhoto}
                      alt={editorTab === 'SCHOOL' ? 'Foto menu sekolah' : 'Foto menu 3B'}
                      className={`w-full h-full ${activeIsCutout ? 'object-contain p-2' : 'object-cover'}`}
                    />
                  </a>
                ) : (
                  <span className="text-xs text-slate-500">Belum ada foto</span>
                )}
              </div>

              <div className="flex-1 min-w-0 space-y-2">
                <div className="text-xs font-medium text-slate-800">
                  {editorTab === 'SCHOOL' ? 'Foto ompreng menu sekolah' : 'Foto ompreng menu 3B'}
                </div>
                <p className="text-[11px] text-slate-600 leading-relaxed">
                  Gambar otomatis dikompres ke WebP sebelum diunggah. Mendukung foto biasa maupun PNG/WebP tanpa background.
                </p>
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    disabled={uploading}
                    onClick={() => mainPhotoInputRef.current?.click()}
                    className={BTN_SECONDARY}
                  >
                    <Upload className="w-3.5 h-3.5 text-slate-500" />
                    {activePhoto ? 'Ganti foto' : 'Unggah foto'}
                  </button>
                  {activePhoto && (
                    <button
                      type="button"
                      disabled={uploading}
                      onClick={() =>
                        setDraft(prev => {
                          if (!prev) return prev;
                          return editorTab === 'SCHOOL'
                            ? { ...prev, schoolPhoto: null, schoolPhotoIsCutout: false }
                            : { ...prev, b3Photo: null, b3PhotoIsCutout: false };
                        })
                      }
                      className={`${BTN_SECONDARY} border-transparent bg-transparent text-rose-700 hover:bg-rose-50`}
                    >
                      Hapus foto
                    </button>
                  )}
                  <input
                    ref={mainPhotoInputRef}
                    type="file"
                    accept="image/*"
                    className="hidden"
                    onChange={e => void handleMainPhotoUpload(e.target.files)}
                  />
                </div>
                {activePhoto && (
                  <label className="inline-flex items-center gap-2 text-[11px] text-slate-700 cursor-pointer select-none">
                    <input
                      type="checkbox"
                      checked={activeIsCutout}
                      onChange={e =>
                        setDraft(prev => {
                          if (!prev) return prev;
                          return editorTab === 'SCHOOL'
                            ? { ...prev, schoolPhotoIsCutout: e.target.checked }
                            : { ...prev, b3PhotoIsCutout: e.target.checked };
                        })
                      }
                      className="rounded border-slate-300 text-emerald-700 focus:ring-emerald-600"
                    />
                    <span>Foto sudah tanpa background (transparan)</span>
                  </label>
                )}
              </div>
            </div>

            {/* Daftar hidangan */}
            <div>
              <label htmlFor="archive-dishes" className={FIELD_LABEL}>
                Daftar hidangan ({editorTab === 'SCHOOL' ? 'Sekolah' : '3B'})
              </label>
              <input
                id="archive-dishes"
                type="text"
                value={activeDishesText}
                onChange={e =>
                  setDraft(prev => {
                    if (!prev) return prev;
                    return editorTab === 'SCHOOL'
                      ? { ...prev, schoolDishesText: e.target.value }
                      : { ...prev, b3DishesText: e.target.value };
                  })
                }
                placeholder="Pisahkan dengan koma, mis. Nasi putih, Ayam suwir, Tahu kukus, Buah melon"
                className={FIELD_INPUT}
              />
            </div>

            {/* Tabel kandungan gizi Porsi Besar & Kecil */}
            <div className="space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-xs font-medium text-slate-800">
                  Kandungan gizi ({editorTab === 'SCHOOL' ? 'Menu Sekolah' : 'Menu 3B'})
                </span>
                <button
                  type="button"
                  onClick={() => setShowWaPaste(v => !v)}
                  className={`text-xs font-medium text-emerald-800 hover:underline cursor-pointer rounded-md ${FOCUS_RING}`}
                >
                  {showWaPaste ? 'Tutup tempel WhatsApp' : 'Tempel dari teks WhatsApp'}
                </button>
              </div>

              {showWaPaste && (
                <div className="p-3 rounded-lg bg-slate-50 border border-slate-200 space-y-2">
                  <textarea
                    rows={4}
                    value={waPasteText}
                    onChange={e => setWaPasteText(e.target.value)}
                    placeholder={'Energi: 615 kkal\nProtein: 22,5 g\nLemak: 18 g\nKarbohidrat: 82 g\nSerat: 6,2 g'}
                    className={`${FIELD_INPUT} py-2 font-mono text-[11px] leading-relaxed`}
                  />
                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      onClick={() => applyWaPaste('large')}
                      className={BTN_SECONDARY}
                    >
                      Isi ke Porsi Besar
                    </button>
                    <button
                      type="button"
                      onClick={() => applyWaPaste('small')}
                      className={BTN_SECONDARY}
                    >
                      Isi ke Porsi Kecil
                    </button>
                  </div>
                </div>
              )}

              <div className="rounded-lg border border-slate-200 overflow-hidden">
                <table className="w-full text-left text-xs border-collapse">
                  <thead className="bg-slate-50 border-b border-slate-200 text-slate-600 font-semibold">
                    <tr>
                      <th className="py-2 px-3">Zat gizi</th>
                      <th className="py-2 px-2.5 text-right w-32 sm:w-40">Porsi Besar</th>
                      <th className="py-2 px-2.5 text-right w-32 sm:w-40">Porsi Kecil</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {NUTRITION_FIELDS.map(field => (
                      <tr key={field.key}>
                        <td className="py-1.5 px-3 text-slate-800 font-medium">
                          {field.label}{' '}
                          <span className="text-[11px] font-normal text-slate-500">({field.unit})</span>
                        </td>
                        <td className="py-1.5 px-2">
                          <input
                            type="text"
                            inputMode="decimal"
                            aria-label={`${field.label} Porsi Besar`}
                            value={activeLarge[field.key]}
                            onChange={e => updateNutritionField(editorTab, 'large', field.key, e.target.value)}
                            placeholder="0"
                            className={`${TABLE_INPUT} text-right font-mono tabular-nums`}
                          />
                        </td>
                        <td className="py-1.5 px-2">
                          <input
                            type="text"
                            inputMode="decimal"
                            aria-label={`${field.label} Porsi Kecil`}
                            value={activeSmall[field.key]}
                            onChange={e => updateNutritionField(editorTab, 'small', field.key, e.target.value)}
                            placeholder="0"
                            className={`${TABLE_INPUT} text-right font-mono tabular-nums`}
                          />
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          </div>

          {/* Foto dokumentasi tambahan & catatan ahli gizi */}
          <div className="pt-3 border-t border-slate-200 space-y-3">
            <div className="space-y-2">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-medium text-slate-800">
                  Foto dokumentasi tambahan{' '}
                  <span className="font-normal text-slate-500">
                    ({draft.extraPhotos.length}/{MAX_EXTRA_PHOTOS})
                  </span>
                </span>
                {draft.extraPhotos.length < MAX_EXTRA_PHOTOS && (
                  <button
                    type="button"
                    disabled={uploading}
                    onClick={() => extraPhotoInputRef.current?.click()}
                    className={BTN_SECONDARY}
                  >
                    <ImagePlus className="w-3.5 h-3.5 text-slate-500" />
                    Tambah foto
                  </button>
                )}
                <input
                  ref={extraPhotoInputRef}
                  type="file"
                  accept="image/*"
                  multiple
                  className="hidden"
                  onChange={e => void handleExtraPhotoUpload(e.target.files)}
                />
              </div>

              {draft.extraPhotos.length > 0 && (
                <ul className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                  {draft.extraPhotos.map((url, idx) => (
                    <li
                      key={`${url}-${idx}`}
                      className="rounded-lg border border-slate-200 overflow-hidden bg-white flex flex-col"
                    >
                      <a
                        href={url}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="block aspect-4/3 bg-slate-100"
                        aria-label={`Buka foto tambahan ${idx + 1}`}
                      >
                        <img
                          src={url}
                          alt={`Foto dokumentasi menu ${idx + 1}`}
                          loading="lazy"
                          className="w-full h-full object-cover"
                        />
                      </a>
                      <button
                        type="button"
                        disabled={uploading}
                        onClick={() =>
                          setDraft(prev =>
                            prev ? { ...prev, extraPhotos: prev.extraPhotos.filter((_, i) => i !== idx) } : prev,
                          )
                        }
                        className={`w-full min-h-[40px] sm:min-h-[28px] border-t border-slate-200 text-[11px] font-medium text-slate-700 hover:text-rose-700 hover:bg-rose-50 inline-flex items-center justify-center gap-1 cursor-pointer ${FOCUS_RING}`}
                      >
                        <Trash2 className="w-3 h-3" />
                        Hapus
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </div>

            <div>
              <label htmlFor="archive-notes" className={FIELD_LABEL}>
                Catatan ahli gizi / alergen (opsional)
              </label>
              <textarea
                id="archive-notes"
                rows={2}
                value={draft.nutritionistNotes}
                onChange={e =>
                  setDraft(prev => (prev ? { ...prev, nutritionistNotes: e.target.value } : prev))
                }
                placeholder="Contoh: Mengandung telur dan kacang; menu balita rendah garam dan dicincang halus."
                className={`${FIELD_INPUT} py-2 leading-relaxed`}
              />
            </div>
          </div>
        </DialogShell>
      )}
    </div>
  );
};
