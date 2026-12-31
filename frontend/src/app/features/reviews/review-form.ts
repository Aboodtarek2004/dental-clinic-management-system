import { Component, computed, ElementRef, inject, input, output, signal } from '@angular/core';
import { Icon } from '../../ui/icon';
import { ReviewBrand } from './review-brand';
import { LanguageService } from '../../core/i18n/language';
import { questionLabel, validSubmission, type PublicForm, type Submission } from './review-models';

@Component({
  selector: 'review-form',
  imports: [Icon, ReviewBrand],
  templateUrl: './review-form.html',
  styleUrl: './review-form.css',
})
export class ReviewForm {
  readonly i = inject(LanguageService);
  private readonly host = inject(ElementRef<HTMLElement>);
  readonly form = input.required<PublicForm>();
  readonly busy = input(false);
  readonly preview = input(false);
  readonly error = input('');
  readonly submitted = output<Submission>();
  readonly stars = [1, 2, 3, 4, 5];
  readonly label = questionLabel;
  readonly scores = signal<ReadonlyMap<string, number>>(new Map());
  readonly comment = signal('');
  readonly attempted = signal(false);
  readonly reply = computed<Submission>(() => ({
    answers: this.form().questions.flatMap((q) => {
      const rating = this.scores().get(q.id);
      return rating ? [{ questionId: q.id, rating }] : [];
    }),
    comment: this.form().comments ? this.comment().trim() || undefined : undefined,
  }));
  readonly valid = computed(() => validSubmission(this.form(), this.reply()));
  rate(id: string, value: number) {
    if (this.busy()) return;
    const updated = new Map(this.scores());
    if (value) updated.set(id, value);
    else updated.delete(id);
    this.scores.set(updated);
  }
  send() {
    if (this.busy() || this.preview()) return;
    this.attempted.set(true);
    if (!this.valid()) {
      const index = this.form().questions.findIndex((q) => q.required && !this.scores().has(q.id));
      this.host.nativeElement
        .querySelectorAll('fieldset')
        [Math.max(index, 0)]?.querySelector('input')
        ?.focus();
      return;
    }
    this.submitted.emit(this.reply());
  }
}
