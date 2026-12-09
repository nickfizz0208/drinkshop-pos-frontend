/**
 * 前後端共用的資料約定：查詢結果多沿用資料庫 snake_case；送單 DTO 使用 camelCase。
 * interface 只協助 TypeScript 檢查欄位，不會自行建立資料表，也不會驗證網路回應內容。
 */
export type Size = 'M' | 'L' | 'BOTTLE';
/** 溫度冰量（038，溫度、冰量合成一個）：熱、溫、常溫、完全去冰、去冰、微冰、少冰、正常冰、多冰。 */
export type TempIce = 'HOT' | 'WARM' | 'ROOM' | 'ICE_FREE' | 'NO_ICE' | 'LIGHT' | 'LESS' | 'NORMAL' | 'EXTRA';
/** 甜度（038）：無糖、0.5、1、3、5、7、10 分、多糖。 */
export type Sugar = 'NONE' | 'S0_5' | 'S1' | 'S3' | 'S5' | 'S7' | 'S10' | 'EXTRA';
/** 資料庫舊規則用的溫度、冰量、甜度值（conflict_rule 沒改，比對時換算，見 menu-rules.ts）。 */
export type LegacyTemperature = 'COLD' | 'WARM' | 'HOT';
export type Source = 'DINE_IN' | 'TAKE_OUT' | 'PHONE_DELIVERY' | 'UBER_EATS';
// UBER_EATS 僅保留舊資料標籤，新付款按鈕只提供現金、信用卡、LINE Pay。
export type Payment = 'CASH' | 'CREDIT_CARD' | 'LINE_PAY' | 'UBER_EATS';
export type ItemStatus = 'PENDING' | 'MAKING' | 'DONE' | 'PICKED_UP' | 'CANCELLED' | 'WASTED';
/** storeId、storeName、storeCode：所屬分店（052）；總部帳號是 null。舊的登入資料沒有這三個欄位。 */
export interface Staff { staffId: number; username: string; name: string; level: string;
  storeId?: number | null; storeName?: string | null; storeCode?: string | null;
  /** 這間店的結算時間（069，HH:mm）：也是營業日的分界；沒設定是 null。 */
  closeTime?: string | null; }
/** 飲品。容量價格（024）：price_m 中杯、price_l 大杯、price_bottle 瓶，null＝這杯不賣這個容量。 */
export interface Product {
  product_id: number; name: string; category: string;
  price_m: number | null; price_l: number | null; price_bottle: number | null; hot_allowed: boolean;
  /** 色系（032）：飲品卡背景、杯子插圖的配色。null 或沒有＝依名稱、分類自動判斷（見 drink-cup 的 drinkTone）。 */
  color_tone?: ColorTone | null;
  /** 可以當組合底的飲品（046）：奶茶、鮮奶頁會在它後面排出「{加料}{飲料}」。 */
  main?: boolean;
  availability?: 'SOLD_OUT' | 'STOPPED';
  /** 種類（073）：DRINK 飲料、GOODS 非飲料商品（購物袋、保冷袋）；舊後端沒有＝飲料。 */
  kind?: ProductKind;
}
export type ProductKind = 'DRINK' | 'GOODS';
/** 非飲料商品（073）：點了直接加入、不開客製、不印杯貼、不進製作區、不算杯數。 */
export function isGoods(item: { kind?: ProductKind | null } | null | undefined): boolean { return item?.kind === 'GOODS'; }
/** 資料庫 product.color_tone 的值：紅、橙、黃、綠、紫、白、奶、咖（BROWN，資料庫 036）。只存色系，色碼在前端 scss（drink-card、drink-cup）。 */
export type ColorTone = 'RED' | 'ORANGE' | 'YELLOW' | 'GREEN' | 'PURPLE' | 'WHITE' | 'CREAM' | 'BROWN';
/** 加料。max_qty：這種加料一杯最多幾份（資料庫 topping.max_qty，040；舊資料沒有就當 2）。 */
export interface Topping {
  topping_id: number; name: string; price: number; max_qty?: number;
  /** 可以組合、在奶茶鮮奶首份免費的加料（046，只放 10 元的料）。 */
  free?: boolean;
}
/** 這些分類的飲品，第一份 free 加料不用錢；奶茶、鮮奶頁會排出組合（後端 OrderRequests.FREE_TOPPING_CATEGORIES 也一樣）。 */
export const FREE_TOPPING_CATEGORIES: readonly string[] = ['奶茶', '鮮奶'];
/** 這杯免費的那一種加料：奶茶、鮮奶分類的飲品，照加入順序第一份 free 加料；沒有就是 null。 */
export function freeToppingId(product: Product, toppingIds: readonly number[], toppings: readonly Topping[]): number | null {
  if (!FREE_TOPPING_CATEGORIES.includes(product.category)) return null;
  return toppingIds.find(id => toppings.find(t => t.topping_id === id)?.free) ?? null;
}
/**
 * 芝芝組合：點餐頁的「芝芝」分類，自動從這幾個分類的 main（主打）飲品各組一張「芝芝＋飲品」，
 * 點了就是那杯飲品先加好一份「芝芝」加料（照加料價收費，不是首份免費）。
 * 組合是即時算的：總部改主打、飲品售完或封存、芝芝加料停售，芝芝頁就跟著變。
 * 芝芝加料能賣時，就算芝芝分類沒有自己的飲品（例如手動建的都封存了），芝芝頁照樣顯示。
 */
