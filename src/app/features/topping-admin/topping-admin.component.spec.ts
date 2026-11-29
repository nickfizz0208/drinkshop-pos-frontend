import { TestBed } from '@angular/core/testing';
import { ToppingAdminComponent } from './topping-admin.component';
import { PosApiService } from '../../services/pos-api.service';
import { AdminTopping } from '../../models/hq-menu';

const topping = (id: number, name: string, onSale = true): AdminTopping => ({
  toppingId: id, name, price: 10, inventoryId: 6, prepId: null, materialName: name, materialUnit: '包', materialQty: 0.25, liquidDeduct: 100, maxQty: 2, free: false, onSale, showInSale: onSale });

describe('ToppingAdminComponent', () => {
  let api: jasmine.SpyObj<PosApiService>;
  let c: ToppingAdminComponent;

  beforeEach(async () => {
    api = jasmine.createSpyObj<PosApiService>('api', ['adminToppings', 'adminInventories', 'adminPreps', 'adminRules', 'createAdminTopping', 'updateAdminTopping']);
    api.adminToppings.and.resolveTo([topping(1, '珍珠'), topping(2, '舊料', false)]);
    api.adminInventories.and.resolveTo([]);
    api.adminPreps.and.resolveTo([]);
    api.adminRules.and.resolveTo({ categories: [], toppings: [], rules: [
      { ruleId: 9, type: 'FORBID', category: null, tempIceIn: ['HOT'], toppingIds: [1], maxDistinct: null, setTempIce: null, setSugar: null,
        message: '熱飲不能加珍珠', enabled: true, editable: true, summary: null }] });
    await TestBed.configureTestingModule({ imports: [ToppingAdminComponent], providers: [{ provide: PosApiService, useValue: api }] }).compileComponents();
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
});
