import { useEffect, useMemo, useRef, useState } from 'react';
import { Input } from '@/renderer/shad/ui/input';
import { Button } from '@/renderer/shad/ui/button';
import { cn } from '@/renderer/lib/utils';

interface FamilyHeadOption {
  id: number;
  name: string;
}

interface FamilyHeadPickerProps {
  options: FamilyHeadOption[];
  value: number | null;
  onChange: (nextId: number | null) => void;
}

/**
 * inline searchable list — no Popover/Portal.
 * VirtualSelect inside Dialog stays mouse-dead (radix layer clash); this does not.
 * two states: this item is a head, or it sits under a head. search replaces the
 * status block (does not stack under it) so it stays on-screen in the dialog.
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

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return options.slice(0, 80);
    return options.filter((o) => o.name.toLowerCase().includes(q)).slice(0, 80);
  }, [options, query]);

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
    // id 0 is a legacy "None" sentinel some callers still inject
    onChange(id === 0 ? null : id);
    closePicker();
  };

  if (picking) {
    return (
      <div ref={rootRef} className="space-y-2">
        <p className="text-xs text-muted-foreground">
          {isHead
            ? 'Choose a family head to link under'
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
                  {opt.name}
                </button>
              </li>
            );
          })}
          {filtered.length === 0 ? (
            <li className="px-3 py-2 text-sm text-muted-foreground">
              No match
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
          This item is a family head
        </p>
        <p className="text-xs text-muted-foreground">
          Variants and vendor stock for this family roll up here.
        </p>
        <Button
          type="button"
          variant="outline"
          size="sm"
          className="h-8"
          onClick={() => setPicking(true)}
        >
          Link under another head…
        </Button>
      </div>
    );
  }

  return (
    <div ref={rootRef} className="space-y-1.5">
      <p className="rounded-md border bg-muted/40 px-3 py-1.5 text-sm font-medium">
        Under head · {selected?.name ?? value}
      </p>
      <p className="text-xs text-muted-foreground">
        Vendor stock for purchases of this item counts on{' '}
        {selected?.name ?? 'that head'}.
      </p>
      <div className="flex flex-wrap gap-2">
        <Button
          type="button"
          variant="outline"
          size="sm"
          className="h-8"
          onClick={() => setPicking(true)}
        >
          Change head…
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
          Unlink (become own head)
        </Button>
      </div>
    </div>
  );
};
