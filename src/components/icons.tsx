import type React from 'react'

export const IconEye: React.FC<IIconProps> = ({ className, strokeWidth }) => (
  <svg
    aria-hidden="true"
    className={className}
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth={strokeWidth ?? 1.7}
    strokeLinecap="round"
    strokeLinejoin="round"
  >
    <path d="M2 12s3.5-6 10-6 10 6 10 6-3.5 6-10 6-10-6-10-6Z" />
    <circle cx="12" cy="12" r="2.5" />
  </svg>
)

export const IconDownload: React.FC<IIconProps> = ({
  className,
  strokeWidth,
}) => (
  <svg
    aria-hidden="true"
    className={className}
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth={strokeWidth ?? 1.7}
    strokeLinecap="round"
    strokeLinejoin="round"
  >
    <path d="M12 3v12m-4-4 4 4 4-4M4 16v4h16v-4" />
  </svg>
)

export const IconExpand: React.FC<IIconProps> = ({
  className,
  strokeWidth,
}) => (
  <svg
    aria-hidden="true"
    className={className}
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth={strokeWidth ?? 1.7}
    strokeLinecap="round"
    strokeLinejoin="round"
  >
    <path d="M9 4H4v5m11-5h5v5m0 6v5h-5M4 15v5h5" />
  </svg>
)

export const IconImage: React.FC<IIconProps> = ({ className, strokeWidth }) => (
  <svg
    aria-hidden="true"
    className={className}
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth={strokeWidth ?? 1.8}
    strokeLinecap="round"
    strokeLinejoin="round"
  >
    <path d="M4 6h16v12H4z M4 15l4-4 4 4 3-3 5 5 M15 9h.01" />
  </svg>
)

interface IIconProductLink {
  className?: string
  strokeWidth?: number
}

export const IconProductLink: React.FC<IIconProductLink> = ({
  className = 'h-4 w-4',
}) => {
  return (
    <svg
      aria-hidden="true"
      className={className}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d="M10 13a5 5 0 0 0 7.54.54l3-3a5 5 0 0 0-7.07-7.07l-1.72 1.71M14 11a5 5 0 0 0-7.54-.54l-3 3a5 5 0 0 0 7.07 7.07l1.71-1.71" />
    </svg>
  )
}

interface IIconProductScan {
  className?: string
  strokeWidth?: number
}

export const IconProductScan: React.FC<IIconProductScan> = ({
  className = 'h-4 w-4',
}) => {
  return (
    <svg
      aria-hidden="true"
      className={className}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d="M3 7V5a2 2 0 0 1 2-2h2M17 3h2a2 2 0 0 1 2 2v2M21 17v2a2 2 0 0 1-2 2h-2M7 21H5a2 2 0 0 1-2-2v-2M7 12h10" />
    </svg>
  )
}

const base = (className = 'h-5 w-5', strokeWidth = 2) => ({
  className,
  viewBox: '0 0 20 20',
  fill: 'none',
  stroke: 'currentColor',
  strokeWidth,
  strokeLinecap: 'round' as const,
  strokeLinejoin: 'round' as const,
})

interface IIconPin {
  className?: string
  strokeWidth?: number
}

export const IconPin: React.FC<IIconPin> = ({
  className,
  strokeWidth = 1.5,
}) => {
  return (
    <svg aria-hidden="true" {...base(className, strokeWidth)}>
      <path d="M10 17.5s5-4.5 5-8.5a5 5 0 0 0-10 0c0 4 5 8.5 5 8.5Z" />
      <circle cx="10" cy="8.75" r="2.25" />
    </svg>
  )
}

interface IIconHome {
  className?: string
  strokeWidth?: number
}

export const IconHome: React.FC<IIconHome> = ({ className, strokeWidth }) => {
  return (
    <svg aria-hidden="true" {...base(className, strokeWidth)}>
      <path d="M2.5 8.33 10 2.5l7.5 5.83V17a1 1 0 0 1-1 1h-4v-5.5h-5V18h-4a1 1 0 0 1-1-1V8.33Z" />
    </svg>
  )
}

interface IIconBook {
  className?: string
  strokeWidth?: number
}

