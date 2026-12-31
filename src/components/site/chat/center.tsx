'use client';
/**
 * 消息/私信页迁移编排层 —— 旧版 views/forum/chat/index.vue 的 script 逻辑移植：
 * 会话加载/默认选中、通知分组加载与未读角标、左滑与菜单动作、引用/复制/撤回/删除、
 * 图片/语音上传发送、路由 ?conv/?user/?tab/?cat 同步、手机端单栏切换。
 * 外观与 DOM 结构以旧版为准（chat.css 为旧 scoped 样式转译）。
 */
import { useKeyboardLayer } from '@/components/ui/dialog';
import { apiFetch, post, del } from '@/lib/client';
import * as React from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { updateNoticeCache, useMessageUnread } from '@/components/use-message-unread';
import { useQueryClient } from '@tanstack/react-query';
import { ArrowLeft, Maximize2, MessageCircle, Minimize2, MoreHorizontal, Wifi, WifiOff } from 'lucide-react';
import { toast } from 'sonner';
import { useAuth } from '@/components/auth-provider';
import { useLoginDialog } from '@/components/site/login-dialog';
import { UserAvatar } from '@/components/user-avatar';
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from '@/components/ui/dropdown';
import { ReportDialog } from '@/components/content-detail';
import { NOTICE_GROUPS, loginPayload } from '@/components/site/notice-groups';
import { useConversations, useChatHistory } from './use-chat-feed';
import { useIsMobile } from '@/lib/viewport';
import { ChatSidebar } from './sidebar';
import { ChatThread } from './thread';
import { ChatComposer, type ComposerHandle } from './composer';
import { ChatNoticeView, ChatLoginDetail, noticeTargetOf } from './notice';
import { useChatConfirm } from './confirm';
import {
  getConvId, isOnline, mutedMap, peerAvatar, peerId, peerName, pinnedMap,
  type Conv, type Msg, type Notice,
} from './shared';
import './chat.css';

const groupOfKey = (key: string) => NOTICE_GROUPS.find((g) => g.key === key) || NOTICE_GROUPS[0];

async function uploadMedia(fd: FormData): Promise<{ url: string }> {
  fd.set('scope','chat');
  const res = await apiFetch('/api/upload', { method: 'POST', credentials: 'include', body: fd });
  const payload = await res.json().catch(() => null);
  if (!res.ok) throw new Error(payload?.message || `上传失败（${res.status}）`);
  return payload.data;
}
const audioExt = (type: string) =>
  type.includes('webm') ? 'webm' : type.includes('ogg') ? 'ogg' : type.includes('mp4') ? 'm4a' : type.includes('mpeg') ? 'mp3' : type.includes('wav') ? 'wav' : 'webm';

