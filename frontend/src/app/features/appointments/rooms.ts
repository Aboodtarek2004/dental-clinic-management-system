import { Component, inject, output, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ClinicStore, errorText } from '../../core/clinic-store';
import { LanguageService } from '../../core/i18n/language';
import { Room } from '../../core/models';
import { Dialog } from '../../ui/dialog';
import { Feedback } from '../../ui/feedback';

@Component({
  selector: 'clinic-rooms',
  imports: [Dialog, FormsModule],
  template: `<ui-dialog [heading]="i18n.t('Manage rooms')" (dismissed)="dismissed.emit()">
    <div class="stack">
      <ul class="note-list">
        @for (r of store.data().rooms; track r.id) {
          <li class="inline">
            <strong
              ><bdi>{{ store.roomName(r.id) }}</bdi></strong
            >
            <small>{{ i18n.label(r.active ? 'Active' : 'Inactive') }}</small>
            <button class="row-link push" (click)="select(r)">{{ i18n.t('Rename') }}</button>
            <button class="btn" [disabled]="busy()" (click)="save(r.name, r.id, !r.active)">
              {{ i18n.t(r.active ? 'Close room' : 'Reopen room') }}
            </button>
          </li>
        }
      </ul>
      <form (ngSubmit)="save(name(), selected())">
        <label
          >{{ i18n.t('Room name')
          }}<input dir="auto" name="name" maxlength="50" required [(ngModel)]="name"
        /></label>
        @if (error()) {
          <p class="message error" role="alert">{{ i18n.label(error()) }}</p>
        }
        <div class="form-actions">
          @if (selected()) {
            <button type="button" class="btn" (click)="select()">{{ i18n.t('Cancel') }}</button>
          }
          <button type="submit" class="btn primary" [disabled]="busy()">
            {{ i18n.t(selected() ? 'Save changes' : 'Add room') }}
          </button>
        </div>
      </form>
    </div></ui-dialog
  >`,
})
export class Rooms {
  readonly i18n = inject(LanguageService);
  readonly store = inject(ClinicStore);
  readonly feedback = inject(Feedback);
  readonly dismissed = output<void>();
  readonly selected = signal('');
  readonly name = signal('');
  readonly error = signal('');
  readonly busy = signal(false);
  select(room?: Room) {
    this.error.set('');
    this.name.set(room?.name ?? '');
    this.selected.set(room?.id ?? '');
  }
  async save(
    name: string,
    id: string,
    active = this.store.data().rooms.find((r) => r.id === id)?.active ?? true,
  ) {
    if (this.busy()) return;
    this.busy.set(true);
    try {
      await this.store.saveRoom(name, id, active);
      this.select();
      this.feedback.show('Rooms updated.');
    } catch (e) {
      this.error.set(errorText(e));
    } finally {
      this.busy.set(false);
    }
  }
}
