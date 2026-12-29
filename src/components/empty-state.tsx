import { cn } from '@/lib/utils';

/** Shared empty state with the site mascot illustration instead of bare text. */
export function EmptyState({ text, className, imgClass, img }: { text: string; className?: string; imgClass?: string; img?: string }) {
  return (
    <div className={cn('py-10 text-center', className)}>
      <img src={img || '/brand/empty.png'} alt="" className={cn('mx-auto h-24 w-auto', imgClass)} />
      <p className="mt-2 text-xs text-muted-foreground">{text}</p>
    </div>
  );
}

/** 旧版列表到底提示语 */
export function ListEnd() {
  return (
    <p className="flex items-center justify-center gap-2 py-6 text-center text-xs text-muted-foreground/70">
      <img src="/brand/sit.png" alt="" className="h-8 w-auto" />
      我可是有底线的_(¦3 &gt; ∠)_
    </p>
  );
}