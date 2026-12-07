import { HttpClient, HttpErrorResponse, HttpHeaders } from '@angular/common/http';
import { Injectable, inject, signal } from '@angular/core';
import { firstValueFrom, Observable, timeout, TimeoutError } from 'rxjs';
import { ClockToday, ShiftClosingSummary } from '../models/time-clock';
import { StaffOption } from '../models/schedule';
import { HqDetailQuery, HqDetails } from '../models/hq-detail';
import { RecipeDetail, RecipeMaterialOption, RecipeSummary, RecipeUpdate } from '../models/recipe';
import { HqReportResponse, HqStore } from '../models/hq-report';
import { AdminInventory, AdminPrep, InventoryForm, MaterialCategories, PrepForm } from '../models/material-admin';
import { AdminRule, AdminTopping, LiquidSettings, RuleForm, RuleList, ToppingForm } from '../models/hq-menu';
import { AdminStore, AdminStoreDetail, CityOption, GeocodeResult, NewManager, StoreForm } from '../models/store-admin';
import { InvoiceInfo, DeliveryRoute, MemberUpdate, PosConfig, CancelRequest, CreateOrder, ItemStatus, Member, Menu, Order, OrderSummary, Payment, Rule, Staff, CashierState, setBusinessCloseTime } from '../models/pos';
import { DailyShift, Inventory, RawWastageRequest, WastageSummary, ShiftHistoryRow } from '../models/store-ops';

// 登入結果存放在 sessionStorage 的名稱：只存 token 與員工顯示資料，不存密碼。
export const AUTH_STORAGE_KEY = 'qingri.auth';
interface LoginResult { token: string; expiresAt: string; staff: Staff; }

// 一般請求最多等 15 秒，照片上傳另給 30 秒，避免畫面一直停在處理中。
export const API_TIMEOUT_MS = 15000;

/**
 * 前後端串接集中處：Component 呼叫這裡，不在畫面程式裡散寫網址。
 * /api 使用相對路徑，開發時由專案代理設定轉給後端；型別在 models/pos.ts。
 */
/** 飲品售價（總部飲品頁）：null＝這個容量不賣。 */
export interface ProductPrices { productId: number; name: string; priceM: number | null; priceL: number | null; priceBottle: number | null;
  /** 種類（073）：GOODS＝非飲料商品（購物袋等），只有一個售價（priceM），至少 1 元。 */
  kind?: 'DRINK' | 'GOODS';
  /** 分類主打（046）：可以當組合底的飲品，點餐頁會列出「加料＋這杯」的組合。 */
  main?: boolean; }

@Injectable({ providedIn: 'root' })
export class PosApiService {
  private readonly http = inject(HttpClient);
  private credentials = '';
  readonly staff = signal<Staff | null>(null);

  constructor() { this.restore(); }

