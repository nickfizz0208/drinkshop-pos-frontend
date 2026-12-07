import { Sugar, TempIce } from './pos';

/** 總部加料主檔（後端 /api/hq-materials/toppings）。inventoryId／prepId 擇一。 */
export interface AdminTopping {
  toppingId: number;
  name: string;
  price: number;
  inventoryId: number | null;
  prepId: number | null;
  /** 用料（原料或半成品）的名稱 */
  materialName: string | null;
  /** 用料的單位：原料是基本單位，半成品是「份」 */
  materialUnit: string | null;
  /** 加一份扣多少用料（最多小數 3 位，059） */
  materialQty: number;
  /** 加一份從飲品的液體總量（冰量表）扣多少（060，0＝不扣） */
  liquidDeduct: number;
  /** 每杯最多幾份（1～5） */
  maxQty: number;
  /** 可組合飲品、奶茶鮮奶分類首份免費（046） */
  free: boolean;
  onSale: boolean;
  showInSale: boolean;
}

export interface ToppingForm {
  name: string;
  price: number | null;
  inventoryId: number | null;
  prepId: number | null;
  /** 加一份扣多少用料 */
  materialQty: number | null;
  /** 加一份從飲品液體扣多少 */
  liquidDeduct: number | null;
  maxQty: number;
  free: boolean;
  onSale: boolean;
  showInSale: boolean;
}

/** 衝突規則類型：禁止加料、加料互斥、加料種類上限、固定溫度冰量／甜度。 */
export type RuleType = 'FORBID' | 'MUTEX' | 'MAX_COUNT' | 'AUTO_ADJUST';

export const RULE_TYPE_LABELS: Record<RuleType, string> = {
  FORBID: '禁止加料', MUTEX: '加料互斥', MAX_COUNT: '加料種類上限', AUTO_ADJUST: '固定溫度冰量／甜度'
};

export const RULE_TYPE_HINTS: Record<RuleType, string> = {
  FORBID: '符合條件時，禁止加入下列加料（例如：熱飲不可加粉粿）',
  MUTEX: '下列加料每杯僅可擇一',
  MAX_COUNT: '每杯可加入的加料種類上限（同一加料加兩份視為一種）',
  AUTO_ADJUST: '符合條件時，自動固定為指定的溫度冰量或甜度，店員無法修改'
};

/**
 * 衝突規則（後端 /api/hq-materials/rules）。category：只套用這個飲品分類（null＝全部）；tempIceIn：只在這些溫度冰量時套用（空＝不限）。
 * editable＝false：資料庫手寫的舊格式，只能啟用／停用或刪除；summary 是原始內容。
 */
export interface AdminRule {
  ruleId: number;
  type: RuleType;
  category: string | null;
  tempIceIn: TempIce[];
  toppingIds: number[];
  maxDistinct: number | null;
  setTempIce: TempIce | null;
  setSugar: Sugar | null;
  message: string;
  enabled: boolean;
  editable: boolean;
  summary: string | null;
}

export interface RuleForm {
  type: RuleType;
  category: string | null;
  tempIceIn: TempIce[];
  toppingIds: number[];
  maxDistinct: number | null;
  setTempIce: TempIce | null;
  setSugar: Sugar | null;
  message: string;
  enabled: boolean;
}

/**
 * 冰量表（060）：amounts＝各溫度冰量一杯的液體總量（份數；沒填＝照配方份數）。
 * 飲品配方裡勾「隨冰量」的材料照這張表算；好幾項時照配方份數的比例分。加料每份扣多少在加料主檔（liquidDeduct）。
 */
export interface LiquidSettings {
  amounts: Partial<Record<TempIce, number | null>>;
}

export interface RuleList {
  rules: AdminRule[];
  /** 飲品分類（條件用） */
  categories: string[];
  toppings: { id: number; name: string }[];
}
