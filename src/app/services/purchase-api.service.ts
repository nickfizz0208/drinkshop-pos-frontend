import { HttpClient } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { firstValueFrom, Observable, timeout } from 'rxjs';
import { PurchaseCounts, PurchaseItem, PurchaseRequest, PurchaseStatus } from '../models/purchase';
import { API_TIMEOUT_MS, PosApiService } from './pos-api.service';

/** 進貨申請 API（065）：店長 /api/purchase-requests，總部 /api/hq-purchase-requests。 */
@Injectable({ providedIn: 'root' })
export class PurchaseApiService {
  private readonly http = inject(HttpClient);
  private readonly pos = inject(PosApiService);
  private wait<T>(request: Observable<T>): Promise<T> { return firstValueFrom(request.pipe(timeout({ first: API_TIMEOUT_MS }))); }
  private get options() { return { headers: this.pos.authHeaders() }; }
  private params(filter: { status?: PurchaseStatus | null; storeId?: number | null; from?: string; to?: string }): Record<string, string> {
    const p: Record<string, string> = {};
    if (filter.status) p['status'] = filter.status;
    if (filter.storeId) p['storeId'] = String(filter.storeId);
    if (filter.from) p['from'] = filter.from;
    if (filter.to) p['to'] = filter.to;
    return p;
  }

  // ---- 店長 ----
  items(): Promise<PurchaseItem[]> { return this.wait(this.http.get<PurchaseItem[]>('/api/purchase-requests/items', this.options)); }
  storeList(filter: { status?: PurchaseStatus | null; from?: string; to?: string }): Promise<PurchaseRequest[]> {
    return this.wait(this.http.get<PurchaseRequest[]>('/api/purchase-requests', { ...this.options, params: this.params(filter) }));
  }
  create(body: { note: string | null; lines: { inventoryId: number; qty: number }[] }): Promise<PurchaseRequest> {
    return this.wait(this.http.post<PurchaseRequest>('/api/purchase-requests', body, this.options));
  }
  cancel(id: number): Promise<PurchaseRequest> {
    return this.wait(this.http.post<PurchaseRequest>(`/api/purchase-requests/${id}/cancel`, {}, this.options));
  }
  receive(id: number, body: { note: string | null; lines: { lineId: number; receivedQty: number }[] }): Promise<PurchaseRequest> {
    return this.wait(this.http.post<PurchaseRequest>(`/api/purchase-requests/${id}/receive`, body, this.options));
  }

  // ---- 總部 ----
  hqList(filter: { status?: PurchaseStatus | null; storeId?: number | null; from?: string; to?: string }): Promise<PurchaseRequest[]> {
    return this.wait(this.http.get<PurchaseRequest[]>('/api/hq-purchase-requests', { ...this.options, params: this.params(filter) }));
  }
  counts(): Promise<PurchaseCounts> { return this.wait(this.http.get<PurchaseCounts>('/api/hq-purchase-requests/counts', this.options)); }
  approve(id: number, body: { note: string | null; lines: { lineId: number; approvedQty: number }[] }): Promise<PurchaseRequest> {
    return this.wait(this.http.post<PurchaseRequest>(`/api/hq-purchase-requests/${id}/approve`, body, this.options));
  }
  reject(id: number, reason: string): Promise<PurchaseRequest> {
    return this.wait(this.http.post<PurchaseRequest>(`/api/hq-purchase-requests/${id}/reject`, { reason }, this.options));
  }
  ship(id: number): Promise<PurchaseRequest> {
    return this.wait(this.http.post<PurchaseRequest>(`/api/hq-purchase-requests/${id}/ship`, {}, this.options));
  }
}