export const IconBook: React.FC<IIconBook> = ({ className, strokeWidth }) => {
  return (
    <svg aria-hidden="true" {...base(className, strokeWidth)}>
      <path d="M10 5.83S8.5 4.17 3.33 4.17v11.5C8.5 15.67 10 17.33 10 17.33s1.5-1.66 6.67-1.66V4.17C11.5 4.17 10 5.83 10 5.83Z" />
      <path d="M10 5.83v11.5" />
    </svg>
  )
}

interface IIconBag {
  className?: string
  strokeWidth?: number
}

export const IconBag: React.FC<IIconBag> = ({ className, strokeWidth }) => {
  return (
    <svg aria-hidden="true" {...base(className, strokeWidth)}>
      <path d="M4 6.67h12v9.16a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V6.67Z" />
      <path d="M2.5 6.67h15" />
      <path d="M7 10a3 3 0 0 0 6 0" />
    </svg>
  )
}

interface IIconPlus {
  className?: string
  strokeWidth?: number
}

export const IconPlus: React.FC<IIconPlus> = ({ className, strokeWidth }) => {
  return (
    <svg aria-hidden="true" {...base(className, strokeWidth)}>
      <path d="M10 3.5v13M3.5 10h13" />
    </svg>
  )
}

interface IIconCamera {
  className?: string
  strokeWidth?: number
}

export const IconCamera: React.FC<IIconCamera> = ({
  className,
  strokeWidth,
}) => {
  return (
    <svg aria-hidden="true" {...base(className, strokeWidth)}>
      <path d="M2.5 6.67h3.33L7.5 4.17h5l1.67 2.5h3.33v9.16a1 1 0 0 1-1 1h-14a1 1 0 0 1-1-1V6.67Z" />
      <circle cx="10" cy="10.83" r="3" />
    </svg>
  )
}

interface IIconChevronRight {
  className?: string
  strokeWidth?: number
}

export function IconEnvelope({ className }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.7"
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
      aria-hidden="true"
    >
      <rect x="3" y="5" width="18" height="14" rx="2" />
      <path d="m3 7 9 6 9-6" />
    </svg>
  )
}

export const IconChevronRight: React.FC<IIconChevronRight> = ({
  className,
  strokeWidth,
}) => {
  return (
    <svg aria-hidden="true" {...base(className, strokeWidth)}>
      <path d="m7.5 4.17 5 5.83-5 5.83" />
    </svg>
  )
}

interface IIconChevronLeft {
  className?: string
  strokeWidth?: number
}

export const IconChevronLeft: React.FC<IIconChevronLeft> = ({
  className,
  strokeWidth,
}) => {
  return (
    <svg aria-hidden="true" {...base(className, strokeWidth)}>
      <path d="m12.5 4.17-5 5.83 5 5.83" />
    </svg>
  )
}

interface IIconSearch {
  className?: string
  strokeWidth?: number
}

export const IconSearch: React.FC<IIconSearch> = ({
  className,
  strokeWidth,
}) => {
  return (
    <svg aria-hidden="true" {...base(className, strokeWidth)}>
      <circle cx="8.83" cy="8.83" r="5.67" />
      <path d="m16.5 16.5-3.84-3.84" />
    </svg>
  )
}

interface IIconReceipt {
  className?: string
  strokeWidth?: number
}

export const IconReceipt: React.FC<IIconReceipt> = ({
  className,
  strokeWidth,
}) => {
  return (
    <svg aria-hidden="true" {...base(className, strokeWidth)}>
      <path d="M4.17 2.5h11.66v15l-1.94-1.25-1.94 1.25-1.94-1.25-1.94 1.25-1.94-1.25-1.96 1.25v-15Z" />
      <path d="M7 6.67h6" />
      <path d="M7 10h6" />
    </svg>
  )
}

interface IIconBox {
  className?: string
  strokeWidth?: number
}

export const IconBox: React.FC<IIconBox> = ({ className, strokeWidth }) => {
  return (
    <svg aria-hidden="true" {...base(className, strokeWidth)}>
      <path d="M17.5 6.67v6.66l-7.5 4.17-7.5-4.17V6.67" />
      <path d="m2.5 6.67 7.5-4.17 7.5 4.17-7.5 4.16-7.5-4.16Z" />
      <path d="M10 10.83v6.67" />
    </svg>
  )
}

interface IIconClose {
  className?: string
  strokeWidth?: number
}

