'use client';
import * as React from 'react';
import * as DialogPrimitive from '@radix-ui/react-dialog';
import { X } from 'lucide-react';
import { cn } from '@/lib/utils';

export const Dialog = DialogPrimitive.Root;
export const DialogTrigger = DialogPrimitive.Trigger;
export const DialogClose = DialogPrimitive.Close;

/* 兼容保留：移动端贴底抽屉（贴底、全宽、上圆角、安全区）现在是 DialogContent 的默认行为，
   调用方无需再传；保留空导出避免旧引用报错。 */
export const SHEET_CLASS = '';

// 部分移动浏览器在键盘弹出时只缩小可视视口，固定定位的抽屉仍贴着布局视口底部。
export function useKeyboardLayer(enabled = true) {
  const ref = React.useRef<HTMLDivElement>(null);
  React.useLayoutEffect(() => {
    const viewport = window.visualViewport;
    const layer = ref.current;
    if (!enabled || !viewport || !layer) return;
    const sync = () => {
      const inset = viewport.scale === 1 && innerHeight - viewport.height > 80;
      layer.classList.toggle('keyboard-open', inset);
      layer.style.top = inset ? viewport.offsetTop + 'px' : '';
      layer.style.bottom = inset ? Math.max(0, innerHeight - viewport.height - viewport.offsetTop) + 'px' : '';
      if (inset) layer.style.setProperty('--dialog-height', viewport.height + 'px');
      else layer.style.removeProperty('--dialog-height');
      const focused = document.activeElement;
      if (inset && focused && layer.contains(focused) && focused.matches('input,textarea,[contenteditable]')) {
        focused.scrollIntoView({ block: 'nearest', behavior: 'instant' });
      }
    };
    sync();
    viewport.addEventListener('resize', sync);
    viewport.addEventListener('scroll', sync);
    return () => {
      viewport.removeEventListener('resize', sync);
      viewport.removeEventListener('scroll', sync);
    };
  }, [enabled]);
  return ref;
}

export function ModalLayer({ children }: React.PropsWithChildren) {
  const ref = useKeyboardLayer();
  return <div ref={ref} className="modal-layer">{children}</div>;
}

/* 所有模态弹窗统一走 `.modal-layer`（fixed inset-0, z-index 200, pointer-events:none）：
   1. 遮罩 fixed inset-0 与面板 z-10 同处一层，面板永远盖在遮罩之上（不再同 z-index 比 DOM 顺序）；
   2. 后打开的弹窗整层 DOM 在后，嵌套弹窗（如设置弹窗 → 头像选择）的新遮罩能正确压暗前一层弹窗；
   3. 面板自身不再 position:fixed + translate(-50%,-50%) 居中，而是由父级 flex 居中——
      动画里的 translate（移动端上滑）不会覆盖居中位移，杜绝“先偏到右下角再瞬移回中间”的错位；
   4. 面板不透明（bg-card）且不做整卡透明度渐隐，打开过程中不会出现半透明透底、只剩白描边的中间帧；
   5. 不要给面板加 1px 描边（白底上的 border 就显示为白色描边），靠遮罩对比与圆角区分边界。 */
export const DialogContent = React.forwardRef<
  React.ElementRef<typeof DialogPrimitive.Content>,
  React.ComponentPropsWithoutRef<typeof DialogPrimitive.Content>
>(({ className, children, ...props }, ref) => (
  <DialogPrimitive.Portal>
    <ModalLayer>
      <DialogPrimitive.Overlay className="overlay-anim pointer-events-auto fixed inset-0 bg-black/40" />
      <div className="absolute inset-0 flex items-center justify-center p-4 max-md:items-end max-md:p-0">
        <DialogPrimitive.Content
          ref={ref}
          className={cn(
            'dialog-anim relative z-10 pointer-events-auto grid max-h-[88dvh] w-full max-w-md gap-4 overflow-y-auto rounded-lg bg-card p-5 text-card-foreground shadow-pop-lg outline-none',
            'max-md:max-h-[85dvh] max-md:max-w-none max-md:rounded-b-none max-md:rounded-t-2xl max-md:pb-[max(1.25rem,env(safe-area-inset-bottom))]',
            className,
          )}
          {...props}
        >
          {children}
          <DialogPrimitive.Close className="absolute right-3.5 top-3.5 rounded-md p-1 text-muted-foreground hover:bg-muted hover:text-foreground">
            <X className="size-4" />
            <span className="sr-only">关闭</span>
          </DialogPrimitive.Close>
        </DialogPrimitive.Content>
      </div>
    </ModalLayer>
  </DialogPrimitive.Portal>
));
DialogContent.displayName = 'DialogContent';

export const DialogHeader = ({ className, ...props }: React.HTMLAttributes<HTMLDivElement>) => (
  <div className={cn('flex flex-col gap-1 pr-6', className)} {...props} />
);

export const DialogTitle = React.forwardRef<
  React.ElementRef<typeof DialogPrimitive.Title>,
  React.ComponentPropsWithoutRef<typeof DialogPrimitive.Title>
>(({ className, ...props }, ref) => (
  <DialogPrimitive.Title ref={ref} className={cn('text-base font-semibold', className)} {...props} />
));
DialogTitle.displayName = 'DialogTitle';

export const DialogDescription = React.forwardRef<
  React.ElementRef<typeof DialogPrimitive.Description>,
  React.ComponentPropsWithoutRef<typeof DialogPrimitive.Description>
>(({ className, ...props }, ref) => (
  <DialogPrimitive.Description ref={ref} className={cn('text-xs leading-relaxed text-muted-foreground', className)} {...props} />
));
DialogDescription.displayName = 'DialogDescription';