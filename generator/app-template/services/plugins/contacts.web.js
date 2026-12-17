/** Contacts in the Studio (Preview): browsers have no phone book, so a sample contact is returned. */
export async function pickContact() {
  return { name: 'Sample Contact', phone: '+919876543210', mobile10: '9876543210', phones: [{ label: 'mobile', number: '+919876543210' }], email: 'sample@example.com', simulated: true };
}
