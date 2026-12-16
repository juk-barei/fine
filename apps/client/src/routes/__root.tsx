import { createRootRoute, Outlet } from '@tanstack/react-router'
import { TanStackRouterDevtools } from '@tanstack/react-router-devtools'
import { Toaster } from 'sonner'
import { PermissionsProvider } from '@/lib/permissions'
import { LanguageProvider } from '@/i18n'

const RootLayout = () => (
  <LanguageProvider>
    <PermissionsProvider>
      <Outlet />
      <Toaster richColors position="top-right" />
      <TanStackRouterDevtools />
    </PermissionsProvider>
  </LanguageProvider>
)

export const Route = createRootRoute({ component: RootLayout })
