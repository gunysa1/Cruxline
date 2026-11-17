import { useEffect, useId, type ReactNode } from 'react';

export const btn =
  'inline-flex items-center gap-1.5 px-3 py-1.5 border border-slate-300 rounded-md text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50';

export const primaryBtn =
  'inline-flex items-center gap-1.5 px-3 py-1.5 bg-blue-600 text-white rounded-md text-xs font-medium hover:bg-blue-700 disabled:opacity-50';

export const field = 'border border-slate-300 rounded-md px-2 py-1.5 text-sm text-slate-900 w-full aria-invalid:border-red-500';

interface DialogProps {
  title: string;
  onClose: () => void;
  wide?: boolean;
  children: ReactNode;
}

/** Modal shell: backdrop, title, Escape closes. */
export function Dialog({ title, onClose, wide, children }: DialogProps) {
  const titleId = useId();
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  return (
    <div className="fixed inset-0 z-50 bg-slate-900/40 flex items-center justify-center p-4" role="dialog" aria-modal="true" aria-labelledby={titleId}>
      <div className={`bg-white rounded-lg shadow-xl w-full ${wide ? 'max-w-2xl' : 'max-w-md'} max-h-[90vh] overflow-y-auto p-5 space-y-4`}>
        <h2 id={titleId} className="text-sm font-semibold text-slate-900">{title}</h2>
        {children}
      </div>
    </div>
  );
}
