'use client';

import * as React from 'react';
import { clsx } from 'clsx';

interface DialogProps {
  open: boolean;
  title: string;
  description?: string;
  onClose: () => void;
  children: React.ReactNode;
  className?: string;
}

export function Dialog({ open, title, description, onClose, children, className }: DialogProps) {
  if (!open) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 p-2 sm:p-4">
      <div className={clsx('flex max-h-full min-w-0 w-full flex-col rounded-3xl bg-white p-4 shadow-card [overflow-wrap:anywhere] sm:p-6', className ?? 'max-w-xl')}>
        <div className="flex max-h-[35dvh] shrink-0 items-start justify-between gap-4 overflow-y-auto overscroll-contain">
          <div>
            <h3 className="text-xl font-semibold text-slate-900">{title}</h3>
            {description ? <p className="mt-1 text-sm text-slate-500">{description}</p> : null}
          </div>
          <button aria-label="Close dialog" className="shrink-0 rounded-full bg-slate-100 p-2 text-slate-600 hover:bg-slate-200" onClick={onClose}>
            ✕
          </button>
        </div>
        <div className="mt-3 min-h-0 overflow-y-auto overscroll-contain sm:mt-5">{children}</div>
      </div>
    </div>
  );
}
