import { TestBed } from '@angular/core/testing';
import { BoardComponent } from './board.component';
import { PosApiService } from '../../services/pos-api.service';
import { UiStateService } from '../../shared/ui-state.service';
import { BoardOrder } from '../../models/pos';

describe('製作區畫面（071，隔離 API）', () => {
  let api: jasmine.SpyObj<PosApiService>;
  const item = (o: Partial<BoardOrder['items'][number]> = {}): BoardOrder['items'][number] => ({ item_id: 1, order_id: 1, product_name: '紅茶拿鐵',
    size: 'L', temp_ice: 'LESS', sugar: 'S3', qty: 2, status: 'PICKED_UP', note: null, toppings: [{ topping_name: '珍珠', qty: 1 }], options: [], ...o });
  const order = (o: Partial<BoardOrder> = {}): BoardOrder => ({ order_id: 1, pickup_no: 7, source: 'TAKE_OUT', status: 'PICKED_UP', payment_status: 'PAID',
    note: null, created_at: new Date().toISOString(), updated_at: 'u1', items: [item()], ...o });

  beforeEach(async () => {
    api = jasmine.createSpyObj<PosApiService>('api', ['board']);
    await TestBed.configureTestingModule({ imports: [BoardComponent], providers: [{ provide: PosApiService, useValue: api }] }).compileComponents();
    TestBed.inject(UiStateService).preview = false;
  });

  it('顯示三位數取餐號、杯型、冰量、甜度與加料；取消的杯劃掉且不算杯數', async () => {
    api.board.and.resolveTo([order({ items: [item(), item({ item_id: 2, product_name: '綠茶', qty: 1, status: 'CANCELLED', toppings: [] })] })]);
    const fixture = TestBed.createComponent(BoardComponent);
    await fixture.componentInstance.refresh(); fixture.detectChanges();
    const text = (fixture.nativeElement as HTMLElement).textContent ?? '';
    expect(text).toContain('007');
    expect(text).toContain('大杯'); expect(text).toContain('少冰'); expect(text).toContain('3分糖'); expect(text).toContain('珍珠');
    expect(text).toContain('共 2 杯');
    expect((fixture.nativeElement as HTMLElement).querySelectorAll('li.gone').length).toBe(1);
    fixture.destroy();
  });

  it('第一次載入不算新單；之後出現的單標「新訂單」，被修改的單標「剛修改」', async () => {
    api.board.and.resolveTo([order()]);
    const fixture = TestBed.createComponent(BoardComponent);
    const board = fixture.componentInstance;
    await board.refresh();
    expect(board.mark(board.orders[0])).toBeNull();
    api.board.and.resolveTo([order({ order_id: 2, pickup_no: 8 }), order({ updated_at: 'u2' })]);
    await board.refresh(); fixture.detectChanges();
    expect(board.mark(board.orders[0])).toBe('new');
    expect(board.mark(board.orders[1])).toBe('changed');
    expect((fixture.nativeElement as HTMLElement).textContent).toContain('新訂單');
    fixture.destroy();
  });

  it('整張取消的單顯示不用做；連線失敗時保留上一次畫面', async () => {
    api.board.and.resolveTo([order({ status: 'CANCELLED' })]);
    const fixture = TestBed.createComponent(BoardComponent);
    await fixture.componentInstance.refresh();
    api.board.and.rejectWith(new Error('offline'));
    await fixture.componentInstance.refresh(); fixture.detectChanges();
    const text = (fixture.nativeElement as HTMLElement).textContent ?? '';
    expect(text).toContain('整張已取消');
    expect(text).toContain('連線中斷');
    expect(fixture.componentInstance.orders.length).toBe(1);
    fixture.destroy();
  });
});
