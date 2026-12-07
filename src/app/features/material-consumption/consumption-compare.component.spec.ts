import { TestBed } from '@angular/core/testing';
import { ConsumptionCompareComponent } from './consumption-compare.component';
import { ConsumptionApiService } from '../../services/consumption-api.service';
import { CompareRow } from '../../models/consumption';

const row = (id: number, estimated: number, withdrawn: number, wasted = 0): CompareRow => {
  const diff = withdrawn - estimated;
  return { inventory_id: id, name: '原料' + id, category: '茶葉', unit: '包', pack_unit: null, per_pack: null, estimated, withdrawn, wasted, diff,
    diff_rate: estimated === 0 ? null : Math.round(diff * 1000 / estimated) / 10 };
};

describe('預估 vs 實際', () => {
  it('差距 10% 以上、或沒有預估卻有取料的才標出來，差距大的排前面', async () => {
    const api = jasmine.createSpyObj<ConsumptionApiService>('api', ['getCompare']);
    api.getCompare.and.resolveTo({ year: 2026, month: 12, rows: [row(1, 100, 105), row(2, 100, 130, 5), row(3, 50, 30), row(4, 0, 4)] });
    await TestBed.configureTestingModule({ imports: [ConsumptionCompareComponent], providers: [{ provide: ConsumptionApiService, useValue: api }] }).compileComponents();
    const c = TestBed.createComponent(ConsumptionCompareComponent).componentInstance;
    c.year = 2026; c.month = 12;
    await c.load();
    expect(api.getCompare).toHaveBeenCalledWith(2026, 12);
    expect(c.visibleRows.map(r => r.inventory_id)).toEqual([4, 3, 2]);
    expect(c.totalOver).toBe(2);
    expect(c.totalUnder).toBe(1);
    expect(c.rate(c.rows[1])).toBe('+30%');
    expect(c.hint(c.rows[2])).toContain('漏登記');
    c.filter = 'all';
    expect(c.visibleRows.length).toBe(4);
  });
});
