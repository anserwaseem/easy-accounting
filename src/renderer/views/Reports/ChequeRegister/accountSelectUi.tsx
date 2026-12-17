import type { ReactNode } from 'react';
import type { Account } from '@/types';

const asText = (value: unknown): string =>
  typeof value === 'string' ? value : value == null ? '' : String(value);

/** closed trigger: name left, code right — matches New Invoice / app-wide */
export const renderAccountTriggerValue = ({
  selected,
  placeholder,
}: {
  selected: Account | undefined;
  placeholder: string;
}): ReactNode => {
  if (!selected) {
    return <span className="px-3 text-muted-foreground">{placeholder}</span>;
  }
  const code = asText(selected.code).trim();
  const name = asText(selected.name).trim() || `#${selected.id}`;
  return (
    <span className="flex w-full min-w-0 items-center justify-between gap-2 px-3 py-2 text-sm">
      <span className="min-w-0 truncate">{name}</span>
      {code ? (
        <span className="shrink-0 font-mono text-xs text-muted-foreground">
          {code}
        </span>
      ) : null}
    </span>
  );
};
