import {
  MenuOrder,
  MenuOrderPoster,
  MenuPosterMenu,
  MenuPosterNutrition,
  User,
} from '../types/warehouse';
import { warehouseDb } from '../db/storage';

// Arsip foto menu, kandungan gizi (Porsi Besar & Kecil untuk Sekolah dan 3B), foto tambahan,
// serta catatan ahli gizi per tanggal.
// - Bila tanggal memiliki MenuOrder, foto utama & angka gizi langsung ditulis ke MenuOrder.poster
//   (sambil mempertahankan koordinat label, skala, rotasi, dan template poster) agar otomatis
//   tersinkron dengan Poster Menu dan Atur Website.
// - Foto tambahan, catatan ahli gizi, dan arsip untuk tanggal tanpa MenuOrder disimpan di
//   app_settings (kunci menu_archive_entries_v1) agar ikut tersinkron ke semua perangkat.

const ARCHIVE_SETTING_KEY = 'menu_archive_entries_v1';

export const EMPTY_NUTRITION: MenuPosterNutrition = {
  energy: '',
  protein: '',
  fat: '',
  carb: '',
  fiber: '',
};

export const NUTRITION_FIELDS: {
  key: keyof MenuPosterNutrition;
  label: string;
  shortLabel: string;
  unit: string;
}[] = [
  { key: 'energy', label: 'Energi', shortLabel: 'Energi', unit: 'kkal' },
  { key: 'protein', label: 'Protein', shortLabel: 'Protein', unit: 'g' },
  { key: 'fat', label: 'Lemak', shortLabel: 'Lemak', unit: 'g' },
  { key: 'carb', label: 'Karbohidrat', shortLabel: 'Karbo', unit: 'g' },
  { key: 'fiber', label: 'Serat', shortLabel: 'Serat', unit: 'g' },
];

export function normalizeNutrition(n?: Partial<MenuPosterNutrition>): MenuPosterNutrition {
  return {
    energy: (n?.energy ?? '').trim(),
    protein: (n?.protein ?? '').trim(),
    fat: (n?.fat ?? '').trim(),
    carb: (n?.carb ?? '').trim(),
    fiber: (n?.fiber ?? '').trim(),
  };
}

export function hasAnyNutrition(n?: Partial<MenuPosterNutrition>): boolean {
  if (!n) return false;
  return Boolean(
    n.energy?.trim() ||
    n.protein?.trim() ||
    n.fat?.trim() ||
    n.carb?.trim() ||
    n.fiber?.trim(),
  );
}

/** Membaca teks nilai gizi dari pesan WhatsApp ahli gizi (berlabel atau 5 angka berurutan). */
export function parseNutritionBlock(text: string): MenuPosterNutrition {
  const result: MenuPosterNutrition = { ...EMPTY_NUTRITION };
  const lines = text
    .split(/\r?\n/)
    .map(l => l.trim())
    .filter(Boolean);

  let matchedLabel = false;
  for (const line of lines) {
    const lower = line.toLowerCase();
    if (lower.includes('porsi')) continue;
    const m = line.match(/(\d+(?:[.,]\d+)?)/);
    const val = m ? m[1] : '';
    if (!val) continue;

    if (lower.includes('energi') || lower.includes('kalori') || lower.includes('kkal')) {
      result.energy = val;
      matchedLabel = true;
    } else if (lower.includes('protein')) {
      result.protein = val;
      matchedLabel = true;
    } else if (lower.includes('lemak') || lower.includes('fat')) {
      result.fat = val;
      matchedLabel = true;
    } else if (lower.includes('karbo') || lower.includes('carb')) {
      result.carb = val;
      matchedLabel = true;
    } else if (lower.includes('serat') || lower.includes('fiber')) {
      result.fiber = val;
      matchedLabel = true;
    }
  }

  if (!matchedLabel) {
    const nums = lines
      .map(l => l.match(/(\d+(?:[.,]\d+)?)/)?.[1] || '')
      .filter(Boolean);
    if (nums[0]) result.energy = nums[0];
    if (nums[1]) result.protein = nums[1];
    if (nums[2]) result.fat = nums[2];
    if (nums[3]) result.carb = nums[3];
    if (nums[4]) result.fiber = nums[4];
  }

  return result;
}

