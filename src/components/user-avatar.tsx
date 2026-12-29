import Link from 'next/link';
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar';
import { UserBadges } from '@/components/user-badges';
import { AVATAR_WIDTHS, thumbSrcSet } from '@/lib/thumb';
import type { User } from '@/lib/types';
import { cn } from '@/lib/utils';

const DEFAULT_AVATAR = '/brand/small/mascot-head.webp';

export function UserAvatar({ user, size = 32, link = false, badges = false }: { user?: Partial<User> | null; size?: number; link?: boolean; badges?: boolean }) {
  const src = user?.avatar || DEFAULT_AVATAR;
  // 站内上传的头像走按需缩略图（srcset + sizes=显示尺寸），按 1x/2x/3x 屏选匹配档位，避免 512px 原图直接缩成 20~72px 的锯齿
  const srcSet = thumbSrcSet(src, AVATAR_WIDTHS);
  const avatar = (
    <span className="relative inline-block shrink-0 align-middle" style={{ width: size, height: size }}>
      <Avatar style={{ width: size, height: size }}>
        <AvatarImage src={src} srcSet={srcSet} sizes={srcSet ? `${size}px` : undefined} alt={user?.nickname || ''} />
        <AvatarFallback className="overflow-hidden"><img src={DEFAULT_AVATAR} alt="" className="size-full object-cover" /></AvatarFallback>
      </Avatar>
      {badges ? (
        <span className={cn('absolute -bottom-0.5 -right-0.5 z-10 flex gap-0.5', size >= 48 ? 'flex-col items-end' : 'flex-row items-center')}>
          <UserBadges user={user} compact={size < 48} iconSize={Math.min(22, Math.max(12, Math.round(size * 0.42)))} className={size >= 48 ? 'px-1 py-[2px] text-[9px] ring-2 ring-card' : 'ring-2 ring-card'} />
        </span>
      ) : null}
    </span>
  );
  if (link && user?.fur_id) return <Link href={`/furid/${user.fur_id}`}>{avatar}</Link>;
  return avatar;
}