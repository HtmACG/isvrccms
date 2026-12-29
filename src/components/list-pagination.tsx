import { ChevronLeft, ChevronRight } from 'lucide-react';
import { cn } from '@/lib/utils';

function pageWindow(page: number, total: number): (number | 'gap')[] {
  if (total <= 7) return Array.from({ length: total }, (_, i) => i + 1);
  const nums = [...new Set([1, total, page - 1, page, page + 1].filter((n) => n >= 1 && n <= total))].sort((a, b) => a - b);
  const out: (number | 'gap')[] = [];
  nums.forEach((n, i) => {
    if (i > 0 && n - (nums[i - 1] as number) > 1) out.push('gap');
    out.push(n);
  });
  return out;
}

export function ListPagination({ page, total, onChange }: {
  page: number; total: number; onChange: (page: number) => void;
}) {
  if (total < 2) return null;
  const button = 'grid size-9 place-items-center rounded-lg text-sm hover:bg-accent hover:text-primary-ink disabled:pointer-events-none disabled:opacity-40 max-md:size-11';
  return (
    <nav aria-label="分页" className="list-pagination stat-num flex items-center justify-center gap-0.5 py-3">
      <button type="button" disabled={page <= 1} onClick={() => onChange(page - 1)} aria-label="上一页" className={button}>
        <ChevronLeft className="size-4" />
      </button>
      {pageWindow(page, total).map((n, i) => n === 'gap' ? (
        <span key={`gap-${i}`} aria-hidden className="text-xs text-muted-foreground">…</span>
      ) : (
        <button key={n} type="button" aria-current={n === page ? 'page' : undefined}
          onClick={() => onChange(n)}
          className={cn(button, total > 4 && n !== page && n !== 1 && n !== total && 'max-[380px]:hidden',
            n === page && 'bg-accent font-semibold text-primary-ink')}>
          {n}
        </button>
      ))}
      <button type="button" disabled={page >= total} onClick={() => onChange(page + 1)} aria-label="下一页" className={button}>
        <ChevronRight className="size-4" />
      </button>
    </nav>
  );
}
