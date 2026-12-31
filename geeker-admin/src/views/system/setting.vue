<template>
  <div class="card setting-page">
    <el-tabs v-model="activeTab">
      <el-tab-pane v-for="tab in settingTabs" :key="tab.key" :label="tab.label" :name="tab.key">
        <!-- 字体：可视化选择 + 实时预览（存 settings.font_*，前台经 init 下发后写 CSS 变量）
             结构与其它 tab 对齐：同样用 setting-group 卡片包住，只是行内是三列网格而不是 el-form -->
        <div v-if="tab.key === 'font'" class="font-editor">
          <section class="setting-group">
            <h4 class="group-title">字体族</h4>
            <p class="group-note">只使用访客系统已安装的字体，不下载字体文件；选了没装的字体会自动回退到下一顺位</p>

            <div class="font-row">
              <label>中文字体</label>
              <el-select v-model="form.font_cjk">
                <el-option v-for="f in CJK_FONTS" :key="f.key" :label="f.label" :value="f.key" />
              </el-select>
              <span class="field-hint inline">{{ CJK_FONTS.find(f => f.key === form.font_cjk)?.note || "影响汉字、全角标点" }}</span>
            </div>

            <div v-if="form.font_cjk === 'custom'" class="font-row is-full">
              <label>自定义字体栈</label>
              <el-input v-model="form.font_cjk_custom" placeholder='"LXGW WenKai", "PingFang SC", sans-serif' />
              <span class="field-hint inline">按 CSS font-family 写法填，靠前的优先生效</span>
            </div>

            <div class="font-row">
              <label>西文字体</label>
              <el-select v-model="form.font_latin">
                <el-option v-for="f in LATIN_FONTS" :key="f.key" :label="f.label" :value="f.key" />
              </el-select>
              <span class="field-hint inline">影响英文、数字、西文标点</span>
            </div>

            <div class="font-row">
              <label>代码字体</label>
              <el-select v-model="form.font_code">
                <el-option v-for="f in CODE_FONTS" :key="f.key" :label="f.label" :value="f.key" />
              </el-select>
              <span class="field-hint inline">正文里的代码块与行内代码</span>
            </div>
          </section>

          <section class="setting-group">
            <h4 class="group-title">字号与行高</h4>
            <p class="group-note">数字填 0 表示不覆盖，沿用前端默认值（14px / 1.5）</p>

            <div class="font-row">
              <label>正文字号</label>
              <el-input-number v-model="fontSizeNum" :min="0" :max="22" :step="0.5" controls-position="right" />
              <span class="field-hint inline">单位 px；0 表示沿用默认 14px</span>
            </div>

            <div class="font-row is-slider">
              <label>全局缩放</label>
              <el-slider v-model="fontScaleNum" :min="80" :max="150" :step="5" show-input />
              <span class="field-hint inline">按百分比整体放大 / 缩小文字</span>
            </div>

            <div class="font-row">
              <label>行高</label>
              <el-input-number v-model="lineHeightNum" :min="0" :max="2.4" :step="0.05" :precision="2" controls-position="right" />
              <span class="field-hint inline">倍数；0 表示沿用默认 1.5</span>
            </div>

            <div class="font-row">
              <label>标题用衬线</label>
              <el-switch :model-value="form.font_heading_serif === '1'" @update:model-value="(v: any) => (form.font_heading_serif = v ? '1' : '0')" />
              <span class="field-hint inline">开启后 h1~h4 用衬线字体，正文不受影响</span>
            </div>
          </section>

          <section class="setting-group">
            <h4 class="group-title">实时预览</h4>
            <div class="font-preview">
              <div class="preview-box" :style="previewStyle">
                <h3 class="preview-h">春江潮水连海平，海上明月共潮生</h3>
                <p class="preview-p">
                  正文示例：InkCharmSeerPro 2.0 是一个内容社区系统，支持图文、文章、视频与匿名留言墙。
                  数字 0123456789，English text with numbers 2026.
                </p>
                <pre class="preview-code">const greeting = "你好，世界";
console.log(greeting); // 代码字体预览</pre>
              </div>
            </div>
          </section>
        </div>

        <template v-else>
          <!-- 缓存：Redis 连接状态与运维（后端 /api/admin/cache） -->
          <div v-if="tab.key === 'cache'" class="cache-panel">
            <div class="cache-head">
              <span class="cache-title">Redis 缓存</span>
              <el-tag :type="cacheTone" size="small" effect="dark">{{ cacheText }}</el-tag>
              <span v-if="cacheStats?.redis?.error && cacheStats?.redis?.status !== 'ready'" class="field-hint cache-error">{{ cacheStats.redis.error }}</span>
              <div class="cache-actions">
                <el-button size="small" plain :loading="cacheBusy === 'test'" @click="runCache('test')">测试连接</el-button>
                <el-button size="small" plain :loading="cacheBusy === 'start'" @click="runCache('start')">启动本地 Redis</el-button>
                <el-button size="small" type="danger" plain :loading="cacheBusy === 'flush'" @click="runCache('flush')">清空缓存</el-button>
              </div>
            </div>
            <div class="cache-grid">
              <div v-for="c in cacheCells" :key="c.label" class="cache-cell">
                <span class="cache-label">{{ c.label }}</span>
                <span class="cache-value">{{ c.value }}</span>
              </div>
            </div>
            <p class="field-hint">
              未部署 Redis 时自动拉起本机 redis-server（{{ cacheStats?.redis?.fallbackDir || "D:\\phpstudy_pro\\Extensions\\redis3.0.504" }}）；
              连接信息可用 REDIS_URL / REDIS_HOST / REDIS_PORT / REDIS_PASSWORD / REDIS_DB 覆盖。
            </p>
          </div>

          <!-- 自定义代码：高危配置提示（只有超管能保存，见后端 settings 保存分支） -->
          <div v-if="tab.key === 'customcode'" class="code-warn">
            <strong>高危配置</strong>：下面两段代码会原样输出到前台，等同于给站点加任意 HTML / JS。
            仅超级管理员可保存，不做内容净化（净化会破坏统计脚本与验证标签）。保存后前台刷新即生效。
          </div>

          <!-- 设置分组：字段按语义归到卡片里，避免一长串没有归属的输入框 -->
          <section v-for="group in tab.fields" :key="group.title" class="setting-group">
            <h4 class="group-title">{{ group.title }}</h4>
            <p v-if="group.note" class="group-note">{{ group.note }}</p>

            <el-form label-width="140px" label-position="right" class="setting-form">
              <el-form-item
                v-for="field in group.items"
                :key="field.key"
                :label="field.label"
                :class="{ 'is-wide': field.full || field.type === 'textarea' }"
              >
                <div class="ctl">
                  <el-switch
                    v-if="field.type === 'switch'"
                    :model-value="field.invert ? !truthy(form[field.key]) : truthy(form[field.key])"
                    @update:model-value="(v: any) => (form[field.key] = (field.invert ? (v ? '0' : '1') : (v ? '1' : '0')))"
                  />
                  <el-input-number
                    v-else-if="field.type === 'number'"
                    :model-value="numberOr(form[field.key])"
                    :min="field.min ?? 0"
                    :max="field.max ?? 999999"
                    controls-position="right"
                    @update:model-value="(v: any) => (form[field.key] = v === undefined || v === null ? '' : String(v))"
                  />
                  <el-select v-else-if="field.type === 'select'" v-model="form[field.key]">
                    <el-option v-for="opt in field.options" :key="opt.value" :label="opt.label" :value="opt.value" />
                  </el-select>
                  <el-color-picker
                    v-else-if="field.type === 'color'"
                    :model-value="form[field.key] || '#ff2442'"
                    @update:model-value="(v: any) => (form[field.key] = v || '#ff2442')"
                  />
                  <el-input
                    v-else-if="field.type === 'textarea'"
                    v-model="form[field.key]"
                    type="textarea"
                    :autosize="{ minRows: field.rows || 3, maxRows: 16 }"
                    :placeholder="field.placeholder || ''"
                    :class="field.mono ? 'code-area' : ''"
                  />
                  <el-input
                    v-else-if="field.type === 'password'"
                    v-model="form[field.key]"
                    type="password"
                    show-password
                    :placeholder="field.placeholder || ''"
                  />
                  <MediaInput v-else-if="field.type === 'media'" v-model="form[field.key]" :placeholder="field.placeholder || ''" />
                  <el-input v-else v-model="form[field.key]" :placeholder="field.placeholder || ''" />
                  <p v-if="field.hint" class="field-hint">{{ field.hint }}</p>
                </div>
              </el-form-item>
            </el-form>
          </section>
        </template>

        <!-- 连通性测试：邮件 / 短信 / AI -->
        <div v-if="tab.test" class="test-bar">
          <el-divider content-position="left">连通性测试</el-divider>
          <div class="test-line">
            <el-input v-if="tab.test.input" v-model="testInput[tab.key]" :placeholder="tab.test.placeholder" class="w320" />
            <el-button type="primary" plain :loading="testing[tab.key]" @click="runTest(tab)">{{ tab.test.button }}</el-button>
            <span class="field-hint">{{ tab.test.hint }}</span>
          </div>
        </div>
      </el-tab-pane>
    </el-tabs>
    <div class="save-bar">
      <el-button type="primary" :loading="saving" @click="save">保存全部设置</el-button>
      <el-button @click="load">还原</el-button>
    </div>
  </div>
