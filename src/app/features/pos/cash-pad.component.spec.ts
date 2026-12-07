import { TestBed } from '@angular/core/testing';
import { CashPadComponent } from './cash-pad.component';

describe('結帳的現金鍵盤', () => {
  async function create(exact = 135) {
    await TestBed.configureTestingModule({ imports: [CashPadComponent] }).compileComponents();
    const fixture = TestBed.createComponent(CashPadComponent);
    const c = fixture.componentInstance;
    c.exact = exact;
    const emitted: (number | null)[] = [];
    c.valueChange.subscribe(v => emitted.push(v));
    fixture.detectChanges();
    return { fixture, c, emitted };
  }

  it('按數字直接改金額，00、退格、清除都會送出新的值', async () => {
    const { c, emitted } = await create();
    c.press('5'); c.press('00');
    expect(c.value).toBe(500);
    c.backspace(); expect(c.value).toBe(50);
    c.set(null); expect(c.value).toBeNull();
    expect(emitted).toEqual([5, 500, 50, null]);
  });

  it('開頭不留 0、最多 8 位數', async () => {
    const { c } = await create();
    c.press('0'); c.press('0'); c.press('7');
    expect(c.value).toBe(7);
    for (let i = 0; i < 10; i++) c.press('9');
    expect(String(c.value).length).toBe(8);
  });

  it('快捷：＋100／＋500 累加，剛好＝應收金額', async () => {
    const { c } = await create(135);
    c.add(500); c.add(100);
    expect(c.value).toBe(600);
    c.set(c.exact);
    expect(c.value).toBe(135);
  });
});
