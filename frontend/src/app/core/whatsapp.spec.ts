import { AppointmentStatus } from './models';
import { createDemo } from './seed';
import { canRemind, scheduledAt } from './visit-timing';
import { reminderUrl, whatsappNumber } from './whatsapp';

describe('appointment reminders', () => {
  it('converts Jordanian mobiles and preserves international country codes', () => {
    for (const phone of [
      '079 123 4567',
      '٧٩١٢٣٤٥٦٧',
      '۰۷۹۱۲۳۴۵۶۷',
      '962791234567',
      '+962 (0)79-123-4567',
      '00962 79 123 4567',
    ])
      expect(whatsappNumber(phone)).toBe('962791234567');
    expect(whatsappNumber('+970 59 123 4567')).toBe('970591234567');
    expect(whatsappNumber('00 44 7700 900123')).toBe('447700900123');
  });
  it('refuses ambiguous numbers, invalid input and empty messages', () => {
    for (const phone of [
      '',
      '07',
      '077777777',
      '079xx1234567',
      '0791234567?text=x',
      '+962 7777',
      '+0000000000',
      '++962791234567',
      '+1234567890123456',
      '0551234567',
    ])
      expect(reminderUrl(phone, 'hello')).toBe('');
    expect(reminderUrl('0791234567', '  ')).toBe('');
  });
  it('offers a reminder only before an unstarted appointment', () => {
    const visit = createDemo('2026-06-02').appointments.find((v) => v.id === 'A-3-0')!;
    const time = scheduledAt(visit);
    for (const status of [AppointmentStatus.Pending, AppointmentStatus.Confirmed]) {
      expect(canRemind({ ...visit, status }, time - 1)).toBe(true);
      expect(canRemind({ ...visit, status }, time)).toBe(false);
      expect(canRemind({ ...visit, status }, time + 1)).toBe(false);
    }
    expect(canRemind({ ...visit, actualStart: new Date(time - 100).toISOString() }, time - 1)).toBe(
      false,
    );
    for (const status of [
      AppointmentStatus.Completed,
      AppointmentStatus.NoShow,
      AppointmentStatus.Cancelled,
    ])
      expect(canRemind({ ...visit, status }, time - 1)).toBe(false);
  });
});
