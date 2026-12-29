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

export function ListRetry({ retry }: { retry: () => void }) {
  return (
    <div className="card-surface py-8 text-center" role="status">
      <p className="text-sm text-muted-foreground">加载失败，请稍后重试</p>
      <button type="button" className="mt-1 min-h-11 px-4 text-sm font-medium text-primary-ink hover:underline" onClick={retry}>重新加载</button>
    </div>
  );
}

export function ListEnd() {
  return (
    <p className="flex items-center justify-center gap-2 py-6 text-center text-xs text-muted-foreground">
      已显示全部内容
    </p>
  );
}