import type { SupportedLanguage } from "@/i18n"
import { getTranslation, useLanguage } from "@/i18n"

type BrandPanelProps = {
  variant?: "desktop" | "mobile"
  language?: SupportedLanguage
}

function BrandPanel({ variant = "desktop", language }: BrandPanelProps) {
  const { language: contextLanguage } = useLanguage()
  const resolvedLanguage = language ?? contextLanguage

  if (variant === "mobile") {
    return (
      <header className="relative overflow-hidden border-b border-border bg-card px-6 py-8 md:hidden">
        <div className="relative z-10 flex flex-col items-center text-center">
          <BrandContent language={resolvedLanguage} />
        </div>
      </header>
    )
  }

  return (
    <div className="relative hidden overflow-hidden border-r border-border bg-card md:flex md:w-1/2 md:flex-col md:justify-center lg:p-14 md:p-10">
      <div
        aria-hidden
        className="pointer-events-none absolute inset-x-0 top-0 h-64 bg-[radial-gradient(60%_100%_at_50%_0%,rgba(255,255,255,0.06),transparent_100%)]"
      />
      <div className="relative z-10 mx-auto flex w-full max-w-sm flex-col">
        <BrandContent language={resolvedLanguage} />
      </div>
    </div>
  )
}

function BrandContent({ language = "en" }: { language?: SupportedLanguage }) {
  const dict = getTranslation(language)
  const t = dict.signIn

  return (
    <>
      <div className="mb-8 flex items-center gap-3">
        <div className="flex h-9 w-9 items-center justify-center rounded-xl border border-border bg-muted">
          <svg className="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
            <path d="M21 16V8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73l7 4a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16z" />
          </svg>
        </div>
        <div className="text-left">
          <span className="block text-base font-semibold tracking-tight">
            {dict.brand.productName}
          </span>
          <p className="text-[10px] uppercase tracking-[0.14em] text-muted-foreground">
            {t.brandSubtitle}
          </p>
        </div>
      </div>

      <h2 className="max-w-sm text-2xl font-semibold leading-tight tracking-tight text-balance">
        {t.brandHeading}
      </h2>
    </>
  )
}

export { BrandPanel }
