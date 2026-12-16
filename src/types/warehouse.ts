/**
 * SPPG Warehouse Management System MVP - Types & Interfaces
 * Satuan Pelayanan Pemenuhan Gizi (SPPG)
 */

export type UserRole =
  | 'SUPERADMIN'
  | 'ADMIN'
  | 'KA_SPPG'
  | 'ASLAP'
  | 'AKUNTAN'
  | 'GUEST';

export interface User {
  id: string;
  name: string;
  email: string;
  role: UserRole;
  avatarUrl?: string;
  phone?: string;
  nip?: string;
  employeeId?: string; // tautan ke data karyawan (EMP-xxx), jika akun ini milik karyawan
}

export type ItemType =
  | 'FOOD_DAILY_FLOW'
  | 'FOOD_CARRYING_STOCK'
  | 'OPERATIONAL_CONSUMABLE'
  | 'EQUIPMENT';

import {
  MAIN_CATEGORIES,
  STANDARD_CATEGORIES,
  MainCategory,
  StandardCategory,
  normalizeToMainCategory,
  normalizeToStandardCategory,
} from '../utils/categoryStandards';

export {
  MAIN_CATEGORIES,
  STANDARD_CATEGORIES,
  type MainCategory,
  type StandardCategory,
  normalizeToMainCategory,
  normalizeToStandardCategory,
};

export type MainItemCategory = MainCategory;

export type FoodCategory = 'Sembako' | 'Protein' | 'Sayuran' | 'Buah';

export type OperationalCategory =
  | 'Cleaning'
  | 'Packaging'
  | 'Hygiene/PPE'
  | 'General Operational';

export type EquipmentCategory =
  | 'Kitchen Equipment'
  | 'Cleaning Equipment'
  | 'Warehouse Equipment'
  | 'Electronic Equipment';

export type ItemCategory = MainItemCategory | StandardCategory | FoodCategory | OperationalCategory | EquipmentCategory | string;

export function normalizeItemCategory(category?: string, itemName?: string): MainItemCategory {
  return normalizeToMainCategory(category, itemName);
}

export type BaseUnit =
  | 'Kg'
  | 'Liter'
  | 'Gram'
  | 'Pack'
  | 'Pcs'
  | 'Roll'
  | 'Dus'
  | 'Botol'
  | 'Ikat'
  | 'Jerigen'
  | 'Unit'
  | 'Set'
  | 'pack'
  | 'pcs'
  | string;

export type StockStatus = 'NORMAL' | 'LOW' | 'OUT_OF_STOCK';

export interface ItemMaster {
  id: string; // SKU e.g. ITM-SMB-001
  name: string;
  itemType: ItemType;
  category: ItemCategory;
  subcategory?: string;
  baseUnit: BaseUnit;
  minimumStock: number;
  reorderPoint: number;
  currentStock: number;
  location: string;
  expiryTrackingEnabled: boolean;
  isActive: boolean;
  notes?: string;
  lastMovementDate?: string;
  createdAt?: string;
  updatedAt?: string;
  estimatedPrice?: number;
}

export interface Supplier {
  id: string; // e.g. SUP-001
  name: string;
  contactPerson: string;
  phone: string;
  address: string;
  supplyCategory: string;
  isActive: boolean;
  notes?: string;
}

export interface WarehouseLocation {
  id: string;
  name: string;
  description?: string;
}

export interface ReceivingLine {
  id: string;
  itemId: string;
  itemName: string;
  category: ItemCategory;
  quantity: number;
  unit: BaseUnit;
  conditionNote?: string;
  batchNumber?: string;
  expiryDate?: string;
  photoUrl?: string; // Dokumentasi per barang (timbangan / kemasan)
  /** Harga satuan dari nota; hanya di form. Yang tersimpan ada di catatan pengeluaran bertanda [GR: id]. */
  unitPrice?: number;
}

export type ReceivingStatus = 'DRAFT' | 'VERIFIED_POSTED';

