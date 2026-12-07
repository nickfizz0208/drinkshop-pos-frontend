import { NumpadButtonComponent } from './shared/numpad-button.component';
import { NumpadComponent } from './shared/numpad.component';
import { IconComponent } from './shared/icon.component';
import { Component, effect, inject, untracked } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ModalComponent } from './shared/modal.component';
import { COUNTER_VIEWS, PERSONAL_VIEWS, STORE_LEVELS, UiStateService, VIEW_TITLES, WAREHOUSE_TAB_LABELS, WAREHOUSE_VIEWS, WorkspaceView } from './shared/ui-state.service';
import { PosApiService, errorMessage } from './services/pos-api.service';
import { money, Staff } from './models/pos';
import { ShiftClosingSummary, ShiftStatus } from './models/time-clock';
import { ClockRecord } from './models/time-clock';
import { StaffOption } from './models/schedule';
import { PosComponent } from './features/pos/pos.component';
import { PosStateService } from './features/pos/pos-state.service';
import { OrdersComponent } from './features/orders/orders.component';
import { OrdersStateService } from './features/orders/orders-state.service';
import { StoreOpsComponent } from './features/store-ops/store-ops.component';
import { StoreOpsStateService } from './features/store-ops/store-ops-state.service';
import { TimeTrackerComponent } from './time-tracker/time-tracker.component';
import { ScheduleShiftComponent } from './schedule-shift/schedule-shift.component';
import { CheckListComponent } from './check-list/check-list.component';
import { InventoryCountComponent } from './features/inventory-count/inventory-count.component';
import { SaleStatusComponent } from './features/sale-status/sale-status.component';
import { RecipesComponent } from './features/recipes/recipes.component';
import { SALE_EDIT_LEVELS } from './features/sale-status/sale-status-state.service';
import { MaterialConsumptionComponent } from './features/material-consumption/material-consumption.component';
import { HqReportComponent } from './features/hq-report/hq-report.component';
import { StoreAdminComponent } from './features/store-admin/store-admin.component';
import { MaterialAdminComponent } from './features/material-admin/material-admin.component';
import { ToppingAdminComponent } from './features/topping-admin/topping-admin.component';
import { RuleAdminComponent } from './features/rule-admin/rule-admin.component';
import { PrepBatchComponent } from './features/prep-batch/prep-batch.component';
import { ShiftCashComponent } from './features/orders/shift-cash.component';
import { PurchaseComponent } from './features/purchase/purchase.component';
import { HqPurchaseComponent } from './features/purchase/hq-purchase.component';
import { WithdrawalComponent } from './features/withdrawal/withdrawal.component';
import { StockOverviewComponent } from './features/warehouse/stock-overview.component';
import { MovementLogComponent } from './features/warehouse/movement-log.component';
import { StoreManageComponent } from './features/store-manage/store-manage.component';
import { WarehouseHandoffService } from './features/warehouse/warehouse-handoff.service';
import { CashierStateService } from './features/pos/cashier-state.service';

/** 總部帳號看不到的門市頁面。 */
/** 只有總部帳號能用的頁面。 */
const HQ_ONLY_VIEWS: WorkspaceView[] = ['hq-report', 'store-admin', 'hq-inventory', 'hq-preps', 'hq-toppings', 'hq-rules', 'hq-purchase'];
const HQ_HIDDEN_VIEWS: WorkspaceView[] = ['time-tracker', 'schedule', 'checklist', 'inventory-count', 'material-consumption', 'prep', 'purchase', 'withdrawal', 'stock', 'movements', 'store-manage', 'store-report'];

/**
 * 工作台外框：登入、登出、切頁，以及上方工具列的開班／關班。
 * 點餐、訂單、原料報廢回報依 feature 分開維護；打卡、班表、檢核表是獨立元件。
 */
