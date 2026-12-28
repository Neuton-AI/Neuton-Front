import { useMutation } from '@tanstack/react-query'
import { type FormEvent, useCallback, useEffect, useRef, useState } from 'react'
import {
  type InviteRole,
  isStaleTeamAction,
  type ShopAccountMatch,
  useShopAccountSearch,
} from '@/features/shops/shopTeamApi'
import { runInBackground } from '@/lib/runInBackground'
import { useDebouncedValue } from '@/lib/useDebouncedValue'

export type InviteTeammateSheetProps = {
  userId: string
  shopId: string
  shopName: string
  allowedRoles: readonly InviteRole[]
  onClose: () => void
  onInvite: (accountId: string, role: InviteRole) => Promise<void>
}

export function useInviteTeammateSheet({
  userId,
  shopId,
  allowedRoles,
  onClose,
  onInvite,
}: InviteTeammateSheetProps) {
  const [input, setInput] = useState('')
  const [page, setPage] = useState(1)
  const [account, setAccount] = useState<ShopAccountMatch | null>(null)
  const [preferredRole, setRole] = useState<InviteRole>('member')
  const role = allowedRoles.includes(preferredRole)
    ? preferredRole
    : allowedRoles.at(0)
  const closeRef = useRef<HTMLButtonElement>(null)
  const searchRef = useRef<HTMLInputElement>(null)
  const roleRef = useRef<HTMLInputElement>(null)
  const query = input.trim()
  const debouncedQuery = useDebouncedValue(query)
  const settled = query === debouncedQuery
  const search = useShopAccountSearch(
    userId,
    shopId,
    debouncedQuery,
    page,
    allowedRoles.length > 0 && Boolean(query) && settled && !account,
  )
  const invite = useMutation({
    mutationFn: ({ id, role }: { id: string; role: InviteRole }) =>
      onInvite(id, role),
  })
  const inviting = invite.isPending

  useEffect(() => {
    const trigger = document.activeElement
    closeRef.current?.focus()
    return () => {
      if (trigger instanceof HTMLElement && trigger.isConnected) trigger.focus()
    }
  }, [])

  useEffect(() => {
    if (account) roleRef.current?.focus()
  }, [account])

  const close = useCallback(() => {
    if (!inviting) onClose()
  }, [inviting, onClose])

  function selectAccount(candidate: ShopAccountMatch) {
    setAccount(candidate)
    setRole('member')
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!account || !role || inviting) return
    invite.mutate({ id: account.id, role }, { onSuccess: onClose })
  }

  function backToSearch() {
    invite.reset()
    setAccount(null)
    requestAnimationFrame(() => searchRef.current?.focus())
  }

  function changeInput(value: string) {
    setInput(value)
    setPage(1)
  }

  function changePage(nextPage: number) {
    setPage(nextPage)
    searchRef.current?.focus()
  }

  const results = settled ? search.data : undefined
  let inviteError: string | undefined
  if (isStaleTeamAction(invite.error)) {
    inviteError =
      'This account is no longer eligible. Go back to refresh your search.'
  } else if (invite.isError) {
    inviteError =
      'Couldn’t send the invitation. Check the pending list before trying again.'
  }
  return {
    account,
    role,
    setRole,
    selectAccount,
    input,
    changeInput,
    page,
    changePage,
    results,
    closeRef,
    searchRef,
    roleRef,
    close,
    submit,
    backToSearch,
    inviting,
    inviteError,
    searchFailed: Boolean(query) && settled && search.isError,
    searching: Boolean(query) && (!settled || search.isFetching) && !results,
    retry: () => {
      runInBackground(search.refetch())
    },
  }
}
