import type React from 'react'
import { Link, NavLink } from 'react-router-dom'
import {
  IconBag,
  IconBook,
  IconHome,
  IconPlus,
  IconSettings,
} from '@/components/icons'
import { useHasUnreadInvitations } from '@/features/shops/InvitationNotifications.module'
import type { MediaKind } from '@/features/uploads/types'

interface IBottomNav {
  captureKind?: MediaKind
}

interface INavItem {
  to: string
  label: string
  Icon: typeof IconHome
  hasUnreadInvitations?: boolean
}

const NavItem: React.FC<INavItem> = ({
  to,
  label,
  Icon,
  hasUnreadInvitations,
}) => (
  <li>
    <NavLink
      to={to}
      aria-label={
        hasUnreadInvitations ? `${label}, new shop invitations` : undefined
      }
      className="flex min-h-12.5 flex-col items-center justify-center gap-1 rounded-lg focus-visible:outline focus-visible:outline-2 focus-visible:outline-brand-primary-active"
    >
      {({ isActive }) => (
        <>
          <span
            className={`relative flex h-7 w-12 items-center justify-center rounded-pill ${
              isActive
                ? 'bg-surface-card text-brand-primary-active'
                : 'text-ink-muted'
            }`}
          >
            <Icon className="h-5 w-5" />
            {hasUnreadInvitations && (
              <span
                aria-hidden="true"
                className="absolute right-2 top-0.5 size-2 rounded-full bg-semantic-error"
              />
            )}
          </span>
          <span
            className={`text-xs font-medium xs:text-label ${isActive ? 'text-ink' : 'text-ink-muted'}`}
          >
            {label}
          </span>
        </>
      )}
    </NavLink>
  </li>
)

const FooterSurface: React.FC = () => (
  <div aria-hidden="true" className="pointer-events-none absolute inset-0">
    <div className="absolute inset-x-0 bottom-0 top-8.5 bg-white" />
    <div className="flex h-8.5">
      <div className="flex-1 border-t border-hairline bg-white" />
      <svg
        aria-hidden="true"
        className="h-full w-21.5 shrink-0"
        viewBox="152 48 86 34"
      >
        <path
          d="M152 48.5 H152.3 C171.2 48.5 163.8 81.6 195 81.6 C226.2 81.6 218.8 48.5 237.7 48.5 H238 V82 H152 Z"
          className="fill-white"
        />
        <path
          d="M152 48.5 H152.3 C171.2 48.5 163.8 81.6 195 81.6 C226.2 81.6 218.8 48.5 237.7 48.5 H238"
          className="fill-none stroke-hairline"
        />
      </svg>
      <div className="flex-1 border-t border-hairline bg-white" />
    </div>
  </div>
)

export const BottomNav: React.FC<IBottomNav> = ({ captureKind }) => {
  const hasUnreadInvitations = useHasUnreadInvitations()
  const captureTo = captureKind ? `/capture?kind=${captureKind}` : '/capture'

  return (
    <nav
      aria-label="Primary"
      className="fixed inset-x-0 bottom-0 z-30 h-[var(--bottom-nav-height)]"
    >
      <FooterSurface />
      <ul className="relative mx-auto grid max-w-shell grid-cols-nav px-[max(16px,var(--safe-left),var(--safe-right))] pt-2.5">
        <NavItem to="/dashboard" label="Dashboard" Icon={IconHome} />
        <NavItem to="/catalog" label="Catalog" Icon={IconBook} />
        <li className="relative">
          <Link
            to={captureTo}
            aria-label="Scan or upload"
            className="pressable absolute -top-7 flex h-11.5 w-11.5 items-center justify-center rounded-full bg-brand-primary text-ink-on-primary shadow-brand-sm focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-primary-active"
          >
            <IconPlus className="h-5 w-5" />
          </Link>
        </li>
        <NavItem to="/orders" label="Orders" Icon={IconBag} />
        <NavItem
          to="/settings"
          label="Settings"
          Icon={IconSettings}
          hasUnreadInvitations={hasUnreadInvitations}
        />
      </ul>
    </nav>
  )
}
