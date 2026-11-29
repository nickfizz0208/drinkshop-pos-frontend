/** 總部原料、半成品主檔（後端 /api/hq-materials）。 */
export interface AdminInventory {
  inventoryId: number;
  name: string;
  category: string | null;
  baseUnit: string;
  /** 基本單位的容量備註，例如「一包 1 公斤」（只給人看，不參與換算） */
  unitNote: string | null;
  /** 每單位大小（061）：一個基本單位（半成品是一份）有多大，配 unitSizeUnit；冰量表換算用 */
  unitSize: number | null;
  unitSizeUnit: SizeUnit | null;
  packUnit: string | null;
  perPack: number | null;
  displayByPack: boolean;
  /** 每個基本單位的成本 */
  unitCost: number | null;
  /** 總部上架：false＝每間店都不能用（停售連動） */
  onSale: boolean;
  /** 顯示在停售管理頁 */
  showInSale: boolean;
  usedInPreps: number;
  usedInRecipes: number;
  usedInToppings: number;
}

export interface InventoryForm {
  name: string;
  category: string | null;
  baseUnit: string;
  unitNote: string | null;
  /** 每單位大小（061）：一個基本單位（半成品是一份）有多大，配 unitSizeUnit；冰量表換算用 */
  unitSize: number | null;
  unitSizeUnit: SizeUnit | null;
  packUnit: string | null;
  perPack: number | null;
  displayByPack: boolean;
  unitCost: number | null;
  onSale: boolean;
  showInSale: boolean;
}

/**
 * 總部的狀態只有兩種（停售是各店在停售管理頁自己決定的）：
 * 使用中＝onSale 且 showInSale；封存＝其他（onSale、showInSale 都存 FALSE；後端也會強制）。
 * 封存：每間店都不能用，用到它的東西連動停售，也不出現在停售管理頁。
 */
export type MaterialState = 'active' | 'archived';

export const MATERIAL_STATE_LABELS: Record<MaterialState, string> = { active: '使用中', archived: '封存' };

export function materialState(item: { onSale: boolean; showInSale: boolean }): MaterialState {
  return item.onSale && item.showInSale ? 'active' : 'archived';
}

/** 把狀態寫回 onSale、showInSale（兩個一起開、一起關）。 */
export function stateFlags(state: MaterialState): { onSale: boolean; showInSale: boolean } {
  const active = state === 'active';
  return { onSale: active, showInSale: active };
}

/** 每單位大小的單位：公克或毫升。 */
export type SizeUnit = 'g' | 'ml';

export const SIZE_UNIT_LABELS: Record<SizeUnit, string> = { g: '公克', ml: '毫升' };

/** 顯示每單位大小：滿 1000 換成公斤／公升，例如 1000 g →「1公斤」、500 ml →「500毫升」；沒填回傳空字串。 */
export function formatSize(size: number | null | undefined, unit: SizeUnit | string | null | undefined): string {
  if (size === null || size === undefined || !unit || !(Number(size) > 0)) return '';
  const n = Number(size);
  const fmt = (v: number) => String(Number(v.toFixed(3)));
  if (unit === 'g') return n >= 1000 ? `${fmt(n / 1000)}公斤` : `${fmt(n)}克`;
  if (unit === 'ml') return n >= 1000 ? `${fmt(n / 1000)}公升` : `${fmt(n)}毫升`;
  return '';
}

/** 半成品的一項材料：原料或半成品擇一。 */
export interface PrepLine {
  inventoryId: number | null;
  subPrepId: number | null;
  name: string;
  unit: string;
  qty: number;
  /** 材料停售時，半成品跟著停售 */
  link: boolean;
}

export interface AdminPrep {
  prepId: number;
  name: string;
  category: string | null;
  /** 一份半成品是多少的備註，例如「一份約 500ml」（只給人看，不參與換算） */
  unitNote: string | null;
  /** 每單位大小（061）：一個基本單位（半成品是一份）有多大，配 unitSizeUnit；冰量表換算用 */
  unitSize: number | null;
  unitSizeUnit: SizeUnit | null;
  steps: string | null;
  onSale: boolean;
  showInSale: boolean;
  ingredients: PrepLine[];
  usedInPreps: number;
  usedInRecipes: number;
  usedInToppings: number;
}

export interface PrepForm {
  name: string;
  category: string | null;
  unitNote: string | null;
  /** 每單位大小（061）：一個基本單位（半成品是一份）有多大，配 unitSizeUnit；冰量表換算用 */
  unitSize: number | null;
  unitSizeUnit: SizeUnit | null;
  steps: string | null;
  onSale: boolean;
  showInSale: boolean;
  ingredients: { inventoryId: number | null; subPrepId: number | null; qty: number; link: boolean }[];
}

export interface MaterialCategories { inventory: string[]; prep: string[]; }