</template>

<script setup lang="ts" name="systemSetting">
import { ElMessage } from "element-plus";
import { computed, onMounted, reactive, ref } from "vue";

import { cacheActionApi, getCacheStatsApi, getSettingsApi, saveSettingsApi, testMailApi, testImagebedApi } from "@/api/modules/cms";
import MediaInput from "@/components/MediaInput/index.vue";

interface Field {
  key: string;
  label: string;
  type?: "text" | "textarea" | "number" | "switch" | "select" | "password" | "color" | "media";
  options?: { label: string; value: string }[];
  full?: boolean;
  placeholder?: string;
  hint?: string;
  /** 开关显示值是否与存储值相反（如 comment_enable 存 1 表示开启，界面「关闭全局评论区」需反向显示） */
  invert?: boolean;
  min?: number;
  max?: number;
  /** textarea 行数，默认 4；代码类输入给更大值 */
  rows?: number;
  /** 等宽字体（代码输入） */
  mono?: boolean;
}
interface TabTest {
  button: string;
  hint: string;
  input?: boolean;
  placeholder?: string;
}
/** 设置分组：一个 tab 下可以有多个卡片，每张卡片一组语义相近的字段 */
interface FieldGroup {
  title: string;
  /** 组说明，写在标题下方 */
  note?: string;
  items: Field[];
}