export const IconClose: React.FC<IIconClose> = ({ className, strokeWidth }) => {
  return (
    <svg aria-hidden="true" {...base(className, strokeWidth)}>
      <path d="m5 5 10 10M15 5 5 15" />
    </svg>
  )
}

interface IIconTrash {
  className?: string
  strokeWidth?: number
}

export const IconTrash: React.FC<IIconTrash> = ({ className, strokeWidth }) => {
  return (
    <svg aria-hidden="true" {...base(className, strokeWidth)}>
      <path d="M3.33 5.83h13.34" />
      <path d="M8.33 5.83V4.17a1 1 0 0 1 1-1h1.34a1 1 0 0 1 1 1v1.66" />
      <path d="M5 5.83 5.83 17a1 1 0 0 0 1 .83h6.34a1 1 0 0 0 1-.83L15 5.83" />
    </svg>
  )
}

export function IconInfo({ className }: { className?: string }) {
  return (
    <svg aria-hidden="true" {...base(className, 1.6)}>
      <circle cx="10" cy="10" r="8" />
      <path d="M10 9v5m0-8h.01" />
    </svg>
  )
}

interface IIconWarning {
  className?: string
  strokeWidth?: number
}

export const IconWarning: React.FC<IIconWarning> = ({
  className,
  strokeWidth = 1.75,
}) => {
  return (
    <svg aria-hidden="true" {...base(className, strokeWidth)}>
      <path d="M10 3.5 17.5 16.5H2.5L10 3.5Z" />
      <path d="M10 8.5v3" />
      <path d="M10 14h.01" />
    </svg>
  )
}

interface IIconEdit {
  className?: string
  strokeWidth?: number
}

export const IconEdit: React.FC<IIconEdit> = ({
  className,
  strokeWidth = 1.5,
}) => {
  return (
    <svg
      aria-hidden="true"
      {...base(className, strokeWidth)}
      viewBox="0 0 18 18"
    >
      <path d="M10.9 4.1L13.9 7.1M3.5 14.5L4.1 11.6L11.7 4C12.1 3.6 12.8 3.6 13.2 4L14 4.8C14.4 5.2 14.4 5.9 14 6.3L6.4 13.9L3.5 14.5Z" />
    </svg>
  )
}

interface IIconStore {
  className?: string
  strokeWidth?: number
}

export const IconStore: React.FC<IIconStore> = ({ className, strokeWidth }) => {
  return (
    <svg aria-hidden="true" {...base(className, strokeWidth)}>
      <path d="M3.33 8.33h13.34v8.5a.83.83 0 0 1-.83.83H4.16a.83.83 0 0 1-.83-.83v-8.5Z" />
      <path d="m3.33 3.33 1.67 5h10l1.67-5H3.33Z" />
      <path d="M7.5 12.5h5" />
    </svg>
  )
}

interface IIconLogout {
  className?: string
  strokeWidth?: number
}

export const IconLogout: React.FC<IIconLogout> = ({
  className,
  strokeWidth,
}) => {
  return (
    <svg aria-hidden="true" {...base(className, strokeWidth)}>
      <path d="M12.5 6.67V3.33h-10v13.34h10v-3.34" />
      <path d="M8.33 10h9.34" />
      <path d="m14.17 6.67 3.5 3.33-3.5 3.33" />
    </svg>
  )
}

interface IIconProps {
  className?: string
  strokeWidth?: number
}

export const IconSettings: React.FC<IIconProps> = ({
  className,
  strokeWidth,
}) => {
  return (
    <svg aria-hidden="true" {...base(className, strokeWidth)}>
      <circle cx="10" cy="10" r="2.5" />
      <path d="M16.17 12.5a1.38 1.38 0 0 0 .28 1.52l.05.05a1.67 1.67 0 1 1-2.36 2.36l-.05-.05a1.38 1.38 0 0 0-1.52-.28 1.38 1.38 0 0 0-.84 1.26v.14a1.67 1.67 0 0 1-3.34 0v-.07a1.38 1.38 0 0 0-.9-1.26 1.38 1.38 0 0 0-1.52.28l-.05.05a1.67 1.67 0 1 1-2.36-2.36l.05-.05a1.38 1.38 0 0 0 .28-1.52 1.38 1.38 0 0 0-1.26-.84h-.14a1.67 1.67 0 0 1 0-3.34h.07a1.38 1.38 0 0 0 1.26-.9 1.38 1.38 0 0 0-.28-1.52l-.05-.05a1.67 1.67 0 1 1 2.36-2.36l.05.05a1.38 1.38 0 0 0 1.52.28h.07a1.38 1.38 0 0 0 .83-1.26v-.14a1.67 1.67 0 0 1 3.34 0v.07a1.38 1.38 0 0 0 .84 1.26 1.38 1.38 0 0 0 1.52-.28l.05-.05a1.67 1.67 0 1 1 2.36 2.36l-.05.05a1.38 1.38 0 0 0-.28 1.52v.07a1.38 1.38 0 0 0 1.26.83h.14a1.67 1.67 0 0 1 0 3.34h-.07a1.38 1.38 0 0 0-1.26.84Z" />
    </svg>
  )
}

