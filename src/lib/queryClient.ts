import { ApiError, subscribeRequestScope } from '@/lib/api';
import { QueryClient } from '@tanstack/react-query';

export function bindRequestScopeCache(client: QueryClient) {
  return subscribeRequestScope(() => client.clear());
}

export function createQueryClient() {
  return new QueryClient({
    defaultOptions: {
      queries: {
        staleTime: 60_000,
        gcTime: 5 * 60_000,
        refetchOnWindowFocus: true,
        retry: (failureCount, error) => {
          if (error instanceof ApiError && error.status >= 400 && error.status < 500) {
            return false;
          }
          return failureCount < 1;
        },
      },
      mutations: { retry: false },
    },
  });
}
