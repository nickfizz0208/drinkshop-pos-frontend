import { Component, OnInit, inject } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { errorMessage } from '../../services/pos-api.service';
import { WarehouseApiService } from '../../services/warehouse-api.service';
import { UiStateService } from '../../shared/ui-state.service';
import { formatQty } from '../../shared/pack-format';
import { InventoryMovement } from '../../models/inventory-count';
import { MOVEMENT_MAX_ROWS, MOVEMENT_TYPES } from '../../models/warehouse';
import { taipeiDate } from '../../models/pos';
import { WarehouseHandoffService } from './warehouse-handoff.service';

const addDays = (date: string, days: number) => new Date(Date.parse(date + 'T00:00:00Z') + days * 86400000).toISOString().slice(0, 10);

/**
 * 倉庫・帳面異動紀錄（068，只限店長）：整間店的帳面每次怎麼變的（取料、作廢、收貨、盤點、手動），新的在前。
 * 可以篩日期（最多 92 天）、類型、原料；從庫存總覽按「異動」進來時只看那一項。
 */
@Component({
  selector: 'app-movement-log',
  imports: [FormsModule],
  templateUrl: './movement-log.component.html',
  styleUrl: './movement-log.component.scss'
})
export class MovementLogComponent implements OnInit {
  private readonly api = inject(WarehouseApiService);
  private readonly handoff = inject(WarehouseHandoffService);
  readonly ui = inject(UiStateService);
  readonly types = MOVEMENT_TYPES;
  readonly maxRows = MOVEMENT_MAX_ROWS;

  from = addDays(taipeiDate(), -6);
  to = taipeiDate();
  type: string | null = null;
  item: { inventoryId: number; name: string } | null = null;
  search = '';
  rows: InventoryMovement[] = [];
  loading = false;
  error = '';
  private version = 0;

  ngOnInit(): void {
    const picked = this.handoff.takeMovementItem();
    if (picked) { this.item = picked; this.from = addDays(taipeiDate(), -30); }
    void this.load();
  }

  async load(): Promise<void> {
    if (this.from > this.to) { this.error = '開始日期不能晚於結束日期'; return; }
    const version = ++this.version;
    this.loading = true; this.error = '';
    try {
      const rows = await this.api.movements({ from: this.from, to: this.to, inventoryId: this.item?.inventoryId, type: this.type });
      if (version === this.version) this.rows = rows;
    } catch (e) { if (version === this.version) this.error = errorMessage(e); }
    finally { if (version === this.version) this.loading = false; }
  }

  async selectType(type: string | null): Promise<void> { this.type = type; await this.load(); }
  async clearItem(): Promise<void> { this.item = null; await this.load(); }
  async pickItem(m: InventoryMovement): Promise<void> {
    this.item = { inventoryId: m.inventoryId, name: m.inventoryName }; this.search = ''; await this.load();
  }

  get visibleRows(): InventoryMovement[] {
    const kw = this.search.trim().toLowerCase();
    return kw ? this.rows.filter(m => m.inventoryName.toLowerCase().includes(kw) || (m.note ?? '').toLowerCase().includes(kw)) : this.rows;
  }
  get totalChange(): number { return Math.round(this.visibleRows.reduce((s, m) => s + m.qtyChange * 100, 0)) / 100; }

  q(qty: number, m: InventoryMovement): string { return formatQty(qty, m); }
  signed(qty: number, m: InventoryMovement): string { return (qty > 0 ? '+' : '') + formatQty(qty, m); }
}
