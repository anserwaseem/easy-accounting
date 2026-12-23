import { trim } from 'lodash';

export type ReportLanguage = 'en' | 'ur';

/** Urdu text when the report is Urdu and a value is present; otherwise English */
export const localizedLabel = (
  language: ReportLanguage,
  english: string | null | undefined,
  urdu?: string | null,
): string => {
  if (language === 'ur') {
    const urduLabel = trim(urdu ?? '');
    if (urduLabel) return urduLabel;
  }
  return trim(english ?? '');
};