/** 与后端 src/lib/settings.ts、setup-db.mjs 默认键位一一对应；全部键位均有后端读取/执行逻辑 */
const settingTabs: { key: string; label: string; fields: FieldGroup[]; test?: TabTest }[] = [
  {
    key: "site",
    label: "站点信息",
    fields: [
      {
        title: "基础信息",
        note: "站名、标语、描述会出现在浏览器标题、分享卡片与 SEO 抓取里",
        items: [
          { key: "site_name", label: "站点名称" },
          { key: "site_browser_title", label: "浏览器标签标题", placeholder: "留空则使用站点名称", hint: "浏览器标签页显示的标题；留空自动使用站点名称" },
          { key: "site_slogan", label: "站点标语", hint: "同时作为后台登录页与侧栏的小标题" },
          { key: "site_description", label: "站点描述", type: "textarea", full: true },
          { key: "site_keywords", label: "SEO 关键词", placeholder: "用逗号分隔，例如：社区,图文,视频" },
          { key: "site_url", label: "站点地址", placeholder: "https://example.com", hint: "用于 RSS 订阅与对外链接的基准地址；留空回退环境变量 SITE_URL" }
        ]
      },
      {
        title: "品牌素材",
        note: "图片填站内绝对路径（/brand/logo.png）或完整外链，建议 SVG 或 2 倍图 PNG",
        items: [
          { key: "site_logo", label: "Logo 地址", type: "media", placeholder: "/brand/logo.png" },
          {
            key: "site_logo_mode",
            label: "Logo 形式",
            type: "select",
            options: [
              { label: "文字 + 图标组合", value: "combo" },
              { label: "仅图片 Logo", value: "image" }
            ],
            hint: "仅图片时导航 / 侧抽屉只展示 Logo 图（不拼站名），适合横版字标；登录卡 Logo 始终按原始比例显示"
          },
          { key: "site_logo_light", label: "浅色 Logo", type: "media", placeholder: "留空则复用上方 Logo", hint: "浅色模式下优先使用" },
          { key: "site_logo_dark", label: "深色 Logo", type: "media", placeholder: "留空则复用上方 Logo", hint: "深色模式下优先使用" },
          { key: "site_favicon", label: "Favicon", type: "media", placeholder: "/favicon.ico" },
          { key: "theme_color", label: "主题色", type: "color", hint: "前台主色（按钮 / 链接 / 选中态），深浅色模式统一生效" },
          {
            key: "card_radius",
            label: "前台圆角角度",
            type: "number",
            min: 0,
            max: 32,
            hint: "单位 px，统一作用于卡片、按钮、搜索框、轮播图、下拉框、弹窗等前台元素；0 为直角，默认 12"
          }
        ]
      },
      {
        title: "首页文案",
        items: [
          { key: "home_hero_title", label: "首页标题" },
          { key: "home_hero_desc", label: "首页描述" },
          { key: "announcement", label: "站点公告", type: "textarea", full: true, hint: "首页顶部公告条；留空则不显示" }
        ]
      },
      {
        title: "站点状态",
        items: [
          { key: "site_status", label: "站点开放", type: "switch", hint: "关闭后全站进入维护状态，仅管理员可访问" },
          { key: "site_close_notice", label: "维护公告", type: "textarea", full: true, hint: "站点关闭期间展示给访客的说明" },
          {
            key: "link_target_blank",
            label: "新窗口打开",
            type: "switch",
            hint: "开启后点击图文 / 文章 / 视频 / 动态会在新标签页打开详情；导航、分类、标签、作者主页仍在本页跳转。部分浏览器（尤其小程序内置浏览器）无法新窗口打开，会自动改为当前页打开"
          }
        ]
      },
      {
        title: "备案与页脚",
        note: "页脚链接留空则不渲染对应入口；原先「页面设置 → 页脚设置」里的字段已并入这里",
        items: [
          { key: "site_icp", label: "ICP 备案号" },
          { key: "site_police", label: "公安备案号" },
          {
            key: "site_licenses",
            label: "许可证 / 备案清单",
            type: "textarea",
            full: true,
            placeholder: "每行一项，格式：许可证文本|链接（链接可省略）",
            hint: "即页脚的扩展备案号列表；留空则页脚不展示，竖线后填该项证照链接"
          },
          { key: "footer_copyright", label: "版权信息", full: true },
          { key: "footer_email", label: "联系邮箱", placeholder: "hi@example.com" },
          { key: "footer_contact", label: "联系我们", placeholder: "/about 或 https://…" },
          { key: "footer_help", label: "帮助中心", placeholder: "/help" },
          { key: "footer_privacy", label: "隐私政策", placeholder: "/privacy" },
          { key: "footer_terms", label: "服务条款", placeholder: "/terms" },
          { key: "footer_feedback", label: "意见反馈", placeholder: "/feedback", hint: "原先只在「页面设置」里可改，现统一到这里" },
          { key: "footer_bug_report", label: "漏洞反馈", placeholder: "/security" },
          {
            key: "footer_official_group_qr",
            label: "官方群二维码",
            type: "media",
            placeholder: "/uploads/2026/01/group.png",
            hint: "图片地址；填了前台页脚会展示该二维码"
          }
        ]
      }
    ]
  },
  {
    key: "seo",
    label: "SEO 设置",
    fields: [
      {
        title: "TDK 设置",
        note: "配置站点 TDK（标题、描述、关键词），帮助搜索引擎更好地收录站点内容",
        items: [
          { key: "site_name", label: "站点标题", full: true, hint: "显示在浏览器标题栏和搜索引擎结果中" },
          { key: "site_browser_title", label: "浏览器标签标题", full: true, placeholder: "留空则使用站点名称", hint: "浏览器标签页显示的标题；留空自动使用站点名称，修改后前台刷新即生效" },
          { key: "site_slogan", label: "站点副标题", full: true, hint: "用于首页 slogan 展示" },
          { key: "site_keywords", label: "站点关键词", full: true, hint: "多个关键词用英文逗号分隔" },
          { key: "site_description", label: "站点描述", type: "textarea", full: true, hint: "建议 80-160 字，显示在搜索引擎结果中" }
        ]
      }
    ]
  },
  {
    key: "register",
    label: "注册登录",
    fields: [
      {
        title: "注册开关",
        items: [
          { key: "register_enabled", label: "开放注册", type: "switch" },
          { key: "register_email_verify", label: "注册邮箱验证", type: "switch", hint: "开启后注册必须通过邮箱验证码（默认开启）" },
          { key: "register_audit", label: "注册人工审核", type: "switch", hint: "开启后新账号为停用态，需在「用户管理」启用后方可登录" }
        ]
      },
      {
        title: "验证码",
        items: [
          { key: "captcha_enable", label: "启用验证码", type: "switch" },
          { key: "captcha_login", label: "登录验证码", type: "switch" },
          { key: "captcha_register", label: "注册验证码", type: "switch" },
          {
            key: "captcha_type",
            label: "验证码类型",
            type: "select",
            options: [
              { label: "图形字符", value: "image" },
              { label: "滑动拼图", value: "slider" }
            ]
          }
        ]
      },
      {
        title: "密码与会话",
        items: [
          { key: "password_min_length", label: "密码最小长度", type: "number", min: 6, max: 32 },
          {
            key: "password_complex",
            label: "密码复杂度",
            type: "switch",
            hint: "开启后密码须同时包含字母和数字；对注册 / 找回密码 / 修改密码 / 后台重置生效"
          },
          {
            key: "login_fail_lock",
            label: "登录失败锁定",
            type: "number",
            min: 0,
            max: 20,
            hint: "连续失败达到该次数后锁定 15 分钟；0 表示不锁定（仍会触发图形验证码）"
          },
          {
            key: "session_timeout",
            label: "会话有效期",
            type: "number",
            min: 1,
            max: 43200,
            hint: "单位分钟。登录会话 JWT 有效期，默认 1440（1 天），最大 43200（30 天）"
          },
          {
            key: "admin_2fa_required",
            label: "后台二步验证",
            type: "switch",
            hint: "开启后所有管理员进入后台前须用身份验证器 App 输入 6 位动态码，未绑定的首次进入会引导扫码绑定；绑定与解绑见「系统管理 → 二步验证」"
          },
          { key: "code_login_enable", label: "邮箱验证码登录", type: "switch" }
        ]
      },
      {
        title: "第三方登录",
        note: "留空则 QQ 登录在登录页隐藏；回调地址须与 QQ 互联后台「网站回调域」的域名+路径完全一致",
        items: [
          { key: "oauth_qq_appid", label: "QQ 互联 AppID", placeholder: "在 QQ 互联应用管理中的 APP ID" },
          { key: "oauth_qq_appkey", label: "QQ 互联 AppKey", type: "password", hint: "QQ 互联应用的 APP Key；AppID 与 AppKey 都填写后登录页才显示 QQ 登录" },
          { key: "oauth_qq_callback_domain", label: "QQ 回调地址（网站回调域）", full: true, placeholder: "https://www.htmacg.com/login", hint: "必须与 QQ 互联后台「网站回调域」填写的地址完全一致（含协议与路径，如 https://www.htmacg.com/login 或 https://www.htmacg.com/api/auth/oauth/qq/callback）；只填域名时自动补 /api/auth/oauth/qq/callback；不能带端口或 localhost，留空回退「站点地址」。" }
        ]
      }
    ]
  },
  {
    key: "security",
    label: "内容安全",
    fields: [
      {
        title: "全局评论区",
        note: "总开关：开启「关闭全局评论区」后，全站所有内容均停止评论，已有评论数据保留；单条内容是否允许评论仍可在内容编辑器中单独设置。",
        items: [
          {
            key: "comment_enable",
            label: "关闭全局评论区",
            type: "switch",
            invert: true,
            hint: "打开后全站不再显示评论入口与评论区，评论接口同步拒绝新评论；关闭开关即可恢复"
          }
        ]
      },
      {
        title: "互动开关",
        items: [
          {
            key: "secret_wall_enable",
            label: "匿名留言墙",
            type: "switch",
            hint: "与「页面管理」里留言墙的开放开关叠加生效：两处都开启才会显示"
          },
          { key: "like_enable", label: "允许喜欢", type: "switch" },
          { key: "favorite_enable", label: "允许收藏", type: "switch" },
          { key: "share_enable", label: "允许分享", type: "switch" },
          { key: "vote_enable", label: "允许投票", type: "switch" }
        ]
      },
      {
        title: "审核策略",
        items: [
          { key: "post_audit", label: "帖子先审后发", type: "switch" },
          { key: "article_audit", label: "文章先审后发", type: "switch" },
          { key: "video_audit", label: "视频先审后发", type: "switch" }
        ]
      },
      {
        title: "作者权限",
        items: [
          { key: "post_edit_enable", label: "允许作者编辑", type: "switch", hint: "关闭后仅管理员可编辑内容" },
          { key: "post_delete_enable", label: "允许作者删除", type: "switch", hint: "关闭后仅管理员可删除内容" },
          {
            key: "post_edit_window",
            label: "编辑时限",
            type: "number",
            min: 0,
            max: 10080,
            hint: "单位分钟。发布后超过该时长作者不可再编辑；0 表示不限时"
          }
        ]
      },
      {
        title: "评论与频率",
        items: [
          {
            key: "comment_max_depth",
            label: "评论最大层级",
            type: "number",
            min: 1,
            max: 5,
            hint: "超出层级的回复自动平铺到顶层评论；1 表示不允许嵌套"
          },
          { key: "rate_limit_enable", label: "启用频率限制", type: "switch" },
          {
            key: "rate_limit_post",
            label: "每小时发布上限",
            type: "number",
            min: 1,
            max: 1000,
            hint: "开启频率限制后，单用户每小时最多发布条数"
          },
          {
            key: "rate_limit_comment",
            label: "每小时评论上限",
            type: "number",
            min: 1,
            max: 1000,
            hint: "开启频率限制后，单用户每小时最多评论条数"
          }
        ]
      },
      {
        title: "敏感词过滤",
        items: [
          { key: "sensitive_filter_enable", label: "敏感词过滤", type: "switch", hint: "开启后按下方「处理方式」拦截命中敏感词的发布与评论" },
          {
            key: "sensitive_filter_mode",
            label: "处理方式",
            type: "select",
            options: [
              { label: "拒绝发布", value: "reject" },
              { label: "替换敏感词", value: "replace" },
              { label: "转人工审核", value: "review" }
            ]
          },
          {
            key: "sensitive_filter_min_length",
            label: "最小检测词长",
            type: "number",
            min: 1,
            max: 10,
            hint: "长度低于该值的敏感词不参与检测；1 表示全部检测"
          }
        ]
      }
    ]
  },
  {
    key: "mail",
    label: "邮件设置",
    fields: [
      {
        title: "SMTP 服务器",
        note: "常用组合：QQ / 163 用 465 + SSL；企业邮箱多为 587 + SSL",
        items: [
          { key: "mail_smtp_host", label: "SMTP 主机", placeholder: "smtp.qq.com" },
          { key: "mail_smtp_port", label: "SMTP 端口", type: "number", min: 1, max: 65535 },
          { key: "mail_smtp_secure", label: "SSL 加密", type: "switch" }
        ]
      },
      {
        title: "账号与发件人",
        items: [
          { key: "mail_smtp_user", label: "SMTP 账号", placeholder: "通常是完整邮箱地址" },
          { key: "mail_smtp_pass", label: "SMTP 密码", type: "password", hint: "多数邮箱要求填「授权码」而不是登录密码" },
          { key: "mail_from", label: "发件地址", placeholder: "noreply@example.com" },
          { key: "mail_from_name", label: "发件人名称", placeholder: "默认用站点名称" }
        ]
      }
    ],
    test: { button: "发送测试邮件", input: true, placeholder: "收件邮箱", hint: "先保存设置再测试；用于注册 / 找回密码 / 验证码登录" }
  },
  {
    key: "upload",
    label: "上传与图床",
    fields: [
      {
        title: "图片上传",
        items: [
          { key: "upload_image_types", label: "图片类型", placeholder: "jpg,png,gif,webp" },
          { key: "upload_image_max_size", label: "图片大小上限", type: "number", min: 1, max: 100, hint: "单位 MB" },
          {
            key: "upload_image_max_count",
            label: "图片数量限制",
            type: "number",
            min: 1,
            max: 18,
            hint: "单篇图文最多配图数，发布器与服务端同步生效"
          },
          {
            key: "upload_date_folders",
            label: "目录规则",
            type: "select",
            options: [
              { label: "按年月", value: "month" },
              { label: "按日期", value: "day" }
            ],
            hint: "决定本地存储的目录结构，例如 2026/01/ 或 2026/01/15/"
          },
          {
            key: "image_compress_level",
            label: "图片压缩",
            type: "select",
            options: [
              { label: "不压缩", value: "none" },
              { label: "低（质量 90）", value: "low" },
              { label: "中（质量 84）", value: "medium" },
              { label: "高（质量 76 + 限宽 1920）", value: "high" }
            ],
            hint: "PNG 始终无损重编码（不量化调色板，避免线稿锯齿）；JPEG / WebP 按档位控制质量；gif 保留动画不压缩；压缩与水印后的成品再送图床"
          }
        ]
      },
      {
        title: "视频上传",
        items: [
          { key: "upload_video_enable", label: "允许视频", type: "switch" },
          { key: "upload_video_max_size", label: "视频大小上限", type: "number", min: 1, max: 2048, hint: "单位 MB，受服务器 PHP / 网关上限约束" }
        ]
      },
      {
        title: "图片水印",
        items: [
          { key: "watermark_enable", label: "启用水印", type: "switch" },
          {
            key: "watermark_type",
            label: "水印类型",
            type: "select",
            options: [
              { label: "文字水印", value: "text" },
              { label: "图片水印", value: "image" }
            ]
          },
          { key: "watermark_text", label: "水印文字", placeholder: "留空用站点名称" },
          {
            key: "watermark_position",
            label: "水印位置",
            type: "select",
            options: [
              { label: "右下角", value: "bottom-right" },
              { label: "左下角", value: "bottom-left" },
              { label: "右上角", value: "top-right" },
              { label: "左上角", value: "top-left" },
              { label: "居中", value: "center" }
            ]
          },
          {
            key: "watermark_image",
            label: "水印图片",
            type: "media",
            placeholder: "/uploads/2026/01/xxx.png 或 https://…",
            hint: "图片水印素材，建议透明 PNG；宽度自动缩放为原图 15%"
          }
        ]
      },
      {
        title: "图床（Lsky Pro）",
        items: [
          { key: "imagebed_enable", label: "启用图床", type: "switch", hint: "对接 Lsky Pro（node-lsky）图床 API；关闭时全部存本地" },
          { key: "imagebed_url", label: "图床地址", placeholder: "http://127.0.0.1:3000", hint: "图床站点根地址，实际调用 {地址}/api/v1/upload" },
          { key: "imagebed_token", label: "图床 Token", type: "password", hint: "图床「接口令牌」；留空按游客身份上传（需图床开放游客上传）" },
          {
            key: "imagebed_default",
            label: "默认走图床",
            type: "switch",
            hint: "开启后所有图片默认上传图床；图床不可用时自动回退本地，保证上传不中断"
          }
        ]
      }
    ],
    test: { button: "测试图床连接", hint: "先保存设置再测试；校验地址可达与 Token 有效性，不会写入图片" }
  },
  {
    key: "api",
    label: "API 接口",
    fields: [
      {
        title: "开放 API",
        note: "给 AI 或脚本用的发布接口，令牌等同账号权限，请勿外泄",
        items: [
          { key: "api_enable", label: "启用开放 API", type: "switch", hint: "开启后 AI 或脚本才能通过令牌发布、删除内容" },
          { key: "api_author_uid", label: "发布账号", placeholder: "用户内部 ID", hint: "仅限普通用户或创作者的内部 ID" },
          {
            key: "api_token",
            label: "API 令牌",
            full: true,
            placeholder: "留空保存后自动生成",
            hint: "粘贴至少 32 个字符的随机令牌可轮换。请求头 Authorization: Bearer <令牌>；AI 说明见 /api/open/v1/skill"
          },
          {
            key: "api_ip_whitelist",
            label: "IP 白名单",
            type: "textarea",
            full: true,
            placeholder: "每行一个 IP 或 CIDR；留空拒绝所有写调用；支持 # 注释",
            hint: "仅允许名单内的 IP 调用写接口；为空时一律拒绝（fail-closed）"
          }
        ]
      }
    ]
  },
  {
    key: "agreement",
    label: "协议管理",
    fields: [
      {
        title: "协议正文",
        note: "支持纯文本；每段留空则该协议页显示「暂未发布」",
        items: [
          { key: "agreement_service", label: "服务协议", type: "textarea", full: true },
          { key: "agreement_privacy", label: "隐私政策", type: "textarea", full: true },
          { key: "agreement_rules", label: "社区规则", type: "textarea", full: true },
          { key: "agreement_cancel", label: "注销协议", type: "textarea", full: true }
        ]
      }
    ]
  },
  {
    key: "realname",
    label: "实名认证",
    fields: [
      {
        title: "认证方式",
        items: [
          { key: "realname_enable", label: "开放实名认证", type: "switch" },
          {
            key: "realname_provider",
            label: "核验方式",
            type: "select",
            options: [
              { label: "人工审核", value: "manual" },
              { label: "阿里云自动核验", value: "aliyun" }
            ],
            hint: "阿里云自动核验：提交姓名+身份证号后调用二要素接口，一致即时通过；人工审核：提交后由管理员在「实名认证」页审核"
          },
          { key: "realname_force", label: "强制实名", type: "switch", hint: "开启后未通过实名认证的用户无法发布内容与评论（管理员不受限）" }
        ]
      },
      {
        title: "创作者与代发",
        note: "创作者认证+实名双通过后授予创作者身份并赠送云盘配额；站长邮箱用于邮件代发文章/图文",
        items: [
          { key: "creator_quota_mb", label: "创作者云盘配额(MB)", type: "number", hint: "认证+实名通过后赠送的个人云盘空间，默认 10240(10G)" },
          { key: "webmaster_email", label: "站长代发邮箱", placeholder: "webmaster@example.com", hint: "展示在创作者认证页，用户可邮件发送文章/图文由站长代发" }
        ]
      },
      {
        title: "阿里云二要素",
        note: "需先在阿里云市场购买「身份证实名认证（二要素）」",
        items: [
          { key: "realname_aliyun_appcode", label: "AppCode", type: "password", hint: "在云市场控制台获取" },
          {
            key: "realname_aliyun_api_url",
            label: "接口地址",
            full: true,
            placeholder: "https://idenauthen.market.alicloudapi.com/idenAuthentication",
            hint: "留空使用默认接口（云市场 cmapi025518 身份证二要素）；购买其他同类产品可填对应调用地址"
          }
        ]
      }
    ]
  },
  {
    key: "cache",
    label: "缓存与其他",
    fields: [
      {
        title: "接口缓存",
        items: [
          {
            key: "cache_enable",
            label: "公开接口缓存",
            type: "switch",
            hint: "开启后实时动态 / 最近评论 / 友链等纯公开接口带 30 秒浏览器缓存；登录态接口不受影响"
          }
        ]
      },
      {
        title: "审核说明",
        items: [
          {
            key: "review_strategy",
            label: "审核策略",
            type: "textarea",
            full: true,
            hint: "展示在后台「内容审核」页顶部，供审核员参照执行"
          }
        ]
      }
    ]
  },
  {
    key: "customcode",
    label: "自定义代码",
    fields: [
      {
        title: "代码注入",
        items: [
          { key: "custom_code_enable", label: "启用自定义代码", type: "switch", hint: "总开关；关闭后前台不再输出下面两段代码（内容保留，便于临时排查）" },
          {
            key: "custom_head_code",
            label: "页头代码",
            type: "textarea",
            rows: 8,
            full: true,
            mono: true,
            placeholder: '<meta name="google-site-verification" content="..." />\n<script>/* 统计代码 */<\/script>',
            hint: "注入到 <head> 末尾，meta / link / style / script 都可用；执行时 DOM 已就绪，可直接操作页面。单段 ≤64KB。第三方外链脚本（统计 / 客服）当前 CSP 为 Report-Only，能加载但控制台会留一条 CSP 报告，属正常"
          },
          {
            key: "custom_footer_code",
            label: "页脚代码",
            type: "textarea",
            rows: 8,
            full: true,
            mono: true,
            placeholder: '<script>/* 客服挂件 / 延迟统计 */<\/script>',
            hint: "注入到 <body> 末尾，适合依赖 DOM 的挂件与延迟脚本。单段不超过 64KB，更大的脚本请用外链"
          }
        ]
      }
    ]
  },
  { key: "font", label: "字体", fields: [] }
];

