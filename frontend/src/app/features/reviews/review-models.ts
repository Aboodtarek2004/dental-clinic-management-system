/** Questions are ordered by array position. Draft questions have no server id yet. */
export interface QuestionText {
  text: string;
  textAr?: string;
}
export interface ReviewQuestion extends QuestionText {
  id?: string;
  active: boolean;
  required: boolean;
  archived: boolean;
  used: boolean;
}
export interface ReviewSettings {
  questions: ReviewQuestion[];
  limit: number | null;
  comments: boolean;
}
export interface SettingsDocument {
  settings: ReviewSettings;
  defaults: ReviewSettings;
  revision: string;
}
export interface FrozenQuestion extends QuestionText {
  id: string;
  required: boolean;
}
export interface Questionnaire {
  questions: FrozenQuestion[];
  comments: boolean;
}
/** The only DTO sent to an unauthenticated visitor. */
export interface PublicForm extends Questionnaire {
  clinic: string;
  logoPath?: string;
  firstName?: string;
  dentist?: string;
  sessionDate: string;
}
export interface Answer {
  questionId: string;
  rating: number;
}
export interface Submission {
  answers: Answer[];
  comment?: string;
}
export interface SessionInfo {
  sessionId: string;
  patientId: string;
  patient: string;
  dentistId: string;
  dentist: string;
  sessionDate: string;
}
export interface ReviewRow extends SessionInfo {
  id: string;
  submittedAt: string;
  average: number;
  hasComment: boolean;
}
export interface ReviewDetail extends ReviewRow, Submission {
  snapshot: Questionnaire;
}
export type ReviewStatus =
  | { sessionId: string; state: 'new' | 'expired' | 'ineligible' }
  | { sessionId: string; state: 'pending'; expiresAt: string }
  | { sessionId: string; state: 'reviewed'; reviewId?: string; average?: number };
export interface IssuedLink {
  url: string;
  expiresAt: string;
}
export interface ReviewFilters {
  patientId: string;
  search: string;
  dentistId: string;
  from: string;
  to: string;
  rating: 'all' | 'low' | 'middle' | 'high';
  notes: 'all' | 'with' | 'without';
}
export type ReviewSort = 'newest' | 'oldest' | 'highest' | 'lowest';
export interface ReviewQuery extends ReviewFilters {
  page: number;
  pageSize: number;
  sort: ReviewSort;
}
export interface ReviewPage {
  items: ReviewRow[];
  total: number;
}
export interface Score {
  average: number;
  count: number;
}
export interface QuestionScore extends Score, QuestionText {
  id: string;
}
export interface DentistScore extends Score {
  id: string;
  name: string;
}
export interface ReviewStats {
  total: number;
  rated: number;
  eligible: number | null;
  average: number | null;
  low: number;
  distribution: number[];
  questions: QuestionScore[];
  dentists: DentistScore[];
  trend: (Score & { date: string })[];
  mixedForms: boolean;
}
export function emptyFilters(patientId = ''): ReviewFilters {
  return { patientId, search: '', dentistId: '', from: '', to: '', rating: 'all', notes: 'all' };
}
export function questionLabel(q: QuestionText, language: string) {
  return language === 'ar' ? q.textAr || q.text : q.text || q.textAr || '';
}
export function settingsIssue(s: ReviewSettings): string {
  const active = s.questions.filter((q) => q.active && !q.archived);
  if (!active.length) return 'Enable at least one question.';
  if (s.questions.some((q) => !q.archived && !q.text.trim() && !q.textAr?.trim()))
    return 'Enter text for each question.';
  if (
    s.limit !== null &&
    (!Number.isSafeInteger(s.limit) || s.limit < 1 || s.limit > active.length)
  )
    return 'Select a number between one and the active question count.';
  return '';
}
export function questionnaire(s: ReviewSettings): Questionnaire {
  return {
    comments: s.comments,
    questions: s.questions
      .filter((q) => q.active && !q.archived)
      .slice(0, s.limit ?? undefined)
      .map(({ id, text, textAr, required }, i) => ({
        id: id ?? 'draft-' + i,
        text: text.trim(),
        textAr: textAr?.trim(),
        required,
      })),
  };
}
export function validSubmission(form: Questionnaire, reply: Submission): boolean {
  const ids = new Set(reply.answers.map((a) => a.questionId));
  const allowed = new Set(form.questions.map((q) => q.id));
  return (
    !!ids.size &&
    ids.size === reply.answers.length &&
    (!reply.comment || (form.comments && reply.comment.length <= 500)) &&
    reply.answers.every(
      (a) =>
        allowed.has(a.questionId) && Number.isInteger(a.rating) && a.rating >= 1 && a.rating <= 5,
    ) &&
    form.questions.every((q) => !q.required || ids.has(q.id))
  );
}
export function average(answers: Answer[]): number | null {
  return answers.length ? answers.reduce((s, a) => s + a.rating, 0) / answers.length : null;
}
export function canCompare(f: ReviewFilters) {
  return f.rating === 'all' && f.notes === 'all';
}
export const scoreText = (value: number) => Number(value.toFixed(2)).toString();
