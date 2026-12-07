import { Component, EventEmitter, Input, Output } from '@angular/core';

/**
 * 結帳視窗左半邊的現金鍵盤（按「鍵盤」按鈕才出現）：每按一下就直接改實收金額，不用再按確定。
 * 快捷：＋100／＋500／＋1000 累加（客人給 500＋100 就按兩下）、「剛好」填入應收金額。
 * 金額只到整數元；最多 8 位數。
 */
@Component({
  selector: 'app-cash-pad',
  template: `
<div class="cash-pad" role="group" aria-label="實收現金鍵盤">
  <div class="quick">
    @for (amount of quick; track amount) {
    <button type="button" [disabled]="disabled" (mousedown)="$event.preventDefault()" (click)="add(amount)">＋{{ amount }}</button>
    }
    <button type="button" class="exact" [disabled]="disabled || exact === null" (mousedown)="$event.preventDefault()" (click)="set(exact)">剛好</button>
  </div>
  <div class="keys">
    @for (key of keys; track key) {
    <button type="button" [disabled]="disabled" (mousedown)="$event.preventDefault()" (click)="press(key)">{{ key }}</button>
    }
    <button type="button" class="fn" [disabled]="disabled || value === null" (mousedown)="$event.preventDefault()" (click)="backspace()" aria-label="退格">⌫</button>
  </div>
  <button type="button" class="clear" [disabled]="disabled || value === null" (mousedown)="$event.preventDefault()" (click)="set(null)">清除</button>
</div>`,
  styles: [`
.cash-pad { display: grid; gap: 8px; }
.quick { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 6px; }
.keys { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 6px; }
button { min-height: 52px; border: 1px solid var(--field-border, #d5dfd0); border-radius: 10px; background: var(--bg-input, #fff);
  font-size: 20px; font-weight: 650; font-variant-numeric: tabular-nums; color: inherit; }
.quick button { min-height: 44px; font-size: 15px; }
.quick .exact { color: var(--primary-accent); }
.fn { font-size: 18px; }
.clear { min-height: 40px; font-size: 14px; font-weight: 600; }
button:active:not(:disabled) { background: var(--bg-card-sub, #edf5e9); border-color: var(--primary-accent, #548568); }
button:disabled { opacity: .45; }
`]
})
export class CashPadComponent {
  @Input() value: number | null = null;
  @Output() valueChange = new EventEmitter<number | null>();
  /** 應收金額（「剛好」用）。 */
  @Input() exact: number | null = null;
  @Input() disabled = false;
  readonly quick = [100, 500, 1000];
  readonly keys = ['7', '8', '9', '4', '5', '6', '1', '2', '3', '00', '0'];
  private static readonly MAX_DIGITS = 8;

  press(key: string): void {
    const current = this.value === null ? '' : String(Math.trunc(this.value));
    const next = (current === '0' ? '' : current) + key;
    const digits = next.replace(/^0+(?=\d)/, '');
    if (digits.length > CashPadComponent.MAX_DIGITS) return;
    this.set(Number(digits));
  }
  backspace(): void {
    const current = this.value === null ? '' : String(Math.trunc(this.value));
    const next = current.slice(0, -1);
    this.set(next === '' ? null : Number(next));
  }
  add(amount: number): void { this.set((this.value ?? 0) + amount); }
  set(value: number | null): void { this.value = value; this.valueChange.emit(value); }
}