/**
 * 键在库里缺失时的兜底值 —— 必须与后端读取默认值（src/lib/settings.ts 等）一致。
 *
 * 为什么需要：settings 表是逐键存储的，老库升级 / 手工删键 / 只写过部分键时，
 * 面板拿到 undefined 就会渲染成「关」（开关）或「0」（数字框），而后端仍在按 true / 1440 执行。
 * 结果就是界面和实际行为相反 —— 自定义代码开关关着、页面上脚本却还在跑，就是这么来的。
 *
 * 数字类尤其危险：el-input-number 把空值显示成 0，管理员随手点一下「保存全部设置」，
 * 0 就被写进库（会话 0 分钟、图片上限 0MB）。所以这里逐个列出，宁可啰嗦。
 */
const FIELD_DEFAULTS: Record<string, string> = {
  site_status: "1",
  site_logo_mode: "combo",
  link_target_blank: "0",
  card_radius: "12",
  // 注册登录
  register_enabled: "1",
  register_email_verify: "1",
  password_min_length: "6",
  login_fail_lock: "5",
  session_timeout: "1440",
  admin_2fa_required: "0",
  code_login_enable: "1",
  captcha_type: "image",
  // 内容安全
  // secret_wall_enable 后端 truthy(s.secret_wall_enable, true) 默认开，这里必须给 "1"，
  // 否则缺键时界面显示「关」而实际仍是放行（与后端行为相反）
  secret_wall_enable: "1",
  comment_enable: "1",
  like_enable: "1",
  favorite_enable: "1",
  share_enable: "1",
  vote_enable: "1",
  post_edit_enable: "1",
  post_delete_enable: "1",
  post_edit_window: "30",
  comment_max_depth: "3",
  rate_limit_post: "60",
  rate_limit_comment: "30",
  sensitive_filter_enable: "1",
  sensitive_filter_mode: "reject",
  sensitive_filter_min_length: "3",
  // 邮件
  mail_smtp_port: "465",
  mail_smtp_secure: "1",
  // 上传与图床
  upload_image_types: "jpg,png,gif,webp",
  upload_image_max_size: "10",
  upload_image_max_count: "9",
  upload_video_enable: "1",
  upload_video_max_size: "100",
  upload_date_folders: "month",
  image_compress_level: "medium",
  watermark_type: "text",
  watermark_position: "bottom-right",
  imagebed_default: "1",
  // 实名认证
  realname_provider: "manual",
  // 创作者与代发
  creator_quota_mb: "10240",
  webmaster_email: "",
  // 自定义代码
  custom_code_enable: "0"
};