export const CHEESE_COMBO = { category: '芝芝', toppingName: '芝芝', baseCategories: ['茶類', '奶茶', '鮮奶'] } as const;
/** 點餐頁飲品列表的一張卡：一杯飲品，或組合（main 飲品＋先加好一份 free 加料，046；或芝芝組合）。 */
export interface MenuEntry { key: string; product: Product; topping: Topping | null; name: string; }
/** 這種加料一杯最多幾份。 */
export function toppingMax(topping: Topping | undefined): number { return topping?.max_qty ?? 2; }
/** 一杯飲料的加料最多幾份（全部加料加起來，040；後端 OrderRequests.MAX_TOPPINGS_PER_CUP 也是 5）。 */
export const MAX_TOPPINGS_PER_CUP = 5;
/** 加料照加入順序合成「哪一種、幾份」：[1,1,3] → [{ id: 1, qty: 2 }, { id: 3, qty: 1 }]。 */
export function groupToppings(ids: readonly number[]): { id: number; qty: number }[] {
  const groups: { id: number; qty: number }[] = [];
  for (const id of ids) { const g = groups.find(x => x.id === id); if (g) g.qty++; else groups.push({ id, qty: 1 }); }
  return groups;
}
/** 客製選項（041）：不用錢、沒有衝突規則的選項，例如加酸、少料、加梅子。max_qty＝一杯最多幾份（預設 1）。 */
/**
 * 客製選項（041）。price_delta（075）：每份加減幾元（負數＝折扣，例如環保杯 −5）；
 * sizes：只有這些容量能選（逗號分隔，例如 'M,L'），空的＝都能選；option_group：同一組一杯只能選一個。
 */
export interface CustomOption { option_id: number; name: string; max_qty?: number; price_delta?: number; sizes?: string | null; option_group?: string | null; }
/** 這個客製選項能不能用在這個容量。 */
export function optionFitsSize(option: CustomOption, size: Size): boolean {
  return !option.sizes || option.sizes.split(',').includes(size);
}
/** options 是 041 起才有，舊後端沒有就當空的。 */
export interface Menu { products: Product[]; unavailableProducts?: Product[]; toppings: Topping[]; options?: CustomOption[]; }
export interface Rule {
  rule_id: number;
  rule_type: 'FORBID' | 'AUTO_ADJUST' | 'MAX_COUNT' | 'MUTEX';
  /** temperatureIn 是舊寫法（COLD/WARM/HOT），tempIceIn 是 038 的新寫法。 */
  condition_json: { always?: boolean; category?: string; temperatureIn?: LegacyTemperature[]; tempIceIn?: TempIce[] };
  /** set：新寫法 tempIce、sugar；舊寫法 temperature、ice、舊甜度（NORMAL/LESS/HALF/LIGHT），比對時換算。 */
  action_json: { forbidToppingIds?: number[]; set?: { tempIce?: string; sugar?: string; temperature?: string; ice?: string }; lockFields?: string[]; field?: string; maxDistinct?: number; toppingIds?: number[] };
  message: string;
}
/** optionIds：客製選項（041），用法跟 toppingIds 一樣，同一個 ID 出現兩次＝兩份。 */
export interface Selection { size: Size; tempIce: TempIce; sugar: Sugar; qty: number; toppingIds: number[]; optionIds: number[]; note: string; }
// CartLine 是前端暫存；CreateItem 才是送單格式，不傳商品物件與前端算出的售價。
export interface CartLine extends Selection { key: string; product: Product; unitCents: number; }
export interface CreateItem { productId: number; size: Size; tempIce: TempIce; sugar: Sugar; qty: number; toppingIds: number[]; optionIds: number[]; note: string; }
export interface CreateOrder { requestId: string; source: Source; payment: Payment | null; unpaid?: boolean; receivedCash?: number; note: string; items: CreateItem[]; memberPhone?: string; addressNote?: string; /** 路線距離（公尺） */ distance?: number;
  /** 模擬電子發票（072）：統編、手機條碼、捐贈碼；都沒填就不用送（印紙本）。 */
  invoice?: InvoiceInfo; }
