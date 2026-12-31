import { Component, computed, inject, linkedSignal, output, resource, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { LanguageService } from '../../core/i18n/language';
import { Icon } from '../../ui/icon';
import { ReviewForm } from './review-form';
import { ReviewService } from './review-service';
import {
  questionLabel,
  questionnaire,
  settingsIssue,
  type PublicForm,
  type ReviewQuestion,
  type ReviewSettings,
} from './review-models';

export function removeQuestion(draft: ReviewSettings, index: number): ReviewSettings {
  const questions = draft.questions.slice();
  const existing = questions[index];
  if (existing.used) questions[index] = { ...existing, active: false, archived: true };
  else questions.splice(index, 1);
  return { ...draft, questions };
}
export function restoreQuestions(draft: ReviewSettings, defaults: ReviewSettings): ReviewSettings {
  const archived = draft.questions
    .filter((q) => q.used)
    .map((q) => ({ ...q, active: false, archived: true }));
  // New prompts get fresh identities. The originals remain readable in historical responses.
  return {
    ...defaults,
    questions: [
      ...defaults.questions.map((q) => ({ ...q, id: undefined, used: false })),
      ...archived,
    ],
  };
}
@Component({
  selector: 'review-builder',
  imports: [Icon, FormsModule, ReviewForm],
  templateUrl: './review-builder.html',
  styleUrl: './review-builder.css',
})
export class ReviewBuilder {
  readonly service = inject(ReviewService);
  readonly i = inject(LanguageService);
  readonly finished = output<boolean>();
  readonly document = resource({
    params: () => this.service.owner() || undefined,
    loader: () => this.service.settings(),
  });
  readonly draft = linkedSignal<ReviewSettings>(() =>
    this.document.hasValue()
      ? structuredClone(this.document.value().settings)
      : { questions: [], limit: null, comments: true },
  );
  readonly visible = computed(() => this.draft().questions.filter((q) => !q.archived));
  readonly archived = computed(() => this.draft().questions.filter((q) => q.archived));
  readonly active = computed(() => this.visible().filter((q) => q.active).length);
  readonly issue = computed(() => settingsIssue(this.draft()));
  readonly preview = computed<PublicForm>(() => ({
    ...questionnaire(this.draft()),
    clinic: 'Dental Clinic OS',
    sessionDate: this.service.store.today(),
  }));
  readonly saving = signal(false);
  readonly error = signal('');
  readonly label = questionLabel;
  readonly dragging = signal<number | null>(null);
  readonly over = signal(-1);
  readonly resetting = signal(false);
  patch(change: Partial<ReviewSettings>) {
    this.draft.update((s) => ({ ...s, ...change }));
    this.error.set('');
  }
  update(q: ReviewQuestion, change: Partial<ReviewQuestion>) {
    this.patch({
      questions: this.draft().questions.map((row) => (row === q ? { ...q, ...change } : row)),
    });
  }
  add() {
    this.patch({
      questions: [
        ...this.draft().questions,
        { text: '', textAr: '', active: true, used: false, required: false, archived: false },
      ],
    });
  }
  remove(q: ReviewQuestion) {
    this.patch(removeQuestion(this.draft(), this.draft().questions.indexOf(q)));
  }
  restore() {
    const data = this.document.value();
    if (data) this.patch(restoreQuestions(this.draft(), data.defaults));
    this.resetting.set(false);
  }
  move(from: number, to: number) {
    const rows = this.visible().slice();
    if (from < 0 || from >= rows.length || to < 0 || to >= rows.length || from === to) return;
    rows.splice(to, 0, rows.splice(from, 1)[0]);
    this.patch({ questions: [...rows, ...this.archived()] });
  }
  start(event: DragEvent, index: number) {
    this.dragging.set(index);
    event.dataTransfer?.setData('text/plain', String(index));
  }
  drop(index: number) {
    this.move(this.dragging() ?? -1, index);
    this.end();
  }
  end() {
    this.dragging.set(null);
    this.over.set(-1);
  }
  async save() {
    const doc = this.document.value();
    if (this.issue() || this.saving() || !doc) return;
    this.saving.set(true);
    this.error.set('');
    try {
      await this.service.save(this.draft(), doc.revision);
      this.finished.emit(true);
    } catch (e) {
      this.error.set(e instanceof Error ? e.message : 'Could not save the review form.');
    } finally {
      this.saving.set(false);
    }
  }
}
