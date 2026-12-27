import type { ReactNode } from 'react';
import { cn } from 'renderer/lib/utils';
import './familyModeTabs.css';

interface FamilyModeTabsProps {
  familyMode: boolean;
  onFamilyModeChange: (enabled: boolean) => void;
  /** names the button group for assistive tech, e.g. "Bills aging mode" */
  label: string;
}

interface FamilyModePanelProps {
  children: ReactNode;
  className?: string;
}

/**
 * Single/Combined switch styled as folder tabs. Both reports use this so
 * the mode control cannot drift apart again.
 */
export const FamilyModeTabs: React.FC<FamilyModeTabsProps> = ({
  familyMode,
  onFamilyModeChange,
  label,
}: FamilyModeTabsProps) => (
  <div
    className="family-mode-tabs print:hidden"
    role="group"
    aria-label={label}
  >
    <button
      type="button"
      aria-pressed={!familyMode}
      onClick={() => onFamilyModeChange(false)}
    >
      Single
    </button>
    <button
      type="button"
      aria-pressed={familyMode}
      onClick={() => onFamilyModeChange(true)}
    >
      Combined
    </button>
  </div>
);

/** bordered report surface the selected folder tab opens into */
export const FamilyModePanel: React.FC<FamilyModePanelProps> = ({
  children,
  className,
}: FamilyModePanelProps) => (
  <div className={cn('family-mode-panel', className)}>{children}</div>
);
