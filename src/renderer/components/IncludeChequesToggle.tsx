import type { FC } from 'react';
import { Checkbox } from '@/renderer/shad/ui/checkbox';
import { Label } from '@/renderer/shad/ui/label';

interface IncludeChequesToggleProps {
  id: string;
  checked: boolean;
  onCheckedChange: (checked: boolean) => void;
}

/** compact report toggle; the control name stays English on every report */
export const IncludeChequesToggle: FC<IncludeChequesToggleProps> = ({
  id,
  checked,
  onCheckedChange,
}) => (
  <div className="flex h-9 items-center gap-2 text-sm text-muted-foreground">
    <Checkbox
      id={id}
      checked={checked}
      onCheckedChange={(value) => onCheckedChange(Boolean(value))}
    />
    <Label htmlFor={id} className="cursor-pointer whitespace-nowrap">
      Include cheques
    </Label>
  </div>
);
