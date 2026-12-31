import { HttpClient, HttpErrorResponse } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { firstValueFrom } from 'rxjs';
import { API_BASE } from '../../core/api/api-client';
import type { PublicForm, Submission } from './review-models';

export type ReviewFailure = 'invalid' | 'expired' | 'used' | 'connection' | 'slow' | 'rejected';
export function failure(error: unknown): ReviewFailure {
  if (error instanceof HttpErrorResponse) {
    switch (error.status) {
      case 400:
      case 401:
      case 403:
      case 404:
        return 'invalid';
      case 409:
        return 'used';
      case 410:
        return 'expired';
      case 422:
        return 'rejected';
      case 429:
        return 'slow';
    }
  }
  return 'connection';
}
@Injectable({ providedIn: 'root' })
export class PublicReviewApi {
  private readonly http = inject(HttpClient);
  private readonly base = inject(API_BASE);
  private request<T>(path: string, body: object) {
    if (!this.base) return Promise.reject(new Error('No review API'));
    return firstValueFrom(
      this.http.post<T>(this.base + '/public/session-reviews' + path, body, {
        credentials: 'omit',
        cache: 'no-store',
        referrerPolicy: 'no-referrer',
        redirect: 'error',
        timeout: 20000,
      }),
    );
  }
  async form(token: string) {
    const form = await this.request<PublicForm>('/form', { token });
    if (
      !form?.clinic ||
      !/^\d{4}-\d{2}-\d{2}$/.test(form.sessionDate) ||
      !Number.isFinite(Date.parse(form.sessionDate)) ||
      !form.questions?.length ||
      !Array.isArray(form.questions) ||
      form.questions.some((q) => !q.id || !(q.text || q.textAr)) ||
      new Set(form.questions.map((q) => q.id)).size !== form.questions.length
    )
      throw new Error('Invalid form');
    return form;
  }
  send(token: string, reply: Submission) {
    return this.request<void>('', { token, answers: reply.answers, comment: reply.comment });
  }
}
