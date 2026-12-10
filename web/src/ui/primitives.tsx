import { useCallback, useId, useRef, useState, type ReactNode } from 'react';
import { ToastContext, type Tone } from './toast';
import type { Minor } from '../api/types';
import { formatMoney } from '../lib/format';
import { Icon, type IconName } from './Icon';
import { cn } from '@/lib/cn';
import { Button as UiButton } from '@/components/ui/button';
import { Badge as UiBadge } from '@/components/ui/badge';
import { Alert } from '@/components/ui/alert';
import { Label } from '@/components/ui/label';
import { Skeleton as UiSkeleton } from '@/components/ui/skeleton';
import {
  Dialog as UiDialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle,
} from '@/components/ui/dialog';

/*
 * Caterly's product primitives, built on shadcn/ui (ADR-0005). Screens use these, so the
 * design rules (variant names, status pairs, states) live in one place.
 */

/* ---------------- Button ---------------- */

const VARIANT = {
  primary: 'default',
  secondary: 'secondary',
  tertiary: 'link',
  danger: 'destructive',
  quiet: 'outline',
} as const;

type ButtonProps = React.ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: keyof typeof VARIANT | undefined;
  size?: 'md' | 'sm' | undefined;
  icon?: IconName | undefined;
  pending?: boolean | undefined;
};

export function Button({ variant = 'secondary', size = 'md', icon, pending, children, disabled, ...rest }: ButtonProps) {
  return (
    <UiButton
      {...rest}
      variant={VARIANT[variant]}
      size={size === 'sm' ? 'sm' : 'default'}
      disabled={disabled || pending}
      aria-busy={pending || undefined}
    >
      {pending ? <Spinner /> : icon ? <Icon name={icon} size={size === 'sm' ? 16 : 20} /> : null}
      <span>{children}</span>
    </UiButton>
  );
}

export function Spinner({ className }: { className?: string | undefined }) {
  return (
    <span
      aria-hidden="true"
      className={cn('inline-block size-4 flex-none animate-spin rounded-full border-2 border-current border-r-transparent motion-reduce:animate-none', className)}
    />
  );
}

/* ---------------- Badge ---------------- */

export type { Tone } from './toast';

export function Badge({ tone, icon, children }: { tone: Tone; icon?: IconName | undefined; children: ReactNode }) {
  return (
    <UiBadge tone={tone} className="badge">
      {icon && <Icon name={icon} size={14} />}
      {children}
    </UiBadge>
  );
}

/** The saffron "needs a human eye" marker. Decorative; always next to text. */
export function AttentionDot() {
  return <span className="inline-block size-2 flex-none rounded-full bg-saffron" aria-hidden="true" />;
}

/* ---------------- Money ---------------- */

export function Money({ value, strong }: { value: Minor; strong?: boolean | undefined }) {
  return <span className={cn('tabular-nums', strong && 'text-lg font-bold')}>{formatMoney(value)}</span>;
}

/* ---------------- Fields ---------------- */

export function Field({
  label, hint, error, children, optional,
}: {
  label: string;
  hint?: ReactNode | undefined;
  error?: string | undefined;
  optional?: boolean | undefined;
  children: (props: { id: string; 'aria-describedby'?: string | undefined; 'aria-invalid'?: boolean | undefined }) => ReactNode;
}) {
  const id = useId();
  const hintId = hint ? `${id}-hint` : undefined;
  const errId = error ? `${id}-err` : undefined;
  const describedBy = [errId, hintId].filter(Boolean).join(' ') || undefined;
  return (
    <div className="field flex min-w-0 flex-col gap-1.5" data-invalid={error ? true : undefined}>
      <Label htmlFor={id}>
        {label}
        {optional && <span className="font-normal text-muted-foreground">(optional)</span>}
      </Label>
      {children({ id, 'aria-describedby': describedBy, 'aria-invalid': error ? true : undefined })}
      {error && (
        <p className="flex items-start gap-1 text-sm font-medium text-danger" id={errId}>
          <Icon name="alert" size={16} className="mt-0.5" />
          {error}
        </p>
      )}
      {hint && <p className="text-sm text-muted-foreground" id={hintId}>{hint}</p>}
    </div>
  );
}

