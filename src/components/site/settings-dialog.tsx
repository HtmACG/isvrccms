'use client';
import * as React from 'react';
import { useAuth } from '@/components/auth-provider';
import { PanelPending, useDeferredPanel } from './deferred-panel';

const loadSettings = () => import('./settings-panel').then(m => m.SettingsDialog);

/* 个人设置全局弹窗：PC 任意页面可由头像栏唤起；整页形态仅手机模式保留 */
const SettingsDialogCtx = React.createContext<{ open: boolean; openSettings: (menu?: string) => void; closeSettings: () => void }>({ open: false, openSettings: () => undefined, closeSettings: () => undefined });
export const useSettingsDialog = () => React.useContext(SettingsDialogCtx);

export function SettingsDialogProvider({ children }: { children: React.ReactNode }) {
  const [open, setOpen] = React.useState(false);
  const [initialMenu, setInitialMenu] = React.useState('profile');
  const { user } = useAuth();
  const { panel: SettingsDialog, failed } = useDeferredPanel(open, loadSettings);
  const value = React.useMemo(() => ({
    open,
    openSettings: (menu = 'profile') => { setInitialMenu(menu); setOpen(true); },
    closeSettings: () => setOpen(false),
  }), [open]);
  return (
    <SettingsDialogCtx.Provider value={value}>
      {children}
      {SettingsDialog ? (
        <SettingsDialog key={user?.id} open={open} initialMenu={initialMenu} close={value.closeSettings} />
      ) : open && <PanelPending failed={failed} close={value.closeSettings} />}
    </SettingsDialogCtx.Provider>
  );
}
