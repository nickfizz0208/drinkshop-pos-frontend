import { TestBed } from '@angular/core/testing';
import { PosApiService } from '../../services/pos-api.service';
import { CashierStateService } from './cashier-state.service';

describe('收銀員（070）', () => {
  let api: jasmine.SpyObj<PosApiService>;
  let cashiers: CashierStateService;
  beforeEach(() => {
    api = jasmine.createSpyObj<PosApiService>('PosApiService', ['cashier', 'setCashier']);
    TestBed.configureTestingModule({ providers: [{ provide: PosApiService, useValue: api }] });
    cashiers = TestBed.inject(CashierStateService);
  });

  it('還沒讀到不擋結帳；開班中沒有收銀員才擋', async () => {
    expect(cashiers.missing).toBeFalse();
    api.cashier.and.resolveTo({ shiftOpen: true, cashier: null, since: null, onDuty: [{ staffId: 1, name: '小王' }] });
    await cashiers.refresh();
    expect(cashiers.missing).toBeTrue();
    api.setCashier.and.resolveTo({ shiftOpen: true, cashier: { staffId: 1, name: '小王' }, since: '09:00', onDuty: [{ staffId: 1, name: '小王' }] });
    await cashiers.set(1, '2468');
    expect(api.setCashier).toHaveBeenCalledWith(1, '2468');
    expect(cashiers.missing).toBeFalse();
    expect(cashiers.cashier?.name).toBe('小王');
  });
  it('還沒開班不算缺收銀員；讀取失敗維持原狀', async () => {
    api.cashier.and.resolveTo({ shiftOpen: false, cashier: null, since: null, onDuty: [] });
    await cashiers.refresh();
    expect(cashiers.missing).toBeFalse();
    api.cashier.and.rejectWith(new Error('offline'));
    await cashiers.refresh();
    expect(cashiers.loaded).toBeTrue();
    cashiers.reset();
    expect(cashiers.loaded).toBeFalse();
  });
});
