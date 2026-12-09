import { TestBed } from '@angular/core/testing';
import { signal } from '@angular/core';
import { HttpErrorResponse } from '@angular/common/http';
import { AppComponent } from './app.component';
import { OrdersComponent } from './features/orders/orders.component';
import { PosStateService } from './features/pos/pos-state.service';
import { OrdersStateService } from './features/orders/orders-state.service';
import { UiStateService } from './shared/ui-state.service';
import { PosApiService } from './services/pos-api.service';
import { PREVIEW_MENU, PREVIEW_RULES } from './services/preview-menu';
import { Order, Staff } from './models/pos';
import { RecipeDetail } from './models/recipe';
import { TimeoutError } from 'rxjs';

const ORDER: Order = { order_id: 8, order_no: 'test', business_date: '2026-10-28', source: 'TAKE_OUT', payment: 'CASH', total: 25, status: 'PENDING', created_at: '2026-10-28T10:00:00', received_cash: 100, change_cash: 75, note: '', items: [] };

describe('POS 工作台', () => {
  let app: AppComponent;
  let pos: PosStateService;
  let orders: OrdersStateService;
  let ui: UiStateService;
  let api: jasmine.SpyObj<PosApiService>;
  const staff = signal<Staff | null>(null);
  beforeEach(async () => {
    sessionStorage.clear(); staff.set(null);
    api = jasmine.createSpyObj<PosApiService>('PosApiService', ['login', 'logout', 'refreshStaff', 'menu', 'rules', 'orders', 'order', 'create', 'collect', 'status', 'statusAll', 'completeOrder', 'cancel', 'upload', 'photo', 'shiftToday', 'staffOptions', 'openShift', 'shift', 'closeShift', 'reopenShift', 'recipes', 'recipe', 'updateRecipe', 'recipeMaterialOptions'], { staff });
    api.refreshStaff.and.resolveTo();
    api.recipeMaterialOptions.and.resolveTo([]);
    api.menu.and.resolveTo(PREVIEW_MENU); api.rules.and.resolveTo(PREVIEW_RULES); api.orders.and.resolveTo([]);
    api.login.and.callFake(async () => { staff.set({ staffId: 3, username: 'test', name: '門市 POS', level: 'POS' }); });
    api.logout.and.callFake(() => staff.set(null));
    api.shiftToday.and.resolveTo({ businessDate: '2026-11-06', shiftStatus: 'OPEN', records: [], canViewAll: false });
    api.staffOptions.and.resolveTo([]); api.shift.and.resolveTo({ businessDate: '2026-11-06', status: 'OPEN', openedBy: 7, openedAt: '2026-11-06T09:05:00', closedBy: null, closedAt: null, pettyCash: 2000, expectedCash: null, countedCash: null, diffReason: null, revenueByPayment: null, cups: null, rolesJson: '[]' });
    await TestBed.configureTestingModule({ imports: [AppComponent], providers: [{ provide: PosApiService, useValue: api }] }).compileComponents();
    app = TestBed.createComponent(AppComponent).componentInstance;
    pos = TestBed.inject(PosStateService); orders = TestBed.inject(OrdersStateService); ui = TestBed.inject(UiStateService);
  });
  afterEach(() => sessionStorage.clear());
  function addTea(qty = 1): void { pos.openProduct(PREVIEW_MENU.products[0]); pos.selection.qty = qty; pos.addToCart(); }
  async function signIn(): Promise<void> { ui.username = 'test'; ui.password = 'example'; await app.login(); }

  it('回到點餐收銀會重新讀菜單：停售的飲品、加料馬上消失；讀不到就沿用原菜單', async () => {
    // 066：POS 前台只有點餐、訂單、售完，從售完管理切回點餐
    await signIn(); await app.switchView('sale-status');
    const stopped = { products: PREVIEW_MENU.products.slice(1), toppings: [] };
    api.menu.and.resolveTo(stopped);
    await app.switchView('pos'); await Promise.resolve(); await Promise.resolve();
    expect(pos.menu).toBe(stopped);
    expect(pos.toppingsText([PREVIEW_MENU.toppings[0].topping_id])).toBe('（已售完的加料）');
    api.menu.and.rejectWith(new Error('offline'));
    await app.switchView('sale-status'); await app.switchView('pos'); await Promise.resolve(); await Promise.resolve();
    expect(pos.menu).toBe(stopped); expect(ui.error).toBe('');
  });
  it('奶茶、鮮奶頁在 main 飲品後面排出組合（046）：點了就先加好一份料，第一份免費', () => {
    pos.menu = { ...PREVIEW_MENU,
      products: PREVIEW_MENU.products.map(p => p.product_id === 3 ? { ...p, main: true } : p),
      toppings: PREVIEW_MENU.toppings.map(t => t.topping_id === 1 ? { ...t, free: true } : t) };
    pos.category = '奶茶';
    expect(pos.entries.map(e => e.name)).toEqual(['經典奶茶', '珍珠經典奶茶', '珍珠奶茶']);
    pos.openEntry(pos.entries[1]);
    expect(pos.product?.product_id).toBe(3);
    expect(pos.selection.toppingIds).toEqual([1]);
    expect(pos.selectedUnitCents).toBe(4000);
    expect(pos.freeToppingText).toBe('珍珠首份免費');
    pos.addTopping(1);
    expect(pos.selectedToppingsPrice).toBe(10);
    pos.category = '茶類';
    expect(pos.entries.map(e => e.name)).toEqual(['茉香綠茶', '經典紅茶']);   // 茶類沒有組合
  });

  it('芝芝頁自動組出「芝芝＋飲品」：茶類、奶茶、鮮奶的 main 飲品各一張，照加料價收費；組合跟著主打設定浮動', () => {
    const cheese = { topping_id: 11, name: '芝芝', price: 20, max_qty: 1, free: false };
    const base = PREVIEW_MENU.products.filter(p => p.category !== '芝芝');
    pos.menu = { ...PREVIEW_MENU,
      products: base.map(p => [1, 3].includes(p.product_id) ? { ...p, main: true } : p),
      toppings: [...PREVIEW_MENU.toppings, cheese] };
    // 芝芝分類沒有自己的飲品，組得出組合就照樣顯示
    expect(pos.categories).toContain('芝芝');
    pos.category = '芝芝';
    expect(pos.entries.map(e => e.name)).toEqual(['芝芝經典紅茶', '芝芝經典奶茶']);
    pos.openEntry(pos.entries[1]);
    expect(pos.product?.product_id).toBe(3);
    expect(pos.selection.toppingIds).toEqual([11]);
    expect(pos.selectedToppingsPrice).toBe(20);                 // 芝芝不是首份免費
    // 主打拿掉：組合跟著少一張；芝芝停售：沒有組合，芝芝頁也不顯示
    pos.menu = { ...pos.menu, products: pos.menu.products.map(p => p.product_id === 1 ? { ...p, main: false } : p) };
    expect(pos.entries.map(e => e.name)).toEqual(['芝芝經典奶茶']);
    pos.menu = { ...pos.menu, toppings: PREVIEW_MENU.toppings };
    expect(pos.categories).not.toContain('芝芝');
  });

  it('操作成功的提示幾秒後自動消失', () => {
    jasmine.clock().install();
    try {
      ui.notice = '已儲存售完設定。'; expect(ui.notice).toBe('已儲存售完設定。');
      jasmine.clock().tick(3900); expect(ui.notice).toBe('已儲存售完設定。');
      jasmine.clock().tick(200); expect(ui.notice).toBe('');
    } finally { jasmine.clock().uninstall(); }
  });
  it('沒有登入只顯示登入畫面，看不到工作台；登入後進入工作台，登出又回到登入畫面', async () => {
    const fixture = TestBed.createComponent(AppComponent); app = fixture.componentInstance; fixture.detectChanges();
    const el = fixture.nativeElement as HTMLElement;
    expect(el.querySelector('.login-screen')).not.toBeNull();
    expect(el.querySelector('.workspace')).toBeNull(); expect(el.querySelectorAll('.rail-link').length).toBe(0);
    expect(el.querySelector('app-pos')).toBeNull(); expect(api.orders).not.toHaveBeenCalled();
    const submit = el.querySelector('.login-submit') as HTMLButtonElement;
    expect(submit.disabled).toBeTrue();
    await signIn(); fixture.detectChanges();
    expect(el.querySelector('.login-screen')).toBeNull(); expect(el.querySelector('app-pos')).not.toBeNull();
    app.logout(); fixture.detectChanges();
    expect(el.querySelector('.login-screen')).not.toBeNull(); expect(el.querySelector('.workspace')).toBeNull();
  });
  it('登入失敗留在登入畫面並顯示原因', async () => {
    api.login.and.rejectWith(new HttpErrorResponse({ status: 401, error: { message: '帳號或密碼錯誤' } }));
    const fixture = TestBed.createComponent(AppComponent); app = fixture.componentInstance;
    await signIn(); fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('.login-screen')).not.toBeNull();
    expect(fixture.nativeElement.querySelector('.login-card .alert.error')?.textContent).toBeTruthy();
  });
  it('個人帳號登入後直接進工時管理，不能切到點餐、訂單', async () => {
    api.login.and.callFake(async () => { staff.set({ staffId: 4, username: 'clerk', name: '一般員工', level: 'STAFF' }); });
    await signIn();
    expect(ui.view).toBe('time-tracker'); expect(app.counterAllowed).toBeFalse();
    await app.switchView('pos'); expect(ui.view).toBe('time-tracker');
    await app.switchView('orders'); expect(ui.view).toBe('time-tracker');
    expect(api.orders).not.toHaveBeenCalled();
  });
  it('POS 帳號未開班時鎖住功能，從上方工具列選開班人員開班後才能使用', async () => {
    api.shiftToday.and.resolveTo({ businessDate: '2026-11-06', shiftStatus: 'NONE', records: [], canViewAll: false });
    api.staffOptions.and.resolveTo([{ staffId: 7, name: '王小明', level: 'STAFF' }]);
    api.openShift.and.callFake(async () => {
      api.shiftToday.and.resolveTo({ businessDate: '2026-11-06', shiftStatus: 'OPEN', records: [], canViewAll: false });
      api.shift.and.resolveTo({ businessDate: '2026-11-06', status: 'OPEN', openedBy: 7, openedAt: '2026-11-06T09:05:00', closedBy: null, closedAt: null, pettyCash: 2000, expectedCash: null, countedCash: null, diffReason: null, revenueByPayment: null, cups: null, rolesJson: '[]' });
      return {};
    });
    const fixture = TestBed.createComponent(AppComponent); const page = fixture.componentInstance;
    ui.username = 'test'; ui.password = 'example'; await page.login(); fixture.detectChanges();
    const el = fixture.nativeElement as HTMLElement;
    expect(page.shiftLocked).toBeTrue();
    expect(el.querySelector('.shift-pill')?.textContent).toContain('未開班');
    expect(el.querySelector('.product-card')).toBeNull();
    const openButton = Array.from(el.querySelectorAll('.top-right button')).find(b => b.textContent?.trim() === '開班') as HTMLButtonElement;
    openButton.click(); fixture.detectChanges();
    expect(page.shiftModal).toBe('open');
    await page.openShift();
    expect(api.openShift).not.toHaveBeenCalled(); expect(page.shiftError).toBe('請選擇開班人員');
    page.openerId = 7; await page.openShift(); fixture.detectChanges();
    expect(api.openShift).toHaveBeenCalledWith({ businessDate: '2026-11-06', staffId: 7, pettyCash: 2000, rolesJson: '[]' });
    expect(page.shiftLocked).toBeFalse(); expect(page.shiftModal).toBeNull(); expect(ui.notice).toContain('王小明');
    expect(el.querySelector('.shift-pill')?.textContent?.trim()).toBe('營業中');
    expect(el.querySelector('.product-card')).not.toBeNull();
  });
  it('關班要選關班人員與清點現金，關班後顯示日結並鎖住功能', async () => {
    api.staffOptions.and.resolveTo([{ staffId: 7, name: '王小明', level: 'STAFF' }]);
    api.closeShift.and.callFake(async () => {
      api.shiftToday.and.resolveTo({ businessDate: '2026-11-06', shiftStatus: 'CLOSED', records: [], canViewAll: false });
      return { businessDate: '2026-11-06', status: 'CLOSED', pettyCash: 2000, totalRevenue: 500, totalWastageCost: 0, expectedCash: 2500, countedCash: 2450, diffAmount: -50, totalCups: 9, diffReason: null, costComplete: true, rawWastageEnabled: false };
    });
    await signIn();
    expect(app.shiftLocked).toBeFalse();
    app.openShiftModal('close');
    app.closerId = 7; await app.closeShift();
    expect(api.closeShift).not.toHaveBeenCalled(); expect(app.shiftError).toContain('清點的現金');
    app.countedCash = 2450; await app.closeShift();
    expect(api.closeShift).toHaveBeenCalledWith({ businessDate: '2026-11-06', staffId: 7, countedCash: 2450, diffReason: null });
    expect(app.closeSummary?.diffAmount).toBe(-50); expect(app.shiftModal).toBe('close');
    expect(app.shiftLocked).toBeTrue(); expect(app.shiftLabel).toBe('已關班');
    app.closeShiftModal(); expect(app.shiftModal).toBeNull();
  });
  it('本機還有送單結果待確認時，不能從工具列關班', async () => {
    api.staffOptions.and.resolveTo([{ staffId: 7, name: '王小明', level: 'STAFF' }]);
    await signIn();
    pos.pending = { requestId: 'x' } as never;
    app.openShiftModal('close'); app.closerId = 7; app.countedCash = 2000; await app.closeShift();
    expect(api.closeShift).not.toHaveBeenCalled(); expect(app.shiftError).toContain('待確認');
  });
  it('售完設定只有門市 POS 前後台、店長看得到；其他帳號選單不顯示、也切不過去', async () => {
    const fixture = TestBed.createComponent(AppComponent); app = fixture.componentInstance;
    await signIn(); fixture.detectChanges();
    const navText = [...fixture.nativeElement.querySelectorAll('.rail-link')].map((b: Element) => b.textContent?.trim()).join(' ');
    expect(navText).toContain('售完設定'); expect(app.saleAllowed).toBeTrue();
    staff.set({ staffId: 9, username: 'back-office', name: 'POS 後台', level: 'POS_BACK' });
    expect(app.saleAllowed).toBeTrue();
    await app.switchView('sale-status'); expect(ui.view).toBe('sale-status');
    for (const level of ['STAFF', 'TRAINEE', 'HQ']) {
      staff.set({ staffId: 4, username: 'clerk', name: '員工', level });
      expect(app.saleAllowed).toBeFalse();
      ui.view = 'time-tracker'; await app.switchView('sale-status'); expect(ui.view).toBe('time-tracker');
    }
    staff.set({ staffId: 5, username: 'boss', name: '店長', level: 'MANAGER' });
    expect(app.saleAllowed).toBeTrue();
    await app.switchView('sale-status'); expect(ui.view).toBe('sale-status');
  });
  it('原料報廢回報只限店員、店長；POS、新進、總部切不過去', async () => {
    await signIn();
    await app.switchView('store'); expect(ui.view).toBe('pos'); expect(app.storeAllowed).toBeFalse();
    for (const level of ['TRAINEE', 'HQ']) {
      staff.set({ staffId: 4, username: 'clerk', name: '員工', level }); ui.view = 'time-tracker';
      await app.switchView('store'); expect(ui.view).toBe('time-tracker');
    }
    for (const level of ['STAFF', 'MANAGER']) {
      staff.set({ staffId: 4, username: 'clerk', name: '員工', level }); ui.view = 'time-tracker';
      await app.switchView('store'); expect(ui.view).toBe('store');
    }
  });
  it('總部帳號看不到打卡、班表、檢核表、盤點、物料消耗、備料，也切不過去；店長照常可以', async () => {
    await signIn();
    staff.set({ staffId: 5, username: 'hq', name: '總部', level: 'HQ' }); ui.view = 'recipes';
    for (const view of ['time-tracker', 'schedule', 'checklist', 'inventory-count', 'material-consumption', 'prep'] as const) {
      await app.switchView(view); expect(ui.view).toBe('recipes');
    }
    expect(app.consumptionAllowed).toBeFalse();
    await app.switchView('hq-report'); expect(ui.view).toBe('hq-report');
    staff.set({ staffId: 6, username: 'boss', name: '店長', level: 'MANAGER' });
    for (const view of ['time-tracker', 'schedule', 'checklist', 'inventory-count', 'material-consumption', 'prep'] as const) {
      await app.switchView(view); expect(ui.view).toBe(view);
    }
  });
  it('倉庫（068）：庫存相關頁面收在同一個選單，依角色顯示分頁', async () => {
    await signIn();
    staff.set({ staffId: 6, username: 'boss', name: '店長', level: 'MANAGER' });
    expect(app.warehouseTabs).toEqual(['stock', 'withdrawal', 'purchase', 'inventory-count', 'store', 'movements', 'material-consumption']);
    expect(app.warehouseLabel).toBe('倉庫');
    app.openWarehouse(); await Promise.resolve(); expect(ui.view).toBe('stock'); expect(app.pageTitle).toBe('倉庫');
    await app.switchView('purchase'); ui.view = 'time-tracker';
    app.openWarehouse(); await Promise.resolve(); expect(ui.view).toBe('purchase'); // 回到上次看的分頁
    staff.set({ staffId: 4, username: 'clerk', name: '店員', level: 'STAFF' });
    expect(app.warehouseTabs).toEqual(['inventory-count', 'store']);
    ui.view = 'time-tracker';
    for (const view of ['stock', 'movements', 'purchase', 'withdrawal', 'material-consumption'] as const) {
      await app.switchView(view); expect(ui.view).toBe('time-tracker');
    }
    staff.set({ staffId: 7, username: 'back', name: 'POS 後台', level: 'POS_BACK' });
    expect(app.warehouseTabs).toEqual(['withdrawal']); expect(app.warehouseLabel).toBe('取料登記');
    staff.set({ staffId: 5, username: 'hq', name: '總部', level: 'HQ' });
    expect(app.warehouseTabs).toEqual([]);
  });
  it('店面管理（069）只限店長', async () => {
    await signIn();
    staff.set({ staffId: 6, username: 'boss', name: '店長', level: 'MANAGER' });
    expect(app.storeManageAllowed).toBeTrue();
    await app.switchView('store-manage'); expect(ui.view).toBe('store-manage'); expect(app.pageTitle).toBe('店面管理');
    for (const level of ['STAFF', 'POS', 'POS_BACK', 'HQ']) {
      staff.set({ staffId: 4, username: 'x', name: 'x', level });
      ui.view = 'time-tracker'; await app.switchView('store-manage'); expect(ui.view).toBe('time-tracker');
    }
  });
  it('未開班只鎖點餐，訂單、售完管理照常使用；POS 前台切不到打卡、班表、檢核表、備料、配方（066）', async () => {
    api.shiftToday.and.resolveTo({ businessDate: '2026-11-06', shiftStatus: 'NONE', records: [], canViewAll: false });
    await signIn();
    expect(app.shiftLocked).toBeTrue();
    for (const view of ['orders', 'sale-status'] as const) { await app.switchView(view); expect(ui.view).toBe(view); expect(app.shiftLocked).toBeFalse(); }
    expect(api.orders).toHaveBeenCalled();
    for (const view of ['time-tracker', 'schedule', 'checklist', 'prep', 'inventory-count', 'recipes'] as const) {
      await app.switchView(view); expect(ui.view).toBe('sale-status');
    }
    await app.switchView('pos'); expect(app.shiftLocked).toBeTrue();
  });
  it('關班後可以重新開班，接續營業', async () => {
    api.shiftToday.and.resolveTo({ businessDate: '2026-11-06', shiftStatus: 'CLOSED', records: [], canViewAll: false });
    api.reopenShift.and.callFake(async () => {
      api.shiftToday.and.resolveTo({ businessDate: '2026-11-06', shiftStatus: 'OPEN', records: [], canViewAll: false });
      return {};
    });
    await signIn();
    expect(app.shiftLocked).toBeTrue(); expect(app.shiftLabel).toBe('已關班');
    app.openShiftModal('reopen'); await app.reopenShift();
    expect(api.reopenShift).toHaveBeenCalledWith('2026-11-06');
    expect(app.shiftLocked).toBeFalse(); expect(app.shiftModal).toBeNull(); expect(ui.notice).toContain('重新開班');
  });
  it('登入後載入門市菜單，清除登入密碼與預覽購物車', async () => {
    addTea(); await signIn();
    expect(ui.preview).toBeFalse(); expect(ui.password).toBe(''); expect(pos.cart.length).toBe(0);
    expect(api.menu).toHaveBeenCalled();
  });
  it('點左上角品牌只回點餐頁，保留登入與購物車', async () => {
    const fixture = TestBed.createComponent(AppComponent);
    const page = fixture.componentInstance;
    ui.username = 'test'; ui.password = 'example'; await page.login();
    pos.openProduct(PREVIEW_MENU.products[0]); pos.selection.qty = 2; pos.addToCart();
    ui.view = 'orders'; fixture.detectChanges();
    const before = api.staff();
    const logo = fixture.nativeElement.querySelector('.brand-symbol') as HTMLButtonElement;
    expect(logo.getAttribute('href')).toBeNull();
    logo.click(); fixture.detectChanges();
    expect(ui.view).toBe('pos'); expect(ui.preview).toBeFalse();
    expect(api.staff()).toBe(before); expect(pos.cups).toBe(2);
    expect(api.logout).not.toHaveBeenCalled();
    expect(fixture.nativeElement.querySelector('.page-title')?.textContent).toContain('點餐收銀');
    expect(fixture.nativeElement.querySelector('app-pos')).not.toBeNull();
  });
  it('相同規格可合併多杯，包含加料計價並能修改杯數', () => {
    pos.openProduct(PREVIEW_MENU.products[0]); pos.addTopping(1); pos.selection.qty = 2; pos.addToCart();
    pos.openProduct(PREVIEW_MENU.products[0]); pos.addTopping(1); pos.addToCart();
    expect(pos.cart.length).toBe(1); expect(pos.cups).toBe(3); expect(pos.totalCents).toBe(10500);
    pos.quantity(pos.cart[0], -1); expect(pos.totalCents).toBe(7000);
  });
  it('同一種加料可以加兩份（預設上限 2，每份都算錢、顯示×2），第三份擋下；✕ 一次移除一份', () => {
    pos.openProduct(PREVIEW_MENU.products[0]);
    pos.addTopping(1); pos.addTopping(2); pos.addTopping(1);
    expect(pos.selection.toppingIds).toEqual([1, 2, 1]);
    expect(pos.selectedToppingsPrice).toBe(30); expect(pos.selectedUnitCents).toBe(5500);   // 中杯 25 ＋ 珍珠 10×2 ＋ 茶凍 10
    expect(pos.toppingsText(pos.selection.toppingIds)).toBe('珍珠×2、茶凍');
    expect(pos.addedToppings).toEqual([{ id: 1, name: '珍珠', qty: 2, price: 20 }, { id: 2, name: '茶凍', qty: 1, price: 10 }]);
    expect(pos.toppingReason(1)).toContain('最多可加 2 份');
    pos.addTopping(1); expect(pos.toppingCount(1)).toBe(2);
    pos.removeTopping(1); expect(pos.selection.toppingIds).toEqual([1, 2]);
  });
  it('客製選項（不用錢）：加入、不能重複、移除；不同客製不會合併成同一列，送單帶 optionIds', () => {
    pos.openProduct(PREVIEW_MENU.products[0]);
    pos.addOption(3); pos.addOption(4); pos.addOption(3);
    expect(pos.selection.optionIds).toEqual([3, 4]); expect(pos.optionReason(3)).toBe('已加入');
    expect(pos.optionsText(pos.selection.optionIds)).toBe('加梅子、不加梅子');
    expect(pos.selectedUnitCents).toBe(2500);
    pos.removeOption(4); expect(pos.addedOptions).toEqual([{ id: 3, name: '加梅子', qty: 1 }]);
    pos.addToCart();
    pos.openProduct(PREVIEW_MENU.products[0]); pos.addToCart();
    expect(pos.cart.length).toBe(2); expect(pos.cart[0].optionIds).toEqual([3]); expect(pos.cart[1].optionIds).toEqual([]);
  });
  it('每種加料的上限照資料庫 max_qty，一杯最多 5 份', () => {
    pos.menu = { ...PREVIEW_MENU, toppings: [{ topping_id: 1, name: '珍珠', price: 10, max_qty: 5 }, { topping_id: 2, name: '茶凍', price: 10, max_qty: 1 }] };
    pos.openProduct(PREVIEW_MENU.products[0]);
    pos.addTopping(2); expect(pos.toppingReason(2)).toContain('最多可加 1 份');
    for (let i = 0; i < 6; i++) pos.addTopping(1);
    expect(pos.selection.toppingIds.length).toBe(5); expect(pos.toppingCount(1)).toBe(4);
    expect(pos.toppingReason(1)).toContain('每杯最多可加 5 份');
  });
  it('茶凍切換熱飲會自動退選並顯示原因', () => {
    pos.openProduct(PREVIEW_MENU.products[0]); pos.addTopping(2); pos.choose('tempIce', 'HOT');
    expect(pos.selection.toppingIds).toEqual([]); expect(pos.selection.tempIce).toBe('HOT'); expect(pos.locked['tempIce']).toBeUndefined();
    expect(pos.adjustment).toContain('已移除'); expect(pos.toppingReason(2)).toContain('溫熱飲');
  });
  it('現金不足不送出訂單', async () => {
    await signIn(); addTea(); pos.received = 1; await pos.checkout();
    expect(api.create).not.toHaveBeenCalled(); expect(ui.modalError).toContain('足夠');
  });
  it('送單不含前端單價，成功後顯示後端結果並清空購物車', async () => {
    await signIn(); addTea(); pos.received = 100; api.create.and.resolveTo(ORDER); await pos.checkout();
    const sent = api.create.calls.mostRecent().args[0];
    expect(Object.keys(sent.items[0])).not.toContain('unitPrice');
    expect(pos.cart).toEqual([]); expect(pos.lastOrder?.change_cash).toBe(75); expect(pos.pending).toBeNull();
  });
  it('連線失敗保留同一個 requestId，重試不重建送單內容', async () => {
    await signIn(); addTea(); pos.received = 100;
    api.create.and.rejectWith(new HttpErrorResponse({ status: 0 })); await pos.checkout();
    const first = api.create.calls.mostRecent().args[0];
    expect(pos.pending?.requestId).toBe(first.requestId); expect(pos.cart.length).toBe(1);
    pos.quantity(pos.cart[0], 1); expect(pos.cups).toBe(1);
    api.create.and.resolveTo(ORDER); await pos.checkout();
    expect(api.create.calls.mostRecent().args[0]).toEqual(first);
    expect(sessionStorage.getItem('qingri.pending.3')).toBeNull();
  });
  it('預約重試在跨營業日收到 409 時保留原請求與預約時間', async () => {
    await signIn(); addTea(); pos.openCheckout();
    jasmine.clock().install();
    try {
      jasmine.clock().mockDate(new Date('2026-12-03T15:47:00Z'));
      pos.toggleSchedule();
      expect(pos.scheduledDate).toBe('2026-12-04');
      expect(pos.scheduledTime).toBe('00:20');
      pos.orderNote = '櫃台取餐';
      api.create.and.rejectWith(new HttpErrorResponse({ status: 0 }));
      await pos.checkout();
      const first = api.create.calls.mostRecent().args[0];
      expect(first.payment).toBeNull();
      expect(first.unpaid).toBeTrue();
      expect(first.note).toBe('[預約 2026-12-04 00:20] 櫃台取餐');

      app.logout(); await signIn(); pos.openCheckout();
      expect(pos.scheduling).toBeTrue();
      expect(pos.scheduledDate).toBe('2026-12-04');
      expect(pos.orderNote).toBe('櫃台取餐');
      api.create.and.rejectWith(new HttpErrorResponse({ status: 409, error: { message: '新營業日尚未開班' } }));
      await pos.checkout();
      expect(pos.pending?.requestId).toBe(first.requestId);
      api.create.and.resolveTo({ ...ORDER, business_date: '2026-12-04' });
      await pos.checkout();
      expect(api.create.calls.allArgs()).toEqual([[first], [first], [first]]);
      expect(ui.notice).toContain('2026-12-04 00:20');
      expect(orders.orderTab).toBe('active');
      await orders.loadOrders();
      expect(api.orders.calls.mostRecent().args[0]).toBe('2026-12-04');
    } finally { jasmine.clock().uninstall(); }
  });

  it('訂單預設查後端的營業日，重新整理保留手選日期', async () => {
    await signIn();
    api.shiftToday.and.resolveTo({ businessDate: '2026-12-04', shiftStatus: 'OPEN', records: [], canViewAll: false });
    await orders.loadOrders();
    expect(orders.orderDate).toBe('2026-12-04');
    expect(api.orders.calls.mostRecent().args[0]).toBe('2026-12-04');
    orders.browseOrderDate('2026-12-02');
    await orders.loadOrders();
    expect(orders.orderDate).toBe('2026-12-02');
    expect(api.orders.calls.mostRecent().args[0]).toBe('2026-12-02');
  });

  it('同一員工重新登入可恢復待確認訂單', async () => {
    await signIn(); addTea(); pos.received = 100;
    api.create.and.rejectWith(new HttpErrorResponse({ status: 0 })); await pos.checkout();
    const id = pos.pending?.requestId; app.logout(); expect(pos.cart).toEqual([]);
    await signIn(); expect(pos.pending?.requestId).toBe(id); expect(pos.cart.length).toBe(1);
  });
  it('後端明確拒絕庫存時，保留購物車並允許調整', async () => {
    await signIn(); addTea(); pos.received = 100;
    api.create.and.rejectWith(new HttpErrorResponse({ status: 409, error: { message: '庫存不足' } })); await pos.checkout();
    expect(pos.pending).toBeNull(); expect(pos.cart.length).toBe(1); expect(ui.modalError).toBe('庫存不足');
  });
  it('未確認人工退款時，不送出取消操作', async () => {
    const line = { item_id: 1, product_name: '紅茶', size: 'M', temp_ice: 'LESS', sugar: 'S5', qty: 2, unit_price: 25, status: 'PENDING', note: null, reason: null, approved_by: null, photo_url: null, toppings: [] } as const;
    orders.selectedOrder = { ...ORDER, items: [{ ...line, toppings: [] }] }; orders.openCancel(orders.selectedOrder.items[0]);
    orders.cancelReason = '取消'; await orders.confirmCancel(); expect(api.cancel).not.toHaveBeenCalled();
  });
  it('付款方式只有三種，Uber Eats 仍可作為訂單來源', () => {
    expect(pos.paymentOptions).toEqual(['CASH', 'CREDIT_CARD', 'LINE_PAY']);
    expect(pos.sources.UBER_EATS).toBe('Uber Eats');
  });
  it('送單逾時解除忙碌狀態，保留內容供重試且不重複建單', async () => {
    await signIn(); addTea(); pos.received = 100; pos.checkoutOpen = true;
    api.create.and.rejectWith(new TimeoutError()); await pos.checkout();
    const original = api.create.calls.mostRecent().args[0];
    expect(ui.busy).toBeFalse(); expect(pos.checkoutOpen).toBeTrue(); expect(ui.modalError).toContain('逾時');
    expect(pos.cart.length).toBe(1);
    api.create.and.resolveTo(ORDER); await pos.checkout();
    expect(api.create.calls.mostRecent().args[0]).toEqual(original);
    expect(pos.cart).toEqual([]);
  });
  function prepareCancel(): void {
    orders.selectedOrder = { ...ORDER, items: [{ item_id: 1, product_name: '紅茶', size: 'M', temp_ice: 'LESS', sugar: 'S5', qty: 1, unit_price: 25, status: 'PENDING', note: null, reason: null, approved_by: null, photo_url: null, toppings: [] }] };
    orders.openCancel(orders.selectedOrder.items[0]); orders.refundConfirmed = true;
    api.cancel.and.resolveTo({ ...ORDER, status: 'CANCELLED' });
  }
  it('POS 從訂單品項讀取配方，保留客製條件與原訂單', async () => {
    const fixture = TestBed.createComponent(AppComponent);
    app = fixture.componentInstance;
    await signIn();
    await app.switchView('orders');
    prepareCancel();
    orders.cancelTarget = null;
    const order = orders.selectedOrder!;
    order.items[0].product_id = 1;
    order.items[0].note = '加冰請確認';
    api.recipe.and.resolveTo({
      productId: 1, name: '紅茶', category: '茶類', recipeStatus: 'OK',
      materials: [{ kind: 'INVENTORY', id: 1, name: '紅茶包', madeFrom: [], portions: 1 }],
      steps: '先泡茶。', watermark: '', version: 'test'
    });
    fixture.detectChanges();
    const button = [...fixture.nativeElement.querySelectorAll('.detail-actions button')]
      .find((element: HTMLButtonElement) => element.textContent?.includes('檢視配方')) as HTMLButtonElement;
    button.click();
    await fixture.whenStable();
    fixture.detectChanges();
    expect(api.recipe).toHaveBeenCalledOnceWith(1);
    const dialog = fixture.nativeElement.querySelector('dialog');
    expect(dialog.textContent).toContain('5分糖');
    expect(dialog.textContent).toContain('加冰請確認');
    expect(dialog.textContent).toContain('1 份');
    dialog.querySelector('button[aria-label="關閉視窗"]').click();
    fixture.detectChanges();
    expect(orders.selectedOrder).toBe(order);
    expect(order.items[0].status).toBe('PENDING');
  });
  it('已製作品項不需店長帳號或 PIN，保留原因與退款確認', async () => {
    prepareCancel(); orders.selectedOrder!.items[0].status = 'MAKING';
    orders.openCancel(orders.selectedOrder!.items[0]); orders.cancelReasonChoice = '顧客未取餐'; orders.wantsRefund = false;
    await orders.confirmCancel();
    expect(api.cancel.calls.mostRecent().args[2]).toEqual({ reason: '顧客未取餐', refundAmount: 0 });
  });
  const recipe: RecipeDetail = {
    productId: 1, name: '紅茶', category: '茶類', recipeStatus: 'OK', version: 'test',
    steps: '先泡茶。', watermark: '',
    materials: [{ kind: 'INVENTORY', id: 1, name: '紅茶包', madeFrom: [], portions: 1 }]
  };

  it('POS 從待製作品項查看配方和訂單備註', async () => {
    const fixture = TestBed.createComponent(AppComponent);
    app = fixture.componentInstance;
    await signIn();
    await app.switchView('orders');
    prepareCancel();
    orders.cancelTarget = null;
    const item = orders.selectedOrder!.items[0];
    item.product_id = 1;
    item.note = '加冰請確認';
    api.recipe.and.resolveTo(recipe);
    fixture.detectChanges();
    const buttons = fixture.nativeElement.querySelectorAll('.detail-actions button') as NodeListOf<HTMLButtonElement>;
    [...buttons].find(button => button.textContent?.includes('檢視配方'))!.click();
    await fixture.whenStable();
    fixture.detectChanges();
    expect(api.recipe).toHaveBeenCalledOnceWith(item.product_id);
    const dialog = fixture.nativeElement.querySelector('dialog');
    expect(dialog.textContent).toContain('加冰請確認');
    expect(dialog.textContent).toContain('1 份');
    expect(dialog.textContent).not.toContain('編輯配方');
  });

  it('配方頁只限總部：店員、店長切不過去；總部以配方版本儲存材料份數', async () => {
    const fixture = TestBed.createComponent(AppComponent);
    app = fixture.componentInstance;
    await signIn();
    for (const level of ['STAFF', 'MANAGER']) {
      staff.set({ staffId: 4, username: 'clerk', name: '店員', level });
      ui.view = 'pos'; await app.switchView('recipes'); expect(ui.view).toBe('pos');
    }
    staff.set({ staffId: 6, username: 'hq', name: '總部', level: 'HQ' });
    api.recipes.and.resolveTo([recipe]);
    api.recipe.and.resolveTo(recipe);
    api.updateRecipe.and.resolveTo({ ...recipe, materials: [{ ...recipe.materials[0], portions: 1.5 }] });
    await app.switchView('recipes');
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
    fixture.nativeElement.querySelector('.recipe-row').click();
    await fixture.whenStable();
    fixture.detectChanges();
    // 總部點飲品直接進編輯
    const dialog = fixture.nativeElement.querySelector('dialog') as HTMLDialogElement;
    await fixture.whenStable();
    const portions = dialog.querySelector<HTMLInputElement>('.portion-field input[type="number"]')!;
    portions.value = '1.5';
    portions.dispatchEvent(new Event('input', { bubbles: true }));
    await fixture.whenStable();
    dialog.querySelector('form')!.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
    await fixture.whenStable();
    fixture.detectChanges();
    expect(api.updateRecipe).toHaveBeenCalledOnceWith(1, {
      version: 'test', steps: '先泡茶。', materials: [{ kind: 'INVENTORY', id: 1, portions: 1.5 }]
    });
    expect(fixture.nativeElement.querySelector('app-recipes dialog')).toBeNull();
    expect(ui.notice).toContain('已儲存「紅茶」的配方');
  });

  it('購物袋等商品（073）：點了直接加入、不開客製、再點加一個；杯數不算商品', () => {
    TestBed.createComponent(AppComponent);
    const bag = { ...PREVIEW_MENU.products[0], product_id: 900, name: '購物袋', category: '其他', price_m: 1, price_l: null, price_bottle: null, kind: 'GOODS' as const };
    addTea();
    pos.openProduct(bag);
    expect(pos.product).toBeNull();
    pos.openProduct(bag);
    const line = pos.cart.find(l => l.product.product_id === 900)!;
    expect(line.qty).toBe(2);
    expect(line.unitCents).toBe(100);
    expect(line.toppingIds).toEqual([]);
    expect(pos.cups).toBe(1);
    // 點購物車裡的商品那列也不會打開客製
    pos.openProduct(bag, line);
    expect(pos.product).toBeNull();
  });

  it('總部改飲品售價：顯示原本售價，改了才呼叫改價；空白＝不賣，全部空白擋下', async () => {
    const fixture = TestBed.createComponent(AppComponent);
    app = fixture.componentInstance;
    await signIn();
    staff.set({ staffId: 6, username: 'hq', name: '總部', level: 'HQ' });
    api.recipes.and.resolveTo([recipe]);
    api.recipe.and.resolveTo(recipe);
    api.updateRecipe.and.resolveTo(recipe);
    const prices = { productId: 1, name: '紅茶', priceM: 30, priceL: 35, priceBottle: null };
    const productPrices = jasmine.createSpy('productPrices').and.resolveTo(prices);
    const setProductPrices = jasmine.createSpy('setProductPrices').and.callFake(async (_id: number, p: object) => ({ ...prices, ...p }));
    Object.assign(api, { productPrices, setProductPrices });
    await app.switchView('recipes');
    fixture.detectChanges(); await fixture.whenStable(); fixture.detectChanges();
    fixture.nativeElement.querySelector('.recipe-row').click();
    // 售價是打開編輯後另外讀的：等它讀完、畫面更新
    const priceInput = (n: number) => fixture.nativeElement.querySelectorAll('.price-inputs input')[n] as HTMLInputElement;
    for (let i = 0; i < 5 && !priceInput(1); i++) {
      await new Promise(r => setTimeout(r)); await fixture.whenStable(); fixture.detectChanges();
    }
    expect(productPrices).toHaveBeenCalledOnceWith(1);
    const dialog = fixture.nativeElement.querySelector('dialog') as HTMLDialogElement;
    const large = priceInput(1);
    await fixture.whenStable();
    expect(large.value).toBe('35');
    expect(priceInput(2).value).toBe('');
    // 全部清空：擋下，不呼叫改價
    for (const input of [priceInput(0), priceInput(1)]) {
      input.value = ''; input.dispatchEvent(new Event('input', { bubbles: true }));
    }
    await fixture.whenStable();
    dialog.querySelector('form')!.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
    await fixture.whenStable(); fixture.detectChanges();
    expect(setProductPrices).not.toHaveBeenCalled();
    expect(dialog.textContent).toContain('至少須設定一種容量的售價');
    // 中杯 30、大杯 40、瓶裝不賣
    const medium = priceInput(0);
    medium.value = '30'; medium.dispatchEvent(new Event('input', { bubbles: true }));
    large.value = '40'; large.dispatchEvent(new Event('input', { bubbles: true }));
    await fixture.whenStable();
    dialog.querySelector('form')!.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
    await fixture.whenStable(); fixture.detectChanges();
    expect(setProductPrices).toHaveBeenCalledOnceWith(1, { priceM: 30, priceL: 40, priceBottle: null });
  });

  it('總部點飲品直接進編輯，取消就關閉視窗', async () => {
    const fixture = TestBed.createComponent(AppComponent);
    app = fixture.componentInstance;
    await signIn();
    staff.set({ staffId: 6, username: 'hq', name: '總部', level: 'HQ' });
    api.recipes.and.resolveTo([recipe]);
    api.recipe.and.resolveTo(recipe);
    await app.switchView('recipes');
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
    fixture.nativeElement.querySelector('.recipe-row').click();
    await fixture.whenStable();
    fixture.detectChanges();
    const dialog = fixture.nativeElement.querySelector('dialog') as HTMLDialogElement;
    expect(dialog.querySelector('form.recipe-edit')).not.toBeNull();
    expect(dialog.textContent).toContain('儲存配方');
    [...dialog.querySelectorAll<HTMLButtonElement>('.recipe-actions button')].find(b => b.textContent?.includes('取消'))!.click();
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('app-recipes dialog[open]')).toBeNull();
  });

  it('結帳就完成：先顯示當日訂單（完成、取消），還沒完成的放在「未完成」', () => {
    const fixture = TestBed.createComponent(AppComponent);
    ui.preview = false; ui.view = 'orders';
    orders.orderList = ['PENDING', 'MAKING', 'DONE', 'PICKED_UP', 'CANCELLED'].map((status, i) => ({ ...ORDER, order_id: i + 1, status }));
    orders.orderList[0].payment_status = 'UNPAID';
    orders.orderList[4].payment_status = 'UNPAID';
    fixture.detectChanges();
    expect(orders.visibleOrders.map(o => o.status)).toEqual(['PICKED_UP', 'CANCELLED']);
    expect(orders.orderCount('history')).toBe(2); expect(orders.orderCount('active')).toBe(3);
    const tabs = fixture.nativeElement.querySelectorAll('.order-tabs button') as NodeListOf<HTMLButtonElement>;
    expect([...tabs].map(tab => tab.textContent?.trim())).toEqual(['當日訂單 2', '未完成 3']);
    const badgeLabels = () => Array.from(
      fixture.nativeElement.querySelectorAll('.order-row-heading .status-tag') as NodeListOf<HTMLElement>,
      badge => badge.textContent?.trim()
    );
    expect(badgeLabels()).toEqual(['已完成', '已取消']);
    tabs[1].click(); fixture.detectChanges();
    expect(orders.visibleOrders.map(o => o.status)).toEqual(['PENDING', 'MAKING', 'DONE']);
    expect(tabs[1].getAttribute('aria-pressed')).toBe('true');
    expect(fixture.nativeElement.querySelectorAll('.order-row').length).toBe(3);
    expect(badgeLabels()).toEqual(['待收款', '製作中', '待取餐']);
  });
  it('已收款的未完成訂單按「完成」，移到當日訂單', async () => {
    await signIn(); orders.orderTab = 'active';
    const paid: Order = { ...ORDER, payment_status: 'PAID', items: [{ item_id: 1, product_name: '紅茶', size: 'M', temp_ice: 'LESS', sugar: 'S5', qty: 1, unit_price: 25, status: 'MAKING', note: null, reason: null, approved_by: null, photo_url: null, toppings: [] }] };
    orders.selectedOrder = paid; orders.orderList = [paid];
    expect(orders.canComplete(paid)).toBeTrue();
    expect(orders.canComplete({ ...paid, payment_status: 'UNPAID' })).toBeFalse();
    const done: Order = { ...paid, status: 'PICKED_UP', items: paid.items.map(i => ({ ...i, status: 'PICKED_UP' as const })) };
    api.completeOrder.and.resolveTo(done); api.orders.and.resolveTo([done]);
    await orders.complete();
    expect(api.completeOrder).toHaveBeenCalledWith(8);
    expect(orders.visibleOrders.length).toBe(0); expect(orders.selectedOrder).toBeNull();
    orders.selectOrderTab('history'); expect(orders.visibleOrders[0].order_id).toBe(8);
    // 已完成的也能取消
    expect(orders.canCancel(done.items[0])).toBeTrue();
  });
  it('部分取消仍留在工作列表，整張取消才移至紀錄', async () => {
    await signIn(); orders.orderTab = 'active'; prepareCancel();
    orders.cancelReason = '配料不足';
    const partial: Order = { ...orders.selectedOrder!, status: 'PENDING' };
    api.cancel.and.resolveTo(partial); api.orders.and.resolveTo([partial]); await orders.confirmCancel();
    expect(orders.visibleOrders.length).toBe(1); expect(orders.selectedOrder?.order_id).toBe(8);
    orders.openCancel(null); orders.cancelReason = '顧客取消'; orders.refundConfirmed = true;
    const cancelled: Order = { ...partial, status: 'CANCELLED' };
    api.cancel.and.resolveTo(cancelled); api.orders.and.resolveTo([cancelled]); await orders.confirmCancel();
    expect(orders.visibleOrders.length).toBe(0); expect(orders.selectedOrder).toBeNull();
    orders.selectOrderTab('history'); expect(orders.visibleOrders[0].status).toBe('CANCELLED');
  });
  it('切換營業日會進入當日紀錄，查看已取餐訂單會留在當日紀錄', async () => {
    await signIn(); orders.selectedOrder = ORDER; orders.orderDate = '2026-10-27'; orders.changeOrderDate();
    expect(orders.orderTab).toBe('history'); expect(orders.selectedOrder).toBeNull(); expect(api.orders).toHaveBeenCalledWith('2026-10-27');
    orders.orderTab = 'active'; pos.lastOrder = { ...ORDER, status: 'PICKED_UP' };
    api.order.and.resolveTo(pos.lastOrder); api.orders.and.resolveTo([pos.lastOrder]);
    await pos.showLastOrder(); expect(orders.orderTab).toBe('history'); expect(orders.selectedOrder?.order_id).toBe(8);
  });
  it('整單取餐需全部完成且已收款，允許部分已取餐與已取消', () => {
    prepareCancel(); const line = orders.selectedOrder!.items[0];
    const order: Order = { ...ORDER, payment_status: 'PAID', items: [{ ...line, status: 'DONE' }, { ...line, item_id: 2, status: 'CANCELLED' }, { ...line, item_id: 3, status: 'PICKED_UP' }] };
    expect(orders.canPickUpAll(order)).toBeTrue();
    expect(orders.canPickUpAll({ ...order, payment_status: 'UNPAID' })).toBeFalse();
    for (const status of ['PENDING', 'MAKING'] as const) expect(orders.canPickUpAll({ ...order, items: [...order.items, { ...line, status }] })).toBeFalse();
    expect(orders.canPickUpAll({ ...order, items: [{ ...line, status: 'CANCELLED' }] })).toBeFalse();
  });
  it('整單操作使用單次後端批次 API，失敗後解除忙碌狀態', async () => {
    prepareCancel(); api.statusAll.and.resolveTo({ ...orders.selectedOrder!, status: 'MAKING' });
    await orders.advanceAll('MAKING'); expect(api.statusAll).toHaveBeenCalledWith(8, 'MAKING'); expect(api.status).not.toHaveBeenCalled();
    expect(orders.selectedOrder?.status).toBe('MAKING');
    api.statusAll.and.rejectWith(new HttpErrorResponse({ status: 409, error: { message: '還有飲品尚未完成' } }));
    await orders.advanceAll('PICKED_UP'); expect(ui.error).toContain('尚未完成'); expect(ui.busy).toBeFalse();
  });
  it('稍後收款可不填現金，送出未付款且沒有付款方式', async () => {
    await signIn(); addTea(); pos.unpaid = true; api.create.and.resolveTo({ ...ORDER, payment: null, payment_status: 'UNPAID', paid_amount: 0 });
    await pos.checkout();
    const sent = api.create.calls.mostRecent().args[0];
    expect(sent.unpaid).toBeTrue(); expect(sent.payment).toBeNull(); expect(sent.receivedCash).toBeUndefined();
  });
  it('未付款取消不需退款勾選，明確傳送退款零元', async () => {
    prepareCancel(); orders.selectedOrder = { ...orders.selectedOrder!, payment: null, payment_status: 'UNPAID', paid_amount: 0 };
    orders.openCancel(orders.selectedOrder.items[0]); orders.cancelReasonChoice = '顧客未取餐';
    expect(orders.refundNeedsConfirmation).toBeFalse(); expect(orders.refundAmount).toBe(0);
    await orders.confirmCancel(); expect(api.cancel.calls.mostRecent().args[2].refundAmount).toBe(0);
  });
  it('已付款可以不退款，或限制退款金額與要求人工退款確認', async () => {
    prepareCancel(); orders.wantsRefund = false; orders.refundConfirmed = false; orders.cancelReason = '顧客未取餐';
    await orders.confirmCancel(); expect(api.cancel.calls.mostRecent().args[2].refundAmount).toBe(0);
    api.cancel.calls.reset(); prepareCancel(); orders.cancelReason = '顧客取消'; orders.refundInput = 26;
    await orders.confirmCancel(); expect(api.cancel).not.toHaveBeenCalled(); expect(ui.modalError).toContain('上限');
    orders.refundInput = 10.25; orders.refundConfirmed = false; await orders.confirmCancel(); expect(api.cancel).not.toHaveBeenCalled();
    orders.refundConfirmed = true; await orders.confirmCancel(); expect(api.cancel.calls.mostRecent().args[2].refundAmount).toBe(10.25);
  });
  it('取消視窗引導店員另行登記原料報廢', async () => {
    prepareCancel(); const view = TestBed.createComponent(OrdersComponent); view.detectChanges(); await view.whenStable(); view.detectChanges();
    expect(view.nativeElement.textContent).toContain('取消後不記錄飲品損耗');
    expect(view.nativeElement.textContent).toContain('原料報廢回報');
    expect(view.nativeElement.textContent).not.toContain('原料損耗估算');
  });
  it('稍後收款會使用原訂單編號並更新詳情', async () => {
    const unpaid: Order = { ...ORDER, payment_status: 'UNPAID', payment: null, paid_amount: 0 };
    api.collect.and.resolveTo({ ...ORDER, payment_status: 'PAID', paid_amount: 25 });
    orders.openCollect(unpaid); orders.received = 100; await orders.confirmCollect();
    expect(api.collect).toHaveBeenCalledWith(8, 'CASH', 100); expect(orders.collecting).toBeNull(); expect(orders.selectedOrder?.payment_status).toBe('PAID');
  });
  it('常用原因可以單獨使用或加上補充說明，重新開啟會清空選項', async () => {
    prepareCancel(); orders.cancelReasonChoice = '配料不足'; orders.cancelReason = ' 珍珠售完 ';
    await orders.confirmCancel(); expect(api.cancel.calls.mostRecent().args[2].reason).toBe('配料不足：珍珠售完');
    prepareCancel(); expect(orders.cancelReasonChoice).toBe(''); expect(orders.cancelReason).toBe('');
    orders.cancelReasonChoice = '茶湯不足'; await orders.confirmCancel();
    expect(api.cancel.calls.mostRecent().args[2].reason).toBe('茶湯不足');
  });
  it('不選常用原因也能直接手填', async () => {
    prepareCancel(); orders.cancelReason = ' 冰箱故障 ';
    await orders.confirmCancel(); expect(api.cancel.calls.mostRecent().args[2].reason).toBe('冰箱故障');
  });
  it('其他原因必須填寫內容，不能只存其他兩字', async () => {
    prepareCancel(); orders.cancelReasonChoice = '其他'; orders.cancelReason = ' ';
    await orders.confirmCancel(); expect(api.cancel).not.toHaveBeenCalled();
    orders.cancelReason = '封膜破裂'; await orders.confirmCancel();
    expect(api.cancel.calls.mostRecent().args[2].reason).toBe('封膜破裂');
  });
  it('切換原因後合計超過欄位長度時不送出', async () => {
    prepareCancel(); orders.cancelReason = '字'.repeat(255); orders.cancelReasonChoice = '配料不足';
    await orders.confirmCancel(); expect(api.cancel).not.toHaveBeenCalled(); expect(ui.modalError).toContain('255');
  });

  it('@switch 銷毀點餐頁後，回來仍保留購物車、會員與配送位置', async () => {
    const fixture = TestBed.createComponent(AppComponent); app = fixture.componentInstance;
    await signIn(); fixture.detectChanges();
    pos.onMemberSelected({ member: { name: '測試會員', phone: '0912345678' }, delivery: { lat: 25, lng: 121, distanceM: 1200 } });
    const card = fixture.nativeElement.querySelector('.product-card') as HTMLButtonElement;
    card.click(); fixture.detectChanges();
    const add = fixture.nativeElement.querySelector('.modal-footer .button.primary') as HTMLButtonElement;
    add.click(); fixture.detectChanges();
    expect(pos.cups).toBe(1);
    await app.switchView('orders'); fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('app-pos')).toBeNull();
    expect(fixture.nativeElement.querySelector('app-orders')).not.toBeNull();
    await app.switchView('pos'); fixture.detectChanges();
    expect(fixture.nativeElement.querySelectorAll('.cart-line').length).toBe(1);
    expect(fixture.nativeElement.querySelector('.member-card').textContent).toContain('1.2 公里');
    expect(pos.delivery?.distanceM).toBe(1200);
  });

  it('切頁保留固定 pending，回點餐按繼續確認會顯示結帳並重試相同內容', async () => {
    const fixture = TestBed.createComponent(AppComponent); app = fixture.componentInstance;
    await signIn(); addTea(); pos.received = 100;
    api.create.and.rejectWith(new HttpErrorResponse({ status: 0 })); await pos.checkout();
    const original = api.create.calls.mostRecent().args[0];
    fixture.detectChanges();
    await app.switchView('orders'); fixture.detectChanges();
    expect(pos.checkoutOpen).toBeFalse();
    expect(fixture.nativeElement.querySelector('app-pos')).toBeNull();
    await app.switchView('pos'); fixture.detectChanges();
    const resume = fixture.nativeElement.querySelector('app-pos .alert.warning .text-button') as HTMLButtonElement;
    resume.click(); fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('dialog[aria-label="結帳"]')).not.toBeNull();
    expect(pos.pending).toEqual(original);
    api.create.and.resolveTo(ORDER); await pos.checkout();
    expect(api.create.calls.mostRecent().args[0]).toEqual(original);
  });

  it('共用 busy 同時鎖住主選單、直接切頁與購物車修改', async () => {
    await signIn(); addTea(); const fixture = TestBed.createComponent(AppComponent); fixture.detectChanges();
    ui.busy = true; fixture.detectChanges();
    const menu = fixture.nativeElement.querySelectorAll('.rail-link') as NodeListOf<HTMLButtonElement>;
    expect(menu[0].disabled).toBeTrue(); expect(menu[1].disabled).toBeTrue();
    await app.switchView('orders'); pos.quantity(pos.cart[0], 1);
    expect(ui.view).toBe('pos'); expect(pos.cups).toBe(1);
  });

  it('查看新訂單走統一導航，回點餐不復活客製或結帳彈窗', async () => {
    const fixture = TestBed.createComponent(AppComponent); app = fixture.componentInstance;
    await signIn(); fixture.detectChanges();
    pos.lastOrder = ORDER; pos.openProduct(PREVIEW_MENU.products[0]);
    orders.orderTab = 'history'; api.order.and.resolveTo(ORDER); api.orders.and.resolveTo([ORDER]);
    await pos.showLastOrder(); fixture.detectChanges();
    expect(ui.view).toBe('orders');
    expect(orders.orderTab).toBe('active');
    expect(fixture.nativeElement.querySelector('.detail-heading').textContent).toContain('#8');
    await app.switchView('pos'); fixture.detectChanges();
    expect(pos.product).toBeNull(); expect(pos.checkoutOpen).toBeFalse();
    // 小鍵盤的 dialog 一直在頁面上（關著），這裡只確認沒有開著的彈窗
    expect(fixture.nativeElement.querySelector('dialog[open]')).toBeNull();
  });

  it('點餐結帳與既有訂單補收款不互相覆寫付款表單', () => {
    pos.payment = 'LINE_PAY'; pos.received = 250;
    orders.openCollect({ ...ORDER, payment: null, payment_status: 'UNPAID' });
    expect(orders.payment).toBe('CASH'); expect(orders.received).toBeNull();
    expect(pos.payment).toBe('LINE_PAY'); expect(pos.received).toBe(250);
  });

  it('離開訂單頁釋放照片，尚在解碼的選檔不會重新建立預覽', async () => {
    const fixture = TestBed.createComponent(AppComponent);
    ui.preview = false; ui.view = 'orders'; fixture.detectChanges();
    prepareCancel(); orders.cancelTarget = null; orders.photoItem = orders.selectedOrder!.items[0];
    orders.photoUrl = 'blob:old-preview';
    const revoke = spyOn(URL, 'revokeObjectURL'); const create = spyOn(URL, 'createObjectURL');
    let resolveBitmap!: (bitmap: ImageBitmap) => void;
    spyOn(window, 'createImageBitmap').and.returnValue(new Promise<ImageBitmap>(resolve => resolveBitmap = resolve));
    const input = document.createElement('input'); input.type = 'file';
    Object.defineProperty(input, 'files', { value: [new File(['photo'], 'test.png', { type: 'image/png' })] });
    const decoding = orders.choosePhoto({ target: input } as unknown as Event);
    await app.switchView('pos'); fixture.detectChanges();
    resolveBitmap({ width: 10, height: 10, close: () => {} } as ImageBitmap); await decoding;
    expect(revoke).toHaveBeenCalledWith('blob:old-preview');
    expect(create).not.toHaveBeenCalled(); expect(orders.photoItem).toBeNull(); expect(orders.photoUrl).toBe('');
  });

  it('登出使較晚回來的訂單列表失效，並清除所有彈窗與會員資料', async () => {
    await signIn();
    let resolveRows!: (rows: Order[]) => void;
    api.orders.and.returnValue(new Promise<Order[]>(resolve => resolveRows = resolve));
    const loading = orders.loadOrders();
    await Promise.resolve();
    pos.memberPickerOpen = true; pos.checkoutOpen = true; pos.openProduct(PREVIEW_MENU.products[0]);
    orders.openCollect(ORDER); app.logout(); resolveRows([ORDER]); await loading;
    expect(orders.orderList).toEqual([]); expect(orders.orderLoading).toBeFalse();
    expect(pos.memberPickerOpen).toBeFalse(); expect(pos.checkoutOpen).toBeFalse(); expect(pos.product).toBeNull();
    expect(orders.collecting).toBeNull(); expect(ui.preview).toBeTrue(); expect(ui.password).toBe('');
  });
  it('登入中 token 失效（被登出）時回到預覽並要求重新登入', async () => {
    const fixture = TestBed.createComponent(AppComponent); const page = fixture.componentInstance;
    ui.username = 'test'; ui.password = 'example'; await page.login(); fixture.detectChanges();
    expect(ui.preview).toBeFalse();
    staff.set(null); fixture.detectChanges();   // 模擬 auth.interceptor 收到 401 後登出
    expect(ui.preview).toBeTrue(); expect(ui.loginOpen).toBeTrue(); expect(ui.modalError).toContain('重新登入');
  });
  it('重新整理後還有登入資料就直接恢復，不用重新輸入密碼', async () => {
    staff.set({ staffId: 3, username: 'test', name: '門市 POS', level: 'POS' });
    const fixture = TestBed.createComponent(AppComponent); const page = fixture.componentInstance;
    await fixture.whenStable();
    expect(api.login).not.toHaveBeenCalled(); expect(api.menu).toHaveBeenCalled();
    expect(api.refreshStaff).toHaveBeenCalledBefore(api.menu);
    expect(ui.preview).toBeFalse(); expect(ui.loginOpen).toBeFalse();
  });
});
