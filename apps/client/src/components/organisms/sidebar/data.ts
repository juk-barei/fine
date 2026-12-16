import { ScanSearch, Settings, Shield, Users, Wallet } from 'lucide-react';
import type { NavGroup, SidebarLanguage } from '@/types/sidebar';
import { getTranslation } from '@/i18n';

/**
 * The sidebar navigation model. `permission` values are `resource:action`
 * strings enforced by the server and filtered client-side by
 * `filterNavGroupsByPermission`.
 */
export function getSidebarNavGroups(
  language: SidebarLanguage = 'en',
): NavGroup[] {
  const dict = getTranslation(language);
  const en = getTranslation('en');
  const km = getTranslation('km');

  return [
    {
      title: dict.nav.groups.general,
      items: [
        {
          id: 'wallets',
          path: '/wallets',
          label: en.nav.items.wallets,
          labelAlt: km.nav.items.wallets,
          icon: Wallet,
          badge: null,
          permission: 'wallet:list',
          subItems: [],
        },
        {
          id: 'screen',
          path: '/screen',
          label: en.nav.items.screen,
          labelAlt: km.nav.items.screen,
          icon: ScanSearch,
          badge: null,
          permission: 'wallet:create',
          subItems: [],
        },
      ],
    },
    {
      title: dict.nav.groups.resources,
      items: [
        {
          id: 'settings',
          path: '/settings',
          label: en.nav.items.settings,
          labelAlt: km.nav.items.settings,
          icon: Settings,
          badge: null,
          permission: 'settings:read',
          subItems: [],
        },
      ],
    },
    {
      title: dict.nav.groups.administration,
      items: [
        {
          id: 'users',
          path: '/users',
          label: en.nav.items.users,
          labelAlt: km.nav.items.users,
          icon: Users,
          badge: null,
          permission: 'user:list',
          subItems: [],
        },
        {
          id: 'admin',
          path: '/admin',
          label: en.nav.items.admin,
          labelAlt: km.nav.items.admin,
          icon: Shield,
          badge: null,
          permission: 'admin:read',
          subItems: [],
        },
      ],
    },
  ];
}