@Component({
  selector: 'app-root',
  imports: [NumpadButtonComponent, NumpadComponent, IconComponent, FormsModule, ModalComponent, PosComponent, OrdersComponent, StoreOpsComponent,
    TimeTrackerComponent, ScheduleShiftComponent, CheckListComponent, InventoryCountComponent, SaleStatusComponent, MaterialConsumptionComponent,
    RecipesComponent, HqReportComponent, StoreAdminComponent, MaterialAdminComponent, ToppingAdminComponent, RuleAdminComponent, PrepBatchComponent,
    ShiftCashComponent, PurchaseComponent, HqPurchaseComponent, WithdrawalComponent, StockOverviewComponent, MovementLogComponent, StoreManageComponent],
  templateUrl: './app.component.html',
  styleUrl: './app.component.scss'
})
export class AppComponent {
  readonly api = inject(PosApiService);
  readonly ui = inject(UiStateService);
  private readonly pos = inject(PosStateService);
  private readonly orders = inject(OrdersStateService);
  private readonly store = inject(StoreOpsStateService);
  private readonly handoff = inject(WarehouseHandoffService);
  readonly cashiers = inject(CashierStateService);
  // ---- 收銀員（070）：POS 前台上方選目前收銀的人（目前在班、要本人的打卡密碼） ----
  cashierOpen = false;
  cashierPick: number | null = null;
  cashierPin = '';
  cashierError = '';
  cashierSaving = false;
  async openCashier(): Promise<void> {
    if (this.ui.busy) return;
    this.cashierError = ''; this.cashierPin = ''; this.cashierPick = null; this.cashierOpen = true;
    await this.cashiers.refresh();
    const list = this.cashiers.state?.onDuty ?? [];
    if (list.length === 1 && list[0].staffId !== this.cashiers.cashier?.staffId) this.cashierPick = list[0].staffId;
  }
  closeCashier(): void { if (!this.cashierSaving) { this.cashierOpen = false; this.cashierPin = ''; } }
  async confirmCashier(): Promise<void> {
    if (this.cashierSaving) return;
    if (this.cashierPick === null) { this.cashierError = '請選擇收銀員'; return; }
    if (!/^[0-9]{4,6}$/.test(this.cashierPin)) { this.cashierError = '請輸入 4～6 位數的打卡密碼'; return; }
    this.cashierSaving = true; this.cashierError = '';
    try {
      await this.cashiers.set(this.cashierPick, this.cashierPin);
      this.cashierOpen = false;
      this.ui.notice = `收銀員已更換為 ${this.cashiers.cashier?.name ?? ''}。`;
    } catch (error) { this.cashierError = errorMessage(error); }
    finally { this.cashierSaving = false; this.cashierPin = ''; }
  }
  readonly money = money;
  cashReviewOpen = false;

  /** 橫幅上的頁面標題：倉庫的分頁統一叫「倉庫」（只有一個分頁時用那一頁的名稱）。 */
  get pageTitle(): string { return this.inWarehouse ? this.warehouseLabel : VIEW_TITLES[this.ui.view]; }

