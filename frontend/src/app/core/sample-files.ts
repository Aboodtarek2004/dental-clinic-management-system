export const ticketName = (orderId: string) => orderId + '-ticket.txt';
export const sampleHistoryId = (index: number) => 100 + index * 2;

// Only inserted when creating the separate sample file database. Links remain editable.
export function populateExampleFiles(store: IDBObjectStore, date: string) {
  for (let i = 0; i < 12; i++) {
    const patientId = 'P-' + (1042 + i);
    for (const linked of [false, true]) {
      const name = patientId + (linked ? '-history.txt' : '-visit.txt');
      const file = new File(
        [
          'Sample clinic · ' +
            patientId +
            '\n' +
            (linked
              ? 'Medical history reviewed with the patient. See the linked history entry for details.'
              : 'Visit summary\nPrevious visit reviewed. Follow-up and scheduling preferences recorded.'),
        ],
        name,
        { type: 'text/plain' },
      );
      store.add({
        id: name,
        patientId,
        name,
        file,
        historyId: linked ? (i === 0 ? 1 : sampleHistoryId(i)) : null,
        date,
        size: file.size,
      });
    }
  }
  for (let n = 100; n <= 108; n++) {
    const id = ticketName('LO-0' + n);
    store.add({
      id,
      file: new File(
        [
          'Sample clinic · LO-0' +
            n +
            '\nLaboratory work ticket\nPlease confirm the shade, material and requested delivery date before dispatch.',
        ],
        id,
        { type: 'text/plain' },
      ),
    });
  }
}