/** 所有 tab 的字段拍平成一个数组 —— 模板按分组渲染，load/save 仍按 key 平铺处理 */
const allFields = computed(() => settingTabs.flatMap(tab => tab.fields.flatMap(g => g.items)));

/** 数字框的显示值：空值/非法值按 0（=不覆盖）处理，避免 String(undefined) 变成 "undefined" 写进库 */
const numberOr = (v: any) => {
  const n = Number(v);
  return Number.isFinite(n) ? n : 0;
};

const activeTab = ref("site");
const form = reactive<Record<string, string>>({});
const saving = ref(false);
const testing = reactive<Record<string, boolean>>({});
const testInput = reactive<Record<string, string>>({});

/**
 * 字体预设：与后端 src/lib/font.ts 的 CJK_FONTS / LATIN_FONTS / CODE_FONTS 一一对应。
 * 后台是独立工程，不能直 import Next 侧模块，改一边要同步另一边。
 */
const CJK_FONTS = [
  { key: "system", label: "系统默认", stack: "'PingFang SC', 'Hiragino Sans GB', 'Microsoft YaHei'" },
  { key: "yahei", label: "微软雅黑", stack: "'Microsoft YaHei', 'PingFang SC'" },
  { key: "deng", label: "等线", stack: "'DengXian', 'Microsoft YaHei'", note: "比雅黑更细，正文密度更高" },
  { key: "simhei", label: "黑体", stack: "'SimHei', 'Heiti SC'" },
  { key: "simsun", label: "宋体", stack: "'SimSun', 'Songti SC'", note: "衬线，长文阅读更有书卷气" },
  { key: "kaiti", label: "楷体", stack: "'KaiTi', 'STKaiti'", note: "手写感，适合文艺向站点" },
  { key: "fangsong", label: "仿宋", stack: "'FangSong', 'STFangsong'" },
  { key: "custom", label: "自定义", stack: "", note: "填 CSS font-family 片段" }
];
const LATIN_FONTS = [
  { key: "inter", label: "Inter（默认）", stack: "'Inter', -apple-system, BlinkMacSystemFont" },
  { key: "system", label: "系统无衬线", stack: '-apple-system, BlinkMacSystemFont, "Segoe UI"' },
  { key: "georgia", label: "Georgia", stack: 'Georgia, "Times New Roman"' },
  { key: "times", label: "Times", stack: '"Times New Roman", Times' },
  { key: "verdana", label: "Verdana", stack: "Verdana, Geneva" },
  { key: "arial", label: "Arial", stack: "Arial, Helvetica" },
  { key: "consolas", label: "Consolas（等宽）", stack: '"Consolas", "SFMono-Regular", Menlo' }
];
const CODE_FONTS = [
  { key: "system", label: "SFMono / Consolas（默认）", stack: "'SFMono-Regular', Consolas, monospace" },
  { key: "consolas", label: "Consolas", stack: "'Consolas', 'Courier New', monospace" },
  { key: "courier", label: "Courier New", stack: "'Courier New', Courier, monospace" },
  { key: "monaco", label: "Monaco / Menlo", stack: "Monaco, Menlo, Consolas, monospace" }
];

