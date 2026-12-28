import { useMutation } from '@tanstack/react-query'
import { ApiError, apiFetch } from '@/lib/api'

export function useSoloDowngrade(
  userId: string,
  shopId: string,
  onSettled: () => Promise<unknown>,
) {
  const submit = useMutation({
    mutationFn: (effectiveAt: string) =>
      apiFetch('/billing/downgrade', {
        userId,
        shopId,
        method: 'POST',
        body: { effectiveAt },
      }),
    onSettled,
  })
  let errorMessage: string | undefined
  if (submit.isError) {
    errorMessage =
      submit.error instanceof ApiError && submit.error.status === 409
        ? 'The renewal changed or is too close. Check your billing details before trying again.'
        : 'Could not confirm the switch. Refresh usage to check the current status.'
  }
  return { ...submit, errorMessage }
}