  async login(username: string, password: string): Promise<void> {
    // 用帳密向後端換 token，之後的請求只帶 token；密碼用完即丟，不留在前端。
    const result = await this.wait(this.http.post<LoginResult>('/api/auth/login', { username, password }));
    this.credentials = 'Bearer ' + result.token;
    this.staff.set(result.staff); setBusinessCloseTime(result.staff.closeTime);
    // 存 sessionStorage：重新整理頁面不用重登，關掉分頁就清除。瀏覽器不能存時照常使用，只是重整後要重登。
    try { sessionStorage.setItem(AUTH_STORAGE_KEY, JSON.stringify(result)); } catch { /* 忽略 */ }
  }
  logout(): void {
    this.credentials = ''; this.staff.set(null); setBusinessCloseTime(null);
    try { sessionStorage.removeItem(AUTH_STORAGE_KEY); } catch { /* 忽略 */ }
  }
  async refreshStaff(): Promise<void> {
    const headers = this.headers;
    const staff = await this.wait(this.http.get<Staff>('/api/auth/me', { headers }));
    if (headers.get('Authorization') === this.credentials) { this.staff.set(staff); setBusinessCloseTime(staff.closeTime); }
  }
  // 重新整理後從 sessionStorage 取回還沒過期的 token；過期或格式不對就當作沒登入。
  private restore(): void {
    try {
      const saved = JSON.parse(sessionStorage.getItem(AUTH_STORAGE_KEY) ?? 'null') as LoginResult | null;
      if (saved?.token && saved.staff && Date.parse(saved.expiresAt) > Date.now()) {
        this.credentials = 'Bearer ' + saved.token; this.staff.set(saved.staff); setBusinessCloseTime(saved.staff.closeTime);
      } else sessionStorage.removeItem(AUTH_STORAGE_KEY);
    } catch { /* 讀不到就當作沒登入 */ }
  }
  private get headers(): HttpHeaders { return new HttpHeaders({ Authorization: this.credentials }); }
  // 給其他功能的 API service（排班、打卡等）共用目前的登入憑證。
  authHeaders(): HttpHeaders { return this.headers; }
  // HttpClient 回傳 Observable，轉成 Promise 才能用 await，並加上逾時處理。
  private wait<T>(request: Observable<T>, milliseconds = API_TIMEOUT_MS): Promise<T> {
    return firstValueFrom(request.pipe(timeout({ first: milliseconds })));
  }
  menu(): Promise<Menu> { return this.wait(this.http.get<Menu>('/api/menu', { headers: this.headers })); }
  rules(): Promise<Rule[]> { return this.wait(this.http.get<Rule[]>('/api/rules', { headers: this.headers })); }
  /** archived：連封存的飲品也列出來（只有總部有效）。 */
  recipes(archived = false): Promise<RecipeSummary[]> {
    const params: Record<string, string> = archived ? { archived: 'true' } : {};
    return this.wait(this.http.get<RecipeSummary[]>('/api/recipes', { headers: this.headers, params }));
  }
  recipe(productId: number): Promise<RecipeDetail> {
    return this.wait(this.http.get<RecipeDetail>(`/api/recipes/${productId}`, { headers: this.headers }));
  }
  recipeMaterialOptions(): Promise<RecipeMaterialOption[]> {
    return this.wait(this.http.get<RecipeMaterialOption[]>('/api/recipes/materials', { headers: this.headers }));
  }
  updateRecipe(productId: number, update: RecipeUpdate): Promise<RecipeDetail> {
    return this.wait(this.http.put<RecipeDetail>(`/api/recipes/${productId}`, update, { headers: this.headers }));
  }
  /** 總部報表細項：飲品、冷熱、甜度（只限 HQ）。 */
  hqDetails(query: HqDetailQuery): Promise<HqDetails> {
    const params: Record<string, string> = { from: query.from, to: query.to };
    if (query.category) params['category'] = query.category;
    if (query.source) params['source'] = query.source;
    if (query.size) params['size'] = query.size;
    if (query.storeIds?.length) params['storeIds'] = query.storeIds.join(',');
    return this.wait(this.http.get<HqDetails>('/api/hq-reports/details', { headers: this.headers, params }));
  }
  /** 總部原料、半成品主檔。 */
  adminInventories(): Promise<AdminInventory[]> {
    return this.wait(this.http.get<AdminInventory[]>('/api/hq-materials/inventories', { headers: this.headers }));
  }
  createAdminInventory(form: InventoryForm): Promise<AdminInventory> {
    return this.wait(this.http.post<AdminInventory>('/api/hq-materials/inventories', form, { headers: this.headers }));
  }
  updateAdminInventory(id: number, form: InventoryForm): Promise<AdminInventory> {
    return this.wait(this.http.put<AdminInventory>(`/api/hq-materials/inventories/${id}`, form, { headers: this.headers }));
  }
  adminPreps(): Promise<AdminPrep[]> {
    return this.wait(this.http.get<AdminPrep[]>('/api/hq-materials/preps', { headers: this.headers }));
  }
  createAdminPrep(form: PrepForm): Promise<AdminPrep> {
    return this.wait(this.http.post<AdminPrep>('/api/hq-materials/preps', form, { headers: this.headers }));
  }
  updateAdminPrep(id: number, form: PrepForm): Promise<AdminPrep> {
    return this.wait(this.http.put<AdminPrep>(`/api/hq-materials/preps/${id}`, form, { headers: this.headers }));
  }
  materialCategories(): Promise<MaterialCategories> {
    return this.wait(this.http.get<MaterialCategories>('/api/hq-materials/categories', { headers: this.headers }));
  }
  /** 總部加料主檔。 */
  adminToppings(): Promise<AdminTopping[]> {
    return this.wait(this.http.get<AdminTopping[]>('/api/hq-materials/toppings', { headers: this.headers }));
  }
  createAdminTopping(form: ToppingForm): Promise<AdminTopping> {
    return this.wait(this.http.post<AdminTopping>('/api/hq-materials/toppings', form, { headers: this.headers }));
  }
  updateAdminTopping(id: number, form: ToppingForm): Promise<AdminTopping> {
    return this.wait(this.http.put<AdminTopping>(`/api/hq-materials/toppings/${id}`, form, { headers: this.headers }));
  }
  /** 飲品使用中／封存（總部）。 */
  setProductState(productId: number, active: boolean): Promise<{ productId: number; archived: boolean }> {
    return this.wait(this.http.put<{ productId: number; archived: boolean }>(`/api/hq-materials/products/${productId}/state`, { active }, { headers: this.headers }));
  }
  /** 飲品售價（總部）：中杯、大杯、瓶裝；null＝這個容量不賣。 */
  /** 設定分類主打（只限總部）。 */
  setProductMain(productId: number, main: boolean): Promise<ProductPrices> {
    return this.wait(this.http.put<ProductPrices>(`/api/hq-materials/products/${productId}/main`, { main }, { headers: this.headers }));
  }
  productPrices(productId: number): Promise<ProductPrices> {
    return this.wait(this.http.get<ProductPrices>(`/api/hq-materials/products/${productId}/prices`, { headers: this.headers }));
  }
  setProductPrices(productId: number, prices: { priceM: number | null; priceL: number | null; priceBottle: number | null }): Promise<ProductPrices> {
    return this.wait(this.http.put<ProductPrices>(`/api/hq-materials/products/${productId}/prices`, prices, { headers: this.headers }));
  }
  /** 冰量表（總部）。 */
  liquidSettings(): Promise<LiquidSettings> {
    return this.wait(this.http.get<LiquidSettings>('/api/hq-materials/liquid-settings', { headers: this.headers }));
  }
  saveLiquidSettings(settings: LiquidSettings): Promise<LiquidSettings> {
    return this.wait(this.http.put<LiquidSettings>('/api/hq-materials/liquid-settings', settings, { headers: this.headers }));
  }
  /** 飲品哪些配方材料隨冰量（其他的照固定份數）。 */
  setProductLiquid(productId: number, materials: { kind: 'INVENTORY' | 'PREP'; id: number }[]): Promise<void> {
    return this.wait(this.http.put<void>(`/api/hq-materials/products/${productId}/liquid`, { materials }, { headers: this.headers }));
  }
  /** 點餐衝突規則（總部）。 */
  adminRules(): Promise<RuleList> {
    return this.wait(this.http.get<RuleList>('/api/hq-materials/rules', { headers: this.headers }));
  }
  createAdminRule(form: RuleForm): Promise<AdminRule> {
    return this.wait(this.http.post<AdminRule>('/api/hq-materials/rules', form, { headers: this.headers }));
  }
  updateAdminRule(id: number, form: RuleForm): Promise<AdminRule> {
    return this.wait(this.http.put<AdminRule>(`/api/hq-materials/rules/${id}`, form, { headers: this.headers }));
  }
  setAdminRuleEnabled(id: number, enabled: boolean): Promise<AdminRule> {
    return this.wait(this.http.put<AdminRule>(`/api/hq-materials/rules/${id}/enabled`, { enabled }, { headers: this.headers }));
  }
  deleteAdminRule(id: number): Promise<void> {
    return this.wait(this.http.delete<void>(`/api/hq-materials/rules/${id}`, { headers: this.headers }));
  }
  /** 總部分店管理（055）。 */
  adminStores(): Promise<AdminStore[]> {
    return this.wait(this.http.get<AdminStore[]>('/api/hq-stores', { headers: this.headers }));
  }
  adminStore(id: number): Promise<AdminStoreDetail> {
    return this.wait(this.http.get<AdminStoreDetail>(`/api/hq-stores/${id}`, { headers: this.headers }));
  }
  adminStoreCities(): Promise<CityOption[]> {
    return this.wait(this.http.get<CityOption[]>('/api/hq-stores/cities', { headers: this.headers }));
  }
  /** 總部替分店新增店長帳號，回傳更新後的分店資料（含店長清單、修改紀錄）。 */
  createStoreManager(storeId: number, body: NewManager): Promise<AdminStoreDetail> {
    return this.wait(this.http.post<AdminStoreDetail>(`/api/hq-stores/${storeId}/managers`, body, { headers: this.headers }));
  }
  /** 總部停用（要寫原因）或重新啟用店長帳號。 */
  setStoreManagerActive(storeId: number, staffId: number, active: boolean, reason: string): Promise<AdminStoreDetail> {
    return this.wait(this.http.put<AdminStoreDetail>(`/api/hq-stores/${storeId}/managers/${staffId}/active`, { active, reason },
      { headers: this.headers }));
  }
  createAdminStore(form: StoreForm): Promise<AdminStoreDetail> {
    return this.wait(this.http.post<AdminStoreDetail>('/api/hq-stores', form, { headers: this.headers }));
  }
  updateAdminStore(id: number, form: StoreForm): Promise<AdminStoreDetail> {
    return this.wait(this.http.put<AdminStoreDetail>(`/api/hq-stores/${id}`, form, { headers: this.headers }));
  }
  setAdminStoreActive(id: number, active: boolean, reason: string): Promise<AdminStoreDetail> {
    return this.wait(this.http.put<AdminStoreDetail>(`/api/hq-stores/${id}/active`, { active, reason }, { headers: this.headers }));
  }
  /** 總部：地址 → 座標（地址裡沒有縣市時後端會補在前面），給總部在地圖上確認、微調。 */
  geocodeStoreAddress(address: string, city?: string | null): Promise<GeocodeResult> {
    const params: Record<string, string> = { address };
    if (city) params['city'] = city;
    return this.wait(this.http.get<GeocodeResult>('/api/hq-stores/geocode', { headers: this.headers, params }));
  }
  /** 總部：座標 → 地址（地圖上微調分店位置時顯示）。 */
  reverseStoreLocation(lat: number, lng: number): Promise<{ label: string | null }> {
    return this.wait(this.http.get<{ label: string | null }>('/api/hq-stores/reverse',
      { headers: this.headers, params: { lat: String(lat), lng: String(lng) } }));
  }
  /** 總部報表的分店清單。 */
  hqStores(): Promise<HqStore[]> {
    return this.wait(this.http.get<HqStore[]>('/api/hq-reports/stores', { headers: this.headers }));
  }
  hqReport(params: { mode: 'day' | 'month' | 'range'; date?: string; from?: string; to?: string; year?: number; month?: number; storeIds?: number[] | null }): Promise<HqReportResponse> {
    const query: Record<string, string> = { mode: params.mode };
    if (params.date) query['date'] = params.date;
    if (params.from) query['from'] = params.from;
    if (params.to) query['to'] = params.to;
    if (params.year !== undefined) query['year'] = String(params.year);
    if (params.month !== undefined) query['month'] = String(params.month);
    if (params.storeIds?.length) query['storeIds'] = params.storeIds.join(',');
    return this.wait(this.http.get<HqReportResponse>('/api/hq-reports', { headers: this.headers, params: query }));
  }
  /** 店長的門市營收：和總部報表同格式，後端固定是登入帳號那間店。 */
  storeReport(params: { mode: 'day' | 'month' | 'range'; date?: string; from?: string; to?: string; year?: number; month?: number }): Promise<HqReportResponse> {
    const query: Record<string, string> = { mode: params.mode };
    if (params.date) query['date'] = params.date;
    if (params.from) query['from'] = params.from;
    if (params.to) query['to'] = params.to;
    if (params.year !== undefined) query['year'] = String(params.year);
    if (params.month !== undefined) query['month'] = String(params.month);
    return this.wait(this.http.get<HqReportResponse>('/api/store-reports', { headers: this.headers, params: query }));
  }
  shift(date: string): Promise<DailyShift> { return this.wait(this.http.get<DailyShift>(`/api/daily-shifts/${date}`, { headers: this.headers })); }
  /** 店長的對帳紀錄：某個月（YYYY-MM）每一天的班次，新的在前。 */
  shiftHistory(month: string): Promise<ShiftHistoryRow[]> {
    return this.wait(this.http.get<ShiftHistoryRow[]>('/api/daily-shifts/history', { headers: this.headers, params: { month } }));
  }
  reconcileCash(date: string, countedCash: number, diffReason: string): Promise<DailyShift> {
    return this.wait(this.http.post<DailyShift>(`/api/daily-shifts/${date}/reconcile`, { countedCash, diffReason }, { headers: this.headers }));
  }
  inventories(): Promise<Inventory[]> { return this.wait(this.http.get<Inventory[]>('/api/inventories', { headers: this.headers })); }
  wastages(date: string): Promise<WastageSummary> { return this.wait(this.http.get<WastageSummary>('/api/wastages/daily-summary', { headers: this.headers, params: { date } })); }
  monthlyWastages(month: string): Promise<WastageSummary> {
    return this.wait(this.http.get<WastageSummary>('/api/wastages/monthly-summary', { headers: this.headers, params: { month } }));
  }
  rawWastage(request: RawWastageRequest): Promise<Inventory> {
    return this.wait(this.http.post<Inventory>('/api/wastages/raw-material', request, { headers: this.headers }));
  }
  orders(date: string): Promise<OrderSummary[]> { return this.wait(this.http.get<OrderSummary[]>('/api/orders', { headers: this.headers, params: { date } })); }
  /** 製作區畫面（071）：今天最近的訂單和每杯內容，新的在前；只讀。 */
  order(id: number): Promise<Order> { return this.wait(this.http.get<Order>(`/api/orders/${id}`, { headers: this.headers })); }
  create(request: CreateOrder): Promise<Order> { return this.wait(this.http.post<Order>('/api/orders', request, { headers: this.headers })); }
  /** 已收款、還沒完成的訂單直接完成（結帳就完成以前留下來的）。 */
  completeOrder(id: number): Promise<Order> {
    return this.wait(this.http.post<Order>(`/api/orders/${id}/complete`, {}, { headers: this.headers }));
  }
  collect(id: number, payment: Payment, receivedCash?: number, invoice?: InvoiceInfo): Promise<Order> {
    return this.wait(this.http.post<Order>(`/api/orders/${id}/collect`, { payment, ...(receivedCash !== undefined ? { receivedCash } : {}), ...(invoice ? { invoice } : {}) }, { headers: this.headers }));
  }
  status(id: number, itemId: number, status: ItemStatus): Promise<Order> {
    return this.wait(this.http.post<Order>(`/api/orders/${id}/items/${itemId}/status`, { status }, { headers: this.headers }));
  }
  statusAll(id: number, status: ItemStatus): Promise<Order> {
    return this.wait(this.http.post<Order>(`/api/orders/${id}/status`, { status }, { headers: this.headers }));
  }
  // 整單與單筆取消走不同網址，但回傳的都是更新後完整訂單。
  cancel(id: number, itemId: number | null, request: CancelRequest): Promise<Order> {
    const path = itemId === null ? `/api/orders/${id}/cancel` : `/api/orders/${id}/items/${itemId}/cancel`;
    return this.wait(this.http.post<Order>(path, request, { headers: this.headers }));
  }
  upload(id: number, itemId: number, file: File): Promise<{ photo_url: string }> {
    // 欄位名 file 對應後端 @RequestPart；Content-Type 與 boundary 由瀏覽器自行產生。
    const data = new FormData(); data.append('file', file);
    return this.wait(this.http.post<{ photo_url: string }>(`/api/orders/${id}/items/${itemId}/photo`, data, { headers: this.headers }), 30000);
  }
  photo(id: number, itemId: number): Promise<Blob> {
    return this.wait(this.http.get(`/api/orders/${id}/items/${itemId}/photo`, { headers: this.headers, responseType: 'blob' }));
  }
  // 會員api
  searchMembers(keyword: string): Promise<Member[]> {
    return this.wait(this.http.get<Member[]>('/api/members', { headers: this.headers, params: { keyword } }));
  }
  member(phone: string): Promise<Member> {
    return this.wait(this.http.get<Member>(`/api/members/${encodeURIComponent(phone)}`, { headers: this.headers }));
  }
  /** 只送後端 Create 接受的欄位；多送 geoSource 等欄位會被回 400。 */
  createMember(body: Pick<Member, 'phone' | 'name' | 'address' | 'note'>): Promise<Member> {
    return this.wait(this.http.post<Member>('/api/members', body, { headers: this.headers }));
  }
  updateMember(phone: string, body: MemberUpdate): Promise<Member> {
    return this.wait(this.http.put<Member>(`/api/members/${encodeURIComponent(phone)}`, body, { headers: this.headers }));
  }
  // ---- 開班（POS 帳號登入後，開班前不能用其他功能） ----
  /** 今天的營業日與開班狀態：NONE 還沒開班、OPEN 營業中、CLOSED 已關班。 */
  /** POS 前台的收銀員（070）。 */
  cashier(): Promise<CashierState> { return this.wait(this.http.get<CashierState>('/api/daily-shifts/cashier', { headers: this.headers })); }
  setCashier(staffId: number, pin: string): Promise<CashierState> {
    return this.wait(this.http.post<CashierState>('/api/daily-shifts/cashier', { staffId, pin }, { headers: this.headers }));
  }
  shiftToday(): Promise<ClockToday> { return this.wait(this.http.get<ClockToday>('/api/shift-staff/today', { headers: this.headers })); }
  /** 開班人員候選：在職員工（後端不會列出 POS 共用帳號）。 */
  staffOptions(): Promise<StaffOption[]> { return this.wait(this.http.get<StaffOption[]>('/api/staff', { headers: this.headers })); }
  /** 開班：staffId 是畫面選的開班人員，pettyCash 是零用金。重複開班後端回 409。 */
  openShift(body: { businessDate: string; staffId: number; pettyCash: number; rolesJson: string }): Promise<unknown> {
    return this.wait(this.http.post('/api/daily-shifts/open', body, { headers: this.headers }));
  }
  /** 重新開班：取消關班、接續營業（開班人員與零用金沿用原本的）。 */
  reopenShift(businessDate: string): Promise<unknown> {
    return this.wait(this.http.post('/api/daily-shifts/reopen', { businessDate }, { headers: this.headers }));
  }
  /** 關班日結：staffId 是畫面選的關班人員，countedCash 是實際清點的現金。 */
  closeShift(body: { businessDate: string; staffId: number; countedCash: number; diffReason: string | null }): Promise<ShiftClosingSummary> {
    return this.wait(this.http.post<ShiftClosingSummary>('/api/daily-shifts/close', body, { headers: this.headers }));
  }
  config(): Promise<PosConfig> { return this.wait(this.http.get<PosConfig>('/api/config', { headers: this.headers })); }
  // 外送路線：geocode 與路線都由後端呼叫 HERE
  memberRoute(phone: string): Promise<DeliveryRoute> {
    return this.wait(this.http.get<DeliveryRoute>(`/api/members/${encodeURIComponent(phone)}/route`, { headers: this.headers }));
  }
  /** 地址 → 路線（只用於這張單，會員資料不變）。 */
  routeToAddress(address: string): Promise<DeliveryRoute> {
    return this.wait(this.http.post<DeliveryRoute>('/api/route/address', { address }, { headers: this.headers }));
  }
  routeTo(lat: number, lng: number): Promise<DeliveryRoute> {
    return this.wait(this.http.post<DeliveryRoute>('/api/route', { lat, lng }, { headers: this.headers }));
  }
  reverseGeocode(lat: number, lng: number): Promise<{ label: string | null }> {
    return this.wait(this.http.post<{ label: string | null }>('/api/geo/reverse', { lat, lng }, { headers: this.headers }));
  }
}

// 將網路錯誤與後端 message 轉成人能讀的提示，供頁面及彈窗共用。
export function errorMessage(error: unknown): string {
  if (error instanceof TimeoutError) return '等候回應逾時，請確認門市連線後重試。';
  if (error instanceof HttpErrorResponse) {
    if (error.status === 0) return '門市連線暫時中斷，請稍後重試。';
    if (typeof error.error?.message === 'string') return error.error.message;
    if (error.status === 401) return '帳號或密碼錯誤，或登入已逾時，請重新登入。';
  }
  return error instanceof Error ? error.message : '操作未完成，請稍後再試。';
}

export function hqFeatureError(error: unknown, feature: string): string {
  if (error instanceof HttpErrorResponse && error.status === 404) {
    return `目前的後端尚未提供${feature}。`;
  }
  return errorMessage(error);
}
