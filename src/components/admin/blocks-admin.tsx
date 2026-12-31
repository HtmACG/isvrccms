'use client';
import * as React from 'react';
import { useQuery } from '@tanstack/react-query';
import {
  Activity, ArrowDown, ArrowUp, ChartNoAxesColumn, ExternalLink, FileText, Flag, GripVertical, LayoutGrid,
  Link2, ListTree, Megaphone, MessageSquare, MessagesSquare, PanelLeft, PanelRight, Plus,
  RotateCcw, Search, Shuffle, Sparkles, Tags, Trash2, UserRound, Users, Video,
} from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Switch } from '@/components/ui/switch';
import { api, patch } from '@/lib/client';
import { cn } from '@/lib/utils';
import {
  BLOCK_CONFIG_VERSION, BLOCK_PAGES, blockMeta, cloneDefaults, defaultLayout, parseBlockConfig, widgetsForPage,
  type BlockConfig, type BlockItem, type BlockRegion, type BlockSort, type BlockType, type PageLayout,
} from '@/lib/blocks';

const ICONS: Record<string, React.ComponentType<{ className?: string }>> = {
  Search, FileText, MessageSquare, MessagesSquare, Tags, ListTree, UserRound, Sparkles,
  Flag, Activity, Users, Shuffle, Megaphone, ChartNoAxesColumn, Link2, Video,
};

type DragPayload =
  | { kind: 'palette'; type: BlockType }
  | { kind: 'block'; item: BlockItem; region: BlockRegion; index: number };

type DropTarget = { region: BlockRegion; index: number };

/** 指针位置 → 落点（区域 + 插入下标），不依赖 HTML5 拖放，触摸端同样可用 */
function targetAt(x: number, y: number): DropTarget | null {
  const el = document.elementFromPoint(x, y) as HTMLElement | null;
  const zone = el?.closest?.('[data-zone]') as HTMLElement | null;
  if (!zone) return null;
  const region = zone.getAttribute('data-zone') as BlockRegion;
  if (region !== 'main' && region !== 'side') return null;
  const cards = Array.from(zone.querySelectorAll('[data-block-card]')) as HTMLElement[];
  let index = cards.length;
  for (let i = 0; i < cards.length; i += 1) {
    const rect = cards[i].getBoundingClientRect();
    if (y < rect.top + rect.height / 2) { index = i; break; }
  }
  return { region, index };
}

