import { Languages } from 'lucide-react';
import { cn } from 'cn';
import { t, useLanguage, type SupportedLanguage } from '@/i18n';

const LANGUAGES: readonly { code: SupportedLanguage; labelKey: 'languageEnglish' | 'languageKhmer' }[] = [
  { code: 'en', labelKey: 'languageEnglish' },
  { code: 'km', labelKey: 'languageKhmer' },
];

export interface LanguageToggleProps {
  className?: string;
}

export function LanguageToggle({ className }: LanguageToggleProps) {
  const { language, setLanguage } = useLanguage();

  return (
    <div
      role="group"
      aria-label={t(language, (dictionary) => dictionary.common.language)}
      className={cn(
        'inline-flex items-center gap-0.5 rounded-lg border border-border bg-background p-0.5',
        className,
      )}
    >
      <Languages
        aria-hidden
        className="mx-1 h-3.5 w-3.5 shrink-0 text-muted-foreground"
      />
      {LANGUAGES.map((option) => {
        const isActive = language === option.code;
        return (
          <button
            key={option.code}
            type="button"
            onClick={() => setLanguage(option.code)}
            aria-pressed={isActive}
            aria-label={t(language, (dictionary) => dictionary.common[option.labelKey])}
            className={cn(
              'rounded-md px-2 py-1 text-xs font-medium transition-colors',
              isActive
                ? 'bg-muted text-foreground'
                : 'text-muted-foreground hover:text-foreground',
            )}
          >
            {t(language, (dictionary) => dictionary.common[option.labelKey])}
          </button>
        );
      })}
    </div>
  );
}

export default LanguageToggle;
