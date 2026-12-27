import { Button } from 'renderer/shad/ui/button';
import { cn } from 'renderer/lib/utils';

interface ReportLanguageToggleProps {
  language: 'en' | 'ur';
  onChange: (language: 'en' | 'ur') => void;
}

/** Eng/Urdu switch shared by the reports that localize their body */
export const ReportLanguageToggle: React.FC<ReportLanguageToggleProps> = ({
  language,
  onChange,
}: ReportLanguageToggleProps) => (
  <div className="flex rounded-md border" role="group" aria-label="Language">
    <Button
      type="button"
      size="sm"
      variant={language === 'en' ? 'default' : 'ghost'}
      className={cn(
        'rounded-r-none',
        language === 'en' && 'pointer-events-none',
      )}
      onClick={() => onChange('en')}
    >
      Eng
    </Button>
    <Button
      type="button"
      size="sm"
      variant={language === 'ur' ? 'default' : 'ghost'}
      className={cn(
        'rounded-l-none',
        language === 'ur' && 'pointer-events-none',
      )}
      onClick={() => onChange('ur')}
    >
      اردو
    </Button>
  </div>
);
