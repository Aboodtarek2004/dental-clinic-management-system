import { searchText } from './i18n/search';

// Local mobile numbers belong to the Jordanian clinic. Require explicit country
// codes for other numbers so that an ambiguous local number never opens a chat.
export function whatsappNumber(value: string): string {
  const compact = searchText(value).replace(/[\s().\-\u200e\u200f]/g, '');
  if (/^0?7\d{8}$/.test(compact)) return '962' + compact.slice(-9);
  if (!/^(?:\+|00|962)/.test(compact)) return '';
  const digits = compact.replace(/^(?:\+|00)/, '');
  if (digits.startsWith('962')) {
    const local = digits.slice(3).replace(/^0/, '');
    return /^(?:7\d{8}|[2356]\d{7})$/.test(local) ? '962' + local : '';
  }
  return /^[1-9]\d{7,14}$/.test(digits) ? digits : '';
}

export function reminderUrl(phone: string, message: string): string {
  const number = whatsappNumber(phone);
  const text = message.trim();
  if (!number || !text || text.length > 600) return '';
  return 'https://wa.me/' + number + '?text=' + encodeURIComponent(text);
}
