import type { ElementType } from 'react';
import { BadgeCheck, Crown, ShieldCheck } from 'lucide-react';
import type { User } from '@/lib/types';
import { cn } from '@/lib/utils';

/** 身份徽章：只展示最高优先级一枚（站长 > 管理员 > 创作者），避免多枚啰嗦标识东放西放。
 *  配色走站点令牌：站长=管理蓝实底白字、管理员=管理蓝浅底、创作者=中性灰（compact 为头像角标小图标）。 */
export function UserBadges({ user, className, compact = false, iconSize = 16 }: { user?: Partial<Pick<User, 'role' | 'certified'>> | null; className?: string; compact?: boolean; iconSize?: number }) {
  if (!user) return null;
  const badges: { label: string; icon: ElementType; cls: string }[] = [];
  if (user.role === 'super') badges.push({ label: '站长', icon: Crown, cls: 'bg-admin text-white' });
  else if (user.role === 'admin') badges.push({ label: '管理员', icon: ShieldCheck, cls: 'bg-admin-soft text-admin dark:bg-[#4f7cff]/15 dark:text-[#9cc0ff]' });
  // 公开接口不再下发 role（A-07）：他人资料用公开的 certified 兜底展示创作者徽章
  else if (user.role === 'creator' || (!user.role && user.certified)) badges.push({ label: '创作者', icon: BadgeCheck, cls: 'bg-[#7b61ff] text-white' });
  if (!badges.length) return null;
  if (compact) {
    return (
      <>
        {badges.map((b) => (
          <span key={b.label} title={b.label} aria-label={b.label} style={{ width: iconSize, height: iconSize }} className={cn('inline-flex shrink-0 items-center justify-center rounded-full', b.cls, className)}>
            <b.icon style={{ width: Math.round(iconSize * 0.62), height: Math.round(iconSize * 0.62) }} />
          </span>
        ))}
      </>
    );
  }
  return (
    <>
      {badges.map((b) => (
        <span key={b.label} title={b.label} aria-label={b.label} className={cn('inline-flex shrink-0 items-center rounded px-1.5 py-[3px] text-[10px] leading-none', b.cls, className)}>
          {b.label}
        </span>
      ))}
    </>
  );
}