export interface MenuArchiveExtra {
  date: string; // YYYY-MM-DD
  title?: string;
  schoolDishes?: string[];
  schoolPhoto?: string | null;
  schoolPhotoIsCutout?: boolean;
  schoolLarge?: MenuPosterNutrition;
  schoolSmall?: MenuPosterNutrition;
  b3Dishes?: string[];
  b3Photo?: string | null;
  b3PhotoIsCutout?: boolean;
  b3Large?: MenuPosterNutrition;
  b3Small?: MenuPosterNutrition;
  extraPhotos?: string[];
  nutritionistNotes?: string;
  updatedBy?: string;
  updatedAt: string;
}

type ArchiveMap = Record<string, MenuArchiveExtra>;

export interface MergedMenuArchiveItem {
  date: string;
  orderId?: string;
  hasOrder: boolean;
  hasExtra: boolean;
  title: string;
  schoolDishes: string[];
  schoolPhoto: string | null;
  schoolPhotoIsCutout: boolean;
  schoolLarge: MenuPosterNutrition;
  schoolSmall: MenuPosterNutrition;
  b3Title: string;
  b3Dishes: string[];
  b3Photo: string | null;
  b3PhotoIsCutout: boolean;
  b3Large: MenuPosterNutrition;
  b3Small: MenuPosterNutrition;
  extraPhotos: string[];
  nutritionistNotes: string;
  hasAnyPhoto: boolean;
  hasAnyNutrition: boolean;
  hasB3Data: boolean;
  updatedBy?: string;
  updatedAt?: string;
}

export function getMenuArchiveExtras(): ArchiveMap {
  return warehouseDb.getAppSetting<ArchiveMap>(ARCHIVE_SETTING_KEY, {});
}

function splitDishesText(text?: string): string[] {
  if (!text) return [];
  const cleaned = text.replace(/^menu\s*b3\s*(\([^)]*\))?\s*:\s*/i, '').trim();
  return cleaned
    .split(/[\n,]+/)
    .map(s => s.replace(/^[-•*·]\s*/, '').trim())
    .filter(Boolean);
}

