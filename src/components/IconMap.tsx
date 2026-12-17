import {
  KeyRound,
  ShieldCheck,
  Zap,
  Sparkles,
  Lock,
  Gift,
  Gamepad2,
  Star,
  CheckCircle2,
  ArrowRight,
  Globe,
  Headphones,
  Rocket,
  Award,
  CreditCard,
  Layers,
  Package,
  ShoppingBag,
  RefreshCw,
  Send,
  Bell,
  Info,
  Flame,
  Crown,
  type LucideIcon,
} from "lucide-react";

export const EDITOR_ICONS: Record<string, LucideIcon> = {
  KeyRound,
  ShieldCheck,
  Zap,
  Sparkles,
  Lock,
  Gift,
  Gamepad2,
  Star,
  CheckCircle2,
  ArrowRight,
  Globe,
  Headphones,
  Rocket,
  Award,
  CreditCard,
  Layers,
  Package,
  ShoppingBag,
  RefreshCw,
  Send,
  Bell,
  Info,
  Flame,
  Crown,
};

export const EDITOR_ICON_NAMES = Object.keys(EDITOR_ICONS);

export function RenderIcon({
  name,
  size = 20,
  className,
}: {
  name?: string;
  size?: number;
  className?: string;
}) {
  const Comp = (name && EDITOR_ICONS[name]) || Sparkles;
  return <Comp size={size} className={className} />;
}