export function BlocksAdmin() {
  const query = useQuery({ queryKey: ['admin-settings'], queryFn: () => api<Record<string, string>>('/admin/settings') });
  const [config, setConfig] = React.useState<BlockConfig>(() => cloneDefaults());
  const [page, setPage] = React.useState('home');
  const [saving, setSaving] = React.useState(false);
  const [dirty, setDirty] = React.useState(false);
  const [drop, setDrop] = React.useState<DropTarget | null>(null);
  const [drag, setDrag] = React.useState<{ key: string; label: string; x: number; y: number } | null>(null);
  const dragPayload = React.useRef<DragPayload | null>(null);
  const lastTarget = React.useRef<DropTarget | null>(null);
  const dirtyRef = React.useRef(false);
  dirtyRef.current = dirty;

  // 只在「没有未保存改动」时用服务端配置覆盖本地，避免窗口失焦重取把拖拽结果冲掉
  React.useEffect(() => {
    if (!query.data || dirtyRef.current) return;
    setConfig(parseBlockConfig(query.data.page_blocks));
    setDirty(false);
  }, [query.data]);

  const layout: PageLayout = config[page] || { main: [], side: [] };
  const current = BLOCK_PAGES.find((p) => p.key === page)!;
  const palette = widgetsForPage(page);

  const mutate = (fn: (layout: PageLayout) => PageLayout) => {
    setConfig((prev) => ({ ...prev, [page]: fn(prev[page] || { main: [], side: [] }) }));
    setDirty(true);
  };

  const updateBlock = (region: BlockRegion, index: number, patchItem: Partial<BlockItem>) => {
    mutate((l) => {
      const next = { ...l, [region]: [...l[region]] };
      next[region][index] = { ...next[region][index], ...patchItem };
      return next;
    });
  };

  const removeBlock = (region: BlockRegion, index: number) => {
    mutate((l) => ({ ...l, [region]: l[region].filter((_, i) => i !== index) }));
  };

  const moveBlock = (region: BlockRegion, index: number, delta: number) => {
    const target = index + delta;
    if (target < 0 || target >= layout[region].length) return;
    mutate((l) => {
      const next = { ...l, [region]: [...l[region]] };
      const [item] = next[region].splice(index, 1);
      next[region].splice(target, 0, item);
      return next;
    });
  };

  const addBlock = (type: BlockType, region: BlockRegion, at?: number) => {
    const meta = blockMeta(type);
    if (!meta.regions.includes(region)) { toast.error(`「${meta.label}」不能放在${region === 'main' ? '主栏' : '侧栏'}`); return; }
    const item: BlockItem = {
      id: `${type}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 5)}`,
      type,
      enabled: true,
      ...(meta.limit ? { limit: meta.limit.def } : {}),
    };
    mutate((l) => {
      const next = { ...l, [region]: [...l[region]] };
      const index = at === undefined ? next[region].length : Math.max(0, Math.min(at, next[region].length));
      next[region].splice(index, 0, item);
      return next;
    });
  };

  const applyDrop = (payload: DragPayload, target: DropTarget) => {
    if (payload.kind === 'palette') { addBlock(payload.type, target.region, target.index); return; }
    const meta = blockMeta(payload.item.type);
    if (!meta.regions.includes(target.region)) { toast.error(`「${meta.label}」不能放在${target.region === 'main' ? '主栏' : '侧栏'}`); return; }
    mutate((l) => {
      const next: PageLayout = { main: [...l.main], side: [...l.side] };
      const [item] = next[payload.region].splice(payload.index, 1);
      if (!item) return l;
      let index = target.index;
      if (payload.region === target.region && payload.index < index) index -= 1;
      next[target.region].splice(Math.max(0, Math.min(index, next[target.region].length)), 0, item);
      return next;
    });
  };

  /** 指针拖拽：移动超过 6px 才真正开始，避免和点击开关/按钮冲突 */
  const beginDrag = (e: React.PointerEvent, payload: DragPayload, label: string, key: string) => {
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    const startX = e.clientX;
    const startY = e.clientY;
    let active = false;
    dragPayload.current = payload;
    const move = (ev: PointerEvent) => {
      if (!active) {
        if (Math.hypot(ev.clientX - startX, ev.clientY - startY) < 6) return;
        active = true;
        document.body.style.userSelect = 'none';
        document.body.style.cursor = 'grabbing';
      }
      setDrag({ key, label, x: ev.clientX, y: ev.clientY });
      const target = targetAt(ev.clientX, ev.clientY);
      lastTarget.current = target;
      setDrop(target);
    };
    const finish = () => {
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', finish);
      window.removeEventListener('pointercancel', finish);
      document.body.style.userSelect = '';
      document.body.style.cursor = '';
      if (active && lastTarget.current && dragPayload.current) applyDrop(dragPayload.current, lastTarget.current);
      dragPayload.current = null;
      lastTarget.current = null;
      setDrag(null);
      setDrop(null);
    };
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', finish);
    window.addEventListener('pointercancel', finish);
  };

  /** 前台预览：先占位开窗，避免 await 之后被弹窗拦截 */
  const preview = async () => {
    const win = window.open('about:blank', '_blank');
    try {
      const data = await api<{ url: string }>(`/admin/preview?page=${page}`);
      if (win) win.location.replace(data.url);
      else toast.error('浏览器拦截了新窗口，请允许弹窗后重试');
    } catch (e) {
      win?.close();
      toast.error((e as Error).message);
    }
  };

  const save = async () => {    setSaving(true);
    try {
      await patch('/admin/settings', { page_blocks: JSON.stringify({ _v: BLOCK_CONFIG_VERSION, ...config }) });
      toast.success('模块布局已保存');
      setDirty(false);
      query.refetch();
    } catch (e) { toast.error((e as Error).message); }
    finally { setSaving(false); }
  };

  const reset = () => {
    setConfig((prev) => ({ ...prev, [page]: defaultLayout(page) }));
    setDirty(true);
    toast.success(`已恢复「${current.label}」默认布局，记得保存`);
  };

  const clearPage = () => {
    setConfig((prev) => ({ ...prev, [page]: { main: [], side: [] } }));
    setDirty(true);
    toast.success(`已清空「${current.label}」的全部模块，记得保存`);
  };

  // 有未保存改动时，刷新/关闭页面、或点站内链接离开前都提醒
  React.useEffect(() => {
    if (!dirty) return;
    const beforeUnload = (e: BeforeUnloadEvent) => { e.preventDefault(); e.returnValue = ''; };
    window.addEventListener('beforeunload', beforeUnload);
    const onClick = (e: MouseEvent) => {
      const link = (e.target as HTMLElement)?.closest?.('a[href]') as HTMLAnchorElement | null;
      if (!link || link.target === '_blank' || link.hasAttribute('download')) return;
      const url = new URL(link.href, location.href);
      if (url.origin !== location.origin) return;
      if (url.pathname === location.pathname && url.search === location.search) return;
      if (!window.confirm('布局有未保存的改动，确定离开吗？')) {
        e.preventDefault();
        e.stopPropagation();
      }
    };
    document.addEventListener('click', onClick, true);
    return () => {
      window.removeEventListener('beforeunload', beforeUnload);
      document.removeEventListener('click', onClick, true);
    };
  }, [dirty]);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-end justify-between gap-2">
        <div>
          <h1 className="text-lg font-semibold text-slate-800 dark:text-slate-100">内容模块化</h1>
          <p className="mt-1 text-[11px] text-slate-400">像搭积木一样拖动小工具，决定每个页面主栏与侧栏放什么、放在第几位</p>
        </div>
        <div className="flex gap-2">
          <Button size="sm" variant="outline" onClick={preview}><ExternalLink />前台预览</Button>
          <Button size="sm" variant="outline" onClick={reset}><RotateCcw />恢复本页默认</Button>
          <Button size="sm" variant="outline" onClick={clearPage} disabled={!layout.main.length && !layout.side.length}><Trash2 />清空本页</Button>
          <Button size="sm" variant="admin" onClick={save} disabled={saving}>{saving ? '保存中...' : '保存布局'}{dirty ? <span className="ml-1 size-1.5 rounded-full bg-white" /> : null}</Button>
        </div>
      </div>

      <div className="grid gap-3 lg:grid-cols-[200px_minmax(0,1fr)]">
        {/* 页面列表 */}
        <div className="h-fit rounded-lg border border-slate-200 bg-white p-1.5 max-lg:flex max-lg:gap-1 max-lg:overflow-x-auto dark:border-slate-700 dark:bg-[#212226]">
          {BLOCK_PAGES.map((p) => {
            const count = (config[p.key]?.main?.length || 0) + (config[p.key]?.side?.length || 0);
            return (
              <button key={p.key} onClick={() => { setPage(p.key); setDrop(null); }} className={cn('block w-full rounded-lg px-3 py-2.5 text-left text-[11px] max-lg:w-auto max-lg:shrink-0 max-lg:whitespace-nowrap', page === p.key ? 'bg-[#eef3ff] font-medium text-[#4f7cff] dark:bg-[#2a3550] dark:text-[#8aa8ff]' : 'text-slate-500 hover:bg-slate-50 dark:text-slate-400 dark:hover:bg-slate-800')}>
                <span className="flex items-center gap-1.5"><LayoutGrid className="size-3.5 shrink-0" />{p.label}<span className="ml-auto text-[10px] text-slate-400">{count}</span></span>
                <span className="mt-0.5 hidden text-[10px] font-normal text-slate-400 lg:block">{p.path}</span>
              </button>
            );
          })}
        </div>

        <div className="space-y-3">
          <div className="flex flex-wrap items-center gap-2 rounded-lg border border-[#dbe5ff] bg-[#f5f8ff] px-3 py-2 text-[11px] text-[#4f7cff] dark:border-[#2f3b57] dark:bg-[#1e2534] dark:text-[#8aa8ff]">
            <GripVertical className="size-3.5" />
            按住模块卡片拖动即可调整顺序，也可以拖到另一栏；手机端可按住左侧手柄拖动，或用上下箭头
            <span className="ml-auto rounded-sm bg-white px-1.5 py-0.5 text-[10px] text-slate-500 dark:bg-[#2a2b30] dark:text-slate-300">{current.label} · {current.desc}</span>
          </div>

          <div className="grid gap-3 md:grid-cols-2">
            {(['main', 'side'] as const).map((region) => (
              <div key={region} className="rounded-lg border border-slate-200 bg-white dark:border-slate-700 dark:bg-[#212226]">
                <div className="flex items-center gap-2 border-b border-slate-100 px-3 py-2.5 dark:border-slate-700">
                  {region === 'main' ? <PanelLeft className="size-4 text-slate-400" /> : <PanelRight className="size-4 text-slate-400" />}
                  <div>
                    <h2 className="text-[12px] font-semibold text-slate-700 dark:text-slate-200">{region === 'main' ? '主栏' : '侧栏'}</h2>
                    <p className="text-[10px] text-slate-400">{region === 'main' ? '内容区内部，按顺序内联展示' : '页面右侧 300px 小工具列'}</p>
                  </div>
                  <span className="ml-auto text-[10px] text-slate-400">{layout[region].length} 个</span>
                </div>
                <div
                  data-zone={region}
                  className={cn('min-h-[220px] space-y-2 p-2.5 transition-colors', drop?.region === region && 'bg-[#f5f8ff] dark:bg-[#1e2534]')}
                >
                  {layout[region].map((block, index) => (
                    <React.Fragment key={block.id}>
                      {drop?.region === region && drop.index === index && drag ? <DropLine /> : null}
                      <BlockCard
                        block={block}
                        index={index}
                        total={layout[region].length}
                        dragging={drag?.key === `block:${block.id}`}
                        onGrab={(e) => beginDrag(e, { kind: 'block', item: block, region, index }, blockMeta(block.type).label, `block:${block.id}`)}
                        onToggle={(v) => updateBlock(region, index, { enabled: v })}
                        onTitle={(v) => updateBlock(region, index, { title: v })}
                        onLimit={(v) => updateBlock(region, index, { limit: v })}
                        onSort={(v) => updateBlock(region, index, { sort: v })}
                        onRemove={() => removeBlock(region, index)}
                        onUp={() => moveBlock(region, index, -1)}
                        onDown={() => moveBlock(region, index, 1)}
                      />
                    </React.Fragment>
                  ))}
                  {!layout[region].length ? (
                    <div className="grid h-[180px] place-items-center rounded-lg border border-dashed border-slate-200 text-[11px] text-slate-400 dark:border-slate-700">
                      把下面的模块拖到这里
                    </div>
                  ) : null}
                  {drop?.region === region && drop.index === layout[region].length && drag ? <DropLine /> : null}
                </div>
              </div>
            ))}
          </div>

          {/* 模块库 */}
          <div className="rounded-lg border border-slate-200 bg-white dark:border-slate-700 dark:bg-[#212226]">
            <div className="flex items-center gap-2 border-b border-slate-100 px-3 py-2.5 dark:border-slate-700">
              <Plus className="size-4 text-slate-400" />
              <h2 className="text-[12px] font-semibold text-slate-700 dark:text-slate-200">可用模块</h2>
              <span className="text-[10px] text-slate-400">拖入左右两栏，或点「加入」</span>
            </div>
            <div className="grid gap-2 p-2.5 sm:grid-cols-2 xl:grid-cols-3">
              {palette.map((meta) => {
                const Icon = ICONS[meta.icon] || LayoutGrid;
                const sideOnly = !meta.regions.includes('main');
                return (
                  <div
                    key={meta.type}
                    data-palette={meta.type}
                    onPointerDown={(e) => {
                      if ((e.target as HTMLElement).closest('button')) return;
                      beginDrag(e, { kind: 'palette', type: meta.type }, meta.label, `palette:${meta.type}`);
                    }}
                    className={cn('cursor-grab rounded-lg border border-slate-200 bg-slate-50/60 p-2.5 transition-colors hover:border-[#4f7cff]/40 dark:border-slate-700 dark:bg-[#26272c]', drag?.key === `palette:${meta.type}` && 'opacity-50')}
                    style={{ touchAction: 'none' }}
                  >
                    <div className="flex items-center gap-1.5">
                      <Icon className="size-3.5 text-[#4f7cff]" />
                      <span className="text-[11px] font-medium text-slate-700 dark:text-slate-200">{meta.label}</span>
                      <GripVertical className="ml-auto size-3 text-slate-300" />
                    </div>
                    <p className="mt-1 line-clamp-2 text-[10px] leading-4 text-slate-400">{meta.desc}</p>
                    <div className="mt-1.5 flex gap-1">
                      {meta.regions.includes('main') ? <button onClick={() => addBlock(meta.type, 'main')} className="rounded-sm border border-slate-200 bg-white px-1.5 py-0.5 text-[10px] text-slate-500 hover:border-[#4f7cff] hover:text-[#4f7cff] dark:border-slate-700 dark:bg-[#2a2b30]">+ 主栏</button> : null}
                      {meta.regions.includes('side') ? <button onClick={() => addBlock(meta.type, 'side')} className="rounded-sm border border-slate-200 bg-white px-1.5 py-0.5 text-[10px] text-slate-500 hover:border-[#4f7cff] hover:text-[#4f7cff] dark:border-slate-700 dark:bg-[#2a2b30]">+ 侧栏</button> : null}
                      {sideOnly ? <span className="self-center text-[9px] text-slate-300">仅侧栏</span> : null}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          <p className="px-1 text-[10px] leading-5 text-slate-400">
            提示：模块「启用」关闭后不会出现在前台，但会保留排布位置；保存后前台刷新即可看到效果。清空本页等于关闭该页的小工具列。文章目录过长时前台会自动折叠，不再出现滚动条。
          </p>
        </div>
      </div>

      {/* 拖动跟随的幽灵卡片 */}
      {drag ? (
        <div className="pointer-events-none fixed z-[100] flex items-center gap-1.5 rounded-lg border border-[#4f7cff] bg-white px-2.5 py-1.5 text-[11px] font-medium text-[#4f7cff] shadow-pop dark:bg-[#2a2b30]" style={{ left: drag.x + 14, top: drag.y + 14 }}>
          <GripVertical className="size-3.5" />{drag.label}
        </div>
      ) : null}
    </div>
  );
}

function DropLine() {
  return <div className="h-0.5 rounded-full bg-[#4f7cff]" />;
}

function BlockCard(props: {
  block: BlockItem;
  index: number;
  total: number;
  dragging: boolean;
  onGrab: (e: React.PointerEvent) => void;
  onToggle: (v: boolean) => void;
  onTitle: (v: string) => void;
  onLimit: (v: number) => void;
  onSort: (v: BlockSort) => void;
  onRemove: () => void;
  onUp: () => void;
  onDown: () => void;
}) {
  const { block, index, total, dragging } = props;
  const meta = blockMeta(block.type);
  const Icon = ICONS[meta.icon] || LayoutGrid;
  return (
    <div
      data-block-card
      data-block-type={block.type}
      onPointerDown={(e) => {
        if ((e.target as HTMLElement).closest('input, select, button, a')) return;
        props.onGrab(e);
      }}
      className={cn(
        'cursor-grab rounded-lg border border-slate-200 bg-white p-2.5 dark:border-slate-700 dark:bg-[#2a2b30]',
        dragging && 'opacity-40',
        !block.enabled && 'bg-slate-50/70 opacity-70 dark:bg-[#26272c]',
      )}
    >
      <div className="flex items-center gap-1.5">
        <span data-grip onPointerDown={props.onGrab} style={{ touchAction: 'none' }} className="shrink-0 cursor-grab text-slate-300">
          <GripVertical className="size-3.5" />
        </span>
        <Icon className="size-3.5 shrink-0 text-[#4f7cff]" />
        <span className="min-w-0 truncate text-[11px] font-medium text-slate-700 dark:text-slate-200">{meta.label}</span>
        <span className="shrink-0 rounded-sm bg-slate-100 px-1 text-[9px] leading-4 text-slate-400 dark:bg-slate-700">{index + 1}</span>
        <Switch checked={block.enabled} onCheckedChange={props.onToggle} className="ml-auto shrink-0 scale-[0.8]" />
        <button onClick={props.onRemove} aria-label="移除模块" className="shrink-0 rounded p-1 text-slate-300 hover:bg-red-50 hover:text-red-500"><Trash2 className="size-3.5" /></button>
      </div>
      {meta.titleable || meta.limit || meta.sorts ? (
        <div className="mt-1.5 flex flex-wrap gap-1.5">
          {meta.titleable ? (
            <Input value={block.title || ''} onChange={(e) => props.onTitle(e.target.value)} placeholder={meta.defaultTitle} className="h-7 min-w-[88px] flex-1 border-slate-200 text-[11px] dark:border-slate-700 dark:bg-slate-800" />
          ) : null}
          {meta.sorts ? (
            <select
              value={block.sort || 'hot'}
              onChange={(e) => props.onSort(e.target.value as BlockSort)}
              aria-label="列表排序"
              className="h-7 shrink-0 rounded-md border border-slate-200 bg-white px-1 text-[11px] text-slate-500 dark:border-slate-700 dark:bg-slate-800"
            >
              {meta.sorts.map((s) => <option key={s.value} value={s.value}>{s.label}</option>)}
            </select>
          ) : null}
          {meta.limit ? (
            <select
              value={String(block.limit ?? meta.limit.def)}
              onChange={(e) => props.onLimit(Number(e.target.value))}
              aria-label="列表条数"
              className="h-7 shrink-0 rounded-md border border-slate-200 bg-white px-1 text-[11px] text-slate-500 dark:border-slate-700 dark:bg-slate-800"
            >
              {Array.from({ length: meta.limit.max - meta.limit.min + 1 }, (_, i) => meta.limit!.min + i).map((n) => <option key={n} value={n}>{n} 条</option>)}
            </select>
          ) : null}
        </div>
      ) : null}
      <div className="mt-1.5 flex items-center gap-1">
        <button disabled={index === 0} onClick={props.onUp} aria-label="上移" className="rounded border border-slate-200 p-1 text-slate-400 disabled:opacity-30 dark:border-slate-700"><ArrowUp className="size-3" /></button>
        <button disabled={index === total - 1} onClick={props.onDown} aria-label="下移" className="rounded border border-slate-200 p-1 text-slate-400 disabled:opacity-30 dark:border-slate-700"><ArrowDown className="size-3" /></button>
        <span className="ml-auto text-[9px] text-slate-400">{meta.desc}</span>
      </div>
    </div>
  );
}
