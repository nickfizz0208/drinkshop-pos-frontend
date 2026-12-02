/** 取料登記（067）：員工從倉庫拿原物料時登記。數量是原料的基本單位；登記扣帳面、作廢加回（068）。 */
export interface WithdrawalItem {
  inventoryId: number; name: string; category: string | null; baseUnit: string; packUnit: string | null; perPack: number | null;
}

export interface WithdrawalRow {
  withdrawalId: number; businessDate: string; inventoryId: number; name: string; baseUnit: string; packUnit: string | null;
  perPack: number | null; qty: number; takenBy: number; takenByName: string; recordedByName: string; takenAt: string;
  note: string | null; voided: boolean; voidedByName: string | null; voidedAt: string | null; voidReason: string | null;
}

/** staffId：拿的人（POS 後台一定要選；店長沒選就是自己）。 */
export interface WithdrawalCreate { staffId: number | null; note: string | null; lines: { inventoryId: number; qty: number }[]; }
