import { HttpClient } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { firstValueFrom, Observable, timeout } from 'rxjs';
import { PurchaseCounts, PurchaseFilter, PurchaseHistoryRow, PurchaseItem, PurchaseRequest } from '../models/purchase';
import { API_TIMEOUT_MS, PosApiService } from './pos-api.service';

/** 進貨申請 API（065、076）：店長 /api/purchase-requests，總部 /api/hq-purchase-requests。 */
@Injectable({ providedIn: 'root' })
export class PurchaseApiService {
  private readonly http = inject(HttpClient);
  private readonly pos = inject(PosApiService);
  private wait<T>(request: Observable<T>): Promise<T> { return firstValueFrom(request.pipe(timeout({ first: API_TIMEOUT_MS }))); }
  private get options() { return { headers: this.pos.authHeaders() }; }
  private params(filter: {
    status?: PurchaseFilter | null; storeId?: number | null; from?: string; to?: string; category?: string | null; region?: string | null;
  }): Record<string, string> {
    const p: Record<string, string> = {};
    if (filter.status) p['status'] = filter.status;
    if (filter.storeId) p['storeId'] = String(filter.storeId);
    if (filter.category) p['category'] = filter.category;
    if (filter.region) p['region'] = filter.region;
    if (filter.from) p['from'] = filter.from;
    if (filter.to) p['to'] = filter.to;
    return p;
  }

  // ---- 店長 ----
  items(): Promise<PurchaseItem[]> { return this.wait(this.http.get<PurchaseItem[]>('/api/purchase-requests/items', this.options)); }
  storeList(filter: { status?: PurchaseFilter | null; from?: string; to?: string }): Promise<PurchaseRequest[]> {
    return this.wait(this.http.get<PurchaseRequest[]>('/api/purchase-requests', { ...this.options, params: this.params(filter) }));
  }
  create(body: { note: string | null; lines: { inventoryId: number; qty: number }[] }): Promise<PurchaseRequest> {
    return this.wait(this.http.post<PurchaseRequest>('/api/purchase-requests', body, this.options));
  }
  cancel(id: number): Promise<PurchaseRequest> {
    return this.wait(this.http.post<PurchaseRequest>(`/api/purchase-requests/${id}/cancel`, {}, this.options));
  }
  /** 確認一批收貨：每項實收數（不給的照這批出貨數）。 */
  receiveShipment(id: number, shipmentId: number, body: { note: string | null; lines: { shipmentLineId: number; receivedQty: number }[] }): Promise<PurchaseRequest> {
    return this.wait(this.http.post<PurchaseRequest>(`/api/purchase-requests/${id}/shipments/${shipmentId}/receive`, body, this.options));
  }
  /** 品項進貨紀錄（自己店）。 */
  storeHistory(filter: { from?: string; to?: string; category?: string | null }): Promise<PurchaseHistoryRow[]> {
    return this.wait(this.http.get<PurchaseHistoryRow[]>('/api/purchase-requests/history', { ...this.options, params: this.params(filter) }));
  }

  // ---- 總部 ----
  hqList(filter: { status?: PurchaseFilter | null; storeId?: number | null; from?: string; to?: string }): Promise<PurchaseRequest[]> {
    return this.wait(this.http.get<PurchaseRequest[]>('/api/hq-purchase-requests', { ...this.options, params: this.params(filter) }));
  }
  counts(): Promise<PurchaseCounts> { return this.wait(this.http.get<PurchaseCounts>('/api/hq-purchase-requests/counts', this.options)); }
  approve(id: number, body: { note: string | null; lines: { lineId: number; approvedQty: number }[] }): Promise<PurchaseRequest> {
    return this.wait(this.http.post<PurchaseRequest>(`/api/hq-purchase-requests/${id}/approve`, body, this.options));
  }
  reject(id: number, reason: string): Promise<PurchaseRequest> {
    return this.wait(this.http.post<PurchaseRequest>(`/api/hq-purchase-requests/${id}/reject`, { reason }, this.options));
  }
  /** 出一批貨：每項這次出多少（0＝這次不出）。 */
  ship(id: number, body: { note: string | null; lines: { lineId: number; qty: number }[] }): Promise<PurchaseRequest> {
    return this.wait(this.http.post<PurchaseRequest>(`/api/hq-purchase-requests/${id}/ship`, body, this.options));
  }
  /** 依品項一次出給好幾張申請單（每張各開一張出貨單）。 */
  shipBatch(body: { note: string | null; lines: { requestId: number; lineId: number; qty: number }[] }): Promise<PurchaseRequest[]> {
    return this.wait(this.http.post<PurchaseRequest[]>('/api/hq-purchase-requests/ship-batch', body, this.options));
  }
  /** 剩下沒出的量結案。 */
  close(id: number, reason: string): Promise<PurchaseRequest> {
    return this.wait(this.http.post<PurchaseRequest>(`/api/hq-purchase-requests/${id}/close`, { reason }, this.options));
  }
  /** 品項進貨紀錄（全部分店）。 */
  hqHistory(filter: { from?: string; to?: string; category?: string | null; region?: string | null; storeId?: number | null }): Promise<PurchaseHistoryRow[]> {
    return this.wait(this.http.get<PurchaseHistoryRow[]>('/api/hq-purchase-requests/history', { ...this.options, params: this.params(filter) }));
  }
}
