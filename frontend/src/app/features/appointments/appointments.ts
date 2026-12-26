import { AppointmentStatus, VisitType, Appointment, WaitEntry } from '../../core/models';
import { appointmentLabel, isRunning } from '../../core/visit-timing';
import { visitNames, visitTypes } from '../../core/contracts';
import { FormsModule } from '@angular/forms';
import { Component, computed, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { ActivatedRoute, Router } from '@angular/router';
import { LanguageService } from '../../core/i18n/language';
import { ClinicStore, errorText } from '../../core/clinic-store';
import {
  clockAt,
  dateKey,
  localDay,
  minutesAt,
  monthStart,
  newId,
  shiftDay,
  shiftMonth,
  startOfWeek,
} from '../../core/date';
import { occupiesSlot } from '../../core/scheduling';
import { Badge } from '../../ui/badge';
import { Dialog } from '../../ui/dialog';
import { Icon } from '../../ui/icon';
import { PatientPicker } from '../../ui/patient-picker';
import { Feedback } from '../../ui/feedback';
import { Rooms } from './rooms';
import { VisitList } from './visit-list';
import { VisitTime } from '../../ui/visit-time';
import { VisitControl } from '../../ui/visit-control';
import { AppointmentEditor } from './appointment-editor';

type View = 'Day' | 'Week' | 'Month' | 'Agenda' | 'History';
const withinCalendar = (date: string) =>
  date.length === 10 && date >= '0001-01-01' && date <= '9999-12-31';
@Component({
  selector: 'app-appointments',
  imports: [
    FormsModule,
    Icon,
    Badge,
    Dialog,
    PatientPicker,
    AppointmentEditor,
    Rooms,
    VisitList,
    VisitTime,
    VisitControl,
  ],
  templateUrl: './appointments.html',
  styleUrl: './appointments.css',
})
export class Appointments {
  readonly AppointmentStatus = AppointmentStatus;
  readonly visitNames = visitNames;
  readonly appointmentLabel = appointmentLabel;
  readonly isRunning = isRunning;
  readonly i18n = inject(LanguageService);
  private saving = false;
  readonly store = inject(ClinicStore);
  private readonly router = inject(Router);
  private readonly route = inject(ActivatedRoute);
  private readonly feedback = inject(Feedback);
  readonly date = signal(this.store.today());
  readonly mode = signal<View>('Day');
  readonly previousPeriod = computed(() => this.periodDate(-1));
  readonly nextPeriod = computed(() => this.periodDate(1));
  readonly views: View[] = ['Day', 'Agenda', 'Week', 'Month', 'History'];
  readonly roomId = signal('');
  readonly group = signal<'rooms' | 'dentists'>('rooms');
  readonly managing = signal(false);
  readonly planPreset = signal('');
  readonly waitDentist = signal('');
  readonly filtered = computed(() =>
    this.store
      .visits()
      .filter(
        (v) =>
          (!this.roomId() || v.roomId === this.roomId()) &&
          (!this.dentistId() || v.dentistId === this.dentistId()),
      ),
  );
  readonly filterDentists = computed(() =>
    this.store.role() === 'Dentist'
      ? [this.store.profile()]
      : this.store
          .data()
          .staff.filter(
            (d) => d.role === 'Dentist' || this.store.visits().some((v) => v.dentistId === d.id),
          ),
  );
  readonly dentistId = signal('');
  readonly editing = signal(false);
  readonly selected = signal<Appointment | undefined>(undefined);
  readonly waitingEntry = signal<WaitEntry | undefined>(undefined);
  readonly patientPreset = signal('');
  readonly waitOpen = signal(false);
  readonly addingWait = signal(false);
  readonly waitPatient = signal('');
  readonly waitType = signal<VisitType>(VisitType.Consultation);
  readonly waitError = signal('');
  readonly types = visitTypes;
  readonly clock = clockAt;
  readonly minutesAt = minutesAt;
  readonly dentists = computed(() =>
    this.store.role() === 'Dentist' ? [this.store.profile()] : this.store.dentists(),
  );
  private readonly visitsByDate = computed(() => {
    const byDate = new Map<string, Appointment[]>();
    for (const visit of this.filtered()) {
      const day = byDate.get(visit.date);
      if (day) day.push(visit);
      else byDate.set(visit.date, [visit]);
    }
    return byDate;
  });
  readonly list = computed(() =>
    [...(this.visitsByDate().get(this.date()) ?? [])].sort((a, b) =>
      a.start.localeCompare(b.start),
    ),
  );
  readonly outside = computed(() => this.list().filter((a) => !occupiesSlot(a.status)));
  readonly columns = computed(() => {
    const rows = this.list().filter((v) => occupiesSlot(v.status));
    if (this.group() === 'rooms')
      return this.store
        .data()
        .rooms.filter((r) =>
          this.roomId() ? r.id === this.roomId() : r.active || rows.some((v) => v.roomId === r.id),
        )
        .map((r) => ({
          id: r.id,
          name: this.store.roomName(r.id),
          detail: this.i18n.visits(rows.filter((v) => v.roomId === r.id).length),
          visits: rows.filter((v) => v.roomId === r.id),
        }));
    return this.filterDentists()
      .filter((d) =>
        this.dentistId()
          ? d.id === this.dentistId()
          : d.active || rows.some((v) => v.dentistId === d.id),
      )
      .map((d) => ({
        id: d.id,
        name: d.name,
        detail: this.i18n.time(d.start) + ' – ' + this.i18n.time(d.end),
        visits: rows.filter((v) => v.dentistId === d.id),
      }));
  });
  readonly startHour = computed(() =>
    Math.floor(
      Math.min(
        480,
        ...this.dentists().map((c) => minutesAt(c.start)),
        ...this.list().map((a) => minutesAt(a.start)),
      ) / 60,
    ),
  );
  readonly endHour = computed(() =>
    Math.ceil(
      Math.max(
        1080,
        ...this.dentists().map((c) => minutesAt(c.end)),
        ...this.list().map((a) => minutesAt(a.start) + a.minutes),
      ) / 60,
    ),
  );
  readonly hours = computed(() =>
    Array.from({ length: this.endHour() - this.startHour() }, (_, i) => this.startHour() + i),
  );
  readonly label = computed(() =>
    this.mode() === 'History'
      ? this.i18n.t('Past appointments')
      : this.mode() === 'Month'
        ? this.i18n.date(this.date(), 'month')
        : this.mode() === 'Week'
          ? this.i18n.date(startOfWeek(this.date())) +
            ' – ' +
            this.i18n.date(shiftDay(startOfWeek(this.date()), 6))
          : this.i18n.date(this.date(), 'long'),
  );
  readonly tiles = computed(() => {
    const isMonth = this.mode() === 'Month';
    const start = isMonth ? startOfWeek(monthStart(this.date())) : startOfWeek(this.date());
    const grouped = this.visitsByDate();
    const last = shiftDay(shiftMonth(this.date(), 1), -1);
    const count = isMonth
      ? Math.ceil((localDay(last).getDate() + localDay(monthStart(this.date())).getDay()) / 7) * 7
      : 7;
    return Array.from({ length: count }, (_, i) => {
      const date = shiftDay(start, i);
      return {
        date,
        selectable: withinCalendar(date),
        day: localDay(date).getDate(),
        visits: grouped.get(date) ?? [],
      };
    });
  });
  readonly waiting = computed(() =>
    this.store
      .data()
      .waiting.filter(
        (w) => this.store.role() !== 'Dentist' || w.dentistId === this.store.profile().id,
      ),
  );
  constructor() {
    this.route.queryParamMap.pipe(takeUntilDestroyed()).subscribe((params) => {
      const date = params.get('date');
      if (date && withinCalendar(date) && dateKey(localDay(date)) === date) this.pickDay(date);
      const visitId = params.get('visit');
      const visit = visitId && this.store.visits().find((a) => a.id === visitId);
      if (params.has('history')) this.mode.set('History');
      this.waitingEntry.set(undefined);
      if (visit) {
        this.pickDay(visit.date);
        this.edit(visit);
      } else if (params.has('new')) {
        this.newVisit();
        this.patientPreset.set(params.get('patient') ?? '');
        this.planPreset.set(params.get('plan') ?? '');
      } else this.editing.set(false);
    });
  }
  private periodDate(offset: number): string {
    const target =
      this.mode() === 'Month'
        ? shiftMonth(this.date(), offset)
        : shiftDay(this.date(), this.mode() === 'Week' ? offset * 7 : offset);
    return withinCalendar(target) ? target : this.date();
  }
  pickDay(date: string): void {
    this.date.set(date);
    this.mode.set('Day');
  }
  goToDate(input: HTMLInputElement): void {
    if (input.value && input.validity.valid) this.date.set(input.value);
    else input.value = this.date();
  }
  newVisit(waiting?: WaitEntry): void {
    this.selected.set(undefined);
    this.planPreset.set('');
    this.waitingEntry.set(waiting);
    this.patientPreset.set('');
    this.waitOpen.set(false);
    this.editing.set(true);
  }
  edit(visit: Appointment): void {
    this.selected.set(visit);
    this.waitingEntry.set(undefined);
    this.editing.set(true);
  }
  close(): void {
    this.editing.set(false);
    this.selected.set(undefined);
    const query = this.route.snapshot.queryParamMap;
    if (query.has('new') || query.has('visit'))
      void this.router.navigate([], {
        queryParams: this.mode() === 'History' ? { history: 1 } : { date: this.date() },
        replaceUrl: true,
      });
  }
  booked(date: string): void {
    if (this.mode() !== 'Agenda' || this.date() !== date) this.pickDay(date);
    this.roomId.set('');
    this.dentistId.set('');
    this.close();
  }
  async addWait(): Promise<void> {
    const patientId = this.waitPatient();
    if (!this.waitDentist()) {
      this.waitError.set('Choose a dentist.');
      return;
    }
    if (!patientId) {
      this.waitError.set('Select a patient.');
      return;
    }
    if (this.saving) return;
    this.saving = true;
    try {
      await this.store.mutate(
        (s) => {
          if (s.waiting.some((w) => w.patientId === patientId && w.type === this.waitType()))
            throw new Error('This patient is already waiting for this visit type.');
          return {
            ...s,
            waiting: [
              ...s.waiting,
              {
                id: newId(),
                patientId,
                type: this.waitType(),
                dentistId: this.waitDentist(),
                date: dateKey(),
              },
            ],
          };
        },
        (api, next) => api.appointments.addToWaitingList(next.waiting[next.waiting.length - 1]),
      );
      this.addingWait.set(false);
      this.waitPatient.set('');
      this.waitError.set('');
      this.feedback.show('Patient added to waiting list.');
    } catch (e) {
      this.waitError.set(errorText(e));
    } finally {
      this.saving = false;
    }
  }
}
