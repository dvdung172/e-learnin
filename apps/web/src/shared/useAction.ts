import { useEffect, useRef } from 'react';
import { useMutation } from '@tanstack/react-query';
import type { UseMutationResult } from '@tanstack/react-query';

export function useAction<T>(
  action: (value: T, signal: AbortSignal) => Promise<void>,
): UseMutationResult<void, Error, T> {
  const controller = useRef<AbortController | null>(null);
  useEffect(() => () => controller.current?.abort(), []);
  return useMutation({
    gcTime: 0,
    mutationFn: async (value: T) => {
      controller.current?.abort();
      const current = new AbortController();
      controller.current = current;
      await action(value, current.signal);
    },
  });
}
