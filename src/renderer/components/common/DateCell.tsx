import type { FC } from 'react';
import {
  displayDateTitle,
  formatDisplayDate,
  formatLocalizedDisplayDate,
  getLocalizedDisplayDateParts,
  type DisplayDateLocale,
} from '@/lib/displayDate';

interface DateCellProps {
  /** the stored date: a bare 'YYYY-MM-DD' day, a localtime timestamp, or a local-noon ISO string */
  value: string | Date | null | undefined;
  /** shown when there is no date to display */
  fallback?: string;
  /** when `ur`, render Urdu month names and LTR-isolate day/year */
  language?: DisplayDateLocale;
}

/**
 * A date cell in a table.
 *
 * Shows the app-wide date format ('03 Feb, 2026') and carries the full
 * date with hour and minute as its `title`, so the exact time is one hover
 * away without widening the column. The hover text and the cell text come
 * from the same place (`src/lib/displayDate.ts`), so they cannot drift.
 *
 * In Urdu RTL tables, day and year are LTR-isolated so "3 ستمبر 2026"
 * does not bidi-flip to "ستمبر 2026 3".
 */
export const DateCell: FC<DateCellProps> = ({
  value,
  fallback = '',
  language = 'en',
}) => {
  if (!value) {
    return <span className="whitespace-nowrap">{fallback}</span>;
  }

  if (language !== 'ur') {
    return (
      // `whitespace-nowrap`: the date is a single value, and wrapping it
      // across two lines doubled the height of every row in a narrow table.
      <span className="whitespace-nowrap" title={displayDateTitle(value)}>
        {formatDisplayDate(value)}
      </span>
    );
  }

  const parts = getLocalizedDisplayDateParts(value, 'ur');
  if (!parts) {
    return (
      <span className="whitespace-nowrap" dir="ltr">
        {formatLocalizedDisplayDate(value, 'ur')}
      </span>
    );
  }

  return (
    <span className="whitespace-nowrap" title={displayDateTitle(value)}>
      <span dir="ltr">{parts.day}</span> {parts.month}{' '}
      <span dir="ltr">{parts.year}</span>
    </span>
  );
};
