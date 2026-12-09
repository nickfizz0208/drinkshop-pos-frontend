import { TestBed } from '@angular/core/testing';
import { MaterialAdminComponent } from './material-admin.component';
import { PosApiService } from '../../services/pos-api.service';
import { AdminInventory, AdminPrep } from '../../models/material-admin';

const inv = (id: number, name: string, category: string | null, onSale = true): AdminInventory => ({
  inventoryId: id, name, category, baseUnit: '包', unitNote: null, unitSize: null, unitSizeUnit: null, packUnit: null, perPack: null, displayByPack: false, unitCost: null,
  onSale, showInSale: true, usedInPreps: 0, usedInRecipes: 0, usedInToppings: 0 });
const prep = (id: number, name: string): AdminPrep => ({
  prepId: id, name, category: '底料', unitNote: null, unitSize: null, unitSizeUnit: null, steps: null, onSale: true, showInSale: true,
  ingredients: [{ inventoryId: 1, subPrepId: null, name: '紅茶包', unit: '包', qty: 2, link: true }],
  usedInPreps: 0, usedInRecipes: 1, usedInToppings: 0 });

describe('MaterialAdminComponent', () => {
  let api: jasmine.SpyObj<PosApiService>;
  let c: MaterialAdminComponent;

  beforeEach(async () => {
    api = jasmine.createSpyObj<PosApiService>('api', ['adminInventories', 'adminPreps', 'materialCategories',
      'createAdminInventory', 'updateAdminInventory', 'createAdminPrep', 'updateAdminPrep']);
    api.adminInventories.and.resolveTo([inv(1, '紅茶包', '茶葉'), inv(2, '紙杯', null), inv(3, '舊原料', '茶葉', false)]);
    api.adminPreps.and.resolveTo([prep(1, '茶凍'), prep(2, '紅茶湯')]);
    api.materialCategories.and.resolveTo({ inventory: ['茶葉'], prep: ['底料'] });
    await TestBed.configureTestingModule({ imports: [MaterialAdminComponent], providers: [{ provide: PosApiService, useValue: api }] }).compileComponents();
    c = TestBed.createComponent(MaterialAdminComponent).componentInstance;
    await c.load();
  });

  it('shows the page given by mode', () => {
    c.categoryFilter = '茶葉';
    c.mode = 'prep';
    expect(c.tab).toBe('prep');
    expect(c.categoryFilter).toBe('底料');
    c.keyword = '紅茶';
    expect(c.filteredPreps.map(p => p.name)).toEqual(['紅茶湯']);
    c.mode = 'inventory';
    expect(c.tab).toBe('inventory');
  });

  it('hides archived until 顯示封存, and filters by category', () => {
    expect(c.filteredInventories.map(i => i.name)).toEqual(['紅茶包', '紙杯']);
    c.toggleArchived();
    expect(c.filteredInventories.map(i => i.name)).toEqual(['紅茶包', '紙杯', '舊原料']);
    c.toggleArchived();
    c.categoryFilter = '';
    expect(c.filteredInventories.map(i => i.name)).toEqual(['紙杯']);
    expect(c.tabCategories).toEqual(['茶葉', '']);
  });

  it('HQ only picks active or archived; either flag off means archived', async () => {
    c.openInventory(null);
    expect(c.stateOf(c.inventoryForm)).toBe('active');
    c.setState(c.inventoryForm, 'archived');
    expect([c.inventoryForm.onSale, c.inventoryForm.showInSale]).toEqual([false, false]);
    expect(c.stateOf({ onSale: false, showInSale: true })).toBe('archived');
    api.createAdminInventory.and.resolveTo(inv(9, '吸管', null));
    c.inventoryForm = { ...c.inventoryForm, name: '吸管', baseUnit: '支', onSale: true, showInSale: false };
    await c.saveInventory();
    expect(api.createAdminInventory).toHaveBeenCalledWith(jasmine.objectContaining({ onSale: false, showInSale: false }));
  });

  it('validates inventory form and drops empty pack fields', async () => {
    c.openInventory(null);
    c.inventoryForm = { ...c.inventoryForm, name: '檸檬', baseUnit: '顆', packUnit: '箱', perPack: null };
    await c.saveInventory();
    expect(c.formError).toContain('同時');
    expect(api.createAdminInventory).not.toHaveBeenCalled();
    api.createAdminInventory.and.resolveTo(inv(9, '檸檬', null));
    c.inventoryForm = { ...c.inventoryForm, packUnit: '', perPack: null, displayByPack: true, category: '  ' };
    await c.saveInventory();
    expect(api.createAdminInventory).toHaveBeenCalledWith({ name: '檸檬', category: null, baseUnit: '顆', unitNote: null, unitSize: null, unitSizeUnit: null, packUnit: null, perPack: null,
      displayByPack: false, unitCost: null, onSale: true, showInSale: true });
  });

  it('builds prep ingredients from draft lines and blocks self and duplicates', async () => {
    c.openPrep(c.preps[0]);
    expect(c.lines).toEqual([{ key: 'i:1', qty: 2, link: true }]);
    expect(c.prepChoices.map(p => p.name)).toEqual(['紅茶湯']);
    c.addLine();
    await c.savePrep();
    expect(c.formError).toContain('未選擇');
    c.lines[1].key = 'i:1';
    expect(c.takenByOther('i:1', 1)).toBeTrue();
    await c.savePrep();
    expect(c.formError).toContain('重複');
    api.updateAdminPrep.and.resolveTo(prep(1, '茶凍'));
    c.lines[1] = { key: 'p:2', qty: 0.5, link: false };
    await c.savePrep();
    expect(api.updateAdminPrep).toHaveBeenCalledWith(1, jasmine.objectContaining({
      ingredients: [{ inventoryId: 1, subPrepId: null, qty: 2, link: true }, { inventoryId: null, subPrepId: 2, qty: 0.5, link: false }] }));
    expect(c.prepFormOpen).toBeFalse();
  });

  it('validates the size per unit', async () => {
    c.openInventory(null);
    c.inventoryForm = { ...c.inventoryForm, name: '鮮奶', baseUnit: '瓶', unitSize: -1 };
    await c.saveInventory();
    expect(c.formError).toBe('每單位大小須大於 0');
    api.createAdminInventory.and.resolveTo(inv(9, '鮮奶', null));
    c.inventoryForm = { ...c.inventoryForm, unitSize: 1857, unitSizeUnit: 'ml' };
    await c.saveInventory();
    expect(api.createAdminInventory).toHaveBeenCalledWith(jasmine.objectContaining({ unitSize: 1857, unitSizeUnit: 'ml' }));
  });

  it('options show only the name; the amount per unit goes after the unit', () => {
    expect(c.optionLabel({ name: '奶精', onSale: true, showInSale: true })).toBe('奶精');
    expect(c.optionLabel({ name: '茶凍', onSale: false, showInSale: false })).toBe('茶凍（封存）');
    c.inventories[0].unitNote = '舊備註';
    expect(c.lineUnitNote('i:' + c.inventories[0].inventoryId)).toBe('舊備註');
    c.inventories[0].unitSize = 1000;
    c.inventories[0].unitSizeUnit = 'g';
    expect(c.lineUnitNote('i:' + c.inventories[0].inventoryId)).toBe('1公斤');
    expect(c.lineUnitNote('p:1')).toBe('');
  });

  it('allows 3 decimals and names the ingredient when there are more', async () => {
    c.openPrep(c.preps[0]);
    c.lines[0].qty = 0.3333;
    await c.savePrep();
    expect(c.formError).toBe('「紅茶包」的用量最多小數 3 位');
    expect(api.updateAdminPrep).not.toHaveBeenCalled();
    api.updateAdminPrep.and.resolveTo(prep(1, '茶凍'));
    c.lines[0].qty = 0.125;
    await c.savePrep();
    expect(api.updateAdminPrep).toHaveBeenCalledWith(1, jasmine.objectContaining({
      ingredients: [{ inventoryId: 1, subPrepId: null, qty: 0.125, link: true }] }));
  });
});
