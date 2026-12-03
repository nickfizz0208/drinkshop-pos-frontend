import { HttpClient } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { firstValueFrom, Observable, timeout } from 'rxjs';
import { StoreSettings, StoreStaff } from '../models/store-manage';
import { API_TIMEOUT_MS, PosApiService } from './pos-api.service';

/** 店面管理 API（069，只限店長）：/api/store-manage。 */
@Injectable({ providedIn: 'root' })
export class StoreManageApiService {
  private readonly http = inject(HttpClient);
  private readonly pos = inject(PosApiService);
  private wait<T>(request: Observable<T>): Promise<T> { return firstValueFrom(request.pipe(timeout({ first: API_TIMEOUT_MS }))); }
  private get options() { return { headers: this.pos.authHeaders() }; }

  settings(): Promise<StoreSettings> { return this.wait(this.http.get<StoreSettings>('/api/store-manage/settings', this.options)); }
  saveSettings(autoCloseTime: string): Promise<StoreSettings> {
    return this.wait(this.http.put<StoreSettings>('/api/store-manage/settings', { autoCloseTime }, this.options));
  }
  staff(): Promise<StoreStaff[]> { return this.wait(this.http.get<StoreStaff[]>('/api/store-manage/staff', this.options)); }
  create(body: { username: string; name: string; level: string; password: string }): Promise<StoreStaff> {
    return this.wait(this.http.post<StoreStaff>('/api/store-manage/staff', body, this.options));
  }
  update(staffId: number, body: { name: string; level: string }): Promise<StoreStaff> {
    return this.wait(this.http.put<StoreStaff>(`/api/store-manage/staff/${staffId}`, body, this.options));
  }
  setActive(staffId: number, active: boolean, reason: string | null): Promise<StoreStaff> {
    return this.wait(this.http.put<StoreStaff>(`/api/store-manage/staff/${staffId}/active`, { active, reason }, this.options));
  }
  /** 店長重設（清掉）員工的打卡密碼（064 的 API），要填原因；員工之後自己重新設定。 */
  resetClockPin(staffId: number, reason: string): Promise<{ success: boolean }> {
    return this.wait(this.http.post<{ success: boolean }>(`/api/shift-staff/pin/${staffId}/reset`, { reason }, this.options));
  }
  resetPassword(staffId: number, password: string): Promise<StoreStaff> {
    return this.wait(this.http.put<StoreStaff>(`/api/store-manage/staff/${staffId}/password`, { password }, this.options));
  }
}