/** Menggabungkan seluruh arsip foto & gizi dari MenuOrder (poster) dan catatan arsip tambahan. */
export function buildMenuArchiveList(orders: MenuOrder[]): MergedMenuArchiveItem[] {
  const extras = getMenuArchiveExtras();
  const orderByDate = new Map<string, MenuOrder>();
  orders.forEach(o => {
    if (o.status === 'CANCELLED' || !o.date) return;
    const prev = orderByDate.get(o.date);
    // Prioritaskan order yang sudah punya poster tersimpan
    if (!prev || (!prev.poster && o.poster)) {
      orderByDate.set(o.date, o);
    }
  });

  const allDates = Array.from(new Set([...orderByDate.keys(), ...Object.keys(extras)])).sort((a, b) =>
    b.localeCompare(a),
  );

  return allDates.map(date => {
    const order = orderByDate.get(date);
    const extra = extras[date];
    const pSchool = order?.poster?.menus?.[0];
    const pB3 = order?.poster?.menus?.[1];

    const schoolPhoto = pSchool?.photoUrl ?? extra?.schoolPhoto ?? null;
    const schoolPhotoIsCutout = Boolean(
      pSchool?.photoUrl
        ? pSchool.photoIsCutout || Boolean(pSchool.photoOriginalUrl)
        : extra?.schoolPhotoIsCutout,
    );
    const schoolLarge = normalizeNutrition(
      hasAnyNutrition(pSchool?.largePortion) ? pSchool?.largePortion : extra?.schoolLarge,
    );
    const schoolSmall = normalizeNutrition(
      hasAnyNutrition(pSchool?.smallPortion) ? pSchool?.smallPortion : extra?.schoolSmall,
    );
    const schoolDishes =
      pSchool?.items?.filter(Boolean).length
        ? pSchool.items.filter(Boolean)
        : extra?.schoolDishes?.filter(Boolean).length
        ? extra.schoolDishes.filter(Boolean)
        : splitDishesText(order?.menuTitle);

    const b3Photo = pB3?.photoUrl ?? extra?.b3Photo ?? null;
    const b3PhotoIsCutout = Boolean(
      pB3?.photoUrl
        ? pB3.photoIsCutout || Boolean(pB3.photoOriginalUrl)
        : extra?.b3PhotoIsCutout,
    );
    const b3Large = normalizeNutrition(
      hasAnyNutrition(pB3?.largePortion) ? pB3?.largePortion : extra?.b3Large,
    );
    const b3Small = normalizeNutrition(
      hasAnyNutrition(pB3?.smallPortion) ? pB3?.smallPortion : extra?.b3Small,
    );
    const b3Dishes =
      pB3?.items?.filter(Boolean).length
        ? pB3.items.filter(Boolean)
        : extra?.b3Dishes?.filter(Boolean).length
        ? extra.b3Dishes.filter(Boolean)
        : splitDishesText(order?.specialDietB3);

    const extraPhotos = (extra?.extraPhotos || []).filter(Boolean);
    const title = order?.menuTitle || extra?.title || schoolDishes.join(', ') || 'Menu tanpa judul';
    const b3Title = order?.specialDietB3 || b3Dishes.join(', ');
    const nutritionistNotes = extra?.nutritionistNotes || '';

    const hasAnyPhoto = Boolean(schoolPhoto || b3Photo || extraPhotos.length > 0);
    const hasNutr =
      hasAnyNutrition(schoolLarge) ||
      hasAnyNutrition(schoolSmall) ||
      hasAnyNutrition(b3Large) ||
      hasAnyNutrition(b3Small);
    const hasB3Data = Boolean(
      b3Photo || b3Dishes.length > 0 || hasAnyNutrition(b3Large) || hasAnyNutrition(b3Small),
    );

    const updatedAt = extra?.updatedAt || order?.poster?.updatedAt || order?.createdAt;

    return {
      date,
      orderId: order?.id,
      hasOrder: Boolean(order),
      hasExtra: Boolean(extra),
      title,
      schoolDishes,
      schoolPhoto,
      schoolPhotoIsCutout,
      schoolLarge,
      schoolSmall,
      b3Title,
      b3Dishes,
      b3Photo,
      b3PhotoIsCutout,
      b3Large,
      b3Small,
      extraPhotos,
      nutritionistNotes,
      hasAnyPhoto,
      hasAnyNutrition: hasNutr,
      hasB3Data,
      updatedBy: extra?.updatedBy,
      updatedAt,
    };
  });
}

export interface SaveMenuArchiveInput {
  date: string;
  title: string;
  schoolDishes: string[];
  schoolPhoto: string | null;
  schoolPhotoIsCutout: boolean;
  schoolLarge: MenuPosterNutrition;
  schoolSmall: MenuPosterNutrition;
  b3Dishes: string[];
  b3Photo: string | null;
  b3PhotoIsCutout: boolean;
  b3Large: MenuPosterNutrition;
  b3Small: MenuPosterNutrition;
  extraPhotos: string[];
  nutritionistNotes: string;
}

function buildPosterMenu(
  existing: MenuPosterMenu | undefined,
  dishes: string[],
  photoUrl: string | null,
  photoIsCutout: boolean,
  large: MenuPosterNutrition,
  small: MenuPosterNutrition,
): MenuPosterMenu {
  const photoChanged = (existing?.photoUrl ?? null) !== (photoUrl ?? null);
  return {
    items: dishes,
    photoUrl,
    photoOriginalUrl: photoChanged ? null : (existing?.photoOriginalUrl ?? null),
    photoIsCutout: photoUrl ? photoIsCutout : undefined,
    photoScale: photoChanged ? undefined : existing?.photoScale,
    photoRotation: photoChanged ? undefined : existing?.photoRotation,
    largePortion: normalizeNutrition(large),
    smallPortion: normalizeNutrition(small),
    labelPlacements: photoChanged ? null : (existing?.labelPlacements ?? null),
    stageLabels: photoChanged ? null : existing?.stageLabels,
  };
}