/**
 * 字体字段默认值：必须与后端 src/lib/settings.ts 的 fontInfo() 兜底、
 * scripts/setup-db.mjs 的种子值三方一致（见 README「设置项默认值契约」）。
 */
const FONT_DEFAULTS: [string, string][] = [
  ["font_cjk", "system"],
  ["font_cjk_custom", ""],
  ["font_latin", "inter"],
  ["font_code", "system"],
  ["font_size", "0"],
  ["font_scale", "100"],
  ["font_line_height", "0"],
  ["font_heading_serif", "0"]
];

const truthy = (v: any) => ["1", "true", "yes", "on"].includes(String(v ?? "").toLowerCase());

/** 数字类字段：空值/非法值统一按 0（=不覆盖）处理，避免 String(undefined) 变成 "undefined" 写进库 */
const numOr0 = (v: any) => {
  const n = Number(v);
  return Number.isFinite(n) && n > 0 ? n : 0;
};
const fontSizeNum = computed({
  get: () => numOr0(form.font_size),
  set: (v: number | undefined) => (form.font_size = String(v ?? 0))
});
const fontScaleNum = computed({
  get: () => {
    const n = Number(form.font_scale);
    return Number.isFinite(n) && n >= 80 ? n : 100;
  },
  set: (v: number | undefined) => (form.font_scale = String(v ?? 100))
});
const lineHeightNum = computed({
  get: () => numOr0(form.font_line_height),
  set: (v: number | undefined) => (form.font_line_height = String(v ?? 0))
});

