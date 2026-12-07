import { TestBed } from '@angular/core/testing';
import { ToppingAdminComponent } from './topping-admin.component';
import { PosApiService } from '../../services/pos-api.service';
import { AdminTopping } from '../../models/hq-menu';
import { OptionAdminApiService } from '../../services/option-admin-api.service';

const topping = (id: number, name: string, onSale = true): AdminTopping => ({
  toppingId: id, name, price: 10, inventoryId: 6, prepId: null, materialName: name, materialUnit: '包', materialQty: 0.25, liquidDeduct: 100, maxQty: 2, free: false, onSale, showInSale: onSale });

describe('ToppingAdminComponent', () => {
  let api: jasmine.SpyObj<PosApiService>;
  let c: ToppingAdminComponent;
  let optionApi: jasmine.SpyObj<OptionAdminApiService>;

  beforeEach(async () => {
    api = jasmine.createSpyObj<PosApiService>('api', ['adminToppings', 'adminInventories', 'adminPreps', 'adminRules', 'createAdminTopping', 'updateAdminTopping']);
    api.adminToppings.and.resolveTo([topping(1, '珍珠'), topping(2, '舊料', false)]);
    api.adminInventories.and.resolveTo([]);
    api.adminPreps.and.resolveTo([]);
    api.adminRules.and.resolveTo({ categories: [], toppings: [], rules: [
      { ruleId: 9, type: 'FORBID', category: null, tempIceIn: ['HOT'], toppingIds: [1], maxDistinct: null, setTempIce: null, setSugar: null,
        message: '熱飲不能加珍珠', enabled: true, editable: true, summary: null }] });
    optionApi = jasmine.createSpyObj<OptionAdminApiService>('optionApi', ['list', 'create', 'update']);
    optionApi.list.and.resolveTo([{ optionId: 10, name: '環保杯', priceDelta: -5, maxQty: 1, sizes: ['M', 'L'], group: '自備容器', sortOrder: 90, active: true }]);
    await TestBed.configureTestingModule({ imports: [ToppingAdminComponent], providers: [{ provide: PosApiService, useValue: api },
      { provide: OptionAdminApiService, useValue: optionApi }] }).compileComponents();
    c = TestBed.createComponent(ToppingAdminComponent).componentInstance;
    await c.load();
  });

  it('hides archived until 顯示封存, and shows rules that use the topping', () => {
    expect(c.filtered.map(t => t.name)).toEqual(['珍珠']);
    c.showArchived = true;
    expect(c.filtered.map(t => t.name)).toEqual(['珍珠', '舊料']);
    expect(c.rulesFor(c.toppings[0]).map(r => r.message)).toEqual(['熱飲不能加珍珠']);
  });

  it('needs a material and sends inventory or prep id', async () => {
    c.open(null);
    c.form = { ...c.form, name: '波霸', price: 10 };
    await c.save();
    expect(c.formError).toContain('用料');
    api.createAdminTopping.and.resolveTo(topping(3, '波霸'));
    c.materialKey = 'p:4';
    await c.save();
    expect(api.createAdminTopping).toHaveBeenCalledWith(jasmine.objectContaining({ name: '波霸', inventoryId: null, prepId: 4, materialQty: 1, liquidDeduct: 0, onSale: true, showInSale: true }));
  });

  it('shows and validates the amount per serving', async () => {
    expect(c.materialText(c.toppings[0])).toBe('珍珠 0.25 包');
    c.open(c.toppings[0]);
    c.form.materialQty = 0.0005;
    await c.save();
    expect(c.formError).toBe('每份用量最少 0.001');
    c.form.materialQty = 0.1234;
    await c.save();
    expect(c.formError).toBe('每份用量最多小數 3 位');
  });

  it('客製選項（075）：顯示價格差、適用容量，新增時送出表單', async () => {
    await c.loadOptions();
    expect(c.optionPrice(c.options[0])).toBe('−$5');
    expect(c.optionSizesText(c.options[0])).toBe('中杯、大杯');
    c.openOption(null);
    c.optionForm.name = '回購瓶'; c.optionForm.priceDelta = -10; c.toggleOptionSize('BOTTLE'); c.optionForm.group = '自備容器';
    optionApi.create.and.resolveTo({ optionId: 11, name: '回購瓶', priceDelta: -10, maxQty: 1, sizes: ['BOTTLE'], group: '自備容器', sortOrder: 91, active: true });
    await c.saveOption();
    expect(optionApi.create).toHaveBeenCalledWith({ name: '回購瓶', priceDelta: -10, maxQty: 1, sizes: ['BOTTLE'], group: '自備容器', active: true });
    expect(c.options.length).toBe(2);
    expect(c.optionFormOpen).toBeFalse();
  });
});