export interface ReceivingDocument {
  id: string; // e.g. GR-2026-0001
  date: string; // YYYY-MM-DD
  arrivalTime: string; // HH:mm
  supplierId: string;
  supplierName: string;
  deliveryNoteNo?: string; // Surat Jalan
  receiverId: string;
  receiverName: string;
  receiverRole: UserRole;
  status: ReceivingStatus;
  notes?: string;
  lines: ReceivingLine[];
  supplierSignature?: string; // Data URL or text representation
  receiverSignature?: string;
  documentationPhotos?: string[]; // Array URL foto dokumentasi (surat jalan, timbangan, kondisi barang)
  createdAt: string;
}

export type TransactionType =
  | 'RECEIVING'
  | 'ISSUE_CONSUMPTION'
  | 'ADJUSTMENT'
  | 'STOCK_OPNAME_ADJUSTMENT';

export interface InventoryTransaction {
  id: string;
  timestamp: string;
  itemId: string;
  itemName: string;
  itemType: ItemType;
  category: ItemCategory;
  location: string;
  quantity: number; // positive for addition, negative for deduction
  unit: BaseUnit;
  transactionType: TransactionType;
  referenceDocument: string; // e.g. GR-2026-0001 or SO-2026-0001
  userId: string;
  userName: string;
  userRole: UserRole;
  notes?: string;
  balanceAfter: number;
}

export type OpnameStatus = 'DRAFT' | 'PENDING_APPROVAL' | 'APPROVED' | 'REJECTED';

export interface StockOpnameItem {
  id: string;
  itemId: string;
  itemName: string;
  category: ItemCategory;
  unit: BaseUnit;
  systemStock: number;
  physicalCount: number;
  variance: number; // physicalCount - systemStock
  reason: string;
}

export interface StockOpnameSession {
  id: string; // e.g. SO-2026-0001
  date: string;
  location: string;
  createdById: string;
  createdByName: string;
  status: OpnameStatus;
  approvedById?: string;
  approvedByName?: string;
  approvedAt?: string;
  notes?: string;
  items: StockOpnameItem[];
  createdAt: string;
}

export type EquipmentCondition = 'GOOD' | 'NEEDS_INSPECTION' | 'DAMAGED';
export type EquipmentStatus = 'ACTIVE' | 'IN_REPAIR' | 'LOST' | 'RETIRED';

export interface EquipmentItem {
  id: string; // e.g. EQ-KIT-001
  name: string;
  category: EquipmentCategory;
  quantity: number;
  unit: string;
  location: string;
  condition: EquipmentCondition;
  status: EquipmentStatus;
  assignedTo?: string;
  lastInspectedDate: string;
  notes?: string;
}

export interface AuditLog {
  id: string;
  timestamp: string;
  userId: string;
  userName: string;
  userRole: UserRole;
  action: string;
  entity: 'RECEIVING' | 'INVENTORY' | 'STOCK_OPNAME' | 'EQUIPMENT' | 'ITEM_MASTER' | 'SUPPLIER' | 'AUTH' | 'OPERATIONAL' | 'USER' | string;
  entityId: string;
  details: string;
}

export type AuditLogEntry = AuditLog;

export interface DailyFlowRecord {
  itemId: string;
  itemName: string;
  itemType: ItemType;
  category: FoodCategory;
  unit: BaseUnit;
  location: string;
  openingBalance: number;
  receivedToday: number;
  consumedToday: number; // net pemakaian (sudah dikurangi koreksi)
  adjustedToday: number; // selisih opname / penyesuaian, bertanda
  closingBalance: number;
}

export type NonFoodCategory =
  | 'Peralatan Dapur'
  | 'ATK & Dokumentasi'
  | 'Bahan Pembersih & Sanitasi'
  | 'Perlengkapan Kebersihan & APD'
  | 'Pemeliharaan & Utilitas'
  | string;

export type NonFoodDepartment =
  | 'Dapur Pengolahan Utama'
  | 'Area Cuci & Sanitasi'
  | 'Administrasi & Kantor'
  | 'Gudang Kering & Basah'
  | 'Distribusi & Kemasan'
  | string;

export interface NonFoodExpense {
  id: string; // e.g. NFE-2026-001
  date: string; // YYYY-MM-DD or '20 sept 2026'
  itemId?: string;
  itemName: string;
  category: NonFoodCategory;
  quantity: number | string; // e.g. 1 or '1 pack'
  unit?: string;
  time?: string; // Jam Ambil (e.g. '19.55')
  volunteer?: string; // Relawan (e.g. 'Roni', 'Puspitasari')
  pic?: string; // PIC (e.g. 'Teguh', 'Ade', 'Akmal')
  unitPrice?: number;
  totalCost?: number;
  department?: NonFoodDepartment;
  recipient?: string;
  recipientName?: string;
  issuedBy?: string;
  recordedBy?: string;
  receiptRef?: string;
  notes?: string;
  createdAt?: string;
}

