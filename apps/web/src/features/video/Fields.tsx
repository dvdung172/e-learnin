import type { ReactElement, ReactNode } from 'react';

export function Field({
  title,
  error,
  children,
}: {
  title: string;
  error: string | undefined;
  children: ReactNode;
}): ReactElement {
  return (
    <label className="grid min-w-0 gap-2 text-sm font-medium">
      {title}
      {children}
      {error && (
        <span role="alert" className="text-red-800">
          {error}
        </span>
      )}
    </label>
  );
}