/** 結帳時顧客給的發票資料（072）。 */
export interface InvoiceInfo { buyerBan?: string; carrier?: string; donateCode?: string; }
/** 一張模擬電子發票（072）。status：ISSUED 有效、VOID 已作廢（replaced_by 是重開的那張）。 */
export interface Invoice {
  invoice_id: number; order_id: number; invoice_no: string; period: string; random_code: string; issued_at: string;
  amount: number; sales_amount: number; tax_amount: number; seller_ban: string; buyer_ban: string | null; carrier: string | null; donate_code: string | null;
  printed: boolean; status: 'ISSUED' | 'VOID'; voided_at: string | null; void_reason: string | null; replaced_by: number | null;
  items_json: { name: string; size?: Size; qty: number; unit_price: number }[];
}
// total 是保留品項金額；淨收款為 paid_amount 減 refunded_amount。
export interface OrderSummary { order_id: number; order_no: string; business_date: string; source: Source; payment: Payment | null; payment_status?: 'UNPAID' | 'PAID'; paid_amount?: number; refunded_amount?: number; total: number; status: string; created_at: string;
  /** 收銀員（070）：POS 前台結帳時的收銀員；POS 後台的單、舊訂單是空的。 */
  cashier_name?: string | null;
  /** 取餐號（071）：每間店每個營業日從 1 開始；舊訂單是空的。顯示用 pickupLabel()。 */
  pickup_no?: number | null; }
/** 取餐號顯示成三位數（7 → 007）；沒有號碼回傳空字串。 */
export function pickupLabel(no: number | null | undefined): string { return no == null ? '' : String(no).padStart(3, '0'); }
// 一筆明細可有 qty 杯；unit_price 是含加料單杯售價。material_cost 只有舊訂單有值（021 起飲品不計原料成本）。
export interface OrderItem {
  product_id?: number | null;
  item_id: number; product_name: string; size: Size; temp_ice: TempIce; sugar: Sugar; qty: number; unit_price: number;
  /** 種類（073）：GOODS＝非飲料商品，沒有杯型冰甜可顯示。 */
  kind?: ProductKind;
  material_cost?: number | null; refund_amount?: number; status: ItemStatus; note: string | null; reason: string | null; approved_by: number | null; photo_url: string | null;
  /** qty：同一種加料的份數（039，舊資料沒有這欄就是 1）；price_at_order 是一份的價格；free_qty：其中免費的份數（046）。 */
  toppings: { order_topping_id: number; topping_id: number; topping_name: string; qty?: number; free_qty?: number; price_at_order: number }[];
  /** 客製選項（041，舊訂單沒有）。 */
  options?: { order_option_id: number; option_id: number; option_name: string; qty: number; price_at_order?: number }[];
}
export interface Order extends OrderSummary { received_cash: number | null; change_cash: number | null; note: string | null; items: OrderItem[];
  /** 模擬電子發票（072），新的在前；舊後端沒有這欄。 */
  invoices?: Invoice[]; }
// manager 欄位是舊版相容資料，目前畫面與取消流程不要求 PIN。
export interface CancelRequest { reason: string; managerUsername?: string; managerPin?: string; refundAmount?: number; }
export const SIZE_LABELS: Record<Size, string> = { M: '中杯', L: '大杯', BOTTLE: '瓶' };
/** 容量由小到大的順序（按鈕順序、預設選最前面有賣的）。 */
export const SIZE_ORDER: readonly Size[] = ['M', 'L', 'BOTTLE'];
/** 這杯飲品這個容量的價格；不賣回傳 null。 */
export function sizePrice(product: Product, size: Size): number | null {
  return size === 'M' ? product.price_m : size === 'L' ? product.price_l : product.price_bottle;
}
/** 這杯飲品有賣的容量，由小到大。 */
export function sizesOf(product: Product): Size[] { return SIZE_ORDER.filter(size => sizePrice(product, size) !== null); }
/** 溫度冰量，照按鈕順序（熱→多冰）。 */
export const TEMP_ICE_LABELS: Record<TempIce, string> = {
  HOT: '熱', WARM: '溫', ROOM: '常溫', ICE_FREE: '完全去冰', NO_ICE: '去冰', LIGHT: '微冰', LESS: '少冰', NORMAL: '正常冰', EXTRA: '多冰'
};
/** 甜度，照按鈕順序（無糖→多糖）。 */
export const SUGAR_LABELS: Record<Sugar, string> = {
  NONE: '無糖', S0_5: '0.5分糖', S1: '1分糖', S3: '3分糖', S5: '5分糖', S7: '7分糖', S10: '10分糖', EXTRA: '多糖'
};
/** 熱、溫：飲品不能做熱飲（hot_allowed = false）時不能選。 */
export function isHotOrWarm(value: TempIce): boolean { return value === 'HOT' || value === 'WARM'; }
export const SOURCE_LABELS: Record<Source, string> = { DINE_IN: '內用', TAKE_OUT: '外帶', PHONE_DELIVERY: '電話外送', UBER_EATS: 'Uber Eats' };
export const PAYMENT_LABELS: Record<Payment, string> = { CASH: '現金', CREDIT_CARD: '信用卡', LINE_PAY: 'LINE Pay', UBER_EATS: 'Uber Eats' };
export const STATUS_LABELS: Record<string, string> = { PENDING: '未完成', MAKING: '製作中', DONE: '待取餐', PICKED_UP: '已完成', CANCELLED: '已取消', WASTED: '已損耗' };