export type MenuOrderStatus = 'PLANNED' | 'PREPPING' | 'COOKING' | 'DISTRIBUTED' | 'COMPLETED' | 'CANCELLED';

export type BeneficiaryCategory =
  | 'SD / MI'
  | 'SMP / MTs'
  | 'PAUD / TK'
  | 'Ibu Hamil & Balita (B3)'
  | string;

export interface SchoolBeneficiaryAllocation {
  id: string;
  schoolName: string;
  category: BeneficiaryCategory;
  portionCount: number;
  deliveryTime?: string;
  contactPerson?: string;
  phone?: string;
  status?: 'TERKIRIM' | 'DALAM_PERJALANAN' | 'SIAP_KIRIM' | 'DIJADWALKAN';
  notes?: string;
}

export interface MenuIngredientReq {
  itemId?: string;
  name?: string;
  itemName?: string;
  category?: string;
  quantity: number | string;
  unit: string;
  unitPrice?: number;
  totalCost?: number;
}

export interface MenuPoArrivalItem {
  category: string;
  itemName: string;
  qtyOrder: string;
  qtyArrived: string;
  supplier: string;
  arrivalTime: string;
  pic: string;
  unitPrice?: number;
  totalCost?: number;
  notes?: string;
}

/** Nilai gizi satu porsi di poster, angka saja (satuan kkal dan gram ditambahkan saat tampil). */
export interface MenuPosterNutrition {
  energy: string;
  protein: string;
  fat: string;
  carb: string;
  fiber: string;
}

/** Letak satu nama hidangan; label menggantikan nama dari daftar hidangan bila diisi. */
export interface MenuPosterLabel {
  x: number;
  y: number;
  tipX: number;
  tipY: number;
  label?: string;
  labelFor?: string;
}

export interface MenuPosterMenu {
  items: string[];
  /** Alamat foto nampan di storage; null = foto contoh template. */
  photoUrl: string | null;
  /** Foto asli sebelum background dihapus; terisi berarti photoUrl adalah potongan tanpa background. */
  photoOriginalUrl: string | null;
  /** True bila foto sudah tanpa background (termasuk unggahan gambar transparan langsung tanpa diproses). */
  photoIsCutout?: boolean;
  /** Skala ukuran foto nampan di poster (1 = 100%). */
  photoScale?: number;
  /** Kemiringan tambahan foto nampan dalam derajat (0 = bawaan template). */
  photoRotation?: number;
  largePortion: MenuPosterNutrition;
  smallPortion: MenuPosterNutrition;
  /** Letak nama di poster (koordinat poster); null = letak bawaan desain. */
  labelPlacements: MenuPosterLabel[] | null;
  /** Letak nama yang sudah diubah ke panggung halaman publik, siap disalin Atur Website. */
  stageLabels?: (MenuPosterLabel & { text: string })[] | null;
}

/** Isi poster menu untuk tanggal order ini, supaya poster bisa dibuka lagi dan diambil Atur Website. */
export interface MenuOrderPoster {
  /** [0] menu sekolah, [1] menu 3B */
  menus: MenuPosterMenu[];
  printMode: 'SINGLE' | 'DOUBLE';
  templateIds?: Record<string, string>;
  updatedAt: string;
}

export interface MenuOrder {
  id: string; // e.g. ORD-2026-001
  date: string; // YYYY-MM-DD
  poDate?: string; // e.g. 'Minggu, 19 Sept 2026'
  mealSession: 'Pagi' | 'Siang' | 'Snack';
  menuTitle: string;
  menuDescription?: string;
  specialDietB3?: string; // Menu balita / bumil
  targetPortions: number;
  totalBeneficiaries?: number; // Total Penerima Manfaat (e.g. 3044)
  status: MenuOrderStatus;
  keyIngredients?: MenuIngredientReq[];
  poArrivalItems?: MenuPoArrivalItem[];
  beneficiaryAllocations?: SchoolBeneficiaryAllocation[];
  chefInCharge?: string;
  notes?: string;
  createdAt: string;
  /** Isi poster menu tanggal ini; tersimpan di kolom data menu_orders, tanpa kolom baru. */
  poster?: MenuOrderPoster;
}

