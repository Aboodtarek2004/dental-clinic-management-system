import { TestBed } from '@angular/core/testing';
import { provideRouter, withComponentInputBinding } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { routes } from '../../app.routes';
import { ClinicStore } from '../../core/clinic-store';
import { createSampleClinic } from '../../core/sample-clinic';
import { LanguageService } from '../../core/i18n/language';
import { Reports } from './reports';

interface Worksheet {
  sheet: string;
  rightToLeft: boolean;
  data: (number | string)[][];
}

const writeWorkbook = vi.hoisted(() =>
  vi.fn((_sheets: Worksheet[]) => ({ toBlob: async () => new Blob() })),
);
vi.mock('write-excel-file/universal', () => ({ default: writeWorkbook }));

describe('report summaries and Excel exports', () => {
  let harness: RouterTestingHarness;
  let store: ClinicStore;
  let filename: string;

  beforeEach(async () => {
    vi.clearAllMocks();
    filename = '';
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (
      this: HTMLAnchorElement,
    ) {
      filename = this.download;
    });
    vi.stubGlobal(
      'URL',
      class extends URL {
        static override createObjectURL() {
          return 'blob:report';
        }
        static override revokeObjectURL() {}
      },
    );
    localStorage.clear();
    sessionStorage.clear();
    TestBed.configureTestingModule({
      providers: [provideRouter(routes, withComponentInputBinding())],
    });
    store = TestBed.inject(ClinicStore);
    harness = await RouterTestingHarness.create();
  });

  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it('shows the daily clinic metrics and exports the same values as numeric cells', async () => {
    const report = await harness.navigateByUrl('/reports', Reports);
    const page = harness.routeNativeElement!;
    const day = [...page.querySelectorAll('button')].find(
      (button) => button.textContent.trim() === 'Day',
    )!;
    day.click();
    harness.detectChanges();

    const metrics = [...page.querySelectorAll('.metric-value')].map((item) =>
      item.textContent.trim(),
    );
    expect(metrics[0]).toMatch(/^640\s+JOD$/);
    expect(metrics[1]).toBe('18');
    expect(metrics[2]).toBe('4');
    expect(metrics[3]).toMatch(/^320\s+JOD$/);

    await report.export();
    const [sheets] = writeWorkbook.mock.lastCall!;
    expect(sheets[0].sheet).toBe('Summary');
    expect(sheets[0].data.slice(1)).toEqual([
      ['Collections (JOD)', 640],
      ['Appointments', 18],
      ['New patients', 4],
      ['Current patient balances (JOD)', 320],
    ]);
    expect(sheets.slice(1).map((sheet) => sheet.sheet)).toEqual(
      [...page.querySelectorAll('.panel h2')].map((heading) => heading.textContent.trim()),
    );
    expect(filename).toBe('clinic-report-' + store.today() + '-to-' + store.today() + '.xlsx');
  });

  it('sorts displayed net amounts without changing period totals or the workbook order', async () => {
    const day = '2026-12-29';
    await store.mutate(() => createSampleClinic(day));
    const report = await harness.navigateByUrl('/reports', Reports);
    report.date.set(day);
    report.tables.set(true);
    harness.detectChanges();
    const table = harness.routeNativeElement!.querySelector('report-table table')!;
    const viewport = table.closest<HTMLElement>('.table-scroll')!;
    const header = table.querySelector('thead th:last-child')!;
    const amounts = () =>
      [...table.querySelectorAll('tbody td:last-child')].map((td) => td.textContent.trim());
    const original = report.sections()[0].rows.map((row) => [...row]);
    const net = original.map((row) => Number(row.at(-1)));
    expect(net.length).toBeGreaterThan(1);
    const ascending = [...net].sort((a, b) => a - b);
    function sortAndCheck(direction: string | null, values: number[]) {
      viewport.scrollTop = 200;
      header.querySelector('button')!.click();
      harness.detectChanges();
      expect(viewport.scrollTop).toBe(0);
      expect(header.getAttribute('aria-sort')).toBe(direction);
      expect(amounts()).toEqual(values.map((n) => report.i18n.number(n)));
      expect(table.querySelector('tfoot td:last-child')?.textContent.trim()).toBe(
        report.i18n.money(report.flow().net),
      );
    }
    sortAndCheck('descending', [...ascending].reverse());
    expect(report.sections()[0].rows).toEqual(original);
    await report.export();
    expect(writeWorkbook.mock.lastCall![0][1].data.slice(1)).toEqual(original);
    sortAndCheck('ascending', ascending);
    sortAndCheck(null, net);
  });

  it('exports just the selected account on either route and ignores an unrelated laboratory filter', async () => {
    for (const path of ['/reports', '/finance/reports']) {
      const report = await harness.navigateByUrl(
        path + '?report=expenses&laboratory=LAB-0001',
        Reports,
      );
      expect(harness.routeNativeElement!.querySelector('.metrics')).toBeNull();
      await report.export();
      const [sheets] = writeWorkbook.mock.lastCall!;
      expect(sheets.map((sheet) => sheet.sheet)).toEqual(['Expenses']);
      expect(filename).toMatch(/^financial-report-/);
    }
  });

  it('retains the selected laboratory and the Arabic reading direction in the workbook', async () => {
    const report = await harness.navigateByUrl(
      '/finance/reports?report=laboratory&laboratory=LAB-0001',
      Reports,
    );
    const i18n = TestBed.inject(LanguageService);
    await i18n.setLanguage('ar');
    try {
      await report.export();
      const [sheets] = writeWorkbook.mock.lastCall!;
      expect(sheets.map((sheet) => sheet.sheet)).toEqual([
        i18n.t('Summary'),
        i18n.t('Laboratory expenses').slice(0, 31),
        i18n.t('Expenses by laboratory order').slice(0, 31),
      ]);
      expect(sheets.every((sheet) => sheet.rightToLeft)).toBe(true);
      expect(sheets[0].data).toContainEqual([i18n.t('Laboratory'), 'Petra Dental Studio']);
      expect(sheets[0].data).toContainEqual([i18n.t('Closing balance (JOD)'), 45]);
    } finally {
      await i18n.setLanguage('en');
    }
  });
});
