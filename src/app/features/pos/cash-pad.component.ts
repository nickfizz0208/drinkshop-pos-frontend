import { Component, EventEmitter, Input, Output } from '@angular/core';

/**
 * 結帳視窗左半邊的現金鍵盤（直接顯示在結帳視窗裡）：每按一下就直接改實收金額，不用再按確定。
 * 快捷（右邊一欄）：＋100／＋500／＋1000 累加（客人給 500＋100 就按兩下）、「剛好」填入應收金額。清除在結帳視窗的實收欄位旁。
 * 金額只到整數元；最多 8 位數。
 */
@Component({
  selector: 'app-cash-pad',
  template: `
<div class="cash-pad" role="group" aria-label="實收現金鍵盤">
  @for (key of layout; track key) {
    @switch (key) {
      @case ('back') { <button type="button" class="fn" [disabled]="disabled || value === null" (mousedown)="$event.preventDefault()" (click)="backspace()" aria-label="退格">⌫</button> }
      @case ('exact') { <button type="button" class="quick exact" [disabled]="disabled || exact === null" (mousedown)="$event.preventDefault()" (click)="set(exact)">剛好</button> }
      @case ('+100') { <button type="button" class="quick" [disabled]="disabled" (mousedown)="$event.preventDefault()" (click)="add(100)">＋100</button> }
      @case ('+500') { <button type="button" class="quick" [disabled]="disabled" (mousedown)="$event.preventDefault()" (click)="add(500)">＋500</button> }
      @case ('+1000') { <button type="button" class="quick" [disabled]="disabled" (mousedown)="$event.preventDefault()" (click)="add(1000)">＋1000</button> }
      @default { <button type="button" [disabled]="disabled" (mousedown)="$event.preventDefault()" (click)="press(key)">{{ key }}</button> }
    }
  }
</div>`,
  styles: [`
/* 4×4：左邊三欄數字，右邊一欄快捷（＋100／＋500／＋1000／剛好）；高度跟著畫面縮，平板橫放也放得下 */
.cash-pad { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)) minmax(0, 1.15fr); gap: 6px; }
button { min-height: clamp(38px, 6.5vh, 58px); border: 1px solid var(--field-border, #d5dfd0); border-radius: 10px; background: var(--bg-input, #fff);
  font-size: 20px; font-weight: 650; font-variant-numeric: tabular-nums; color: inherit; padding: 0; }
.quick { font-size: 15px; background: var(--bg-card-sub, #f3f7f1); }
.exact { color: var(--primary-accent); }
.fn { font-size: 18px; }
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
  /** 按鍵排列（一列四顆）：數字三欄＋右邊快捷一欄。 */
  readonly layout = ['7', '8', '9', '+100', '4', '5', '6', '+500', '1', '2', '3', '+1000', '00', '0', 'back', 'exact'];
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