export function ChatCenter({ embedded = false, initialConvId = 0, initialUserId = 0, initialTab, initialCat, onMaximizedChange }: {
  /** 对话框内嵌模式：不读写 URL、通知点击不新开页面（消息一律就地显示） */
  embedded?: boolean;
  initialConvId?: number;
  initialUserId?: number;
  initialTab?: 'chat' | 'notice';
  initialCat?: string;
  /** PC 模式最大化状态变化（内嵌对话框用于同步外框尺寸） */
  onMaximizedChange?: (maximized: boolean) => void;
} = {}) {
  const { user, loading: authLoading } = useAuth();
  const { openLogin } = useLoginDialog();
  const router = useRouter();
  const searchParams = useSearchParams();
  const isMobile = useIsMobile();
  const pageRef = useKeyboardLayer(!embedded);
  const confirm = useChatConfirm();
  const composerRef = React.useRef<ComposerHandle | null>(null);
  const qc = useQueryClient();
  const [tab, setTab] = React.useState<'chat' | 'notice'>(initialTab ?? 'chat');
  const [noticeCat, setNoticeCat] = React.useState(initialCat ?? 'all');
  const [keyword, setKeyword] = React.useState('');
  const [sortBy, setSortBy] = React.useState<'time' | 'name'>('time');
  const [selected, setSelected] = React.useState(0);
  const [dismissed, setDismissed] = React.useState<number[]>([]);
  const [drafts, setDrafts] = React.useState<Record<number, string>>({});
  const sending = React.useRef(new Set<number>());
  const [pending, setPending] = React.useState<number[]>([]);
  const { summary } = useMessageUnread();
  const unreadByCat = summary?.byCategory || {};
  const [markingAll, setMarkingAll] = React.useState(false);
  const reading = React.useRef(new Set<number>());
  const [quoteDraft, setQuoteDraft] = React.useState<Msg | null>(null);
  const [uploading, setUploading] = React.useState(false);
  const [mobileShowChat, setMobileShowChat] = React.useState(embedded && initialTab === 'notice');
  const [maximized, setMaximized] = React.useState(false);
  const onMaxRef = React.useRef(onMaximizedChange);
  onMaxRef.current = onMaximizedChange;
  const toggleMaximize = React.useCallback(() => {
    setMaximized((v) => {
      const next = !v;
      onMaxRef.current?.(next);
      return next;
    });
  }, []);
  React.useEffect(() => {
    if (!isMobile) return;
    setMaximized((v) => {
      if (!v) return v;
      onMaxRef.current?.(false);
      return false;
    });
  }, [isMobile]);
  React.useEffect(() => () => { onMaxRef.current?.(false); }, []);
  const [loginDetail, setLoginDetail] = React.useState<Notice | null>(null);
  const [, setFlagsVer] = React.useState(0);
  const [report, setReport] = React.useState<{ id: number; name: string } | null>(null);
  const handledConv = React.useRef('');
  const handledTab = React.useRef('');

  const meId = Number(user?.id || 0);

  // 需登录页面：未登录直接唤起登录弹窗（与 /mine、/settings、/content 同口径），页内不再放登录按钮
  const askedLogin = React.useRef(false);
  React.useEffect(() => {
    if (embedded || authLoading) return;
    if (user) { askedLogin.current = false; return; }
    if (askedLogin.current) return;
    askedLogin.current = true;
    openLogin(`${window.location.pathname}${window.location.search}`);
  }, [authLoading, embedded, openLogin, user]);
  const isMuted = (c: Conv) => mutedMap().has(getConvId(c));
  const isPinned = (c: Conv) => pinnedMap().has(getConvId(c));
  const bumpFlags = () => setFlagsVer((v) => v + 1);

  const { list, reload: loadConvs } = useConversations(meId, tab === 'chat');
  const convs = (list.data ?? []).filter(c => !dismissed.includes(Number(c.id)) || c.last_message);
  const currentConv = convs.find(c => Number(c.id) === selected) ?? null;
  const visible = tab === 'chat' && (!isMobile || mobileShowChat);
  const history = useChatHistory(meId, currentConv, visible, list.dataUpdatedAt);
  const { messages, change: setMessages } = history;

  const selectConv = React.useCallback((c: Conv) => {
    setSelected(Number(c.id));
    setTab('chat');
    setMobileShowChat(true);
    setQuoteDraft(null);
  }, []);

  React.useEffect(() => {
    setSelected(0);
    setDismissed([]);
    setDrafts({});
    sending.current.clear();
    setPending([]);
    setLoginDetail(null);
    setQuoteDraft(null);
    handledConv.current = '';
  }, [meId]);

  // 路由 ?tab/?cat 同步（查询串指纹守卫，避免对象身份变化拽回 tab）；内嵌对话框模式不读 URL
  React.useEffect(() => {
    if (embedded) return;
    const t = searchParams.get('tab');
    const cat = searchParams.get('cat');
    const key = `${t}|${cat}`;
    if (key === handledTab.current) return;
    handledTab.current = key;
    if (t === 'notice' || t === 'notification') {
      setTab('notice');
      setLoginDetail(null);
      // 移动端深链直达通知视图（旧版 selectNoticeCat 同口径：置单栏会话侧）
      setMobileShowChat(true);
      const k = cat && NOTICE_GROUPS.some((g) => g.key === cat) ? cat : 'all';
      setNoticeCat(k);
    }
  }, [searchParams, embedded]);
  // 深链与内嵌入口共用选择逻辑。后台更新会话列表时不重复打开已退出的聊天。
  const convParam = embedded ? initialConvId : Number(searchParams.get('conv'));
  const userParam = embedded ? initialUserId : Number(searchParams.get('user'));
  React.useEffect(() => {
    if (!meId || !list.data || tab !== 'chat') return;
    const key = meId + ':' + convParam + ':' + userParam;
    if (handledConv.current === key) return;
    handledConv.current = key;
    if (userParam && !convParam) {
      void post<{id:number}>('/chat/conversations', { userId: userParam }).then(async created => {
        await qc.invalidateQueries({ queryKey: ['chat','conversations',meId] });
        if (handledConv.current === key) selectConv({ id: created.id });
      }).catch(e => toast.error(e.message || '创建会话失败'));
      return;
    }
    const target = list.data.find(c => Number(c.id) === convParam);
    if (target) selectConv(target);
    else if (!isMobile && !selected && list.data.length) selectConv(list.data[0]);
  }, [meId, list.data, tab, convParam, userParam, qc, selectConv, selected, isMobile]);

  const sendText = async (text: string) => {
    if (!currentConv || sending.current.has(selected)) return;
    sending.current.add(selected);
    setPending(ids => [...ids, selected]);
    try {
      const msg = await post<Msg>('/chat/messages', {
        conversationId: selected, content: text.trim(), msgType: 'text', quoteId: quoteDraft?.id,
      });
      history.append(msg);
      setQuoteDraft(q => q === quoteDraft ? null : q);
      setDrafts(all => all[selected] === text ? { ...all, [selected]: '' } : all);
      void loadConvs();
    } catch (e: any) { toast.error('发送失败：' + (e?.message || '未知错误')); }
    finally {
      sending.current.delete(selected);
      setPending(ids => ids.filter(id => id !== selected));
    }
  };
  const sendImages = async (files: File[]) => {
    if (!currentConv) return;
    setUploading(true);
    try {
      for (const file of files) {
        const fd = new FormData();
        fd.append('file', file);
        const up = await uploadMedia(fd);
        const msg = await post<any>('/chat/messages', {
          conversationId: Number(getConvId(currentConv)), msgType: 'image', mediaUrl: up.url, content: '',
        });
        history.append(msg);
      }
      void loadConvs();
    } catch (e: any) { toast.error('图片发送失败：' + (e?.message || '未知错误')); }
    finally { setUploading(false); }
  };
  const sendVoice = async (blob: Blob, duration: number) => {
    if (!currentConv) return;
    const fd = new FormData();
    fd.append('file', new File([blob], `voice-${Date.now()}.${audioExt(blob.type)}`, { type: blob.type || 'audio/webm' }));
    fd.append('duration', String(duration));
    const up = await uploadMedia(fd);
    const msg = await post<any>('/chat/messages', {
      conversationId: Number(getConvId(currentConv)), msgType: 'voice', mediaUrl: up.url, duration, content: '',
    });
    history.append(msg);
    setQuoteDraft(q => q === quoteDraft ? null : q);
    void loadConvs();
    toast.success('语音已发送');
  };
  const toggleMute = (c: Conv) => {
    const on = mutedMap().toggle(getConvId(c));
    bumpFlags();
    toast.success(on ? '已开启消息免打扰' : '已关闭免打扰');
  };
  const togglePin = (c: Conv) => {
    const on = pinnedMap().toggle(getConvId(c));
    bumpFlags();
    toast.success(on ? '已置顶' : '已取消置顶');
  };
  const deleteConversation = async (c: Conv) => {
    const ok = await confirm.ask({ title: '删除会话', message: '删除后将清空该会话的聊天记录，确定删除吗？', okText: '删除', danger: true });
    if (!ok) return;
    try {
      await post(`/chat/conversations/${getConvId(c)}/clear`);
      const id = Number(c.id);
      setDismissed(ids => [...ids, id]);
      setDrafts(all => ({ ...all, [id]: '' }));
      if (id === selected) { setSelected(0); setMobileShowChat(false); }
      void loadConvs();
      toast.success('会话已删除');
    } catch (e: any) { toast.error(e?.message || '删除失败'); }
  };
  const handleConvMenu = async (cmd: string) => {
    const c = currentConv;
    if (!c) return;
    const id = getConvId(c);
    if (cmd === 'clear') {
      const ok = await confirm.ask({ title: '清空聊天记录', message: '确定要清空与该会话的所有聊天记录吗？', okText: '清空', danger: true });
      if (!ok) return;
      try { await post(`/chat/conversations/${id}/clear`); setMessages(() => []); void loadConvs(); toast.success('聊天记录已清空'); }
      catch (e: any) { toast.error(e?.message || '清空失败'); }
    } else if (cmd === 'pin') togglePin(c);
    else if (cmd === 'mute') toggleMute(c);
    else if (cmd === 'block') {
      const ok = await confirm.ask({ title: '拉黑此人', message: '确定要拉黑此人吗？拉黑后双方将无法互发私信。', okText: '拉黑', danger: true });
      if (!ok) return;
      try { await post('/chat/block', { userId: peerId(c) }); toast.success('已拉黑'); void loadConvs(); }
      catch (e: any) { toast.error(e?.message || '拉黑失败'); }
    } else if (cmd === 'report') {
      setReport({ id: peerId(c), name: peerName(c) });
    } else if (cmd === 'delete') void deleteConversation(c);
  };

  // ===== 消息动作 =====
  const copyMsg = async (m: Msg) => {
    try { await navigator.clipboard.writeText(String(m.content || '')); toast.success('已复制'); }
    catch { toast.error('复制失败，请手动选择文本'); }
  };
  const recallMsg = async (m: Msg) => {
    try {
      await post(`/chat/messages/${m.id}/recall`);
      setMessages((list) => list.map((x) => (x.id === m.id ? { ...x, recalled: 1 } : x)));
      toast.success('消息已撤回');
      void loadConvs();
    } catch (e: any) { toast.error(e?.message || '撤回失败'); }
  };
  const deleteMsg = async (m: Msg) => {
    const mine = Number(m.sender_id) === meId;
    const ok = await confirm.ask({
      title: '删除消息',
      message: mine ? '删除后该消息将对双方不可见且无法恢复，确定删除吗？' : '删除后仅自己不可见（对方仍可看到该消息），确定删除吗？',
      okText: '删除', danger: true,
    });
    if (!ok) return;
    try {
      await del(`/chat/messages/${m.id}`);
      setMessages((list) => list.filter((x) => x.id !== m.id));
      toast.success('消息已删除');
      void loadConvs();
    } catch (e: any) { toast.error(e?.message || '删除失败'); }
  };

  // ===== 通知动作 =====
  const openNotice = (n: Notice) => {
    if (!n.is_read && !reading.current.has(n.id)) {
      reading.current.add(n.id);
      void post('/notifications/read', { id: n.id })
        .then(() => updateNoticeCache(qc, meId, { id: n.id }))
        .catch(() => toast.error('标记已读失败'))
        .finally(() => reading.current.delete(n.id));
    }
    // 登录提醒：就地展开详情（严禁新开页面）；其余通知内嵌模式就地显示，页面模式沿用旧版跳转原文
    if (loginPayload(n)) { setLoginDetail(n); setMobileShowChat(true); return; }
    const target = noticeTargetOf(n);
    const chat = n.category === 'message' && target?.match(/^\/chat\?conv=(\d+)$/);
    if (chat) {
      setKeyword('');
      selectConv({id:Number(chat[1])});
      void loadConvs();
      return;
    }
    if (target && !embedded) router.push(target);
  };
  const deleteNotice = async (n: Notice) => {
    try {
      await del(`/notifications/${n.id}`);
      updateNoticeCache(qc, meId, { remove: n.id });
      toast.success('已删除');
    } catch (e: any) { toast.error(e?.message || '删除失败'); }
  };
  const readAll = async () => {
    if (markingAll) return;
    setMarkingAll(true);
    try {
      const cats = groupOfKey(noticeCat).cats;
      await post('/notifications/read', cats.length ? { categories: cats } : {});
      updateNoticeCache(qc, meId, { cats });
    } catch (e: any) { toast.error(e?.message || '操作失败'); }
    finally { setMarkingAll(false); }
  };

  // ===== 视图切换 =====
  const switchTab = (t: 'chat' | 'notice') => {
    setTab(t);
    setLoginDetail(null);
    setMobileShowChat(false);
  };
  const selectNoticeCat = (key: string) => {
    setNoticeCat(key);
    setTab('notice');
    setLoginDetail(null);
    setMobileShowChat(true);
  };
  const mobileBack = () => {
    if (loginDetail) { setLoginDetail(null); return; }
    setMobileShowChat(false);
    if (isMobile && tab === 'notice') setTab('chat');
  };

  // ===== 派生列表 =====
  const filtered = convs.filter((c) => {
    const k = keyword.trim().toLowerCase();
    if (!k) return true;
    return peerName(c).toLowerCase().includes(k) || String(c.last_preview || c.last_content || '').toLowerCase().includes(k);
  });
  const sortedConvs = [...filtered].sort((a, b) => {
    const pin = Number(isPinned(b)) - Number(isPinned(a));
    if (pin) return pin;
    if (sortBy === 'name') return peerName(a).localeCompare(peerName(b));
    return new Date(b.updated_at || b.last_time || 0).getTime() - new Date(a.updated_at || a.last_time || 0).getTime();
  });
  const catUnread = (key: string) => {
    const g = groupOfKey(key);
    const cats = g.cats.length ? g.cats : Object.keys(unreadByCat);
    return cats.reduce((s, c) => s + (unreadByCat[c] || 0), 0);
  };
  const isTempConv = Number(currentConv?.temp) === 1;

  return (
    <div ref={pageRef} className={`chat-page${maximized && !isMobile ? ' is-maximized' : ''}`}>
      <div className={`chat-layout${mobileShowChat ? ' mobile-show-chat' : ''}`}>
        <ChatSidebar
          user={user}
          tab={tab}
          onSwitchTab={switchTab}
          keyword={keyword}
          onKeyword={setKeyword}
          sortBy={sortBy}
          onSort={setSortBy}
          convs={sortedConvs}
          loading={!!meId && list.isPending}
          retry={list.isError && !list.data ? () => void list.refetch() : undefined}
          currentId={currentConv ? getConvId(currentConv) : null}
          onSelect={(c) => void selectConv(c)}
          isMuted={isMuted}
          isPinned={isPinned}
          onToggleMute={toggleMute}
          onTogglePin={togglePin}
          onDeleteConv={(c) => void deleteConversation(c)}
          noticeCat={noticeCat}
          onSelectCat={selectNoticeCat}
          catUnread={catUnread}
        />
        <main className="chat-main">
          {tab === 'chat' && currentConv ? (
            <>
              <header className="chat-header">
                <div className="header-left">
                  <button type="button" className="action-btn mobile-back" title="返回" onClick={mobileBack}>
                    <ArrowLeft />
                  </button>
                  <UserAvatar user={{ avatar: peerAvatar(currentConv), nickname: peerName(currentConv) }} size={36} />
                  <div className="header-info">
                    <span className="chat-name">
                      {peerName(currentConv)}
                      {isTempConv ? <span className="chat-temp-tag">临时对话</span> : null}
                    </span>
                    {isTempConv ? (
                      <span className="chat-status temp">未互相关注，仅支持文字消息</span>
                    ) : (
                      <span className="chat-status">
                        <span className={`status-dot${isOnline(currentConv) ? ' online' : ''}`}>{isOnline(currentConv) ? <Wifi /> : <WifiOff />}</span>
                        {isOnline(currentConv) ? '在线' : '离线'}
                      </span>
                    )}
                  </div>
                </div>
                <div className="header-actions">
                  {!isMobile && tab === 'chat' && currentConv ? (
                    <button
                      type="button"
                      className="action-btn"
                      title={maximized ? '还原窗口' : '最大化窗口'}
                      aria-label={maximized ? '还原窗口' : '最大化窗口'}
                      aria-pressed={maximized}
                      onClick={toggleMaximize}
                    >
                      {maximized ? <Minimize2 /> : <Maximize2 />}
                    </button>
                  ) : null}
                  <DropdownMenu>
                    <DropdownMenuTrigger asChild>
                      <button type="button" className="action-btn" title="更多操作" aria-label="更多操作">
                        <MoreHorizontal />
                      </button>
                    </DropdownMenuTrigger>
                    <DropdownMenuContent className="conv-menu-popper" align="end" onClick={(e) => e.stopPropagation()}>
                      <DropdownMenuItem disabled={!messages.length} onSelect={() => void handleConvMenu('clear')}>清空聊天记录</DropdownMenuItem>
                      <DropdownMenuItem onSelect={() => void handleConvMenu('pin')}>置顶会话</DropdownMenuItem>
                      <DropdownMenuItem onSelect={() => void handleConvMenu('mute')}>消息免打扰</DropdownMenuItem>
                      <DropdownMenuItem onSelect={() => void handleConvMenu('block')}>拉黑此人</DropdownMenuItem>
                      <DropdownMenuItem onSelect={() => void handleConvMenu('report')}>举报此人</DropdownMenuItem>
                      <DropdownMenuItem data-danger className="is-divided" onSelect={() => void handleConvMenu('delete')}>删除会话</DropdownMenuItem>
                    </DropdownMenuContent>
                  </DropdownMenu>
                </div>
              </header>
              <ChatThread
                key={currentConv.id}
                earlier={history.earlier}
                paging={history.paging}
                onEndChange={history.setAtEnd}
                loading={history.loading}
                retry={history.failed ? () => void history.retry() : undefined}
                messages={messages}
                meId={meId}
                peerLabel={peerName(currentConv)}
                onAreaClick={() => composerRef.current?.areaClick()}
                onQuote={(m) => setQuoteDraft(m)}
                onCopy={(m) => void copyMsg(m)}
                onRecall={(m) => void recallMsg(m)}
                onDelete={(m) => void deleteMsg(m)}
              />
              <ChatComposer
                key={'composer-' + selected}
                ref={composerRef}
                text={drafts[selected] ?? ''}
                onText={text => setDrafts(all => ({ ...all, [selected]: text }))}
                pending={pending.includes(selected)}
                temp={isTempConv}
                hasConv={!history.loading && !history.failed}
                quoteDraft={quoteDraft}
                onClearQuote={() => setQuoteDraft(null)}
                onSendText={sendText}
                onSendImages={(f) => void sendImages(f)}
                onSendVoice={sendVoice}
                uploading={uploading}
              />
            </>
          ) : tab === 'chat' ? (
            <div className="chat-empty">
              {(meId && list.isPending) || list.isError ? null : (
              <div className="empty-state">
                <MessageCircle />
                <h3>{user ? '开始聊天' : '登录后查看消息'}</h3>
                <p>{user ? '从左侧选择一个联系人开始对话' : '登录后即可收发私信、查看通知'}</p>
              </div>)}
            </div>
          ) : user ? (
            <>
              {loginDetail && <ChatLoginDetail n={loginDetail} onBack={mobileBack} />}
              <ChatNoticeView
                key={meId + ':' + noticeCat}
                userId={meId}
                group={groupOfKey(noticeCat)}
                hidden={!!loginDetail}
                readDisabled={markingAll || (!!summary && !catUnread(noticeCat))}
                onBack={mobileBack}
                onReadAll={readAll}
                onOpen={openNotice}
                onDelete={deleteNotice}
              />
            </>
          ) : null}
        </main>
      </div>
      {report ? (
        <ReportDialog
          open={!!report}
          onOpenChange={(v) => { if (!v) setReport(null); }}
          targetId={report.id}
          targetType="user"
          title={`举报 ${report.name}`}
        />
      ) : null}
      {confirm.node}
    </div>
  );
}