/* ---------------- States ---------------- */

export function EmptyState({ icon = 'info', title, children, action }: { icon?: IconName | undefined; title: string; children?: ReactNode | undefined; action?: ReactNode | undefined }) {
  return (
    <div className="flex flex-col items-center gap-2 rounded-lg border border-dashed bg-card px-4 py-10 text-center text-muted-foreground">
      <span className="mb-1 grid size-12 place-items-center rounded-full bg-muted text-muted-foreground">
        <Icon name={icon} size={24} />
      </span>
      <p className="font-semibold text-foreground">{title}</p>
      {children && <p className="max-w-[42ch]">{children}</p>}
      {action && <div className="mt-2">{action}</div>}
    </div>
  );
}

export function ErrorState({ message, onRetry, code }: { message: string; onRetry?: () => void; code?: string | undefined }) {
  if (code === 'not_found') {
    return <EmptyState icon="info" title="Not found">This record does not exist, or it is outside the accounts and locations you can see.</EmptyState>;
  }
  if (code === 'forbidden') {
    return <EmptyState icon="lock" title="You don't have access to this page">{message}</EmptyState>;
  }
  return (
    <Alert tone="danger" role="alert" className="inline-alert">
      <Icon name="alert" />
      <div className="min-w-0 flex-1">
        <p className="font-semibold">Couldn't load this</p>
        <p>{message}</p>
      </div>
      {onRetry && <Button size="sm" variant="quiet" onClick={onRetry}>Try again</Button>}
    </Alert>
  );
}

export function InlineAlert({ tone, title, children, action }: { tone: Tone; title?: string | undefined; children?: ReactNode | undefined; action?: ReactNode | undefined }) {
  const icon: IconName = tone === 'danger' || tone === 'warning' ? 'alert' : tone === 'success' ? 'checkCircle' : 'info';
  return (
    <Alert tone={tone} role={tone === 'danger' ? 'alert' : undefined} className="inline-alert">
      <Icon name={icon} />
      <div className="min-w-0 flex-1">
        {title && <p className="font-semibold">{title}</p>}
        {children && <div>{children}</div>}
      </div>
      {action && <div className="self-center">{action}</div>}
    </Alert>
  );
}

export function Skeleton({ lines = 3, label = 'Loading' }: { lines?: number | undefined; label?: string | undefined }) {
  return (
    <div className="flex flex-col gap-3 py-4" role="status" aria-label={label}>
      {Array.from({ length: lines }, (_, i) => (
        <UiSkeleton key={i} className="h-3.5 rounded-sm" style={{ width: `${String(92 - ((i * 17) % 40))}%` }} />
      ))}
    </div>
  );
}

/* ---------------- Dialog and sheet (Radix: focus trap, Esc, inert page, focus return) ---------------- */

const SHEET = [
  // Phones: a bottom sheet.
  'top-auto bottom-0 left-0 max-h-[92dvh] w-full max-w-none translate-x-0 translate-y-0 rounded-b-none sm:max-w-none',
  'data-[state=open]:zoom-in-100 data-[state=open]:slide-in-from-bottom-6 data-[state=closed]:zoom-out-100',
  // Tablet and up: a side sheet on the right.
  'md:inset-y-0 md:right-0 md:left-auto md:h-dvh md:max-h-none md:w-[min(32rem,100vw)] md:rounded-l-lg md:rounded-r-none',
  'md:data-[state=open]:slide-in-from-bottom-0 md:data-[state=open]:slide-in-from-right-6',
].join(' ');