  // ---- 倉庫（068）：庫存總覽、取料、進貨、盤點、報廢、異動紀錄、消耗分析 ----
  readonly warehouseTabLabels = WAREHOUSE_TAB_LABELS;
  /** 庫存總覽、帳面異動紀錄：只限店長。 */
  get stockAllowed(): boolean { return this.api.staff()?.level === 'MANAGER'; }
  /** 店面管理（069）：自動關店時間、員工帳號，只限店長。 */
  get storeManageAllowed(): boolean { return this.api.staff()?.level === 'MANAGER'; }
  /** 門市營收：只限店長，看自己店（和總部營運報表同格式）。 */
  get storeReportAllowed(): boolean { return this.api.staff()?.level === 'MANAGER'; }
  warehouseAllowed(view: WorkspaceView): boolean {
    switch (view) {
      case 'stock': case 'movements': return this.stockAllowed;
      case 'withdrawal': return this.withdrawalAllowed;
      case 'purchase': return this.purchaseAllowed;
      case 'inventory-count': return this.personalStoreAllowed;
      case 'store': return this.storeAllowed;
      case 'material-consumption': return this.consumptionAllowed;
      default: return false;
    }
  }
  /** 這個帳號看得到的倉庫分頁（POS 後台只有取料；店員是盤點、報廢；店長全部）。 */
  get warehouseTabs(): WorkspaceView[] { return WAREHOUSE_VIEWS.filter(v => this.warehouseAllowed(v)); }
  get inWarehouse(): boolean { return WAREHOUSE_VIEWS.includes(this.ui.view); }
  /** 選單上的名稱：只有一個分頁時直接叫那一頁（例如 POS 後台的「取料登記」）。 */
  get warehouseLabel(): string { const tabs = this.warehouseTabs; return tabs.length === 1 ? VIEW_TITLES[tabs[0]] : '倉庫'; }
  private lastWarehouseView: WorkspaceView | null = null;
  /** 點選單的「倉庫」：回到上次看的分頁，沒有就第一個。 */
  openWarehouse(): void {
    const tabs = this.warehouseTabs;
    if (!tabs.length) return;
    void this.switchView(this.lastWarehouseView && tabs.includes(this.lastWarehouseView) ? this.lastWarehouseView : tabs[0]);
  }
  get todayLabel(): string { return new Intl.DateTimeFormat('zh-TW', { timeZone: 'Asia/Taipei', month: 'long', day: 'numeric', weekday: 'long' }).format(new Date()); }

  /** 門市 POS 前台共用帳號：點餐收銀、訂單管理、開關班、停售管理。 */
  get isPos(): boolean { return this.api.staff()?.level === 'POS'; }
  /** 門市 POS 後台共用帳號（066）：打卡、停售管理、備料、外送點餐。 */
  get isPosBack(): boolean { return this.api.staff()?.level === 'POS_BACK'; }
  /** 原料報廢回報只限店員、店長的個人帳號；其他帳號選單不顯示、也切不過去。 */
  get storeAllowed(): boolean { return STORE_LEVELS.includes(this.api.staff()?.level ?? ''); }
  /** 停售管理只限門市 POS 前台、POS 後台、店長；其他帳號選單不顯示、也切不過去。 */
  get saleAllowed(): boolean { return SALE_EDIT_LEVELS.includes(this.api.staff()?.level ?? ''); }
  /** 物料消耗只限店長帳號（總部帳號也拿掉了）；其他帳號選單不顯示、也切不過去。 */
  get consumptionAllowed(): boolean { return this.api.staff()?.level === 'MANAGER'; }
  /** 進貨申請（065）只限店長；總部在「進貨審核」處理。 */
  get purchaseAllowed(): boolean { return this.api.staff()?.level === 'MANAGER'; }
  /** 取料登記（067）：POS 後台（選拿的人）與店長。 */
  get withdrawalAllowed(): boolean { const level = this.api.staff()?.level; return level === 'POS_BACK' || level === 'MANAGER'; }
  /** 總部營運報表只限 HQ 總部帳號；其他帳號選單不顯示、也切不過去。 */
  get isHq(): boolean { return this.api.staff()?.level === 'HQ'; }
  /** 打卡：POS 後台與個人門市帳號可用（POS 前台與總部不顯示）。 */
  get clockAllowed(): boolean { return !this.isHq && !this.isPos; }
  /** 班表、檢核表、盤點：個人門市帳號（店員、店長）可用，POS 前台／後台與總部不顯示。 */
  get personalStoreAllowed(): boolean { return !this.isHq && !this.isPos && !this.isPosBack; }
  /** 備料：POS 後台與個人門市帳號可用（POS 前台與總部不顯示）。 */
  get prepAllowed(): boolean { return !this.isHq && !this.isPos; }
  /** 點餐／外送點餐：POS 前台（點餐收銀）與 POS 後台（外送點餐）可用。 */
  get posOrderingAllowed(): boolean { const staff = this.api.staff(); return this.ui.preview || !staff || staff.level === 'POS' || staff.level === 'POS_BACK'; }
  /** 總部帳號不用門市的打卡、班表、檢核表、盤點、備料：選單不顯示、也切不過去。 */
  private hiddenForHq(view: WorkspaceView): boolean { return this.isHq && HQ_HIDDEN_VIEWS.includes(view); }
  /** 配方（飲品）：只限總部帳號查看與編輯；其餘帳號不顯示（訂單管理的「看配方」不受影響）。 */
  get canViewRecipes(): boolean { return !this.ui.preview && this.isHq; }
  /** 訂單管理與開關班：只有 POS 前台可用。 */
  /** 橫幅顯示的分店（052）：總部帳號顯示「總部」；舊的登入資料還沒有分店時不顯示。 */
  storeLabel(staff: Staff): string {
    if (staff.level === 'HQ') return '總部';
    return staff.storeName ?? '';
  }
  get counterAllowed(): boolean { const staff = this.api.staff(); return this.ui.preview || !staff || staff.level === 'POS'; }

