import type {
  ReviewDetail,
  ReviewFilters,
  ReviewPage,
  ReviewQuery,
  ReviewRow,
  ReviewStats,
  SessionInfo,
  QuestionScore,
  Score,
} from './review-models';
import { canCompare } from './review-models';

function matches(s: SessionInfo, f: ReviewFilters) {
  return (
    (!f.patientId || s.patientId === f.patientId) &&
    (!f.dentistId || s.dentistId === f.dentistId) &&
    (!f.from || s.sessionDate >= f.from) &&
    (!f.to || s.sessionDate <= f.to) &&
    s.patient.toLowerCase().includes(f.search.trim().toLowerCase())
  );
}
function selected(rows: ReviewDetail[], f: ReviewFilters) {
  return rows.filter(
    (r) =>
      matches(r, f) &&
      (f.notes === 'all' || (f.notes === 'with') === r.hasComment) &&
      (f.rating === 'all' ||
        f.rating === (r.average < 3 ? 'low' : r.average < 4 ? 'middle' : 'high')),
  );
}
function asRow({
  id,
  sessionId,
  patientId,
  patient,
  dentistId,
  dentist,
  sessionDate,
  submittedAt,
  average,
  hasComment,
}: ReviewDetail): ReviewRow {
  return {
    id,
    sessionId,
    patientId,
    patient,
    dentistId,
    dentist,
    sessionDate,
    submittedAt,
    average,
    hasComment,
  };
}
export function reviewPage(rows: ReviewDetail[], query: ReviewQuery): ReviewPage {
  const result = selected(rows, query).sort((a, b) => {
    const latest = b.submittedAt.localeCompare(a.submittedAt) || b.id.localeCompare(a.id);
    switch (query.sort) {
      case 'highest':
        return b.average - a.average || latest;
      case 'lowest':
        return a.average - b.average || latest;
      case 'oldest':
        return -latest;
      default:
        return latest;
    }
  });
  const start = (query.page - 1) * query.pageSize;
  return { items: result.slice(start, start + query.pageSize).map(asRow), total: result.length };
}
function include(score: Score, value: number) {
  score.average = (score.average * score.count + value) / (score.count + 1);
  score.count++;
}
export function reviewStats(
  rows: ReviewDetail[],
  sessions: SessionInfo[],
  f: ReviewFilters,
): ReviewStats {
  const selectedRows = selected(rows, f);
  const forms = new Set<string>();
  const questions = new Map<string, QuestionScore>();
  const staff = new Map<string, Score & { id: string; name: string }>();
  const days = new Map<string, Score & { date: string }>();
  const distribution = [0, 0, 0, 0, 0];
  for (const row of selectedRows) {
    forms.add(JSON.stringify(row.snapshot));
    const dentist = staff.get(row.dentistId) ?? {
      id: row.dentistId,
      name: row.dentist,
      count: 0,
      average: 0,
    };
    include(dentist, row.average);
    staff.set(row.dentistId, dentist);
    const day = days.get(row.sessionDate) ?? { date: row.sessionDate, count: 0, average: 0 };
    include(day, row.average);
    days.set(day.date, day);
    const answers = new Map(row.answers.map((a) => [a.questionId, a.rating]));
    for (const { id, text, textAr } of row.snapshot.questions) {
      // Keep rewritten prompts separate even if the logical question id was reused.
      const key = JSON.stringify([id, text, textAr]);
      const score = questions.get(key) ?? { id, text, textAr, count: 0, average: 0 };
      const rating = answers.get(id);
      if (rating !== undefined) {
        include(score, rating);
        distribution[rating - 1]++;
      }
      questions.set(key, score);
    }
  }
  const total = selectedRows.length;
  return {
    total,
    rated: new Set(selectedRows.map((r) => r.sessionId)).size,
    eligible: canCompare(f) ? sessions.filter((s) => matches(s, f)).length : null,
    average: total ? selectedRows.reduce((n, r) => n + r.average, 0) / total : null,
    low: selectedRows.filter((r) => r.average < 3).length,
    distribution,
    dentists: [...staff.values()],
    questions: [...questions.values()],
    trend: [...days.values()].sort((a, b) => a.date.localeCompare(b.date)),
    mixedForms: forms.size > 1,
  };
}
