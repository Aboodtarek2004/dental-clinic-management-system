import type { ClinicStore } from '../../core/clinic-store';
import { timestampDate } from '../../core/date';
import { AppointmentStatus } from '../../core/models';
import { staleRecord, unavailable } from '../../core/records/guards';
import { defaultQuestions } from './demo-questions';
import { reviewPage, reviewStats } from './demo-statistics';
import {
  average,
  questionnaire,
  validSubmission,
  type PublicForm,
  type Questionnaire,
  type ReviewDetail,
  type ReviewFilters,
  type ReviewQuery,
  type ReviewSettings,
  type ReviewStatus,
  type SessionInfo,
  type SettingsDocument,
  type Submission,
} from './review-models';

interface Trial {
  sessionId: string;
  expiresAt: string;
  snapshot: Questionnaire;
  result?: Submission & { submittedAt: string };
}
interface DemoState {
  settings: ReviewSettings;
  revision: number;
  lastQuestion: number;
  trials: Trial[];
}
const stale = () => new Error(staleRecord);

// Offline trials have no public URL or credential. The scan preview is independent of trial data.
export class DemoReviews {
  private readonly key: string;
  constructor(private readonly store: ClinicStore) {
    this.key = 'dental-clinic-os.v2.reviews.' + (store.sampleMode ? 'sample' : 'original');
  }
  private sessions(): SessionInfo[] {
    const visits = new Map(this.store.data().appointments.map((v) => [v.id, v]));
    return this.store.data().plans.flatMap((plan) =>
      plan.sessions.flatMap((s) => {
        const visit = s.appointmentId ? visits.get(s.appointmentId) : undefined;
        if (s.labOrderId || (s.appointmentId && visit?.status !== AppointmentStatus.Completed))
          return [];
        const sessionDate = visit?.date ?? timestampDate(s.at);
        if (sessionDate > this.store.today()) return [];
        const dentistId = visit?.dentistId ?? plan.dentistId;
        return [
          {
            sessionId: s.id,
            patientId: plan.patientId,
            patient: this.store.patientName(plan.patientId),
            dentistId,
            dentist: this.store.staffName(dentistId),
            sessionDate,
          },
        ];
      }),
    );
  }
  private read(): DemoState {
    const saved = localStorage.getItem(this.key);
    if (saved) return JSON.parse(saved);
    const settings = defaultQuestions();
    settings.questions.forEach((q, i) => (q.id = 'q' + (i + 1)));
    const data: DemoState = {
      settings,
      lastQuestion: settings.questions.length,
      revision: 1,
      trials: [],
    };
    if (this.store.sampleMode) {
      const examples = new Map<string, [number[], string?]>([
        ['PL-0102-s1', [[5, 5, 4, 5, 4, 4], 'كان شرح الخطة واضحًا.']],
        ['PL-0103-s1', [[4, 5, 4, 4, 5, 3, 4]]],
        ['PL-0104-s1', [[3, 3, 2, 3, 2, 1], 'انتظرت طويلًا قبل الدخول.']],
        ['PL-0106-s1', [[4, 4, 5, 4, 5, 3, 4]]],
        ['PL-0109-s1', [[5, 4, 5, 5, 4, 5]]],
      ]);
      for (const { sessionId, sessionDate } of this.sessions()) {
        const values = examples.get(sessionId);
        if (!values) continue;
        const [scores, comment] = values;
        const snapshot = questionnaire(settings);
        const answers = scores.map((rating, n) => ({
          questionId: snapshot.questions[n].id,
          rating,
        }));
        const submittedAt = new Date(sessionDate + 'T09:00:00').toISOString();
        data.trials.push({
          sessionId,
          expiresAt: submittedAt,
          snapshot,
          result: { submittedAt, comment, answers },
        });
      }
    }
    this.commit(data);
    return data;
  }
  private commit(data: DemoState) {
    localStorage.setItem(this.key, JSON.stringify(data));
  }
  settings(): SettingsDocument {
    const data = this.read();
    const linked = new Set(data.trials.flatMap((t) => t.snapshot.questions.map((q) => q.id)));
    for (const q of data.settings.questions) q.used = !!q.id && linked.has(q.id);
    return {
      settings: data.settings,
      defaults: defaultQuestions(),
      revision: String(data.revision),
    };
  }
  save(settings: ReviewSettings, revision: string) {
    const data = this.read();
    if (String(data.revision) !== revision) throw stale();
    const linked = new Set(data.trials.flatMap((t) => t.snapshot.questions.map((q) => q.id)));
    data.settings = structuredClone(settings);
    for (const q of data.settings.questions) {
      q.id ??= 'q' + ++data.lastQuestion;
      q.used = linked.has(q.id);
    }
    for (const q of this.settings().settings.questions) {
      if (q.used && !data.settings.questions.some((next) => next.id === q.id)) {
        data.settings.questions.push({ ...q, archived: true, active: false });
      }
    }
    data.revision++;
    this.commit(data);
  }
  states(ids: string[], owner: boolean): ReviewStatus[] {
    const data = this.read();
    const eligible = new Set(this.sessions().map((s) => s.sessionId));
    return ids.map((sessionId) => {
      const t = data.trials.find((t) => t.sessionId === sessionId);
      if (!eligible.has(sessionId)) return { sessionId, state: 'ineligible' };
      if (!t) return { sessionId, state: 'new' };
      if (t.result)
        return {
          sessionId,
          state: 'reviewed',
          ...(owner ? { reviewId: sessionId, average: average(t.result.answers)! } : {}),
        };
      return Date.parse(t.expiresAt) <= Date.now()
        ? { sessionId, state: 'expired' }
        : { sessionId, state: 'pending', expiresAt: t.expiresAt };
    });
  }
  begin(sessionId: string, regenerate: boolean) {
    const data = this.read();
    const old = data.trials.find((t) => t.sessionId === sessionId);
    if (
      !this.sessions().some((s) => s.sessionId === sessionId) ||
      old?.result ||
      !!old !== regenerate
    )
      throw stale();
    const expiresAt = new Date(Date.now() + 30 * 60000).toISOString();
    data.trials = data.trials.filter((t) => t !== old);
    data.trials.push({ sessionId, expiresAt, snapshot: questionnaire(data.settings) });
    this.commit(data);
    return { expiresAt };
  }
  private pending(sessionId: string) {
    const data = this.read();
    const trial = data.trials.find((t) => t.sessionId === sessionId);
    const info = this.sessions().find((s) => s.sessionId === sessionId);
    if (!trial || trial.result || Date.parse(trial.expiresAt) <= Date.now() || !info) throw stale();
    return { data, trial, info };
  }
  preview(sessionId: string): PublicForm {
    const { trial, info } = this.pending(sessionId);
    return {
      ...trial.snapshot,
      sessionDate: info.sessionDate,
      firstName: info.patient.split(' ')[0],
      dentist: info.dentist,
      clinic: 'Dental Clinic OS',
    };
  }
  submit(sessionId: string, expiresAt: string, reply: Submission) {
    const { trial, data } = this.pending(sessionId);
    if (trial.expiresAt !== expiresAt || !validSubmission(trial.snapshot, reply)) throw stale();
    trial.result = { ...reply, submittedAt: new Date().toISOString() };
    this.commit(data);
  }
  private reviews(): ReviewDetail[] {
    const sessions = new Map(this.sessions().map((s) => [s.sessionId, s]));
    return this.read().trials.flatMap((t) => {
      const session = sessions.get(t.sessionId);
      if (!t.result || !session) return [];
      return [
        {
          ...session,
          id: t.sessionId,
          ...t.result,
          snapshot: t.snapshot,
          average: average(t.result.answers)!,
          hasComment: !!t.result.comment,
        },
      ];
    });
  }
  detail(id: string) {
    const detail = this.reviews().find((r) => r.id === id);
    if (!detail) throw new Error(unavailable);
    return detail;
  }
  page(query: ReviewQuery) {
    return reviewPage(this.reviews(), query);
  }
  statistics(filters: ReviewFilters) {
    return reviewStats(this.reviews(), this.sessions(), filters);
  }
}