  // ---- 開班／關班：做在上方工具列，只有 POS 帳號看得到。只鎖點餐收銀與訂單管理，其他功能不受影響 ----
  shiftStatus: ShiftStatus | null = null;   // null＝還沒查到（載入中或查詢失敗）
  businessDate = '';                        // 今天的營業日（後端決定）
  shiftLoading = false;
  staffOptions: StaffOption[] = [];         // 開班人員候選（在職員工，不含 POS 帳號）
  todayRecords: ClockRecord[] = [];         // 今日打卡紀錄（用來篩選目前在班的關班人員候選）
  shiftModal: 'open' | 'close' | 'reopen' | null = null;
  shiftError = '';
  openerId: number | null = null;
  pettyCash: number | null = 2000;          // 零用金預設 2000，可修改
  closerId: number | null = null;
  countedCash: number | null = null;
  diffReason = '';
  closeSummary: ShiftClosingSummary | null = null;   // 關班後在彈窗顯示日結結果
  /** POS 帳號在開班前（或已關班）鎖住點餐收銀與訂單管理；工時、排班、檢核表照常使用。 */
  /** 還沒開班（或已關班）時鎖住：前台的點餐；後台的外送點餐與打卡（066 打卡移到後台）。 */
  get shiftLocked(): boolean {
    if (this.shiftStatus === 'OPEN') return false;
    if (this.isPos) return this.ui.view === 'pos';
    if (this.isPosBack) return this.ui.view === 'pos' || this.ui.view === 'time-tracker';
    return false;
  }
  /** 目前在班中的員工清單（關班時只能選擇在班人員）。 */
  get onDutyStaff(): StaffOption[] {
    const seen = new Set<number>();
    const list: StaffOption[] = [];
    for (const r of this.todayRecords) {
      if (!r.onDuty || r.businessDate !== this.businessDate || seen.has(r.staffId)) continue;
      seen.add(r.staffId);
      const found = this.staffOptions.find(s => s.staffId === r.staffId);
      list.push(found ?? { staffId: r.staffId, name: r.staffName ?? `員工 #${r.staffId}`, level: 'STAFF' });
    }
    return list;
  }
  staffNameOf(id: number | null | undefined): string {
    return this.staffOptions.find(s => s.staffId === id)?.name
      ?? this.todayRecords.find(r => r.staffId === id)?.staffName ?? '';
  }
  /** 工具列顯示的班次狀態。 */
  get shiftLabel(): string {
    if (this.shiftStatus === 'OPEN') return '營業中';
    return this.shiftStatus === 'CLOSED' ? '已關班' : this.shiftStatus === 'NONE' ? '未開班' : this.shiftLoading ? '確認中…' : '狀態未知';
  }

