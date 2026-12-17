/**
 * Contacts plugin (expo-contacts): the phone book picker; only the chosen contact is read.
 */
import { Contact, requestPermissionsAsync } from 'expo-contacts';

const digits = (n) => {
  const s = String(n || '').trim();
  return (s.startsWith('+') ? '+' : '') + s.replace(/\D/g, '');
};

export async function pickContact() {
  const permission = await requestPermissionsAsync();
  if (!permission.granted) throw new Error('Contacts permission is off. Allow it in the phone settings to choose a contact.');
  const contact = await Contact.presentPicker();
  if (!contact) return null;
  const [name, phones, emails] = await Promise.all([contact.getFullName(), contact.getPhones(), contact.getEmails()]);
  const list = (phones || []).filter((p) => p && p.number).map((p) => ({ label: p.label || 'other', number: digits(p.number) }));
  const phone = list.length ? list[0].number : '';
  return { name: name || '', phone, mobile10: phone.replace(/\D/g, '').slice(-10), phones: list, email: ((emails || []).find((e) => e && e.address) || {}).address || '' };
}
