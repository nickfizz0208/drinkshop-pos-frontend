import { Component, OnInit, inject } from '@angular/core';
import { taipeiDate } from '../../models/pos';
import { FormsModule } from '@angular/forms';
import { ModalComponent } from '../../shared/modal.component';
import { PosApiService, errorMessage } from '../../services/pos-api.service';
import { ScheduleApiService } from '../../services/schedule-api.service';
import { WithdrawalApiService } from '../../services/withdrawal-api.service';
import { UiStateService } from '../../shared/ui-state.service';
import { StaffOption } from '../../models/schedule';
import { WithdrawalItem, WithdrawalRow } from '../../models/withdrawal';
import { purchaseQty } from '../../models/purchase';

/**
 * 取料登記（067）：員工從倉庫拿原物料時登記，只能在 POS 後台操作；店長帳號只能查看、作廢紀錄。
 * 左邊：選拿的人、挑原料填數量（基本單位）；右邊：當天紀錄，可以作廢（要寫原因）。
 * 登記就扣帳面庫存，作廢加回去；帳面不夠照樣登記（扣成負數，店長在盤點頁會看到「帳面不足」）。
 */
@Component({
  selector: 'app-withdrawal',
  imports: [FormsModule, ModalComponent],
  templateUrl: './withdrawal.component.html',
  styleUrl: './withdrawal.component.scss'
})
export class WithdrawalComponent implements OnInit {
  private readonly api = inject(WithdrawalApiService);
  private readonly scheduleApi = inject(ScheduleApiService);
  private readonly posApi = inject(PosApiService);
  readonly ui = inject(UiStateService);

  items: WithdrawalItem[] = [];
  staff: StaffOption[] = [];
  staffId: number | null = null;
  qty: Record<number, number | null> = {};
  note = '';
  search = '';
  category: string | null = null;
  formError = '';

  date = '';
  today = '';
  rows: WithdrawalRow[] = [];
  loading = false;
  listError = '';
  busy = false;

  voiding: WithdrawalRow | null = null;
  voidReason = '';
  voidError = '';

  get isManager(): boolean { return this.posApi.staff()?.level === 'MANAGER'; }
  /** 只有 POS 後台可以登記取料（店長不行）。 */
  get canRecord(): boolean { return this.posApi.staff()?.level === 'POS_BACK'; }

  ngOnInit(): void {
    this.today = this.date = taipeiDate(); // 營業日（069）：照這間店的結算時間
    void this.init();
  }

  private async init(): Promise<void> {
    this.loading = true;
    try {
      const [items, staff] = await Promise.all([this.api.items(), this.scheduleApi.staff()]);
      this.items = items; this.staff = staff;
    } catch (e) { this.formError = errorMessage(e); }
    await this.load();
  }

  async load(): Promise<void> {
    if (!this.date) this.date = this.today;
    this.loading = true; this.listError = '';
    try { this.rows = await this.api.list(this.date); }
    catch (e) { this.listError = errorMessage(e); }
    finally { this.loading = false; }
  }

  // ---- 登記 ----
  get categories(): string[] {
    const names: string[] = [];
    for (const i of this.items) { const c = i.category ?? '未分類'; if (!names.includes(c)) names.push(c); }
    return names;
  }
  get visibleItems(): WithdrawalItem[] {
    const kw = this.search.trim().toLowerCase();
    return this.items.filter(i => kw ? i.name.toLowerCase().includes(kw) : this.category === null || (i.category ?? '未分類') === this.category);
  }
  get chosen(): { item: WithdrawalItem; qty: number }[] {
    return this.items.filter(i => (this.qty[i.inventoryId] ?? 0) > 0).map(i => ({ item: i, qty: Number(this.qty[i.inventoryId]) }));
  }
  packHint(i: WithdrawalItem): string { return i.packUnit && i.perPack ? `1 ${i.packUnit}＝${i.perPack} ${i.baseUnit}` : ''; }
  show(qty: number, item: { baseUnit: string; packUnit: string | null; perPack: number | null }): string { return purchaseQty(qty, item); }

  async submit(): Promise<void> {
    if (this.busy) return;
    if (!this.canRecord) { this.formError = '取料須於 POS 後台登記'; return; }
    if (this.staffId === null) { this.formError = '請選擇領取員工'; return; }
    const lines = this.chosen;
    if (!lines.length) { this.formError = '請至少填寫一項原料數量'; return; }
    if (lines.some(l => Math.round(l.qty * 100) !== l.qty * 100)) { this.formError = '數量最多小數 2 位'; return; }
    this.busy = true; this.formError = '';
    try {
      const created = await this.api.create({ staffId: this.staffId, note: this.note.trim() || null,
        lines: lines.map(l => ({ inventoryId: l.item.inventoryId, qty: l.qty })) });
      const who = created[0]?.takenByName ?? '';
      this.ui.notice = `已登記 ${who} 取料 ${created.length} 項。`;
      // 清空，免得下一位沒注意就用別人的名字登記
      this.qty = {}; this.note = ''; this.staffId = null; this.search = '';
      this.date = this.today;
      await this.load();
    } catch (e) { this.formError = errorMessage(e); }
    finally { this.busy = false; }
  }
  clearForm(): void { this.qty = {}; this.note = ''; this.formError = ''; }

  // ---- 作廢 ----
  canVoid(r: WithdrawalRow): boolean { return !r.voided && (this.isManager || r.businessDate === this.today); }
  openVoid(r: WithdrawalRow): void { this.voiding = r; this.voidReason = ''; this.voidError = ''; }
  async confirmVoid(): Promise<void> {
    const r = this.voiding;
    if (!r || this.busy) return;
    if (!this.voidReason.trim()) { this.voidError = '請填寫作廢原因'; return; }
    this.busy = true; this.voidError = '';
    try {
      await this.api.void(r.withdrawalId, this.voidReason.trim());
      this.voiding = null;
      this.ui.notice = `已作廢 ${r.takenByName} 的「${r.name}」。`;
      await this.load();
    } catch (e) { this.voidError = errorMessage(e); }
    finally { this.busy = false; }
  }
}