/** 预览：用与前台同一套拼法（西文 + 中文 + 兜底），保证所见即所得 */
const previewStyle = computed(() => {
  const cjk = CJK_FONTS.find(f => f.key === form.font_cjk) || CJK_FONTS[0];
  const cjkStack = form.font_cjk === "custom" && form.font_cjk_custom?.trim() ? form.font_cjk_custom : cjk.stack;
  const latin = (LATIN_FONTS.find(f => f.key === form.font_latin) || LATIN_FONTS[0]).stack;
  const code = (CODE_FONTS.find(f => f.key === form.font_code) || CODE_FONTS[0]).stack;
  const scale = fontScaleNum.value / 100;
  const size = (fontSizeNum.value || 14) * scale;
  const isSerif = /serif/.test(form.font_cjk) || form.font_cjk === "simsun" || form.font_cjk === "kaiti" || form.font_cjk === "fangsong";
  const fallback = isSerif ? "serif" : "sans-serif";
  const body = `${latin}, ${cjkStack}, ${fallback}`;
  const heading = truthy(form.font_heading_serif)
    ? `Georgia, 'Source Han Serif SC', 'Songti SC', 'SimSun', serif`
    : body;
  return {
    fontFamily: body,
    fontSize: `${size}px`,
    lineHeight: String(lineHeightNum.value || 1.5),
    "--preview-heading": heading,
    "--preview-code": code
  } as Record<string, string>;
});

let baseline: Record<string, unknown> = {};
const load = async () => {
  const { data } = await getSettingsApi();
  Object.keys(form).forEach(k => delete form[k]);
  Object.assign(form, data || {});
  // 保证所有已定义字段存在，避免 v-model 绑定 undefined；
  // 缺键的字段按 FIELD_DEFAULTS 兜底（否则开关显示会与后端实际行为相反）
  allFields.value.forEach(f => {
    if (form[f.key] === undefined || form[f.key] === null || form[f.key] === '') {
      form[f.key] = FIELD_DEFAULTS[f.key] ?? "";
    }
  });
  // 字体字段不在普通表单里（它们有自己的编辑器 UI），单独兜底，
  // 否则 select 绑定 undefined 会显示空白，保存时还会把空串写进库
  FONT_DEFAULTS.forEach(([k, v]) => {
    if (form[k] === undefined || form[k] === null || form[k] === '') form[k] = v;
  });
  baseline = { ...form };
};

const save = async () => {
  saving.value = true;
  try {
    await saveSettingsApi(Object.fromEntries(Object.entries(form).filter(([k, v]) => v !== baseline[k])));
    ElMessage.success("设置已保存");
    await load();
  } finally {
    saving.value = false;
  }
};

const runTest = async (tab: { key: string; test?: TabTest }) => {
  if (!tab.test) return;
  const input = (testInput[tab.key] || "").trim();
  if (tab.test.input && !input) {
    ElMessage.warning("请输入收件邮箱");
    return;
  }
  testing[tab.key] = true;
  try {
    if (tab.key === "mail") {
      await testMailApi(input);
      ElMessage.success("测试邮件已发送，请查收");
    } else if (tab.key === "upload") {
      const { data } = await testImagebedApi();
      ElMessage.success(`图床连接成功（${data?.mode === "token" ? "Token 鉴权" : "游客上传"}）`);
    }
  } catch (e: any) {
    ElMessage.error(e?.message || "测试失败，请检查配置");
  } finally {
    testing[tab.key] = false;
  }
};

/* --------------------------- Redis 缓存状态 --------------------------- */

const cacheStats = ref<any>(null);
const cacheBusy = ref("");

const cacheText = computed(() => {
  const s = cacheStats.value?.redis?.status;
  if (s === "ready") return "Redis 已连接";
  if (s === "disabled") return "Redis 已禁用";
  if (s === "connecting") return "连接中…";
  return "未连接（已降级为直查数据库）";
});

const cacheTone = computed<"success" | "info" | "warning">(() => {
  const s = cacheStats.value?.redis?.status;
  if (s === "ready") return "success";
  if (s === "disabled") return "info";
  return "warning";
});

const cacheCells = computed(() => {
  const r = cacheStats.value?.redis || {};
  const l = cacheStats.value?.local || {};
  const c = cacheStats.value?.counters || {};
  return [
    { label: "地址", value: `${r.host || "-"}:${r.port ?? "-"}` },
    { label: "数据库", value: String(r.db ?? "-") },
    { label: "版本", value: r.version || "—" },
    { label: "内存占用", value: r.usedMemory || "—" },
    { label: "进程内缓存", value: `${l.entries ?? 0} / ${l.max ?? 0}` },
    { label: "命中 / 未命中", value: `${(c.hits || 0) + (c.redisHits || 0)} / ${c.misses || 0}` }
  ];
});

/** 非超管或无缓存权限时静默失败，不影响设置页本身 */
const loadCache = async () => {
  try {
    const res = await getCacheStatsApi();
    cacheStats.value = res?.data || null;
  } catch {
    cacheStats.value = null;
  }
};

const runCache = async (action: "test" | "flush" | "start") => {
  cacheBusy.value = action;
  try {
    const res: any = await cacheActionApi(action);
    ElMessage.success(res?.msg || res?.message || "操作完成");
    await loadCache();
  } catch {
    // 拦截器已提示具体错误
  } finally {
    cacheBusy.value = "";
  }
};

onMounted(() => {
  load();
  loadCache();
});
</script>

<style scoped lang="scss">
/* 设置页排版约定
 * 1. 一个 tab 拆成若干「分组卡片」，标题 + 说明 + 字段，消除一长串无归属的输入框
 * 2. 标签右对齐、固定 140px，控件统一占满内容列，宽度不再五花八门
 * 3. 行高一致：所有控件的垂直节距统一 8px，提示文字贴着控件下方
 * 4. 长文本 / textarea 独占整行，避免右侧空出一大片
 */
