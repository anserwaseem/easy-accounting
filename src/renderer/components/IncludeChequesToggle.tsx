import type { FC } from 'react';
import { Checkbox } from '@/renderer/shad/ui/checkbox';
import { Label } from '@/renderer/shad/ui/label';

interface IncludeChequesToggleProps {
  id: string;
  checked: boolean;
  onCheckedChange: (checked: boolean) => void;
  label: string;
}

/** compact report toggle; keep it on the same row as other labeled filters */
export const IncludeChequesToggle: FC<IncludeChequesToggleProps> = ({
  id,
  checked,
  onCheckedChange,
  label,
}) => (
  <div className="flex h-9 items-center gap-2 text-sm text-muted-foreground">
    <Checkbox
      id={id}
      checked={checked}
      onCheckedChange={(value) => onCheckedChange(Boolean(value))}
    />
    <Label htmlFor={id} className="cursor-pointer whitespace-nowrap">
      {label}
    </Label>
  </div>
);
