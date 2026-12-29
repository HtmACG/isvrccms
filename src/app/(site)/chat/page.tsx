import { Suspense } from 'react';
import { ChatCenter } from '@/components/site/chat/center';

/**
 * 消息/私信页（旧版 public-rebuild/frontend/src/views/forum/chat/index.vue 迁移）。
 * 薄路由壳：全部结构/样式/交互在 components/site/chat/* 内，与旧版同构。
 */
export default function ChatPage() {
  return (
    <Suspense fallback={null}>
      <ChatCenter />
    </Suspense>
  );
}