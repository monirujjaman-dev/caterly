import { useCallback, useEffect, useId, useRef, useState, type ReactNode } from 'react';
import { ToastContext, type Tone } from './toast';
import type { Minor } from '../api/types';
import { formatMoney } from '../lib/format';
import { Icon, type IconName } from './Icon';

/* ---------------- Button ---------------- */

type ButtonProps = React.ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: 'primary' | 'secondary' | 'tertiary' | 'danger' | 'quiet' | undefined;
  size?: 'md' | 'sm' | undefined;
  icon?: IconName | undefined;
  pending?: boolean | undefined;
};

export function Button({ variant = 'secondary', size = 'md', icon, pending, children, className, disabled, ...rest }: ButtonProps) {
  return (
    <button
      type="button"
      {...rest}
      className={['btn', `btn--${variant}`, size === 'sm' && 'btn--sm', className].filter(Boolean).join(' ')}
      disabled={disabled || pending}
      aria-busy={pending || undefined}
    >
      {pending ? <span className="spinner" aria-hidden="true" /> : icon ? <Icon name={icon} /> : null}
      <span>{children}</span>
    </button>
  );
}

/* ---------------- Badge ---------------- */

export type { Tone } from './toast';

export function Badge({ tone, icon, children }: { tone: Tone; icon?: IconName | undefined; children: ReactNode }) {
  return (
    <span className={`badge badge--${tone}`}>
      {icon && <Icon name={icon} size={14} />}
      {children}
    </span>
  );
}

/** The saffron "needs a human eye" marker. Decorative; always next to text. */
export function AttentionDot() {
  return <span className="attention-dot" aria-hidden="true" />;
}

/* ---------------- Money ---------------- */

export function Money({ value, strong }: { value: Minor; strong?: boolean | undefined }) {
  return <span className={strong ? 'num num--strong' : 'num'}>{formatMoney(value)}</span>;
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
    <div className={error ? 'field field--error' : 'field'}>
      <label className="field__label" htmlFor={id}>
        {label}
        {optional && <span className="field__optional"> (optional)</span>}
      </label>
      {children({ id, 'aria-describedby': describedBy, 'aria-invalid': error ? true : undefined })}
      {error && (
        <p className="field__error" id={errId}>
          <Icon name="alert" size={16} />
          {error}
        </p>
      )}
      {hint && <p className="field__hint" id={hintId}>{hint}</p>}
    </div>
  );
}

/* ---------------- States ---------------- */

export function EmptyState({ icon = 'info', title, children, action }: { icon?: IconName | undefined; title: string; children?: ReactNode | undefined; action?: ReactNode | undefined }) {
  return (
    <div className="empty">
      <Icon name={icon} size={24} />
      <p className="empty__title">{title}</p>
      {children && <p className="empty__body">{children}</p>}
      {action}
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
    <div className="inline-alert inline-alert--danger" role="alert">
      <Icon name="alert" />
      <div>
        <p className="inline-alert__title">Couldn't load this</p>
        <p>{message}</p>
      </div>
      {onRetry && <Button size="sm" onClick={onRetry}>Try again</Button>}
    </div>
  );
}

export function InlineAlert({ tone, title, children, action }: { tone: Tone; title?: string | undefined; children?: ReactNode | undefined; action?: ReactNode | undefined }) {
  const icon: IconName = tone === 'danger' || tone === 'warning' ? 'alert' : tone === 'success' ? 'checkCircle' : 'info';
  return (
    <div className={`inline-alert inline-alert--${tone}`} role={tone === 'danger' ? 'alert' : undefined}>
      <Icon name={icon} />
      <div>
        {title && <p className="inline-alert__title">{title}</p>}
        {children && <div>{children}</div>}
      </div>
      {action}
    </div>
  );
}

export function Skeleton({ lines = 3, label = 'Loading' }: { lines?: number | undefined; label?: string | undefined }) {
  return (
    <div className="skeleton" role="status" aria-label={label}>
      {Array.from({ length: lines }, (_, i) => (
        <span key={i} className="skeleton__line" style={{ width: `${String(92 - ((i * 17) % 40))}%` }} />
      ))}
    </div>
  );
}

/* ---------------- Dialog and sheet (native <dialog>: focus trap, Esc, inert page) ---------------- */

export function Dialog({
  open, onClose, title, children, footer, variant = 'dialog', describedBy,
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  children: ReactNode;
  footer?: ReactNode | undefined;
  variant?: 'dialog' | 'sheet' | undefined;
  describedBy?: string | undefined;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  const opener = useRef<Element | null>(null);
  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    if (open && !d.open) {
      opener.current = document.activeElement;
      if (typeof d.showModal === 'function') d.showModal();
      else d.setAttribute('open', '');
    } else if (!open && d.open) {
      if (typeof d.close === 'function') d.close();
      else d.removeAttribute('open');
      if (opener.current instanceof HTMLElement) opener.current.focus();
    }
  }, [open]);
  return (
    <dialog
      ref={ref}
      className={`dialog dialog--${variant}`}
      aria-labelledby={titleId}
      aria-describedby={describedBy}
      onCancel={(e) => {
        e.preventDefault();
        onClose();
      }}
      onClick={(e) => {
        if (e.target === ref.current) onClose();
      }}
    >
      {open && (
        <div className="dialog__panel">
          <header className="dialog__header">
            <h2 id={titleId} className="dialog__title">{title}</h2>
            <button type="button" className="icon-btn" onClick={onClose} aria-label="Close">
              <Icon name="close" />
            </button>
          </header>
          <div className="dialog__body">{children}</div>
          {footer && <footer className="dialog__footer">{footer}</footer>}
        </div>
      )}
    </dialog>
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
      <div className="toasts" aria-live="polite" role="status">
        {toasts.map((t) => (
          <div key={t.id} className={`toast toast--${t.tone}`}>
            <Icon name={t.tone === 'danger' ? 'alert' : 'checkCircle'} />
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
    <header className="page-header">
      <div className="page-header__text">
        <h1 className="page-title">{title}</h1>
        {meta && <div className="page-header__meta">{meta}</div>}
      </div>
      {actions && <div className="page-header__actions">{actions}</div>}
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
    <nav className="pagination" aria-label="Pagination">
      <p className="pagination__info">
        <span className="num">{from}</span>–<span className="num">{to}</span> of <span className="num">{total}</span>
      </p>
      <div className="pagination__controls">
        <Button size="sm" icon="chevronLeft" disabled={page <= 1} onClick={() => { onPage(page - 1); }}>Previous</Button>
        <Button size="sm" disabled={page >= pages} onClick={() => { onPage(page + 1); }}>Next</Button>
      </div>
    </nav>
  );
}