export type WasteCategory =
  | 'Limbah Olahan Dapur'
  | 'Bahan Rusak / Kadaluarsa'
  | 'Sisa Makanan Distribusi'
  | 'Kemasan & Non-Organik'
  | 'karbohidrat'
  | 'sayur'
  | 'protein hewani'
  | 'protein nabati'
  | 'buah'
  | string;

export type DisposalMethod =
  | 'Kompos Organik'
  | 'Pakan Maggot / Ternak'
  | 'Bank Sampah / Daur Ulang'
  | 'TPS Terpadu'
  | string;

export interface WasteLog {
  id: string; // e.g. WST-2026-001
  day?: string; // Hari (e.g. 'Jumat', 'Senin')
  date: string; // YYYY-MM-DD
  wasteCategory: WasteCategory;
  itemName?: string;
  quantity: number;
  unit: 'Kg' | 'Liter' | 'Gram' | 'Pcs' | string;
  sourceArea: string; // e.g. 'Dapur SPPG MLG TUMPANG JERU'
  reason?: string;
  disposalMethod: DisposalMethod;
  recordedBy: string;
  notes?: string;
  createdAt?: string;
}

export interface WastePhotoRecord {
  id: string;
  url: string;
  /** Tanggal catatan limbah yang didokumentasikan (YYYY-MM-DD). */
  date: string;
  /** Waktu pengambilan atau unggah foto (ISO 8601). */
  capturedAt: string;
  /** Petugas yang mengambil atau mengunggah foto. */
  takenBy: string;
  /** Konteks dokumentasi: sisa makanan harian atau limbah dapur lain. */
  context?: 'daily' | 'other';
  /** Keterangan singkat opsional. */
  caption?: string;
}

export type TodoCategory =
  | 'Penerimaan & QC'
  | 'Persiapan Dapur'
  | 'Sanitasi & Kebersihan'
  | 'Administrasi & Stok'
  | 'Stock Opname'
  | 'Distribusi';

export type TodoPriority = 'Tinggi' | 'Sedang' | 'Rendah';

export interface DailyTodoItem {
  id: string; // e.g. TODO-001
  date: string; // YYYY-MM-DD
  title: string;
  category: TodoCategory;
  priority: TodoPriority;
  session?: 'Pagi' | 'Siang' | 'Sore' | 'Harian';
  targetTime?: string; // Jam target pelaksanaan, e.g. '06:00', '07:30', '13:00'
  isCompleted: boolean;
  completedAt?: string;
  completedBy?: string;
  assignedRole?: UserRole | 'ALL';
  assignedUserId?: string; // ID staff spesifik yang ditugaskan
  assignedUserName?: string; // Nama staff spesifik yang ditugaskan
  notes?: string;
  createdAt: string;
}

export interface DailyTodoReportNote {
  date: string; // YYYY-MM-DD
  summary: string;
  issues?: string;
  followUp?: string;
  updatedBy?: string;
  updatedAt?: string;
}

export type EmployeeDepartment =
  | 'Dapur & Masak'
  | 'Gudang & Logistik'
  | 'Distribusi & Transport'
  | 'Sanitasi & Kebersihan'
  | 'Manajemen & Administrasi'
  | 'Gizi & Mutu'
  // Bagian kerja SPPG (lihat utils/attendanceSchedule WORK_SECTIONS)
  | string;

export type EmploymentType = 'Tetap' | 'Kontrak' | 'Relawan / Mitra Harian';

export type EmployeeShift =
  | 'Pagi (05:00 - 13:00)'
  | 'Siang (10:00 - 18:00)'
  | 'Full Day (05:00 - 17:00)'
  // Jam kerja bebas: "HH:MM - HH:MM" atau "Fleksibel" (lihat utils/attendanceSchedule)
  | string;

export type AttendanceStatus = 'HADIR' | 'TERLAMBAT' | 'IZIN' | 'SAKIT' | 'ALPA';

