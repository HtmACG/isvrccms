'use client';
import type { ComponentProps } from 'react';
import { PanelPending, useDeferredPanel } from './deferred-panel';

const loadAvatar = () => import('./avatar-picker-dialog').then(m => m.AvatarPickerDialog);
const loadDrive = () => import('./cloud-drive-picker').then(m => m.CloudDrivePicker);

export function AvatarPickerDialog(props: ComponentProps<Awaited<ReturnType<typeof loadAvatar>>>) {
  const { panel: Picker, failed } = useDeferredPanel(props.open, loadAvatar);
  if (Picker) return <Picker {...props} />;
  return props.open ? <PanelPending failed={failed} close={() => props.onOpenChange(false)} /> : null;
}

export function CloudDrivePicker(props: ComponentProps<Awaited<ReturnType<typeof loadDrive>>>) {
  const { panel: Picker, failed } = useDeferredPanel(props.open, loadDrive);
  if (Picker) return <Picker {...props} />;
  return props.open ? <PanelPending failed={failed} close={props.onClose} /> : null;
}
