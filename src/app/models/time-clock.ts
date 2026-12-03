// 打卡相關型別：對應後端 /api/shift-staff。時間格式：YYYY-MM-DDTHH:mm:ss（台北時間）。

export type ShiftStatus = 'NONE' | 'OPEN' | 'CLOSED';

export interface ClockRecord {
  shiftStaffId: number; businessDate: string; staffId: number; staffName: string | null;
  clockInAt: string; clockOutAt: string | null; onDuty: boolean;
  updatedBy: number | null; updatedAt: string | null;
  scheduledStartTime?: string | null;
  scheduledEndTime?: string | null;
  closeType?: 'SELF' | 'AUTO_MIDNIGHT' | 'AUTO_SCHEDULE' | 'REVIEW' | 'AUTO_SHIFT_CLOSE' | 'MANAGER' | null;
}

/** canViewAll = 店長、總部：records 為全部；其他人只有「在班中的人」和自己的紀錄。 */
/** 關班日結結果：POST /api/daily-shifts/close。diffAmount 正數為溢收、負數為短少。 */
export interface ShiftClosingSummary {
  businessDate: string; status: string; pettyCash: number; totalRevenue: number;
  /** 原料報廢成本合計（飲品不計成本）；有原料沒建單位成本時為 null（costComplete=false），不能當成 0。 */
  totalWastageCost: number | null;
  expectedCash: number; countedCash: number; diffAmount: number; totalCups: number; diffReason: string | null;
  costComplete: boolean; rawWastageEnabled: boolean;
}
export interface ClockToday { businessDate: string; shiftStatus: ShiftStatus; records: ClockRecord[]; canViewAll: boolean; }

/** 店長修改；clockOutAt 為 null 代表改回「還在班」。reason：修改原因（064，一定要填，會留紀錄）。後端不接受多餘欄位。 */
export interface ClockUpdate { clockInAt: string; clockOutAt: string | null; reason: string; }
/**
 * 打卡修改紀錄（064）：店長修改、刪除打卡，重設打卡密碼。
 * old*／new*：修改前後的上下班時間（刪除時 new* 是 null；重設密碼時都是 null）。
 */
export interface ClockAuditEntry {
  logId: number; storeId: number; storeName: string; action: 'UPDATE' | 'DELETE' | 'PIN_RESET';
  shiftStaffId: number | null; staffId: number; staffName: string; businessDate: string | null;
  oldClockInAt: string | null; oldClockOutAt: string | null; newClockInAt: string | null; newClockOutAt: string | null;
  reason: string; changedBy: number; changedByName: string; changedAt: string;
}
