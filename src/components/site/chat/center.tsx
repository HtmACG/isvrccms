'use client';
/**
 * 消息/私信页迁移编排层 —— 旧版 views/forum/chat/index.vue 的 script 逻辑移植：
 * 会话加载/默认选中、通知分组加载与未读角标、左滑与菜单动作、引用/复制/撤回/删除、
 * 图片/语音上传发送、路由 ?conv/?user/?tab/?cat 同步、手机端单栏切换。
 * 外观与 DOM 结构以旧版为准（chat.css 为旧 scoped 样式转译）。
 */
import { apiFetch } from '@/lib/client';
import * as React from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { useQueryClient } from '@tanstack/react-query';
import { ArrowLeft, MessageCircle, MoreHorizontal, Wifi, WifiOff } from 'lucide-react';
import { toast } from 'sonner';
import { useAuth } from '@/components/auth-provider';
import { useLoginDialog } from '@/components/site/login-dialog';
import { UserAvatar } from '@/components/user-avatar';
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from '@/components/ui/dropdown';
import { ReportDialog } from '@/components/content-detail';
import { NOTICE_GROUPS, loginPayload } from '@/components/site/notice-groups';
import { api, patch, post, del } from '@/lib/client';
import { ChatSidebar } from './sidebar';
import { ChatThread } from './thread';
import { ChatComposer, type ComposerHandle } from './composer';
import { ChatNoticeView, ChatLoginDetail, noticeTargetOf } from './notice';
import { useChatConfirm } from './confirm';
import {
  getConvId, groupUnread, isOnline, mutedMap, normalizeMsg, peerAvatar, peerId, peerName, pinnedMap,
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

function useIsMobile() {
  const [mobile, setMobile] = React.useState(false);
  React.useEffect(() => {
    const mq = window.matchMedia('(max-width: 768px)');
    const on = () => setMobile(mq.matches);
    on();
    mq.addEventListener('change', on);
    return () => mq.removeEventListener('change', on);
  }, []);
  return mobile;
}

export function ChatCenter({ embedded = false, initialConvId = 0, initialUserId = 0, initialTab, initialCat }: {
  /** 对话框内嵌模式：不读写 URL、通知点击不新开页面（消息一律就地显示） */
  embedded?: boolean;
  initialConvId?: number;
  initialUserId?: number;
  initialTab?: 'chat' | 'notice';
  initialCat?: string;
} = {}) {
  const { user, loading: authLoading } = useAuth();
  const { openLogin } = useLoginDialog();
  const router = useRouter();
  const searchParams = useSearchParams();
  const isMobile = useIsMobile();
  const confirm = useChatConfirm();
  const composerRef = React.useRef<ComposerHandle | null>(null);
  const qc = useQueryClient();
  const refreshBadges = () => {
    void qc.invalidateQueries({ queryKey: ['chat', 'unread'] });
    void qc.invalidateQueries({ queryKey: ['notifications'] });
  };

  const [tab, setTab] = React.useState<'chat' | 'notice'>(initialTab ?? 'chat');
  const [noticeCat, setNoticeCat] = React.useState(initialCat ?? 'all');
  const [keyword, setKeyword] = React.useState('');
  const [sortBy, setSortBy] = React.useState<'time' | 'name'>('time');
  const [convs, setConvs] = React.useState<Conv[]>([]);
  const [loading, setLoading] = React.useState(false);
  const [currentConv, setCurrentConv] = React.useState<Conv | null>(null);
  const [messages, setMessages] = React.useState<Msg[]>([]);
  const [notices, setNotices] = React.useState<Notice[]>([]);
  const [unreadByCat, setUnreadByCat] = React.useState<Record<string, number>>({});
  const [quoteDraft, setQuoteDraft] = React.useState<Msg | null>(null);
  const [uploading, setUploading] = React.useState(false);
  const [mobileShowChat, setMobileShowChat] = React.useState(embedded && initialTab === 'notice');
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

  // ===== 加载 =====
  const mapNotice = (row: any): Notice => ({
    ...row,
    actor_name: row.actor?.nickname || row.actor?.username || row.actor_name || '系统',
    actor_avatar: row.actor?.avatar || row.actor_avatar || null,
  });
  const loadUnreadBadges = React.useCallback(async () => {
    if (!user) return;
    try {
      const res = await api<{ items: any[] }>('/notifications?limit=100');
      setUnreadByCat(groupUnread((res.items || []).map(mapNotice)));
    } catch { /* 角标失败不打断主流程 */ }
  }, [user]);
  const loadNotices = React.useCallback(async (key: string) => {
    if (!user) return;
    try {
      const cats = groupOfKey(key).cats;
      const res = await api<{ items: any[] }>(`/notifications?limit=50${cats.length ? `&categories=${cats.join(',')}` : ''}`);
      setNotices((res.items || []).map(mapNotice));
    } catch (e: any) { toast.error('加载通知失败：' + (e?.message || '未知错误')); }
  }, [user]);
  const selected = React.useRef(0);
  const generation = React.useRef(0);
  const [hasEarlier, setHasEarlier] = React.useState(false);
  const [loadingEarlier,setLoadingEarlier] = React.useState(false);
  const earlier = async () => {
    if (loadingEarlier || !messages.length) return;
    const seq = generation.current;
    setLoadingEarlier(true);
    try {
      const rows = await api<any[]>('/chat/messages?conversationId=' + selected.current + '&before=' + messages[0].id);
      if (seq !== generation.current) return;
      setHasEarlier(rows.length === 50);
      setMessages(prev => [...rows.map(normalizeMsg), ...prev]);
    } catch { toast.error('未能加载历史消息'); }
    finally { setLoadingEarlier(false); }
  };
  const lastVisible = messages.at(-1)?.id;
  React.useEffect(() => {
    if (!lastVisible || tab !== 'chat' || !currentConv || (isMobile && !mobileShowChat)) return;
    const conversationId = Number(getConvId(currentConv));
    const confirmRead = () => {
      if (document.visibilityState !== 'visible' || selected.current !== conversationId) return;
      void patch('/chat/messages',{conversationId,messageId:Number(lastVisible)}).then(() => {
        setConvs(rows => rows.map(c => getConvId(c) === conversationId ? {...c,unread:0} : c));
        refreshBadges();
      }).catch(()=>{});
    };
    const frame = requestAnimationFrame(confirmRead);
    document.addEventListener('visibilitychange',confirmRead);
    return () => { cancelAnimationFrame(frame); document.removeEventListener('visibilitychange',confirmRead); };
  }, [lastVisible, currentConv, tab, isMobile, mobileShowChat]);
  const selectConv = React.useCallback(async (c: Conv) => {
    const id = getConvId(c);
    if (!id) { toast.warning('无效的会话ID'); return; }
    const seq = ++generation.current;
    selected.current = Number(id);
    setMessages([]);
    setHasEarlier(false);
    setCurrentConv({ ...c, id });
    setMobileShowChat(true);
    setQuoteDraft(null);
    composerRef.current?.resetForConvSwitch();
    try {
      const res = await api<any>(`/chat/messages?conversationId=${id}&page=1&pageSize=50`);
      const list: any[] = Array.isArray(res) ? res : res?.list || res?.data || [];
      if (generation.current !== seq) return;
      setHasEarlier(list.length === 50);
      setMessages(list.map(normalizeMsg));
      if (!Array.isArray(res) && res?.temp !== undefined) setCurrentConv((cur) => (cur ? { ...cur, temp: Number(res.temp) ? 1 : 0 } : cur));
      refreshBadges();
    } catch (e: any) {
      if (generation.current !== seq) return;
      setMessages([]);
      toast.error('加载消息失败：' + (e?.message || '未知错误'));
    }
  }, []);
  const loadConvs = React.useCallback(async () => {
    if (!user) return;
    setLoading(true);
    try {
      const res = await api<any>('/chat/conversations');
      const list: any[] = Array.isArray(res) ? res : res?.list || res?.data || [];
      const mapped = list.map((item) => ({ ...item, id: getConvId(item) }));
      setConvs(mapped);
      const convId = embedded ? initialConvId : Number(searchParams.get('conv'));
      if (convId && !currentConv) {
        const c = mapped.find((x) => Number(x.id) === convId);
        if (c) { await selectConv(c); return; }
      }
      // PC 默认打开第一个会话（仅当前未选中时，避免刷新预览把正在聊的会话拽走）
      if (mapped.length && !isMobile && !currentConv) await selectConv(mapped[0]);
      else if (!mapped.length) { setCurrentConv(null); setMessages([]); }
    } catch (e: any) {
      toast.error('加载会话列表失败：' + (e?.message || '未知错误'));
    } finally {
      setLoading(false);
    }
  }, [user, isMobile, searchParams, selectConv, currentConv]);

  React.useEffect(() => {
    if (!user) { setConvs([]); setMessages([]); setCurrentConv(null); return; }
    void loadConvs();
    void loadUnreadBadges();
    if (tab === 'notice') void loadNotices(noticeCat);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user?.id]);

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
      // 移动端深链直达通知视图（旧版 selectNoticeCat 同口径：置单栏会话侧）
      setMobileShowChat(true);
      const k = cat && NOTICE_GROUPS.some((g) => g.key === cat) ? cat : 'all';
      setNoticeCat(k);
      void loadNotices(k);
    }
  }, [searchParams, loadNotices]);
  // 路由 ?conv / ?user：会话列表就绪后定位/创建；内嵌模式改用 initialConvId / initialUserId
  React.useEffect(() => {
    if (embedded || !user || !convs.length) return;
    const convParam = searchParams.get('conv') || '';
    const userParam = searchParams.get('user') || '';
    const key = `${convParam}|${userParam}`;
    if (!key || key === '|' || key === handledConv.current) return;
    if (convParam) {
      const c = convs.find((x) => Number(x.id) === Number(convParam));
      if (c) { handledConv.current = key; void selectConv(c); }
      return;
    }
    if (userParam) {
      handledConv.current = key;
      void (async () => {
        try {
          const created = await post<{ id: number }>('/chat/conversations', { userId: Number(userParam) });
          const res = await api<any>('/chat/conversations');
          const list: any[] = Array.isArray(res) ? res : res?.list || [];
          const mapped = list.map((item) => ({ ...item, id: getConvId(item) }));
          setConvs(mapped);
          const c = mapped.find((x) => Number(x.id) === Number(created?.id));
          if (c) await selectConv(c);
        } catch (e: any) { toast.error(e?.message || '创建会话失败'); }
      })();
    }
  }, [user, convs, searchParams, selectConv]);

  // 内嵌模式：按 initialUserId 就地创建/定位会话（个人主页「私信」按钮入口，不新开页面）
  const handledEmbeddedUser = React.useRef(0);
  React.useEffect(() => {
    if (!embedded || !initialUserId || !user || handledEmbeddedUser.current === initialUserId) return;
    handledEmbeddedUser.current = initialUserId;
    void (async () => {
      try {
        const created = await post<{ id: number }>('/chat/conversations', { userId: initialUserId });
        const res = await api<any>('/chat/conversations');
        const list: any[] = Array.isArray(res) ? res : res?.list || [];
        const mapped = list.map((item) => ({ ...item, id: getConvId(item) }));
        setConvs(mapped);
        const c = mapped.find((x) => Number(x.id) === Number(created?.id));
        if (c) await selectConv(c);
      } catch (e: any) { toast.error(e?.message || '创建会话失败'); }
    })();
  }, [embedded, initialUserId, user, selectConv]);

  // ===== 会话动作 =====
  const sendText = async (text: string) => {
    if (!currentConv) return;
    try {
      const msg = await post<any>('/chat/messages', {
        conversationId: Number(getConvId(currentConv)),
        content: text,
        msgType: 'text',
        quoteId: quoteDraft?.id,
      });
      if (selected.current === Number(getConvId(currentConv))) setMessages((m) => [...m, normalizeMsg(msg)]);
      setQuoteDraft(null);
      void loadConvs();
    } catch (e: any) { toast.error('发送失败：' + (e?.message || '未知错误')); }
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
        if (selected.current === Number(getConvId(currentConv))) setMessages((m) => [...m, normalizeMsg(msg)]);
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
    if (selected.current === Number(getConvId(currentConv))) setMessages((m) => [...m, normalizeMsg(msg)]);
    setQuoteDraft(null);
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
      setConvs((list) => list.filter((x) => String(getConvId(x)) !== String(getConvId(c))));
      if (String(getConvId(currentConv)) === String(getConvId(c))) { setCurrentConv(null); setMessages([]); setMobileShowChat(false); }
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
      try { await post(`/chat/conversations/${id}/clear`); setMessages([]); void loadConvs(); toast.success('聊天记录已清空'); }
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
  const openNotice = async (n: Notice) => {
    if (!n.is_read) {
      void post('/notifications/read', { id: n.id }).catch(() => {});
      setNotices((list) => list.map((x) => (x.id === n.id ? { ...x, is_read: 1 } : x)));
      setUnreadByCat((m) => ({ ...m, [n.category]: Math.max(0, (m[n.category] || 0) - 1) }));
      refreshBadges();
    }
    // 登录提醒：就地展开详情（严禁新开页面）；其余通知内嵌模式就地显示，页面模式沿用旧版跳转原文
    if (loginPayload(n)) { setLoginDetail(n); setMobileShowChat(true); return; }
    const target = noticeTargetOf(n);
    if (target && !embedded) router.push(target);
  };
  const deleteNotice = async (n: Notice) => {
    try {
      await del(`/notifications/${n.id}`);
      setNotices((list) => list.filter((x) => x.id !== n.id));
      toast.success('已删除');
      void loadUnreadBadges();
      refreshBadges();
    } catch (e: any) { toast.error(e?.message || '删除失败'); }
  };
  const readAll = async () => {
    try {
      const cats = groupOfKey(noticeCat).cats;
      await post('/notifications/read', cats.length ? { categories: cats } : {});
      setNotices((list) => list.map((x) => ({ ...x, is_read: 1 })));
      void loadUnreadBadges();
      refreshBadges();
      toast.success('已全部标记为已读');
    } catch (e: any) { toast.error(e?.message || '操作失败'); }
  };

  // ===== 视图切换 =====
  const switchTab = (t: 'chat' | 'notice') => {
    setTab(t);
    setLoginDetail(null);
    setMobileShowChat(false);
    if (t === 'notice') void loadNotices(noticeCat);
  };
  const selectNoticeCat = (key: string) => {
    setNoticeCat(key);
    setTab('notice');
    setLoginDetail(null);
    setMobileShowChat(true);
    void loadNotices(key);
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
    <div className="chat-page">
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
          loading={loading}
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
                earlier={hasEarlier && !loadingEarlier ? earlier : undefined}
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
                ref={composerRef}
                temp={isTempConv}
                hasConv={!!currentConv}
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
              <div className="empty-state">
                <MessageCircle />
                <h3>{user ? '开始聊天' : '登录后查看消息'}</h3>
                <p>{user ? '从左侧选择一个联系人开始对话' : '登录后即可收发私信、查看通知'}</p>
              </div>
            </div>
          ) : loginDetail ? (
            <ChatLoginDetail n={loginDetail} onBack={mobileBack} />
          ) : (
            <ChatNoticeView
              notices={notices}
              catLabel={groupOfKey(noticeCat).label}
              onBack={mobileBack}
              onReadAll={() => void readAll()}
              onOpen={(n) => void openNotice(n)}
              onDelete={(n) => void deleteNotice(n)}
            />
          )}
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