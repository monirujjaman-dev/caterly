import {
  ArrowLeftRight, Ban, Bell, BookOpen, Building2, Calendar, CalendarX, Check, ChevronDown, ChevronLeft,
  ChevronRight, CircleCheck, CircleMinus, ClipboardList, Clock, CookingPot, Ellipsis, ExternalLink,
  FastForward, Flag, History, Info, Lock, LogOut, Menu, Minus, Plus, Receipt, RotateCcw, Scale, Search,
  Sparkles, TriangleAlert, Truck, Upload, UserCheck, Users, Utensils, Wallet, X, type LucideIcon,
} from 'lucide-react';
import { cn } from '@/lib/cn';

/*
 * Caterly icon names mapped to Lucide (ISC), the icon set shadcn/ui uses (ADR-0005). One outline
 * set at 20 px with a 1.75 stroke. Decorative by default: the adjacent text carries the meaning.
 */
const ICONS = {
  plate: Utensils,
  check: Check,
  checkCircle: CircleCheck,
  userCheck: UserCheck,
  sparkle: Sparkles,
  slash: Ban,
  lock: Lock,
  calendarX: CalendarX,
  calendar: Calendar,
  info: Info,
  clock: Clock,
  alert: TriangleAlert,
  chevronLeft: ChevronLeft,
  chevronRight: ChevronRight,
  chevronDown: ChevronDown,
  menu: Menu,
  close: X,
  users: Users,
  pot: CookingPot,
  receipt: Receipt,
  clipboard: ClipboardList,
  truck: Truck,
  search: Search,
  plus: Plus,
  minus: Minus,
  upload: Upload,
  history: History,
  building: Building2,
  swap: ArrowLeftRight,
  forward: FastForward,
  reset: RotateCcw,
  bell: Bell,
  book: BookOpen,
  wallet: Wallet,
  scale: Scale,
  flag: Flag,
  minusCircle: CircleMinus,
  ellipsis: Ellipsis,
  external: ExternalLink,
  logOut: LogOut,
} satisfies Record<string, LucideIcon>;

export type IconName = keyof typeof ICONS;

export function Icon({ name, size = 20, className, label }: { name: IconName; size?: number | undefined; className?: string | undefined; label?: string | undefined }) {
  const Glyph = ICONS[name];
  return (
    <Glyph
      className={cn('icon size-auto', className)}
      width={size}
      height={size}
      strokeWidth={1.75}
      aria-hidden={label ? undefined : true}
      role={label ? 'img' : undefined}
      aria-label={label}
      focusable="false"
    />
  );
}
