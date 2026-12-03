import { Component, computed, inject, signal } from '@angular/core';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { FormsModule } from '@angular/forms';
import { searchText } from '../../core/i18n/search';
import { LanguageService } from '../../core/i18n/language';
import { ClinicStore, errorText } from '../../core/clinic-store';
import { subtotal } from '../../core/finance';
import { newId } from '../../core/date';
import { PlanStatus, planStatuses } from '../../core/models';
import { Icon } from '../../ui/icon';
import { Badge } from '../../ui/badge';
import { Dialog } from '../../ui/dialog';
import { Feedback } from '../../ui/feedback';
import { PlanEditor } from './plan-editor';
import { ProcedurePosting } from './procedure-posting';
import { procedureStatus } from '../../core/doctor-accounting';
@Component({
  selector: 'app-plans',
  imports: [FormsModule, RouterLink, Icon, Badge, Dialog, PlanEditor, ProcedurePosting],
  templateUrl: './plans.html',
})
export class Plans {
  readonly i18n = inject(LanguageService);
  private saving = false;
  readonly store = inject(ClinicStore);
  private readonly params = inject(ActivatedRoute).snapshot.queryParamMap;
  private readonly feedback = inject(Feedback);
  readonly query = signal('');
  private readonly searchTerm = computed(() => searchText(this.query()));
  readonly status = signal('');
  readonly adding = signal(this.params.has('new'));
  readonly selected = signal(this.params.get('plan') ?? '');
  readonly preset = this.params.get('patient') ?? '';
  readonly tooth = this.params.get('tooth') ? Number(this.params.get('tooth')) : null;
  readonly note = signal('');
  readonly error = signal('');
  readonly statuses = planStatuses;
  readonly procedureStatus = procedureStatus;
  readonly posting = signal<{ index?: number; next?: PlanStatus } | null>(null);
  readonly total = subtotal;
  readonly list = computed(() =>
    this.store
      .plans()
      .filter(
        (p) =>
          (!this.status() || p.status === this.status()) &&
          searchText(p.title + ' ' + p.id + ' ' + this.store.patientName(p.patientId)).includes(
            this.searchTerm(),
          ),
      ),
  );
  readonly plan = computed(() => this.store.plans().find((p) => p.id === this.selected()));
  readonly labOrders = computed(() =>
    this.store.labOrders().filter((o) => o.planId === this.selected()),
  );
  readonly invoice = computed(() =>
    this.store.data().invoices.find((i) => i.planId === this.selected()),
  );
  open(id: string): void {
    this.selected.set(id);
    this.note.set('');
    this.error.set('');
  }
  changeStatus(status: PlanStatus): void {
    this.posting.set({ next: status });
  }
  async addSession(): Promise<void> {
    if (!this.note().trim()) {
      this.error.set('Enter a session note.');
      return;
    }
    if (this.saving) return;
    this.saving = true;
    try {
      await this.store.mutate(
        (s) => ({
          ...s,
          plans: s.plans.map((p) =>
            p.id === this.selected()
              ? {
                  ...p,
                  sessions: [
                    {
                      id: newId(),
                      at: new Date().toISOString(),
                      note: this.note().trim(),
                      author: this.store.profile().name,
                    },
                    ...p.sessions,
                  ],
                }
              : p,
          ),
        }),
        (api, next) => {
          const plan = next.plans.find((p) => p.id === this.selected())!;
          return api.plans.addSession(plan.id, plan.sessions[0]);
        },
      );
      this.note.set('');
      this.error.set('');
      this.feedback.show('Session recorded.');
    } catch (e) {
      this.error.set(errorText(e));
    } finally {
      this.saving = false;
    }
  }
  print(): void {
    window.print();
  }
}
