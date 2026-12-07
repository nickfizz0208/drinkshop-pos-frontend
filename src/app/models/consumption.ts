export interface ConsumptionRecord {
  business_date: string;
  day_of_month: number;
  inventory_id: number;
  material_name: string;
  unit: string;
  total_consumed: number;
}

export interface MaterialItem {
  inventory_id: number;
  name: string;
  base_unit: string;
  book_qty?: number;
  safety_stock?: number;
  category?: string;
}

export interface WastageDetail {
  wastage_id: number;
  business_date: string;
  inventory_id: number;
  material_name: string;
  unit: string;
  quantity: number;
  unit_cost: number | null;
  material_cost: number | null;
  reason: string;
  reported_by: number;
  reported_by_name: string | null;
  reported_at: string;
}

export interface MonthlyConsumptionResponse {
  year: number;
  month: number;
  records: ConsumptionRecord[];
  materials: MaterialItem[];
  wastage_records?: ConsumptionRecord[];
  wastage_materials?: MaterialItem[];
  wastage_details?: WastageDetail[];
}

/**
 * 預估 vs 實際（GET /api/inventory-consumption/compare）：這個月每項原料，數量都是基本單位。
 * estimated：照配方算的用量（訂單、加料、登記備料）；withdrawn：取料登記（作廢的不算）；wasted：原料報廢紀錄。
 * diff＝withdrawn－estimated；diff_rate＝diff／estimated × 100（沒有預估用量時是 null）。
 */
export interface CompareRow {
  inventory_id: number; name: string; category: string; unit: string; pack_unit: string | null; per_pack: number | null;
  estimated: number; withdrawn: number; wasted: number; diff: number; diff_rate: number | null;
}
export interface ConsumptionCompare { year: number; month: number; rows: CompareRow[]; }

