/** 班次／損耗 API 使用 camelCase，與 POS 訂單的 snake_case 分開。 */
export interface DailyShift {
  businessDate: string; status: 'OPEN' | 'CLOSED'; pettyCash: number;
  openedBy: number; openedAt: string; closedBy: number | null; closedAt: string | null;
  expectedCash: number | null; countedCash: number | null; diffReason: string | null;
  revenueByPayment: string | null; cups: number | null; rolesJson: string;
}
/** 店長的對帳紀錄（每月清單）的一天：金額都是元；difference＝實點－應有（還沒清點是 null）。 */
export interface ShiftHistoryRow {
  businessDate: string; status: 'OPEN' | 'CLOSED'; pettyCash: number; revenue: number | null; cups: number | null;
  expectedCash: number | null; countedCash: number | null; difference: number | null; diffReason: string | null;
  systemClose: boolean; needsCount: boolean; openedByName: string | null; openedAt: string | null;
  closedByName: string | null; closedAt: string | null;
}
export interface ClosingSummary {
  businessDate: string; status: 'CLOSED'; pettyCash: number; totalRevenue: number;
  totalWastageCost: number | null; expectedCash: number; countedCash: number;
  diffAmount: number; totalCups: number; diffReason: string | null;
  costComplete: boolean; rawWastageEnabled: boolean;
}
export interface Inventory {
  inventoryId: number; name: string; baseUnit: string; bookQty: number; unitCost: number | null;
  /** 有值時可用「大單位＋小單位」顯示（displayByPack = true，例如芒果 5 籃 3 顆）。 */
  packUnit?: string | null; perPack?: number | null; displayByPack?: boolean;
}
/** fromWarehouse（074）：倉庫裡還沒取料就直接報廢，會扣帳面；沒勾＝已經取料拿出來的，不扣（取料時扣過了）。 */
export interface RawWastageRequest { inventoryId: number; wastageQty: number; reason: string; fromWarehouse?: boolean; }
export interface RawWastage extends Omit<RawWastageRequest, 'wastageQty'> {
  wastageId: number; businessDate: string; quantity: number; unitCost: number | null;
  materialCost: number | null; reportedBy: number; reportedByName?: string | null; reportedAt: string;
  fromWarehouse?: boolean;
}
export interface WastageSummary {
  date: string; totalWastedCount: number; totalWastageCost: number | null;
  costComplete: boolean; rawWastageEnabled: boolean;
  wastedItems: { itemId: number; orderId: number; productName: string; qty: number; status: string }[];
  rawMaterialWastages: RawWastage[];
}
export interface RawReview {
  staffId: number; date: string; sentAt: string; materialName: string; unit: string; request: RawWastageRequest;
}
