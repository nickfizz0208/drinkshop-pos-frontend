import { TestBed } from '@angular/core/testing';
import { RuleAdminComponent } from './rule-admin.component';
import { PosApiService } from '../../services/pos-api.service';
import { AdminRule } from '../../models/hq-menu';

const rule = (id: number, editable = true): AdminRule => ({
  ruleId: id, type: 'FORBID', category: null, tempIceIn: ['HOT', 'WARM'], toppingIds: [1, 2], maxDistinct: null, setTempIce: null, setSugar: null,
  message: '熱飲不能加', enabled: true, editable, summary: editable ? null : '條件 {...}' });

describe('RuleAdminComponent', () => {
  let api: jasmine.SpyObj<PosApiService>;
  let c: RuleAdminComponent;

  beforeEach(async () => {
    api = jasmine.createSpyObj<PosApiService>('api', ['adminRules', 'createAdminRule', 'updateAdminRule', 'setAdminRuleEnabled', 'deleteAdminRule']);
    api.adminRules.and.resolveTo({ rules: [rule(1), rule(2, false)], categories: ['奶茶'], toppings: [{ id: 1, name: '珍珠' }, { id: 2, name: '茶凍' }] });
    await TestBed.configureTestingModule({ imports: [RuleAdminComponent], providers: [{ provide: PosApiService, useValue: api }] }).compileComponents();
    c = TestBed.createComponent(RuleAdminComponent).componentInstance;
    await c.load();
  });

  it('describes a rule in words', () => {
    expect(c.when(c.rules[0])).toBe('全部飲品・熱、溫');
    expect(c.what(c.rules[0])).toBe('禁止加入：珍珠、茶凍');
  });

  it('legacy rules cannot be opened in the form', () => {
    c.open(c.rules[1]);
    expect(c.formOpen).toBeFalse();
  });

  it('validates each type before saving', async () => {
    c.open(null);
    c.form = { ...c.form, type: 'MUTEX', toppingIds: [1], message: '擇一' };
    await c.save();
    expect(c.formError).toContain('至少須選擇 2 種');
    c.form = { ...c.form, type: 'AUTO_ADJUST', tempIceIn: ['HOT'], setTempIce: 'NORMAL', message: 'x' };
    await c.save();
    expect(c.formError).toContain('不在套用條件內');
    api.createAdminRule.and.resolveTo(rule(3));
    c.form = { ...c.form, type: 'MAX_COUNT', maxDistinct: 2, message: '最多兩種' };
    await c.save();
    expect(api.createAdminRule).toHaveBeenCalledWith(jasmine.objectContaining({ type: 'MAX_COUNT', maxDistinct: 2, toppingIds: [], setTempIce: null }));
  });
});