export interface Employee {
  id: string; // e.g. EMP-001
  nik: string;
  nip: string; // e.g. SPPG-JT-001
  name: string;
  gender: 'L' | 'P';
  phone: string;
  department: EmployeeDepartment;
  position: string;
  employmentType: EmploymentType;
  shift: EmployeeShift;
  joinDate: string; // YYYY-MM-DD
  status: 'AKTIF' | 'CUTI' | 'NONAKTIF';
  address: string;
  emergencyContact: string;
  avatarUrl?: string;
  notes?: string;
}

export interface EmployeeAttendance {
  id: string; // e.g. ATT-20260923-001
  date: string; // YYYY-MM-DD
  employeeId: string;
  employeeName: string;
  department: EmployeeDepartment;
  position: string;
  shift: EmployeeShift;
  checkInTime: string; // e.g. '05:02' or ''
  checkOutTime?: string; // e.g. '13:05' or ''
  status: AttendanceStatus;
  lateMinutes?: number;
  photoUrl?: string;
  notes?: string;
  recordedBy: string;
  verified: boolean;
  createdAt: string;
}

export interface PurchaseOrderItem {
  id: string;
  itemId?: string;
  name: string;
  category?: string;
  quantity: number;
  unit: string;
  unitPrice: number;
  subtotal: number;
  notes?: string;
}

export type PaymentMethod = 'TRANSFER' | 'TUNAI' | 'TEMPO_7' | 'TEMPO_14' | 'TEMPO_30';
export type PurchaseOrderStatus = 'DRAFT' | 'DISETUJUI' | 'DIBAYAR' | 'SELESAI';

export interface PurchaseOrderNota {
  id: string; // e.g. PO-2026/09/001
  poNumber: string; // e.g. NO. NP/SPPG/144/IX/2026 (starts from 134, Roman month)
  date: string; // YYYY-MM-DD
  deliveryDate?: string;
  supplierId?: string;
  supplierName: string;
  supplierContact?: string;
  supplierAddress?: string;
  paymentMethod: PaymentMethod;
  bankInfo?: string;
  status: PurchaseOrderStatus;
  items: PurchaseOrderItem[];
  subtotal: number;
  shippingCost?: number;
  discount: number;
  tax: number;
  grandTotal: number;
  terbilang: string;
  notes?: string;
  deliveryTerms?: string;
  /** Jam pengiriman yang diubah manual di nota, mis. "(Jam 09.30)". Kosong = ikut jam penerimaan barang. */
  deliveryTime?: string;
  createdBy: string;
  createdByRole?: string;
  approvedBy?: string;
  approvedByRole?: string;
  supplierPic?: string;
  relatedExpenseIds?: string[];
  relatedReceivingId?: string;
  relatedMenuOrderId?: string;
  createdAt: string;
  updatedAt?: string;
}

export interface WeighedPoItemInput {
  poiId: string;
  itemId?: string;
  name: string;
  category: string;
  unit: string;
  targetQty: number;
  actualQty: number;
  unitPrice: number;
  subtotal: number;
  notes?: string;
  conditionNote?: string;
}

export interface ReceivePoMetadata {
  poId: string;
  supplierId?: string;
  supplierName: string;
  deliveryNoteNo?: string;
  arrivalTime?: string;
  date?: string;
  notes?: string;
  receiverSignature?: string;
  supplierSignature?: string;
  autoUpdateStock?: boolean;
  autoRecordExpense?: boolean;
  /** Biaya tambahan supplier (selep, kresek): masuk nota dan pengeluaran, tidak masuk stok. */
  extraCosts?: { id: string; label: string; amount: number; supplierName?: string }[];
  /** Foto dokumentasi nota / kedatangan barang yang diambil saat penerimaan PO. */
  documentationPhotos?: string[];
}

export interface PoReceivingDraft {
  poId: string;
  receiveDate: string;
  arrivalTime: string;
  deliveryNoteNo: string;
  courierName: string;
  generalNotes: string;
  supplierByPoiId: Record<string, string>;
  packByPoiId: Record<string, { price: string; size: string }>;
  extraCosts: { id: string; label: string; amount: number; supplierName?: string }[];
  documentationPhotos?: string[];
  autoUpdateStock: boolean;
  autoRecordExpense: boolean;
  items: WeighedPoItemInput[];
  savedAt: string;
  savedBy?: string;
}


