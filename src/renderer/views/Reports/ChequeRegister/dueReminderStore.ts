const STORAGE_KEY = 'cheque-due-reminder-read-ids';

const readIds = (): Set<number> => {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return new Set();
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) return new Set();
    return new Set(
      parsed
        .map((id) => Number(id))
        .filter((id) => Number.isFinite(id) && id > 0),
    );
  } catch {
    return new Set();
  }
};

const writeIds = (ids: Set<number>): void => {
  localStorage.setItem(STORAGE_KEY, JSON.stringify([...ids]));
};

export const getUnreadDueChequeIds = (dueIds: number[]): number[] => {
  const read = readIds();
  return dueIds.filter((id) => !read.has(id));
};

export const markDueChequesRead = (dueIds: number[]): void => {
  const next = readIds();
  dueIds.forEach((id) => next.add(id));
  writeIds(next);
};

export const clearDueReminderStoreForTests = (): void => {
  localStorage.removeItem(STORAGE_KEY);
};
