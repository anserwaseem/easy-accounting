import { useEffect, useMemo, useRef, useState } from 'react';
import { Input } from '@/renderer/shad/ui/input';
import { Button } from '@/renderer/shad/ui/button';
import { cn } from '@/renderer/lib/utils';
import {
  filterAndRankFamilyHeadOptions,
  type FamilyHeadOptionRow,
} from './familyHeadOptions';

interface FamilyHeadPickerProps {
  options: FamilyHeadOptionRow[];
  value: number | null;
  onChange: (nextId: number | null) => void;
}

/**
 * inline searchable list — no Popover/Portal.
 * VirtualSelect inside Dialog stays mouse-dead (radix layer clash); this does not.
 * two states: stand alone vs belong to a head. search replaces the status block
 * so it stays on-screen in the dialog. empty search only lists heads that already
 * have variants; typing unlocks prefix matches among orphans too.
 */
export const FamilyHeadPicker: React.FC<FamilyHeadPickerProps> = ({
  options,
  value,
  onChange,
}: FamilyHeadPickerProps) => {
  const selected = options.find((o) => o.id === (value ?? 0));
  const isHead = value == null;
  const [picking, setPicking] = useState(false);
  const [query, setQuery] = useState('');
  const rootRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  const filtered = useMemo(
    () =>
      filterAndRankFamilyHeadOptions(options, query, {
        alwaysIncludeIds: value != null ? [value] : [],
      }),
    [options, query, value],
  );

  // bring search into the dialog viewport — family section sits below the form
  useEffect(() => {
    if (!picking) return;
    rootRef.current?.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
    inputRef.current?.focus();
  }, [picking]);

  const closePicker = () => {
    setPicking(false);
    setQuery('');
  };

  const pickHead = (id: number) => {
    // id 0 is a legacy "None" / stand-alone sentinel some callers still inject
    onChange(id === 0 ? null : id);
    closePicker();
  };

  if (picking) {
    return (
      <div ref={rootRef} className="space-y-2">
        <p className="text-xs text-muted-foreground">
          {isHead
            ? 'Belong to which family head?'
            : `Changing from ${selected?.name ?? 'current head'}`}
        </p>
        <Input
          ref={inputRef}
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Type to find head…"
          autoComplete="off"
        />
        <ul className="max-h-40 overflow-y-auto rounded-md border">
          {filtered.map((opt) => {
            const active = (value ?? 0) === opt.id;
            const variants = opt.childCount ?? 0;
            return (
              <li key={opt.id}>
                <button
                  type="button"
                  className={cn(
                    'w-full px-3 py-1.5 text-left text-sm hover:bg-accent',
                    active && 'bg-accent font-medium',
                  )}
                  onClick={() => pickHead(opt.id)}
                >
                  <span>{opt.name}</span>
                  {variants > 0 ? (
                    <span className="ml-2 text-xs text-muted-foreground">
                      {variants} variant{variants === 1 ? '' : 's'}
                    </span>
                  ) : null}
                </button>
              </li>
            );
          })}
          {filtered.length === 0 ? (
            <li className="px-3 py-2 text-sm text-muted-foreground">
              {query.trim()
                ? 'No match'
                : 'Type a SKU — only heads with variants are listed until you search'}
            </li>
          ) : null}
        </ul>
        <Button
          type="button"
          variant="ghost"
          size="sm"
          className="h-8"
          onClick={closePicker}
        >
          Cancel
        </Button>
      </div>
    );
  }

  if (isHead) {
    return (
      <div ref={rootRef} className="space-y-1.5">
        <p className="rounded-md border bg-muted/40 px-3 py-1.5 text-sm font-medium">
          Stand alone
        </p>
        <p className="text-xs text-muted-foreground">
          Variants share one stock-at-vendor pool and catalog group here.
        </p>
        <Button
          type="button"
          variant="outline"
          size="sm"
          className="h-8"
          onClick={() => setPicking(true)}
        >
          Belong to…
        </Button>
      </div>
    );
  }

  return (
    <div ref={rootRef} className="space-y-1.5">
      <p className="rounded-md border bg-muted/40 px-3 py-1.5 text-sm font-medium">
        Belongs to · {selected?.name ?? value}
      </p>
      <p className="text-xs text-muted-foreground">
        Stock at vendor for this item counts on {selected?.name ?? 'that head'}.
      </p>
      <div className="flex flex-wrap gap-2">
        <Button
          type="button"
          variant="outline"
          size="sm"
          className="h-8"
          onClick={() => setPicking(true)}
        >
          Belong to…
        </Button>
        <Button
          type="button"
          variant="outline"
          size="sm"
          className="h-8"
          onClick={() => {
            closePicker();
            onChange(null);
          }}
        >
          Unlink from {selected?.name ?? 'head'}
        </Button>
      </div>
    </div>
  );
};
