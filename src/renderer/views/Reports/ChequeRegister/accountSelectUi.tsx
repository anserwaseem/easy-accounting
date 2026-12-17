import type { ReactNode } from 'react';
import type { Account } from '@/types';

const asText = (value: unknown): string =>
  typeof value === 'string' ? value : value == null ? '' : String(value);

/** closed-state label: code then name */
export const renderAccountTriggerValue = ({
  selected,
  placeholder,
}: {
  selected: Account | undefined;
  placeholder: string;
}): ReactNode => {
  if (!selected) {
    return <span className="text-muted-foreground">{placeholder}</span>;
  }
  const code = asText(selected.code).trim();
  const name = asText(selected.name).trim() || `#${selected.id}`;
  return (
    <span className="flex min-w-0 items-baseline gap-2 overflow-hidden">
      {code ? (
        <span className="shrink-0 font-mono text-xs text-muted-foreground">
          {code}
        </span>
      ) : null}
      <span className="truncate">{name}</span>
    </span>
  );
};

/** list row: name + code (VirtualSelect default already does this; keep for overrides) */
export const renderAccountSelectItem = (item: Account): ReactNode => {
  const code = asText(item.code).trim();
  const name = asText(item.name).trim() || `#${item.id}`;
  return (
    <div className="min-w-0">
      <div className="break-words leading-snug">{name}</div>
      {code ? (
        <p className="text-xs text-muted-foreground break-words font-mono">
          {code}
        </p>
      ) : null}
    </div>
  );
};

/** portal VirtualSelect out of dialog overflow so the list can scroll */
export const selectPortalContainer = (): HTMLElement | null =>
  typeof document !== 'undefined' ? document.body : null;
