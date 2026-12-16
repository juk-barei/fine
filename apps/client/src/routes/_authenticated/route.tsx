import { useState } from 'react'
import { createFileRoute, Link, Outlet, redirect } from '@tanstack/react-router'
import { Menu } from 'lucide-react'
import { getSession } from '@/lib/auth'
import { usePermissions } from '@/lib/permissions'
import { getTranslation, useLanguage } from '@/i18n'
import { LanguageToggle } from '@/components/atom'
import { Sidebar } from '@/components/organisms/sidebar'
import { SignOutButton } from '@/components/organisms/auth/sign-out-button'

export const Route = createFileRoute('/_authenticated')({
  beforeLoad: async ({ location }) => {
    const { data } = await getSession()
    if (!data) {
      throw redirect({
        to: '/sign-in',
        search: { redirect: location.pathname },
      })
    }
  },
  component: AuthenticatedLayout,
})

function AuthenticatedLayout() {
  const { user } = usePermissions()
  const { language } = useLanguage()
  const dict = getTranslation(language)
  const [isMobileOpen, setIsMobileOpen] = useState(false)

  return (
    <div className="flex min-h-screen bg-background">
      <Sidebar
        language={language}
        isMobileOpen={isMobileOpen}
        setIsMobileOpen={setIsMobileOpen}
      />

      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-30 flex h-16 items-center justify-between gap-3 border-b border-border bg-background/95 px-4 backdrop-blur md:px-6">
          <div className="flex min-w-0 items-center gap-3">
            <button
              type="button"
              onClick={() => setIsMobileOpen(true)}
              aria-label={dict.common.openSidebar}
              className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-border text-muted-foreground transition-colors hover:bg-muted hover:text-foreground md:hidden"
            >
              <Menu className="h-4 w-4" />
            </button>
            <Link
              to="/wallets"
              className="flex items-center gap-2.5 text-sm font-medium tracking-tight"
            >
              <span className="size-2 rounded-full bg-foreground" />
              <span>{dict.brand.productName}</span>
            </Link>
          </div>

          <div className="flex items-center gap-2 sm:gap-3">
            <LanguageToggle />
            {user ? (
              <div className="hidden min-w-0 flex-col items-end leading-tight sm:flex">
                {user.name ? (
                  <span className="max-w-48 truncate text-xs font-medium">
                    {user.name}
                  </span>
                ) : null}
                {user.email ? (
                  <span className="max-w-48 truncate text-[11px] text-muted-foreground">
                    {user.email}
                  </span>
                ) : null}
              </div>
            ) : null}
            <SignOutButton label={dict.common.signOut} />
          </div>
        </header>

        <main className="min-w-0 flex-1 p-6 md:p-8">
          <Outlet />
        </main>
      </div>
    </div>
  )
}