  constructor() {
    // 重新整理頁面後，token 還有效就直接恢復登入，不用重新輸入密碼。
    if (this.api.staff()) void this.resumeSession();
    // token 過期或帳號被停用時，任何 API 回 401 都會清掉登入（auth.interceptor），這裡把畫面一起還原並請員工重新登入。
    // 只處理「原本登入中 → 變成登出」的情況；員工自己按登出時畫面已先還原成預覽，不會重複處理。
    let wasLoggedIn = this.api.staff() !== null;
    effect(() => {
      const loggedIn = this.api.staff() !== null;
      if (wasLoggedIn && !loggedIn) untracked(() => { if (!this.ui.preview) this.sessionExpired(); });
      wasLoggedIn = loggedIn;
    });
  }

  async loadShift(): Promise<void> {
    this.shiftLoading = true;
    try {
      const [today, staff] = await Promise.all([this.api.shiftToday(), this.api.staffOptions()]);
      this.shiftStatus = today.shiftStatus; this.businessDate = today.businessDate;
      this.todayRecords = today.records ?? []; this.staffOptions = staff;
      if (this.isPos) void this.cashiers.refresh();
    } catch (error) { this.shiftStatus = null; this.ui.error = errorMessage(error); }
    finally { this.shiftLoading = false; }
  }

  openShiftModal(kind: 'open' | 'close' | 'reopen'): void {
    if (this.ui.busy) return;
    this.shiftError = ''; this.closeSummary = null; this.shiftModal = kind;
    if (kind === 'open') { this.openerId = null; this.pettyCash = 2000; }
    else if (kind === 'close') {
      this.closerId = null; this.countedCash = null; this.diffReason = '';
      void this.loadShift();
    }
  }
  closeShiftModal(): void { if (!this.ui.busy) { this.shiftModal = null; this.closeSummary = null; } }

  async openShift(): Promise<void> {
    if (this.ui.busy) return;
    if (this.openerId === null) { this.shiftError = '請選擇開班人員'; return; }
    if (this.pettyCash === null || this.pettyCash < 0) { this.shiftError = '請填寫零用金（0 以上）'; return; }
    const opener = this.staffNameOf(this.openerId);
    this.ui.busy = true; this.shiftError = '';
    try {
      await this.api.openShift({ businessDate: this.businessDate, staffId: this.openerId, pettyCash: this.pettyCash, rolesJson: '[]' });
      this.shiftModal = null;
      await this.loadShift();
      this.ui.notice = `已開班，開班人員：${opener}`;
    } catch (error) {
      this.shiftError = errorMessage(error);
      await this.loadShift();   // 例如別台機器剛開班（409），重新確認狀態
      if (this.shiftStatus !== 'NONE') this.shiftModal = null;
    } finally { this.ui.busy = false; }
    await this.refreshAfterShiftChange();
  }

  /** 重新開班：取消今天的關班，接續營業。 */
  async reopenShift(): Promise<void> {
    if (this.ui.busy) return;
    this.ui.busy = true; this.shiftError = '';
    try {
      await this.api.reopenShift(this.businessDate);
      this.shiftModal = null;
      await this.loadShift();
      this.ui.notice = '已重新開班，繼續今日營業。';
    } catch (error) {
      this.shiftError = errorMessage(error);
      await this.loadShift();
      if (this.shiftStatus !== 'CLOSED') this.shiftModal = null;
    } finally { this.ui.busy = false; }
    await this.refreshAfterShiftChange();
  }

  async closeShift(): Promise<void> {
    if (this.ui.busy) return;
    if (this.closerId === null) { this.shiftError = '請選擇關班人員'; return; }
    if (this.todayRecords.length > 0 && !this.onDutyStaff.some(s => s.staffId === this.closerId)) {
      this.shiftError = '所選關班人員目前不在班，請選擇在班人員，或先完成上班打卡'; return;
    }
    if (this.countedCash === null || this.countedCash < 0) { this.shiftError = '請填寫實際清點的現金（0 以上）'; return; }
    // 本機還有送出但結果不明的訂單時不能關班，否則那筆訂單可能落在已日結的營業日
    if (this.pos.pending) { this.shiftError = '本機尚有待確認的送單結果，請先返回點餐頁面確認後再行關班。'; return; }
    this.ui.busy = true; this.shiftError = '';
    try {
      this.closeSummary = await this.api.closeShift({ businessDate: this.businessDate, staffId: this.closerId,
        countedCash: this.countedCash, diffReason: this.diffReason.trim() || null });
      await this.loadShift();
      this.ui.notice = `已關班，關班人員：${this.staffNameOf(this.closerId)}`;
    } catch (error) {
      this.shiftError = errorMessage(error);
      await this.loadShift();
      if (this.shiftStatus !== 'OPEN') this.shiftModal = null;
    } finally { this.ui.busy = false; }
    await this.refreshAfterShiftChange();
  }