.setting-page {
  padding: 16px 20px 0;

  .setting-group {
    /* 880px 是内容盒宽度；这里用 border-box 让「880px」就是肉眼看到的卡片宽度 */
    box-sizing: border-box;
    max-width: 880px;
    padding: 4px 18px 14px;
    margin-bottom: 14px;
    background: var(--el-bg-color);
    border: 1px solid var(--el-border-color-lighter);
    border-radius: 8px;
  }

  .group-title {
    padding: 14px 0 0;
    margin: 0;
    font-size: 14px;
    font-weight: 600;
    line-height: 22px;
    color: var(--el-text-color-primary);
  }

  .group-note {
    margin: 2px 0 6px;
    font-size: 12px;
    line-height: 18px;
    color: var(--el-text-color-secondary);
  }

  .setting-form {
    .el-form-item {
      margin-bottom: 14px;

      &:last-child {
        margin-bottom: 0;
      }
    }

    /* 控件统一占满内容列；数字 / 下拉这类窄控件限个上限，免得整行拉太开 */
    .ctl {
      width: 100%;
    }

    .el-input,
    .el-select,
    .el-input-number {
      width: 100%;
      max-width: 420px;
    }

    .el-input-number,
    .el-color-picker {
      max-width: 180px;
    }

    /* 开关类：右侧留白，视觉上比整行输入框更轻 */
    .el-switch {
      height: 32px;
    }

    /* textarea 独占整行 */
    .is-wide {
      :deep(.el-form-item__content) {
        flex-direction: column;
        align-items: stretch;
      }

      .el-input,
      .el-select {
        max-width: none;
      }
    }

    :deep(.el-textarea__inner) {
      line-height: 1.65;
      border-radius: 6px;
    }
  }

  .field-hint {
    margin: 4px 0 0;
    font-size: 12px;
    line-height: 18px;
    color: var(--el-text-color-secondary);
  }

  /* 自定义代码：等宽字体，行高放宽，便于肉眼比对标签 */
  .code-area :deep(textarea) {
    font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, "Liberation Mono", monospace;
    font-size: 12px;
    line-height: 1.65;
    tab-size: 2;
  }

  /* 自定义代码：高危提示条 */
  .code-warn {
    max-width: 880px;
    padding: 10px 14px;
    margin-bottom: 14px;
    font-size: 12px;
    line-height: 1.6;
    color: var(--el-color-warning-dark-2);
    background: var(--el-color-warning-light-9);
    border: 1px solid var(--el-color-warning-light-5);
    border-radius: 6px;
  }

  /* 连通性测试：与分组卡片同宽，横向一行 */
  .test-bar {
    max-width: 880px;

    .test-line {
      display: flex;
      flex-wrap: wrap;
      gap: 12px;
      align-items: center;

      .el-input {
        width: 100%;
        max-width: 320px;
      }

      .field-hint {
        flex: 1;
        min-width: 200px;
        margin: 0;
      }
    }
  }

  .cache-panel {
    max-width: 880px;
    padding: 12px 14px;
    margin-bottom: 14px;
    background: var(--el-fill-color-lighter);
    border: 1px solid var(--el-border-color-lighter);
    border-radius: 8px;

    .cache-head {
      display: flex;
      flex-wrap: wrap;
      gap: 10px;
      align-items: center;

      .cache-title {
        font-size: 13px;
        font-weight: 600;
      }

      .cache-error {
        width: auto;
        color: var(--el-color-danger);
      }

      .cache-actions {
        display: flex;
        flex-wrap: wrap;
        gap: 8px;
        margin-left: auto;
      }
    }

    .cache-grid {
      display: grid;
      grid-template-columns: repeat(auto-fill, minmax(150px, 1fr));
      gap: 8px;
      margin: 10px 0;

      .cache-cell {
        display: flex;
        flex-direction: column;
        gap: 2px;
        padding: 6px 10px;
        background: var(--el-bg-color);
        border-radius: 4px;
      }

      .cache-label {
        font-size: 12px;
        color: var(--el-text-color-secondary);
      }

      .cache-value {
        font-size: 13px;
        font-weight: 500;
        word-break: break-all;
      }
    }
  }

  /* 字体：和其它 tab 一样是 setting-group 卡片，行内三列：标签 / 控件 / 说明 */
  .font-editor {
    padding-top: 4px;

    .font-row {
      display: grid;
      grid-template-columns: 110px minmax(0, 260px) minmax(0, 1fr);
      gap: 8px 14px;
      align-items: center;
      padding: 8px 0;
      border-bottom: 1px solid var(--el-border-color-lighter);

      &:last-child {
        border-bottom: none;
      }

      label {
        font-size: 14px;
        font-weight: 500;
        color: var(--el-text-color-regular);
      }

      .el-select,
      .el-input,
      .el-slider {
        width: 100%;
      }

      .field-hint.inline {
        margin: 0;
      }

      /* 需要整行的（自定义字体栈）：标签一列，内容占满右侧 */
      &.is-full {
        grid-template-columns: 110px minmax(0, 1fr);
      }

      /* 滑块：中间列给足宽度（滑块 + 数字输入并排），说明仍占最后一列 */
      &.is-slider {
        grid-template-columns: 110px minmax(240px, 300px) minmax(0, 1fr);

        .el-slider {
          display: flex;
          align-items: center;
        }
      }
    }

    .font-preview {
      .preview-box {
        padding: 18px 20px;
        background: var(--el-fill-color-lighter);
        border: 1px solid var(--el-border-color-lighter);
        border-radius: 8px;
      }

      .preview-h {
        margin: 0 0 10px;
        font-family: var(--preview-heading);
        font-size: 20px;
        font-weight: 600;
      }

      .preview-p {
        margin: 0 0 12px;
        line-height: inherit;
      }

      .preview-code {
        padding: 10px 12px;
        margin: 0;
        overflow-x: auto;
        font-family: var(--preview-code);
        font-size: 12.5px;
        line-height: 1.7;
        color: #e8eaf0;
        background: #1e2128;
        border-radius: 6px;
      }
    }
  }

  .save-bar {
    position: sticky;
    bottom: 0;
    z-index: 5;
    display: flex;
    gap: 10px;
    align-items: center;
    max-width: 880px;
    padding: 12px 0;
    background: var(--el-bg-color);
    border-top: 1px solid var(--el-border-color-lighter);
  }

  /* 窄屏：标签置顶，控件占满，三列字体行退成单列 */
  @media (max-width: 768px) {
    padding: 12px 12px 0;

    .setting-group {
      padding: 2px 12px 12px;
    }

    .setting-form {
      :deep(.el-form-item) {
        flex-direction: column;
        align-items: stretch;
      }

      :deep(.el-form-item__label) {
        justify-content: flex-start;
        width: 100% !important;
        height: auto;
        padding: 0 0 6px;
        line-height: 20px;
      }

      :deep(.el-form-item__content) {
        margin-left: 0 !important;
      }

      .el-input,
      .el-select,
      .el-input-number {
        max-width: none;
      }
    }

    .font-editor .font-row {
      grid-template-columns: 1fr;
      gap: 6px;
      align-items: stretch;

      &.is-full,
      &.is-slider {
        grid-template-columns: 1fr;
      }
    }

    .test-bar .test-line .el-input {
      max-width: none;
    }
  }
}
</style>