// 計算轉整數分，顯示用 money 格式化元；兩者用途不同。
export function cents(value: number): number { return Math.round(value * 100); }
export function money(value: number): string {
  return '$' + new Intl.NumberFormat('zh-TW', { maximumFractionDigits: 2 }).format(value);
}
/** 目前登入分店的結算時間（069）；PosApiService 登入、重新讀取員工資料時設定。 */
let closeTime: string | null = null;
export function setBusinessCloseTime(time: string | null | undefined): void { closeTime = time ?? null; }

/**
 * 今天的營業日（YYYY-MM-DD，台北時間，避免電腦時區或 UTC 造成營業日差一天）。
 * 結算時間是營業日的分界（069，跟後端 BusinessDay 一樣）：設 08:00 → 還沒到 8 點算前一天；
 * 設 22:00 → 22:00 以後算明天；沒設定照日曆。
 */
export function taipeiDate(now: Date = new Date()): string {
  return businessDateOf(now, closeTime);
}
export function businessDateOf(now: Date, cutoff: string | null): string {
  const parts = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Taipei', year: 'numeric', month: '2-digit', day: '2-digit',
    hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).formatToParts(now);
  const part = (type: string) => parts.find(p => p.type === type)?.value ?? '';
  const date = `${part('year')}-${part('month')}-${part('day')}`;
  if (!cutoff) return date;
  const time = `${part('hour')}:${part('minute')}`;
  const shift = (days: number) => new Date(Date.parse(date + 'T00:00:00Z') + days * 86400000).toISOString().slice(0, 10);
  if (cutoff < '12:00') return time < cutoff ? shift(-1) : date;
  return time < cutoff ? date : shift(1);
}
export interface Member {
  phone: string; name: string; address?: string | null;
  lat?: number | null; lng?: number | null; geoSource?: 'GEOCODE' | 'MANUAL' | null; note?: string | null;
  createdAt?: string; updatedAt?: string;
}
export interface StoreLocation { lat: number; lng: number; }
export interface PosConfig { hereMapKey: string; store: StoreLocation; }
/** 後端回傳的外送路線；polylines 為 HERE flexible polyline。 */
export interface DeliveryRoute {
  lat: number; lng: number; geoSource: 'GEOCODE' | 'MANUAL' | null; needsReview: boolean;
  label: string | null; distanceM: number; polylines: string[];
}
/** 這張外送單使用的送達位置；addressNote 有值代表「只用於這張單」的臨時位置。 */
export interface Delivery {
  lat: number; lng: number; distanceM: number; addressNote?: string;
  /** 只用於這張單的送達地址（畫面顯示用，不送後端）；沒有＝用會員地址。 */
  displayAddress?: string;
}
export interface DeliverySelection { member: Member; delivery: Delivery | null; }
export type MemberUpdate = Pick<Member, 'name' | 'address' | 'lat' | 'lng' | 'note'>;
export function distanceText(meters: number): string {
  return meters >= 1000 ? `${(meters / 1000).toFixed(1)} 公里` : `${Math.round(meters)} 公尺`;
}

/** POS 前台的收銀員（070，GET /api/daily-shifts/cashier）：目前的收銀員與可以選的人（目前在班）。 */
export interface CashierPerson { staffId: number; name: string; }
export interface CashierState { shiftOpen: boolean; cashier: CashierPerson | null; since: string | null; onDuty: CashierPerson[]; }