export function Dialog({
  open, onClose, title, children, footer, variant = 'dialog', describedBy, description,
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  children: ReactNode;
  footer?: ReactNode | undefined;
  variant?: 'dialog' | 'sheet' | undefined;
  describedBy?: string | undefined;
  /** One line under the title that names the consequence. */
  description?: ReactNode | undefined;
}) {
  // Radix returns focus only to a DialogTrigger. These dialogs open from ordinary buttons, so
  // remember the opener and return focus to it on close (WCAG 2.4.3).
  const opener = useRef<HTMLElement | null>(null);
  return (
    <UiDialog open={open} onOpenChange={(next) => { if (!next) onClose(); }}>
      <DialogContent
        aria-describedby={description ? undefined : describedBy}
        onOpenAutoFocus={() => { opener.current = document.activeElement instanceof HTMLElement ? document.activeElement : null; }}
        onCloseAutoFocus={(e) => {
          e.preventDefault();
          if (opener.current?.isConnected) opener.current.focus();
        }}
        className={cn(
          'flex max-h-[calc(100dvh-2rem)] flex-col gap-0 p-0 text-foreground',
          variant === 'sheet' ? SHEET : 'sm:max-w-xl',
        )}
      >
        <DialogHeader className="gap-1 py-4 pr-16 pl-5 text-left">
          <DialogTitle>{title}</DialogTitle>
          {description && <DialogDescription className="text-base">{description}</DialogDescription>}
        </DialogHeader>
        <div className="flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto px-5 pb-5">{children}</div>
        {footer && <DialogFooter className="flex-row flex-wrap justify-end gap-2 border-t px-5 py-4">{footer}</DialogFooter>}
      </DialogContent>
    </UiDialog>
  );
}

/* ---------------- Toasts: for results with no on-screen origin ---------------- */

interface Toast { id: number; message: string; tone: Tone }

export function ToastProvider({ children }: { children: ReactNode }) {
  const [toasts, setToasts] = useState<Toast[]>([]);
  const push = useCallback((message: string, tone: Tone = 'success') => {
    const id = Date.now() + Math.random();
    setToasts((t) => [...t.slice(-2), { id, message, tone }]);
    window.setTimeout(() => { setToasts((t) => t.filter((x) => x.id !== id)); }, 5000);
  }, []);
  return (
    <ToastContext.Provider value={push}>
      {children}
      <div
        className="pointer-events-none fixed inset-x-4 bottom-[calc(4.25rem+env(safe-area-inset-bottom))] z-[60] flex flex-col gap-2 lg:right-6 lg:bottom-6 lg:left-auto lg:w-[26rem]"
        aria-live="polite"
        role="status"
      >
        {toasts.map((t) => (
          <div
            key={t.id}
            className="pointer-events-auto flex items-start gap-3 rounded-md bg-foreground px-4 py-3 text-primary-foreground shadow-md animate-in fade-in-0 slide-in-from-bottom-2 duration-200 motion-reduce:slide-in-from-bottom-0"
          >
            <Icon name={t.tone === 'danger' ? 'alert' : 'checkCircle'} className={t.tone === 'danger' ? 'text-danger-tint' : 'text-success-tint'} />
            <span>{t.message}</span>
          </div>
        ))}
      </div>
    </ToastContext.Provider>
  );
}

/* ---------------- Page header ---------------- */

export function PageHeader({ title, meta, actions }: { title: string; meta?: ReactNode | undefined; actions?: ReactNode | undefined }) {
  return (
    <header className="page-header flex flex-wrap items-end justify-between gap-x-6 gap-y-3">
      <div className="flex min-w-0 flex-col gap-1">
        <h1 className="page-title">{title}</h1>
        {meta && <div className="text-sm text-muted-foreground">{meta}</div>}
      </div>
      {actions && <div className="flex flex-wrap items-end gap-2">{actions}</div>}
    </header>
  );
}

/* ---------------- Pagination ---------------- */

export function Pagination({ page, pageSize, total, onPage }: { page: number; pageSize: number; total: number; onPage: (p: number) => void }) {
  const pages = Math.max(1, Math.ceil(total / pageSize));
  if (total === 0) return null;
  const from = (page - 1) * pageSize + 1;
  const to = Math.min(total, page * pageSize);
  return (
    <nav className="flex flex-wrap items-center justify-between gap-3" aria-label="Pagination">
      <p className="text-sm text-muted-foreground">
        <span className="num">{from}</span>–<span className="num">{to}</span> of <span className="num">{total}</span>
      </p>
      <div className="flex gap-2">
        <Button size="sm" variant="quiet" icon="chevronLeft" disabled={page <= 1} onClick={() => { onPage(page - 1); }}>Previous</Button>
        <Button size="sm" variant="quiet" disabled={page >= pages} onClick={() => { onPage(page + 1); }}>Next</Button>
      </div>
    </nav>
  );
}