  /** 開班、關班後，正在看的頁面重新讀取，避免顯示舊的班次狀態。 */
  private async refreshAfterShiftChange(): Promise<void> {
    if (this.ui.view === 'orders' && !this.shiftLocked) await this.orders.loadOrders();
  }

  // 先驗證員工，再同時取菜單與規則；其中任一步失敗，就清除登入狀態。
  async login(): Promise<void> {
    if (this.ui.busy || !this.ui.username.trim() || !this.ui.password) return;
    this.ui.busy = true; this.ui.modalError = '';
    try {
      await this.api.login(this.ui.username.trim(), this.ui.password);
      await this.enterSession();
    } catch (error) {
      // 菜單已載入一半才失敗時，畫面也要一起還原，不能停在「已登入」的樣子
      if (this.ui.preview) this.api.logout(); else this.resetSession();
      this.ui.modalError = errorMessage(error);
    }
    finally { this.ui.busy = false; }
  }
  private async resumeSession(): Promise<void> {
    this.ui.busy = true;
    try {
      await this.api.refreshStaff();
      await this.enterSession();
    }
    // 恢復失敗會回到登入畫面，錯誤顯示在登入表單上
    catch (error) { this.resetSession(); this.ui.modalError = errorMessage(error); }
    finally { this.ui.busy = false; }
  }
  private sessionExpired(): void {
    this.resetSession();
    this.ui.openLogin(); this.ui.modalError = '登入已逾時或帳號已停用，請重新登入。';
  }
  // 登入成功（或重新整理後恢復登入）：載入菜單與規則，依帳號種類進入對應畫面。
  private async enterSession(): Promise<void> {
    const [menu, rules] = await Promise.all([this.api.menu(), this.api.rules()]);
    this.pos.menu = menu; this.pos.rules = rules; this.ui.preview = false; this.pos.category = '';
    this.pos.cart = []; this.pos.pending = null; this.pos.lastOrder = null;
    this.pos.restorePending();
    this.pos.syncSource();   // 066：前台只接外帶、後台只接預約與外送
    this.ui.loginOpen = false; this.ui.password = ''; this.ui.error = '';
    if (this.isPos) {
      // POS 前台共用帳號：只留點餐收銀、訂單管理、停售管理
      if (!['pos', 'orders', 'sale-status'].includes(this.ui.view)) this.ui.view = 'pos';
      await this.loadShift();
      if (this.shiftLocked) this.ui.notice = this.shiftStatus === 'NONE' ? '登入成功。點餐與訂單功能需先開班。' : '';
      else this.ui.notice = this.pos.pending ? '偵測到前次待確認的訂單，請繼續確認送單結果。' : '登入成功，已載入門市菜單。';
      if (this.ui.view === 'orders' && !this.shiftLocked) await this.orders.loadOrders();
    } else if (this.isPosBack) {
      // POS 後台共用帳號：打卡、停售管理、備料、取料登記、外送點餐
      if (!['time-tracker', 'sale-status', 'prep', 'withdrawal', 'pos'].includes(this.ui.view)) this.ui.view = 'time-tracker';
      await this.loadShift();
      this.ui.notice = '登入成功（門市 POS 後台）。';
    } else {
      // 個人帳號不能點餐、看訂單與日結，直接進工時管理
      if (COUNTER_VIEWS.includes(this.ui.view) || (this.ui.view === 'sale-status' && !this.saleAllowed)
        || (this.ui.view === 'store' && !this.storeAllowed)
        || (this.ui.view === 'material-consumption' && !this.consumptionAllowed)
        || (this.ui.view === 'purchase' && !this.purchaseAllowed)
        || (this.ui.view === 'withdrawal' && !this.withdrawalAllowed)
        || ((this.ui.view === 'stock' || this.ui.view === 'movements') && !this.stockAllowed)
        || (this.ui.view === 'store-manage' && !this.storeManageAllowed)
        || (this.ui.view === 'store-report' && !this.storeReportAllowed)
        || (this.ui.view === 'recipes' && !this.canViewRecipes)
        || (HQ_ONLY_VIEWS.includes(this.ui.view) && !this.isHq)) this.ui.view = 'time-tracker';
      // 總部帳號沒有門市的打卡、班表、檢核表、盤點，直接進總部營運報表
      if (this.hiddenForHq(this.ui.view)) this.ui.view = 'hq-report';
      this.ui.notice = '登入成功。點餐收銀與訂單管理請使用門市 POS 帳號。';
    }
  }
  logout(): void {
    if (this.ui.busy) return;
    this.resetSession();
  }
  private resetSession(): void {
    this.cashReviewOpen = false;
    this.api.logout(); this.pos.reset(); this.orders.reset(); this.store.reset(); this.handoff.reset(); this.lastWarehouseView = null;
    this.cashiers.reset(); this.cashierOpen = false;
    this.ui.preview = true; this.ui.loginOpen = false; this.ui.password = '';
    this.ui.error = ''; this.ui.notice = ''; this.ui.view = 'pos';
    this.shiftStatus = null; this.businessDate = ''; this.staffOptions = []; this.todayRecords = []; this.shiftModal = null; this.closeSummary = null;
  }
  async switchView(view: WorkspaceView): Promise<void> {
    if (view === 'recipes' && !this.canViewRecipes) return;
    if (view === 'pos' && !this.posOrderingAllowed) return;
    if (view === 'orders' && !this.counterAllowed) return;
    if (view === 'time-tracker' && !this.clockAllowed) return;
    if ((view === 'schedule' || view === 'checklist' || view === 'inventory-count') && !this.personalStoreAllowed) return;
    if (view === 'prep' && !this.prepAllowed) return;
    if (view === 'sale-status' && !this.saleAllowed) return;
    if (view === 'store' && !this.storeAllowed) return;
    if (view === 'material-consumption' && !this.consumptionAllowed) return;
    if (view === 'purchase' && !this.purchaseAllowed) return;
    if (view === 'withdrawal' && !this.withdrawalAllowed) return;
    if ((view === 'stock' || view === 'movements') && !this.stockAllowed) return;
    if (view === 'store-manage' && !this.storeManageAllowed) return;
    if (view === 'store-report' && !this.storeReportAllowed) return;
    if (HQ_ONLY_VIEWS.includes(view) && !this.isHq) return;
    if (this.hiddenForHq(view)) return;
    if (!this.ui.navigate(view)) return;
    if (WAREHOUSE_VIEWS.includes(view)) this.lastWarehouseView = view;
    if (view === 'pos') void this.refreshMenu();
    if (view === 'orders' && !this.ui.preview && !this.shiftLocked) await this.orders.loadOrders();
  }
  /**
   * 每次回到點餐收銀都重新讀菜單：售完管理改過（不論在哪台機器改）都會馬上反映。
   * 讀不到就沿用目前的菜單，不打擾員工；售完的品項送單時後端也會擋。
   */
  private async refreshMenu(): Promise<void> {
    if (this.ui.preview || (!this.isPos && !this.isPosBack)) return;
    try {
      const menu = await this.api.menu();
      if (menu?.products && menu?.toppings && !this.ui.preview) this.pos.menu = menu;
    } catch { /* 沿用目前的菜單 */ }
  }
}
