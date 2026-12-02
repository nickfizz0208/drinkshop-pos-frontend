import { HttpClient } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { firstValueFrom, Observable, timeout } from 'rxjs';
import { InventoryMovement } from '../models/inventory-count';
import { StockRow } from '../models/warehouse';
import { API_TIMEOUT_MS, PosApiService } from './pos-api.service';

/** 倉庫 API（068，只限店長）：庫存總覽、全店帳面異動紀錄。 */
@Injectable({ providedIn: 'root' })
export class WarehouseApiService {
  private readonly http = inject(HttpClient);
  private readonly pos = inject(PosApiService);
  private wait<T>(request: Observable<T>): Promise<T> { return firstValueFrom(request.pipe(timeout({ first: API_TIMEOUT_MS }))); }
  private get options() { return { headers: this.pos.authHeaders() }; }

  stock(): Promise<StockRow[]> { return this.wait(this.http.get<StockRow[]>('/api/warehouse/stock', this.options)); }
  /** 帳面異動紀錄，新的在前；from／to 為 YYYY-MM-DD（最多 92 天），inventoryId、type 不給就不篩。 */
  movements(filter: { from: string; to: string; inventoryId?: number | null; type?: string | null }): Promise<InventoryMovement[]> {
    const params: Record<string, string> = { from: filter.from, to: filter.to };
    if (filter.inventoryId) params['inventoryId'] = String(filter.inventoryId);
    if (filter.type) params['type'] = filter.type;
    return this.wait(this.http.get<InventoryMovement[]>('/api/inventory-movements', { ...this.options, params }));
  }
}