/**
 * Menyimpan arsip foto & gizi untuk suatu tanggal.
 * Jika tanggal punya MenuOrder, isi foto utama & gizi ikut tersimpan ke MenuOrder.poster
 * agar langsung tersedia di Poster Menu dan Atur Website.
 */
export function saveMenuArchiveEntry(
  input: SaveMenuArchiveInput,
  matchingOrder: MenuOrder | undefined,
  user?: User,
): void {
  const now = new Date().toISOString();
  const cleanSchoolDishes = input.schoolDishes.map(s => s.trim()).filter(Boolean);
  const cleanB3Dishes = input.b3Dishes.map(s => s.trim()).filter(Boolean);
  const cleanExtraPhotos = input.extraPhotos.filter(Boolean);
  const cleanNotes = input.nutritionistNotes.trim();

  if (matchingOrder) {
    const existingPoster = matchingOrder.poster;
    const schoolMenu = buildPosterMenu(
      existingPoster?.menus?.[0],
      cleanSchoolDishes,
      input.schoolPhoto,
      input.schoolPhotoIsCutout,
      input.schoolLarge,
      input.schoolSmall,
    );
    const b3Menu = buildPosterMenu(
      existingPoster?.menus?.[1],
      cleanB3Dishes,
      input.b3Photo,
      input.b3PhotoIsCutout,
      input.b3Large,
      input.b3Small,
    );
    const hasB3Content = Boolean(
      b3Menu.photoUrl ||
      b3Menu.items.length > 0 ||
      hasAnyNutrition(b3Menu.largePortion) ||
      hasAnyNutrition(b3Menu.smallPortion),
    );
    const nextPoster: MenuOrderPoster = {
      menus: [schoolMenu, b3Menu],
      printMode: existingPoster?.printMode ?? (hasB3Content ? 'DOUBLE' : 'SINGLE'),
      templateIds: existingPoster?.templateIds,
      updatedAt: now,
    };
    warehouseDb.saveMenuOrderPoster(matchingOrder.id, nextPoster);
  }

  const allExtras = getMenuArchiveExtras();
  const nextEntry: MenuArchiveExtra = {
    date: input.date,
    title: input.title.trim() || undefined,
    schoolDishes: cleanSchoolDishes,
    schoolPhoto: input.schoolPhoto,
    schoolPhotoIsCutout: input.schoolPhoto ? input.schoolPhotoIsCutout : undefined,
    schoolLarge: normalizeNutrition(input.schoolLarge),
    schoolSmall: normalizeNutrition(input.schoolSmall),
    b3Dishes: cleanB3Dishes,
    b3Photo: input.b3Photo,
    b3PhotoIsCutout: input.b3Photo ? input.b3PhotoIsCutout : undefined,
    b3Large: normalizeNutrition(input.b3Large),
    b3Small: normalizeNutrition(input.b3Small),
    extraPhotos: cleanExtraPhotos,
    nutritionistNotes: cleanNotes || undefined,
    updatedBy: user?.name,
    updatedAt: now,
  };

  warehouseDb.saveAppSetting(ARCHIVE_SETTING_KEY, { ...allExtras, [input.date]: nextEntry }, user);
}

/** Menghapus entri arsip tambahan untuk tanggal yang tidak memiliki MenuOrder. */
export function deleteStandaloneMenuArchive(date: string, user?: User): void {
  const allExtras = getMenuArchiveExtras();
  if (!allExtras[date]) return;
  const { [date]: _removed, ...rest } = allExtras;
  warehouseDb.saveAppSetting(ARCHIVE_SETTING_KEY, rest, user);
}
