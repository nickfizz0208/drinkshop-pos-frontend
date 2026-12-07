import { Component, Input, OnChanges } from '@angular/core';
import { inject } from '@angular/core';
import { ConsumptionApiService } from '../../services/consumption-api.service';
import { errorMessage } from '../../services/pos-api.service';
import { CompareRow } from '../../models/consumption';
import { plainQty } from '../../shared/pack-format';

type Filter = 'gap' | 'all';
/** 差異超過這個百分比（或沒有預估用量卻有取料）就標出來。 */
const GAP_RATE = 10;

/**
 * 消耗分析・預估 vs 實際（店長）：照配方算的用量 vs 實際取料登記，差距大的標出來。
 * 拿得比預估多：浪費、做壞、份量給太多、漏記報廢；拿得比預估少：取料漏登記，或配方份量設太多。
 */
@Component({
  selector: 'app-consumption-compare',
  templateUrl: './consumption-compare.component.html',
  styleUrl: './consumption-compare.component.scss'
})
export class ConsumptionCompareComponent implements OnChanges {
  private readonly api = inject(ConsumptionApiService);
  @Input() year = 2026;
  @Input() month = 1;
  rows: CompareRow[] = [];
  loading = false;
  error = '';
  filter: Filter = 'gap';
  readonly gapRate = GAP_RATE;
  private version = 0;

  ngOnChanges(): void { void this.load(); }

  async load(): Promise<void> {
    const version = ++this.version;
    this.loading = true; this.error = '';
    try {
      const res = await this.api.getCompare(Number(this.year), Number(this.month));
      if (version !== this.version) return;
      this.rows = res.rows;
      if (this.filter === 'gap' && !this.gapCount) this.filter = 'all';
    } catch (e) { if (version === this.version) this.error = errorMessage(e); }
    finally { if (version === this.version) this.loading = false; }
  }

  /** 差距大：差異 ≥ 10%，或沒有預估用量卻有取料。 */
  isGap(r: CompareRow): boolean {
    return r.diff_rate === null ? r.withdrawn > 0 : Math.abs(r.diff_rate) >= GAP_RATE;
  }
  get gapCount(): number { return this.rows.filter(r => this.isGap(r)).length; }
  get visibleRows(): CompareRow[] {
    const list = this.filter === 'gap' ? this.rows.filter(r => this.isGap(r)) : this.rows;
    return [...list].sort((a, b) => Math.abs(b.diff_rate ?? 1000) - Math.abs(a.diff_rate ?? 1000) || Math.abs(b.diff) - Math.abs(a.diff));
  }
  get totalOver(): number { return this.rows.filter(r => this.isGap(r) && r.diff > 0).length; }
  get totalUnder(): number { return this.rows.filter(r => this.isGap(r) && r.diff < 0).length; }

  q(n: number, r: CompareRow): string { return `${plainQty(n)} ${r.unit}`; }
  signed(n: number, r: CompareRow): string { return (n > 0 ? '+' : n < 0 ? '−' : '') + this.q(Math.abs(n), r); }
  rate(r: CompareRow): string {
    if (r.diff_rate === null) return r.withdrawn > 0 ? '無預估值' : '—';
    return (r.diff_rate > 0 ? '+' : r.diff_rate < 0 ? '−' : '') + plainQty(Math.abs(r.diff_rate)) + '%';
  }
  /** 一句話說明可能的原因。 */
  hint(r: CompareRow): string {
    if (!this.isGap(r)) return '';
    if (r.estimated === 0) return '依配方本月不應使用此原料，請確認配方是否漏設';
    if (r.diff > 0) return r.wasted > 0 ? '取料高於預估（含報廢）：請確認是否有浪費或份量過多' : '取料高於預估：可能有浪費、製作失誤、份量過多或報廢未登記';
    return '取料低於預估：可能有取料未登記，或配方用量設定過高';
  }
}
