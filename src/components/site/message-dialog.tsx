'use client';
/**
 * 消息对话框 —— 一切消息就地显示，严禁新开页面：
 * 头部面板/个人主页等入口点击会话或通知时，在本对话框内嵌 ChatCenter（embedded），
 * 会话线程、通知列表与登录详情全部在对话框内完成；Esc / 遮罩点击关闭。
 * 视觉沿用迁移页 chat.css（.chat-dialog-host 覆写外框尺寸），与前台令牌一致。
 */
import * as React from 'react';
import * as DialogPrimitive from '@radix-ui/react-dialog';
import { ModalLayer } from '@/components/ui/dialog';
import { PanelPending, useDeferredPanel } from './deferred-panel';

const loadChat = () => import('./chat/center').then(m => m.ChatCenter);

export type MessageDialogTarget = {
  convId?: number;
  userId?: number;
  tab?: 'chat' | 'notice';
  cat?: string;
};

const Ctx = React.createContext<{ open: (t: MessageDialogTarget) => void }>({ open: () => {} });
export const useMessageDialog = () => React.useContext(Ctx);

export function MessageDialogProvider({ children }: { children: React.ReactNode }) {
  const [target, setTarget] = React.useState<MessageDialogTarget | null>(null);
  const [maximized, setMaximized] = React.useState(false);
  React.useEffect(() => { setMaximized(false); }, [target]);
  const open = React.useCallback((t: MessageDialogTarget) => setTarget(t), []);
  const value = React.useMemo(() => ({ open }), [open]);
  const { panel: ChatCenter, failed } = useDeferredPanel(!!target, loadChat);
  return (
    <Ctx.Provider value={value}>
      {children}
      {target && !ChatCenter && <PanelPending failed={failed} close={() => setTarget(null)} />}
      <DialogPrimitive.Root open={!!target && !!ChatCenter} onOpenChange={(v) => { if (!v) setTarget(null); }}>
        <DialogPrimitive.Portal>
          <ModalLayer>
            <DialogPrimitive.Overlay className="overlay-anim pointer-events-auto absolute inset-0 bg-black/40" />
            <div className="absolute inset-0 flex items-center justify-center p-4 max-md:items-end max-md:p-0">
              <DialogPrimitive.Content
                aria-label="消息"
                className={`${maximized ? 'is-maximized ' : ''}dialog-anim chat-dialog-host pointer-events-auto relative z-10 h-[min(640px,86dvh)] w-full min-w-0 max-w-[960px] overflow-hidden rounded-lg bg-card shadow-pop-lg outline-none max-md:h-[92dvh] max-md:max-h-none max-md:max-w-none max-md:rounded-b-none max-md:rounded-t-xl max-md:pb-[env(safe-area-inset-bottom)]`}
              >
                <DialogPrimitive.Title className="sr-only">消息</DialogPrimitive.Title>
                <React.Suspense fallback={null}>
                  {target && ChatCenter ? (
                    <ChatCenter
                      embedded
                      initialConvId={target.convId || 0}
                      initialUserId={target.userId || 0}
                      initialTab={target.tab}
                      initialCat={target.cat}
                      onMaximizedChange={setMaximized}
                    />
                  ) : null}
                </React.Suspense>
              </DialogPrimitive.Content>
            </div>
          </ModalLayer>
        </DialogPrimitive.Portal>
      </DialogPrimitive.Root>
    </Ctx.Provider>
  );
}