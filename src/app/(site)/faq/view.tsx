import Link from 'next/link';

const QA: [string, string][] = [
  ['如何发布图文 / 视频 / 文章？', '登录后点击顶部「投稿」按钮，选择对应类型进入发布器：图文支持多图上传与分类选择，视频支持上传后自动抽取真实帧作为预览，文章支持长文与摘要。发布后进入审核队列，审核通过即公开可见。'],
  ['评论区表情包怎么用？', '评论输入框旁的表情按钮打开表情面板，内置从旧版迁移的哔哩哔哩表情（141 枚）。点击表情即以 [名称] 令牌插入评论，发布后在评论区内联渲染为对应图片。'],
  ['评论和作品的「IP 属地」是怎么来的？', '发布评论或作品时，服务端通过哔哩哔哩 IP 属地接口解析出口 IP 的省份并随内容存储展示；内网或解析失败时不显示属地，不会伪造位置。'],
  ['私信功能在哪里？', '顶部信封图标或「我的」页进入私信：左侧会话列表、右侧聊天窗，支持未读角标与图片消息；未登录时消息页会展示登录引导立绘。'],
  ['为什么我看不到某些列表？', '个人设置中的隐私开关（隐藏喜欢 / 关注 / 粉丝 / 收藏 / 发布）与「限制陌生人私信」会即时生效；关闭对应开关后他人即可见。'],
  ['账号与安全相关操作在哪？', 'PC 端点击头像栏「账号设置」在任意页面打开设置弹窗；手机端进入「我的 → 资料设置」行列表页。可修改头像、昵称、签名、密码与隐私 / 通知偏好。'],
  ['内容版权与举报如何处理？', '发布者保留原创版权，转载需注明出处；发现违规内容可在作品详情或评论更多菜单中举报，管理员会在后台「举报处理」中受理并反馈结果。'],
];

export default function FaqPage() {
  return (
    <div className="page-wrap py-6">
      <div className="faq-heading flex items-center justify-between gap-2">
        <div className="min-w-0">
          <h1 className="text-lg font-bold">FAQ · 常见问题</h1>
          <p className="mt-1 text-xs text-muted-foreground">关于投稿、评论、私信与账号的常见疑问</p>
        </div>
        <img src="/brand/small/welcome-v1.webp" alt="" aria-hidden="true" decoding="async"
          className="site-mascot pointer-events-none size-16 shrink-0 select-none object-contain sm:size-24" />
      </div>
      <div className="card-surface mt-4 divide-y divide-border">
        {QA.map(([q, a]) => (
          <div key={q} className="px-4 py-4 md:px-5">
            <h2 className="text-sm font-semibold">{q}</h2>
            <p className="mt-1.5 text-xs leading-6 text-muted-foreground">{a}</p>
          </div>
        ))}
      </div>
      <p className="mt-4 flex items-center justify-center gap-2 text-xs text-muted-foreground"><img src="/brand/small/stickers/yiwen.webp" alt="" className="h-8 w-auto" />没有找到答案？<Link href="/chat" className="text-primary">联系站内反馈</Link>或查阅<Link href="/settings/agreement" className="text-primary">服务协议与社区规则</Link>。</p>
    </div>
  );
}