export const IconSliders: React.FC<IIconProps> = ({
  className,
  strokeWidth,
}) => {
  return (
    <svg aria-hidden="true" {...base(className, strokeWidth)}>
      <path d="M3.33 5.83h4.17" />
      <path d="M10.83 5.83h5.84" />
      <circle cx="9.17" cy="5.83" r="1.67" />
      <path d="M3.33 10h7.5" />
      <path d="M14.17 10h2.5" />
      <circle cx="12.5" cy="10" r="1.67" />
      <path d="M3.33 14.17h2.5" />
      <path d="M9.17 14.17h7.5" />
      <circle cx="7.5" cy="14.17" r="1.67" />
    </svg>
  )
}

export const IconUsers: React.FC<IIconProps> = ({ className, strokeWidth }) => {
  return (
    <svg aria-hidden="true" {...base(className, strokeWidth)}>
      <path d="M13.33 17.5v-1.67a3.33 3.33 0 0 0-3.33-3.33H5.83a3.33 3.33 0 0 0-3.33 3.33v1.67" />
      <circle cx="7.92" cy="5.83" r="2.92" />
      <path d="M17.5 17.5v-1.67a3.33 3.33 0 0 0-2.5-3.22" />
      <path d="M13.33 3.04a2.92 2.92 0 0 1 0 5.58" />
    </svg>
  )
}

export const IconCreditCard: React.FC<IIconProps> = ({
  className,
  strokeWidth,
}) => {
  return (
    <svg aria-hidden="true" {...base(className, strokeWidth)}>
      <rect x="2.5" y="4.17" width="15" height="11.66" rx="1.67" />
      <path d="M2.5 8.33h15" />
      <path d="M5.83 12.5h3.34" />
    </svg>
  )
}

export const IconShield: React.FC<IIconProps> = ({
  className,
  strokeWidth,
}) => {
  return (
    <svg aria-hidden="true" {...base(className, strokeWidth)}>
      <path d="M10 2.5 16.25 5v4.58c0 3.67-2.67 6.75-6.25 7.92-3.58-1.17-6.25-4.25-6.25-7.92V5L10 2.5Z" />
    </svg>
  )
}

export const IconLock: React.FC<IIconProps> = ({ className, strokeWidth }) => {
  return (
    <svg aria-hidden="true" {...base(className, strokeWidth)}>
      <rect x="4.17" y="9.17" width="11.66" height="8.33" rx="1.67" />
      <path d="M6.67 9.17V6.67a3.33 3.33 0 0 1 6.66 0v2.5" />
    </svg>
  )
}

export const IconSmartphone: React.FC<IIconProps> = ({
  className,
  strokeWidth,
}) => {
  return (
    <svg aria-hidden="true" {...base(className, strokeWidth)}>
      <rect x="5" y="2.5" width="10" height="15" rx="1.67" />
      <path d="M10 14.5h.01" />
    </svg>
  )
}

export const IconMonitor: React.FC<IIconProps> = ({
  className,
  strokeWidth,
}) => {
  return (
    <svg aria-hidden="true" {...base(className, strokeWidth)}>
      <rect x="2.5" y="3.33" width="15" height="10" rx="1.67" />
      <path d="M6.67 16.67h6.66" />
      <path d="M10 13.33v3.34" />
    </svg>
  )
}

export const IconCheck: React.FC<IIconProps> = ({ className, strokeWidth }) => {
  return (
    <svg aria-hidden="true" {...base(className, strokeWidth)}>
      <path d="M4.17 10.42 8.17 14.42 15.83 5.83" />
    </svg>
  )
}
