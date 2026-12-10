import type { AnchorHTMLAttributes } from 'react';
import { href } from '../app/router';

export function Link({ to, query, ...rest }: AnchorHTMLAttributes<HTMLAnchorElement> & { to: string; query?: Record<string, string | undefined> | undefined }) {
  return <a href={href(to, query)} {...rest} />;
}
