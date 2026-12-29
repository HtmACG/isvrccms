<template>
  <div class="card page-manage">
    <div class="head">
      <div>
        <h3 class="title">页面管理</h3>
        <p class="desc">
          页面配置与导航栏设置已分开管理：页面配置负责各内置页面的访问路径、开放状态与站点首页；导航栏设置独立配置前台顶部导航的文字、图标、自定义 URL 与嵌套下拉。
        </p>
      </div>
      <div class="head-ops">
        <el-button @click="load">还原</el-button>
        <el-button @click="resetDefaults">{{ activeTab === 'nav' ? '恢复默认导航' : '恢复默认页面' }}</el-button>
        <el-button type="primary" :loading="saving" @click="savePrimary">{{ activeTab === 'nav' ? '保存导航栏设置' : '保存页面配置' }}</el-button>
      </div>
    </div>

    <el-alert v-if="error" type="error" :closable="false" show-icon :title="error" class="mb14" />

    <el-tabs v-model="activeTab" class="pm-tabs">
      <!-- ======================= 页面配置 ======================= -->
      <el-tab-pane label="页面配置" name="pages">
        <div class="home-box">
          <span class="home-label">站点首页</span>
          <div class="home-form">
            <el-select v-model="homeKey" class="w260">
              <el-option v-for="p in homeablePages" :key="p.key" :label="p.label" :value="p.key" />
            </el-select>
            <span class="field-hint">
              选中后访客打开站点根路径 <code>/</code> 看到的就是该页面内容（地址保持不变）。
              例：选「图文瀑布流」把图文设为首页。
            </span>
          </div>
        </div>

        <el-table :data="rows" border class="mt14" row-key="key">
          <el-table-column label="页面" width="220">
            <template #default="{ row }">
              <div class="cell-name">
                <span>{{ row.label }}</span>
                <el-tag v-if="row.key === homeKey" size="small" type="success" effect="plain">首页</el-tag>
              </div>
              <div class="cell-note">{{ row.note }}</div>
            </template>
          </el-table-column>

          <el-table-column label="访问路径" min-width="280">
            <template #default="{ row }">
              <el-input v-model="row.path" :disabled="!row.editable" placeholder="/path" class="path-input">
                <template #prepend>{{ origin }}</template>
              </el-input>
              <span v-if="!row.editable" class="field-hint">
                {{ row.dynamic ? "动态路由，前缀固定" : "系统入口，路径固定为 /" }}
              </span>
              <span v-else-if="pathError(row as PageRow)" class="path-error">{{ pathError(row as PageRow) }}</span>
            </template>
          </el-table-column>

          <el-table-column label="开放" width="110" align="center">
            <template #default="{ row }">
              <div class="cell-switch">
                <el-switch v-model="row.enabled" :disabled="!row.disableable || row.key === homeKey" />
              </div>
              <div class="cell-note">{{ !row.disableable ? "系统入口" : row.key === homeKey ? "首页不可关" : row.enabled ? "已开放" : "已关闭" }}</div>
            </template>
          </el-table-column>

          <el-table-column label="设为首页" width="100" align="center">
            <template #default="{ row }">
              <div class="cell-switch">
                <el-radio v-model="homeKey" :value="row.key" :disabled="!row.homeable || !row.enabled">
                  <span class="sr-only">设为首页</span>
                </el-radio>
              </div>
              <div class="cell-note">{{ !row.homeable ? "不支持" : homeKey === row.key ? "当前首页" : "" }}</div>
            </template>
          </el-table-column>

          <el-table-column label="操作" width="110" align="center">
            <template #default="{ row }">
              <el-button link type="primary" :disabled="!row.editable" @click="row.path = row.defaultPath">恢复默认</el-button>
            </template>
          </el-table-column>
        </el-table>

        <div class="tips">
          <p><b>路径规则</b>：必须以 <code>/</code> 开头，只允许小写字母、数字、<code>-</code> <code>_</code> <code>/</code>；不能与已有页面重复，也不能占用 <code>/admin</code>、<code>/api</code> 等系统路径。</p>
          <p><b>旧地址</b>：改动路径后，原地址会自动 308 跳到新地址，老链接与搜索引擎收录不会失效。</p>
          <p><b>关闭页面</b>：关闭后直接访问会显示「暂未开放」并引导回首页，数据不会被删除。</p>
          <p><b>留言墙</b>：还受「页面设置 → 匿名墙」开关约束，两处都开启才会显示。</p>
          <p><b>导航栏</b>：顶部导航文字、图标、自定义 URL 与嵌套下拉已拆分到上方「导航栏设置」页签独立配置；页面改路径不会再强制改动导航项。</p>
        </div>

        <div class="save-bar">
          <el-button type="primary" :loading="saving" @click="savePages">保存页面配置</el-button>
          <el-button @click="load">还原</el-button>
        </div>
      </el-tab-pane>

      <!-- ======================= 导航栏设置 ======================= -->
      <el-tab-pane label="导航栏设置" name="nav">
        <div class="nav-toolbar">
          <div class="nav-toolbar-text">
            <span class="nav-toolbar-title">顶部导航栏</span>
            <span class="field-hint inline">
              导航项由管理员自由添加：自定义文字、图标与 URL，不再绑定指定页面；支持添加子项形成多级下拉菜单（最多 3 级、共 60 项）。
            </span>
          </div>
          <div class="nav-toolbar-ops">
            <el-button @click="expandAllNav">展开全部</el-button>
            <el-button type="primary" plain @click="openAddNav()">添加导航项</el-button>
          </div>
        </div>

        <el-table
          :key="navTableKey"
          :data="navItems"
          border
          class="mt14 nav-table"
          row-key="id"
          default-expand-all
          :tree-props="{ children: 'children' }"
          empty-text="还没有导航项，点击「添加导航项」开始配置"
        >
          <el-table-column label="导航项（图标 + 文字）" min-width="280">
            <template #default="{ row }">
              <div class="nav-cell">
                <span class="nav-icon-preview">{{ iconLabel(row.icon) || "—" }}</span>
                <div class="nav-cell-main">
                  <span class="nav-label">{{ row.label }}</span>
                  <span v-if="row.children?.length" class="cell-note block">下拉菜单 · {{ countChildren(row as NavItemState) }} 个子项</span>
                </div>
              </div>
            </template>
          </el-table-column>

          <el-table-column label="自定义 URL" min-width="260">
            <template #default="{ row }">
              <code v-if="row.url" class="nav-url">{{ row.url }}</code>
              <span v-else class="cell-note">纯下拉（点击展开子项）</span>
              <div v-if="row.url" class="cell-note">{{ urlTypeLabel(row.url) }}</div>
            </template>
          </el-table-column>

          <el-table-column label="导航小标" width="170">
            <template #default="{ row }">
              <el-tag
                v-if="row.badge && (row.badge.text || row.badge.icon)"
                size="small"
                effect="dark"
                :color="row.badge.color"
                class="badge-preview"
              >
                {{ previewText(row.badge) }}
              </el-tag>
              <span v-else class="cell-note">—</span>
            </template>
          </el-table-column>

          <el-table-column label="操作" width="310" align="center">
            <template #default="{ row }">
              <el-button link type="primary" :disabled="!canAddChild(row as NavItemState)" @click="openAddNav(row as NavItemState)">添加子项</el-button>
              <el-button link type="primary" @click="openEditNav(row as NavItemState)">编辑</el-button>
              <el-button link :disabled="isFirstSibling(row.id)" @click="moveNav(row.id, -1)">上移</el-button>
              <el-button link :disabled="isLastSibling(row.id)" @click="moveNav(row.id, 1)">下移</el-button>
              <el-button link type="danger" @click="removeNav(row as NavItemState)">删除</el-button>
            </template>
          </el-table-column>
        </el-table>

        <div class="tips">
          <p><b>文字与图标</b>：文字最多 16 字；图标可选，桌面顶部导航与移动端抽屉导航都会显示。</p>
          <p><b>自定义 URL</b>：站内地址以 <code>/</code> 开头（如 <code>/articles</code>）；站外地址以 <code>http://</code> 或 <code>https://</code> 开头；页内锚点以 <code>#</code> 开头；有子项的导航项可留空 URL 作纯下拉父级。</p>
          <p><b>嵌套下拉</b>：给任意导航项点「添加子项」即可生成下拉菜单，最多 3 级；点击父级可展开，二级及以下支持继续嵌套。</p>
          <p><b>下拉阴影</b>：前台每个下拉面板（含二级子菜单与移动端展开的分组）都带独立阴影，便于区分层级。</p>
          <p><b>导航小标</b>：可选的右上角小标签（文字 ≤4 字，可配图标与颜色），随导航项一起保存。</p>
        </div>

        <div class="save-bar">
          <el-button type="primary" :loading="saving" @click="saveNav">保存导航栏设置</el-button>
          <el-button @click="load">还原</el-button>
        </div>
      </el-tab-pane>
    </el-tabs>

    <!-- 导航项编辑弹窗 -->
    <el-dialog v-model="navDialog" :title="navDialogTitle" width="580px" append-to-body>
      <el-form label-width="86px" class="nav-form">
        <el-form-item label="显示文字" required>
          <el-input v-model="navDraft.label" maxlength="16" show-word-limit placeholder="例如：首页、社区、友情链接" />
        </el-form-item>
        <el-form-item label="图标">
          <el-select v-model="navDraft.icon" clearable placeholder="无图标（不显示）" class="w-full">
            <el-option label="无图标" value="" />
            <el-option v-for="ic in NAV_ICONS" :key="ic.value" :label="`${ic.label}（${ic.value}）`" :value="ic.value" />
          </el-select>
        </el-form-item>
        <el-form-item label="自定义 URL" :required="!editingHasChildren">
          <el-input v-model="navDraft.url" placeholder="/articles 或 https://example.com" />
          <p class="field-hint form-hint">
            {{ editingHasChildren ? "该项已有子项，会作为下拉菜单展开；URL 可留空作纯下拉父级，填写后下拉顶部会出现直达入口。" : "站内以 / 开头；站外以 http(s):// 开头；锚点以 # 开头。" }}
          </p>
          <p v-if="navDraftError" class="path-error">{{ navDraftError }}</p>
        </el-form-item>
        <el-divider content-position="left">导航小标（可选）</el-divider>
        <el-form-item label="显示小标">
          <el-switch v-model="navDraft.badgeOn" />
          <span class="field-hint inline">关闭后该导航项不显示小标签</span>
        </el-form-item>
        <template v-if="navDraft.badgeOn">
          <el-form-item label="小标文字">
            <el-input v-model="navDraft.badgeText" maxlength="4" show-word-limit placeholder="≤4 字，可留空只显示图标" class="w200" />
          </el-form-item>
          <el-form-item label="小标图标">
            <el-select v-model="navDraft.badgeIcon" class="w200" placeholder="无图标">
              <el-option label="无图标" value="" />
              <el-option v-for="ic in BADGE_ICONS" :key="ic.value" :label="ic.label" :value="ic.value" />
            </el-select>
          </el-form-item>
          <el-form-item label="小标颜色">
            <el-select v-model="navDraft.badgeColor" class="w200">
              <el-option v-for="c in BADGE_COLORS" :key="c.value" :label="c.label" :value="c.value">
                <span class="color-dot" :style="{ background: c.value }" />{{ c.label }}
              </el-option>
            </el-select>
          </el-form-item>
          <el-form-item label="预览">
            <el-tag v-if="navDraft.badgeText || navDraft.badgeIcon" size="small" effect="dark" :color="navDraft.badgeColor" class="badge-preview">
              {{ previewText({ text: navDraft.badgeText, color: navDraft.badgeColor, icon: navDraft.badgeIcon }) }}
            </el-tag>
            <span v-else class="field-hint inline">文字与图标都留空时不显示</span>
          </el-form-item>
        </template>
      </el-form>
      <template #footer>
        <el-button @click="navDialog = false">取消</el-button>
        <el-button type="primary" @click="confirmNav">确定</el-button>
      </template>
    </el-dialog>
  </div>
</template>

<script setup lang="ts" name="systemPageManage">
import { ElMessage, ElMessageBox } from "element-plus";
import { computed, onMounted, reactive, ref } from "vue";

import { getSettingsApi, saveSettingsApi } from "@/api/modules/cms";

/**
 * 页面管理：
 * - 页面配置：settings.page_config（JSON）+ settings.home_page
 * - 导航栏设置：settings.nav_config（JSON 数组，自定义文字 / 图标 / URL / 嵌套 children）
 *
 * 导航栏与页面配置拆成两个页签独立保存；导航项不再绑定内置页面 key，
 * 支持自定义 URL、可选图标文字、最多 3 级嵌套下拉、以及每项可选的右上角小徽标。
 *
 * META / NAV_ICONS / BADGE_ICONS 需与后端 src/lib/pages.ts、src/lib/nav-config.ts 同步。
 * 后台是独立 Vue 工程，不能直接 import Next 侧的 TS 模块，改动任何一边都要同步另一边。
 */

interface NavBadgeState {
  text: string;
  color: string;
  icon: string;
}

interface NavItemState {
  id: string;
  label: string;
  icon?: string;
  url: string;
  badge?: NavBadgeState;
  children?: NavItemState[];
}

interface PageRow {
  key: string;
  label: string;
  note: string;
  path: string;
  defaultPath: string;
  enabled: boolean;
  editable: boolean;
  dynamic?: boolean;
  disableable: boolean;
  homeable: boolean;
}

/** 导航图标白名单：必须与 src/lib/nav-config.ts 的 NAV_ICON_OPTIONS 及 src/lib/nav.ts 的 NAV_ICON_MAP 同步 */
const NAV_ICONS = [
  { value: "home", label: "首页" },
  { value: "image", label: "图文" },
  { value: "file-text", label: "文章" },
  { value: "video", label: "视频" },
  { value: "message-square", label: "留言 / 消息" },
  { value: "pen-line", label: "创作" },
  { value: "search", label: "搜索" },
  { value: "bell", label: "通知" },
  { value: "settings", label: "设置" },
  { value: "user", label: "用户" },
  { value: "users", label: "成员" },
  { value: "link", label: "链接" },
  { value: "external-link", label: "外链" },
  { value: "folder", label: "文件夹 / 分组" },
  { value: "layout-grid", label: "宫格" },
  { value: "star", label: "星星" },
  { value: "heart", label: "爱心" },
  { value: "bookmark", label: "收藏" },
  { value: "book-open", label: "阅读" },
  { value: "flame", label: "火焰" },
  { value: "zap", label: "闪电" },
  { value: "gift", label: "礼物" },
  { value: "crown", label: "皇冠" },
  { value: "sparkles", label: "星芒" },
  { value: "globe", label: "地球 / 站点" },
  { value: "tag", label: "标签" },
  { value: "shield", label: "安全" },
  { value: "mail", label: "邮件" },
  { value: "map-pin", label: "地点" },
  { value: "info", label: "信息" },
  { value: "music", label: "音乐" },
  { value: "rss", label: "订阅" }
];

const BADGE_ICONS = [
  { value: "flame", label: "火焰" },
  { value: "sparkles", label: "星芒" },
  { value: "star", label: "星星" },
  { value: "zap", label: "闪电" },
  { value: "gift", label: "礼物" },
  { value: "crown", label: "皇冠" },
  { value: "heart", label: "爱心" },
  { value: "message", label: "气泡" }
];
const BADGE_COLORS = [
  { value: "#1e80ff", label: "掘金蓝" },
  { value: "#ff2442", label: "红" },
  { value: "#f59e0b", label: "橙" },
  { value: "#3b82f6", label: "蓝" },
  { value: "#10b981", label: "绿" },
  { value: "#8b5cf6", label: "紫" },
  { value: "#ec4899", label: "粉" }
];

const META: Omit<PageRow, "path" | "enabled">[] = [
  { key: "home", label: "首页（社区聚合流）", note: "站点根路径，内容随「站点首页」切换", defaultPath: "/", editable: false, disableable: false, homeable: true },
  { key: "explore", label: "图文瀑布流", note: "图片内容浏览入口，最常被设为首页", defaultPath: "/explore", editable: true, disableable: true, homeable: true },
  { key: "articles", label: "文章频道", note: "长文列表与筛选", defaultPath: "/articles", editable: true, disableable: true, homeable: true },
  { key: "videos", label: "视频频道", note: "视频列表", defaultPath: "/videos", editable: true, disableable: true, homeable: true },
  { key: "bottle", label: "留言墙", note: "匿名留言墙，另受「匿名墙」开关约束", defaultPath: "/bottle", editable: true, disableable: true, homeable: true },
  { key: "content", label: "创作者中心", note: "投稿入口落地页", defaultPath: "/content", editable: true, disableable: true, homeable: false },
  { key: "chat", label: "私信 / 通知", note: "移动端底部「消息」与头部私信入口", defaultPath: "/chat", editable: true, disableable: true, homeable: false },
  { key: "mine", label: "我的", note: "移动端底部导航「我的」", defaultPath: "/mine", editable: true, disableable: true, homeable: false },
  { key: "search", label: "搜索结果", note: "头部搜索框落地页", defaultPath: "/search", editable: true, disableable: true, homeable: false },
  { key: "notifications", label: "通知中心", note: "通知抽屉的「查看全部」", defaultPath: "/notifications", editable: true, disableable: true, homeable: false },
  { key: "settings", label: "账号设置", note: "含协议 / 实名 / 举报子页", defaultPath: "/settings", editable: true, disableable: true, homeable: false },
  { key: "article", label: "文章详情", note: "动态路由 /article/[slug]", defaultPath: "/article", editable: false, dynamic: true, disableable: true, homeable: false },
  { key: "work", label: "图文详情", note: "动态路由 /work/[slug]", defaultPath: "/work", editable: false, dynamic: true, disableable: true, homeable: false },
  { key: "detail", label: "帖子 / 视频详情", note: "动态路由 /detail/[id]", defaultPath: "/detail", editable: false, dynamic: true, disableable: true, homeable: false }
];

/** 与 src/lib/pages.ts 的 RESERVED_PATHS 保持一致 */
const RESERVED = [
  "/admin", "/api", "/uploads", "/brand", "/_next", "/static", "/favicon.ico", "/robots.txt", "/sitemap.xml",
  "/login", "/register", "/forgot-password", "/403", "/404", "/500"
];

/** 旧版默认导航（仅在尚未保存 nav_config 时用于生成初始编辑数据，与后端 defaultNavConfig 口径一致） */
const DEFAULT_NAV_ITEMS: { key: string; label: string; icon: string }[] = [
  { key: "home", label: "首页", icon: "home" },
  { key: "explore", label: "图文瀑布流", icon: "image" },
  { key: "articles", label: "文章频道", icon: "file-text" },
  { key: "videos", label: "视频频道", icon: "video" },
  { key: "bottle", label: "留言墙", icon: "message-square" },
  { key: "content", label: "创作者中心", icon: "pen-line" }
];

const MAX_NAV_DEPTH = 3;
const MAX_NAV_ITEMS = 60;

const activeTab = ref<"pages" | "nav">("pages");
const rows = ref<PageRow[]>([]);
const homeKey = ref("home");
const saving = ref(false);
const error = ref("");
const origin = computed(() => (typeof window === "undefined" ? "" : window.location.origin));
const legacyBadges = ref<Record<string, any>>({});

/* ------------------------- 页面配置逻辑 ------------------------- */

const homeablePages = computed(() =>
  rows.value.filter(r => r.homeable).map(r => ({ key: r.key, label: `${r.label}（${r.path}）` }))
);

function pathError(row: PageRow): string {
  const p = (row.path || "").trim();
  if (!row.editable) return "";
  if (!p.startsWith("/")) return "必须以 / 开头";
  if (p.length > 1 && p.endsWith("/")) return "不要以 / 结尾";
  if (/\s/.test(p)) return "不能包含空格";
  if (p !== "/" && !/^\/[a-z0-9\-_/]+$/.test(p)) return "只允许小写字母、数字、- _ /";
  if (RESERVED.some(r => p === r || p.startsWith(`${r}/`))) return "系统保留路径";
  if (p.includes("//")) return "不能出现连续斜杠";
  return "";
}

function resetPageDefaults() {
  rows.value = META.map(m => ({ ...m, path: m.defaultPath, enabled: true }));
  homeKey.value = "home";
  ElMessage.success("已恢复默认页面配置（点保存后生效）");
}

const savePages = async () => {
  error.value = "";
  const seen = new Map<string, string>();
  for (const row of rows.value) {
    const p = (row.path || "").trim();
    const bad = pathError(row);
    if (bad) {
      error.value = `「${row.label}」的路径有问题：${bad}`;
      return;
    }
    const other = seen.get(p);
    if (other) {
      error.value = `路径 ${p} 被「${other}」和「${row.label}」同时占用`;
      return;
    }
    seen.set(p, row.label);
  }
  const home = rows.value.find(r => r.key === homeKey.value);
  if (!home) {
    error.value = "站点首页选择无效";
    return;
  }
  if (!home.enabled) {
    error.value = `「${home.label}」已关闭，不能作为站点首页`;
    return;
  }
  if (homeKey.value !== "home" && !home.homeable) {
    error.value = "该页面不支持设为首页";
    return;
  }

  saving.value = true;
  try {
    const config: Record<string, { path: string; enabled: boolean }> = {};
    rows.value.forEach(r => (config[r.key] = { path: (r.path || "").trim(), enabled: r.enabled }));
    await saveSettingsApi({
      page_config: JSON.stringify(config),
      home_page: homeKey.value
    });
    ElMessage.success("页面配置已保存，路径在重新构建并通过宝塔重启后生效");
    await load();
  } catch (e: any) {
    error.value = e?.message || "保存失败";
  } finally {
    saving.value = false;
  }
};

/* ------------------------- 导航栏设置逻辑 ------------------------- */

const navItems = ref<NavItemState[]>([]);
const navTableKey = ref(0);
const navDialog = ref(false);
const navEditingId = ref<string | null>(null);
const navParentId = ref<string | null>(null);
const editingHasChildren = ref(false);
const navDraftError = ref("");
const navDraft = reactive({
  label: "",
  icon: "",
  url: "",
  badgeOn: false,
  badgeText: "",
  badgeColor: "#1e80ff",
  badgeIcon: ""
});

const navDialogTitle = computed(() => {
  if (navEditingId.value) return "编辑导航项";
  return navParentId.value ? "添加子导航项" : "添加导航项";
});

function newNavId(): string {
  return `nav-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
}

function iconLabel(value?: string): string {
  if (!value) return "";
  return NAV_ICONS.find(i => i.value === value)?.label || value;
}

function previewText(b: { text?: string; icon?: string; color?: string }): string {
  const icon = BADGE_ICONS.find(i => i.value === b.icon)?.label || "";
  return [icon, (b.text || "").trim()].filter(Boolean).join(" ");
}

function urlTypeLabel(url: string): string {
  if (/^https?:\/\//i.test(url)) return "外部链接";
  if (url.startsWith("#")) return "页内锚点";
  return "站内地址";
}

function normalizeClientUrl(raw: string): string | null {
  const url = (raw || "").trim();
  if (!url) return "";
  if (url.length > 500 || /\s/.test(url)) return null;
  if (url.startsWith("#")) return /^#[\w\-]*$/.test(url) ? url : null;
  if (/^https?:\/\//i.test(url)) {
    try {
      const parsed = new URL(url);
      return parsed.hostname ? url : null;
    } catch {
      return null;
    }
  }
  if (url.startsWith("/")) {
    if (url.startsWith("//") || url.includes("..")) return null;
    return url;
  }
  return null;
}

function sanitizeBadge(raw: any): NavBadgeState | undefined {
  if (!raw || typeof raw !== "object") return undefined;
  const text = typeof raw.text === "string" ? raw.text.trim().slice(0, 4) : "";
  const icon = BADGE_ICONS.some(i => i.value === raw.icon) ? String(raw.icon) : "";
  if (!text && !icon) return undefined;
  const color = /^#[0-9a-fA-F]{6}$/.test(raw.color || "") ? raw.color : "#1e80ff";
  return { text, icon, color };
}

/** 读取 nav_config 并做基础收敛，避免旧数据/脏数据让编辑表格报错 */
function normalizeClientNav(raw: any, depth = 0): NavItemState[] {
  if (!Array.isArray(raw) || depth >= MAX_NAV_DEPTH) return [];
  const out: NavItemState[] = [];
  for (const item of raw) {
    if (!item || typeof item !== "object") continue;
    const label = typeof item.label === "string" ? item.label.trim().slice(0, 16) : "";
    if (!label) continue;
    const children = depth + 1 < MAX_NAV_DEPTH ? normalizeClientNav(item.children, depth + 1) : [];
    const url = typeof item.url === "string" ? item.url.trim() : "";
    if (!url && !children.length) continue;
    const icon = NAV_ICONS.some(i => i.value === item.icon) ? String(item.icon) : "";
    const badge = sanitizeBadge(item.badge);
    out.push({
      id: typeof item.id === "string" && item.id ? item.id : newNavId(),
      label,
      ...(icon ? { icon } : {}),
      url,
      ...(badge ? { badge } : {}),
      ...(children.length ? { children } : {})
    });
    if (out.length >= MAX_NAV_ITEMS) break;
  }
  return out;
}

/** 未保存过 nav_config 时：按当前页面配置 + 旧 nav_badges 生成初始导航数据 */
function buildDefaultNav(): NavItemState[] {
  const out: NavItemState[] = [];
  for (const m of DEFAULT_NAV_ITEMS) {
    const row = rows.value.find(r => r.key === m.key);
    if (m.key !== "home" && row && !row.enabled) continue;
    if (m.key === "home" && homeKey.value !== "home") continue;
    const url = m.key === "home" ? "/" : (row?.path || `/${m.key}`);
    const legacy = legacyBadges.value?.[m.key] ?? legacyBadges.value?.[url];
    const badge = sanitizeBadge(legacy);
    out.push({
      id: `page-${m.key}`,
      label: m.label,
      icon: m.icon,
      url,
      ...(badge ? { badge } : {})
    });
  }
  return out;
}

function resetNavDefaults() {
  navItems.value = buildDefaultNav();
  navTableKey.value += 1;
  ElMessage.success("已恢复默认导航（点保存后生效）");
}

function findNav(items: NavItemState[], id: string): NavItemState | null {
  for (const item of items) {
    if (item.id === id) return item;
    const hit = item.children && findNav(item.children, id);
    if (hit) return hit;
  }
  return null;
}

function siblingInfo(items: NavItemState[], id: string): { list: NavItemState[]; index: number } | null {
  const idx = items.findIndex(i => i.id === id);
  if (idx >= 0) return { list: items, index: idx };
  for (const item of items) {
    if (!item.children?.length) continue;
    const hit = siblingInfo(item.children, id);
    if (hit) return hit;
  }
  return null;
}

function depthOfNav(id: string, items: NavItemState[] = navItems.value, depth = 0): number {
  for (const item of items) {
    if (item.id === id) return depth;
    if (item.children?.length) {
      const d = depthOfNav(id, item.children, depth + 1);
      if (d >= 0) return d;
    }
  }
  return -1;
}

function canAddChild(row: NavItemState): boolean {
  const d = depthOfNav(row.id);
  return d >= 0 && d + 1 < MAX_NAV_DEPTH && countAllNav() < MAX_NAV_ITEMS;
}

function countChildren(row: NavItemState): number {
  return (row.children || []).reduce((n, child) => n + 1 + countChildren(child), 0);
}

function countAllNav(items: NavItemState[] = navItems.value): number {
  return items.reduce((n, item) => n + 1 + countAllNav(item.children || []), 0);
}

function isFirstSibling(id: string): boolean {
  const info = siblingInfo(navItems.value, id);
  return !info || info.index <= 0;
}
function isLastSibling(id: string): boolean {
  const info = siblingInfo(navItems.value, id);
  return !info || info.index >= info.list.length - 1;
}

function moveNav(id: string, dir: -1 | 1) {
  const info = siblingInfo(navItems.value, id);
  if (!info) return;
  const next = info.index + dir;
  if (next < 0 || next >= info.list.length) return;
  const [item] = info.list.splice(info.index, 1);
  info.list.splice(next, 0, item);
  navTableKey.value += 1;
}

async function removeNav(row: NavItemState) {
  try {
    await ElMessageBox.confirm(
      row.children?.length ? `确定删除导航项「${row.label}」吗？其下 ${countChildren(row)} 个子项会一并删除。` : `确定删除导航项「${row.label}」吗？`,
      "删除导航项",
      { type: "warning", confirmButtonText: "删除", cancelButtonText: "取消" }
    );
  } catch {
    return;
  }
  const info = siblingInfo(navItems.value, row.id);
  if (info) info.list.splice(info.index, 1);
  navTableKey.value += 1;
}

function expandAllNav() {
  navTableKey.value += 1;
}

function openAddNav(parent?: NavItemState) {
  navEditingId.value = null;
  navParentId.value = parent?.id || null;
  editingHasChildren.value = false;
  navDraftError.value = "";
  Object.assign(navDraft, { label: "", icon: parent?.children?.length ? "folder" : "", url: "", badgeOn: false, badgeText: "", badgeColor: "#1e80ff", badgeIcon: "" });
  navDialog.value = true;
}

function openEditNav(row: NavItemState) {
  navEditingId.value = row.id;
  navParentId.value = null;
  editingHasChildren.value = Boolean(row.children?.length);
  navDraftError.value = "";
  Object.assign(navDraft, {
    label: row.label,
    icon: row.icon || "",
    url: row.url || "",
    badgeOn: Boolean(row.badge && (row.badge.text || row.badge.icon)),
    badgeText: row.badge?.text || "",
    badgeColor: row.badge?.color || "#1e80ff",
    badgeIcon: row.badge?.icon || ""
  });
  navDialog.value = true;
}

function confirmNav() {
  navDraftError.value = "";
  const label = navDraft.label.trim().replace(/\s+/g, " ").slice(0, 16);
  if (!label) {
    navDraftError.value = "请填写显示文字";
    return;
  }
  const editingItem = navEditingId.value ? findNav(navItems.value, navEditingId.value) : null;
  const hasChildren = Boolean(editingItem?.children?.length);
  const url = normalizeClientUrl(navDraft.url);
  if (url === null) {
    navDraftError.value = "URL 格式不正确：站内以 / 开头，站外以 http(s):// 开头，锚点以 # 开头，且不能包含空格或 ..";
    return;
  }
  if (!url && !hasChildren) {
    navDraftError.value = "没有子项的导航项必须填写可跳转的 URL";
    return;
  }
  let badge: NavBadgeState | undefined;
  if (navDraft.badgeOn) {
    const text = navDraft.badgeText.trim().slice(0, 4);
    const icon = navDraft.badgeIcon || "";
    if (text || icon) badge = { text, icon, color: navDraft.badgeColor };
  }
  const next: NavItemState = {
    id: editingItem?.id || newNavId(),
    label,
    ...(navDraft.icon ? { icon: navDraft.icon } : {}),
    url,
    ...(badge ? { badge } : {}),
    ...(hasChildren ? { children: editingItem!.children } : {})
  };

  if (editingItem) {
    const info = siblingInfo(navItems.value, editingItem.id);
    if (info) info.list.splice(info.index, 1, next);
  } else if (navParentId.value) {
    const parent = findNav(navItems.value, navParentId.value);
    if (!parent) {
      navDraftError.value = "父级导航项不存在，请刷新重试";
      return;
    }
    if (!parent.children) parent.children = [];
    parent.children.push(next);
  } else {
    if (countAllNav() >= MAX_NAV_ITEMS) {
      navDraftError.value = `导航项总数不能超过 ${MAX_NAV_ITEMS} 项`;
      return;
    }
    navItems.value.push(next);
  }
  navDialog.value = false;
  navTableKey.value += 1;
}

/** 保存前递归校验：文字、URL、总项数；返回第一条人话错误 */
function validateNav(items: NavItemState[], depth = 0, state = { count: 0 }): string | null {
  for (const item of items) {
    state.count += 1;
    if (state.count > MAX_NAV_ITEMS) return `导航项总数不能超过 ${MAX_NAV_ITEMS} 项`;
    if (!item.label.trim()) return "导航项显示文字不能为空";
    if (depth >= MAX_NAV_DEPTH) return "导航嵌套最多支持 3 级";
    const url = normalizeClientUrl(item.url);
    if (url === null) return `「${item.label}」的 URL 格式不正确`;
    if (!url && !item.children?.length) return `「${item.label}」没有子项，必须填写 URL`;
    if (item.children?.length) {
      const err = validateNav(item.children, depth + 1, state);
      if (err) return err;
    }
  }
  return null;
}

const saveNav = async () => {
  error.value = "";
  if (!navItems.value.length) {
    error.value = "请至少添加一个导航项";
    activeTab.value = "nav";
    return;
  }
  const bad = validateNav(navItems.value);
  if (bad) {
    error.value = bad;
    activeTab.value = "nav";
    return;
  }
  saving.value = true;
  try {
    await saveSettingsApi({ nav_config: JSON.stringify(navItems.value) });
    ElMessage.success("导航栏设置已保存，前台刷新即生效");
    await load();
  } catch (e: any) {
    error.value = e?.message || "保存失败";
  } finally {
    saving.value = false;
  }
};

/* ------------------------- 通用加载 / 顶部操作 ------------------------- */

const savePrimary = () => (activeTab.value === "nav" ? saveNav() : savePages());
const resetDefaults = () => (activeTab.value === "nav" ? resetNavDefaults() : resetPageDefaults());

const load = async () => {
  error.value = "";
  const { data } = await getSettingsApi();
  let parsed: any = {};
  try {
    parsed = JSON.parse(data?.page_config || "{}");
  } catch {
    parsed = {};
  }
  let badges: any = {};
  try {
    badges = JSON.parse(data?.nav_badges || "{}");
  } catch {
    badges = {};
  }
  legacyBadges.value = badges || {};
  rows.value = META.map(m => {
    const item = parsed?.[m.key];
    const path = typeof item?.path === "string" && item.path ? item.path : m.defaultPath;
    return {
      ...m,
      path,
      enabled: m.disableable ? item?.enabled !== false : true
    };
  });
  homeKey.value = String(data?.home_page || "home");
  if (!rows.value.some(r => r.key === homeKey.value && r.homeable)) homeKey.value = "home";

  let navRaw: any = null;
  const rawNav = data?.nav_config;
  if (typeof rawNav === "string" && rawNav.trim()) {
    try {
      navRaw = JSON.parse(rawNav);
    } catch {
      navRaw = null;
    }
  }
  if (Array.isArray(navRaw)) navItems.value = normalizeClientNav(navRaw);
  else navItems.value = buildDefaultNav();
  navTableKey.value += 1;
};

onMounted(load);
</script>

<style scoped lang="scss">
.page-manage {
  padding: 16px 20px;

  .head {
    display: flex;
    gap: 12px;
    align-items: flex-start;
    justify-content: space-between;
    padding-bottom: 12px;
    border-bottom: 1px solid var(--el-border-color-lighter);

    .title {
      margin: 0;
      font-size: 16px;
      font-weight: 600;
    }
    .desc {
      margin: 6px 0 0;
      font-size: 12px;
      line-height: 20px;
      color: var(--el-text-color-secondary);
    }
    .head-ops {
      flex: none;
      display: flex;
      gap: 8px;
    }
  }

  .pm-tabs {
    :deep(.el-tabs__header) {
      margin-bottom: 0;
    }
    :deep(.el-tabs__item) {
      font-size: 14px;
      font-weight: 600;
    }
  }

  .home-box {
    display: grid;
    grid-template-columns: auto minmax(0, 1fr);
    gap: 10px 12px;
    align-items: center;
    padding: 12px 14px;
    margin-top: 14px;
    border: 1px solid var(--el-color-primary-light-7);
    border-radius: 6px;
    background: var(--el-color-primary-light-9);

    .home-label {
      font-weight: 600;
      white-space: nowrap;
    }
    .home-form {
      grid-column: 1 / -1;
      display: flex;
      flex-wrap: wrap;
      gap: 10px;
      align-items: center;
    }
    .field-hint {
      flex: 1;
      min-width: 240px;
      margin: 0;
    }
  }

  .nav-toolbar {
    display: flex;
    gap: 12px;
    align-items: center;
    justify-content: space-between;
    padding: 12px 14px;
    margin-top: 14px;
    border: 1px solid var(--el-border-color-lighter);
    border-radius: 6px;
    background: var(--el-fill-color-lighter);

    .nav-toolbar-text {
      display: flex;
      flex-wrap: wrap;
      gap: 6px 10px;
      align-items: baseline;
      min-width: 0;
    }
    .nav-toolbar-title {
      font-size: 13px;
      font-weight: 600;
      white-space: nowrap;
    }
    .nav-toolbar-ops {
      flex: none;
      display: flex;
      gap: 8px;
    }
  }

  .cell-name {
    display: flex;
    gap: 6px;
    align-items: center;
    font-weight: 500;
  }
  .cell-note {
    margin-top: 2px;
    font-size: 11px;
    line-height: 16px;
    color: var(--el-text-color-secondary);

    &.warn {
      color: var(--el-color-warning);
    }
    &.block {
      display: block;
    }
  }
  .cell-switch {
    display: flex;
    align-items: center;
    justify-content: center;
    min-height: 24px;
  }
  .path-input {
    width: 100%;
  }
  .path-error {
    font-size: 11px;
    color: var(--el-color-danger);
  }
  .field-hint {
    font-size: 11px;
    line-height: 18px;
    color: var(--el-text-color-secondary);

    &.inline {
      flex: 1;
      min-width: 0;
      margin: 0;
    }
    &.warn {
      color: var(--el-color-warning);
    }
  }

  .nav-cell {
    display: flex;
    gap: 10px;
    align-items: center;
    min-width: 0;
  }
  .nav-icon-preview {
    flex: none;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    min-width: 64px;
    padding: 2px 6px;
    font-size: 11px;
    line-height: 18px;
    color: var(--el-text-color-secondary);
    background: var(--el-fill-color);
    border-radius: 4px;
  }
  .nav-cell-main {
    min-width: 0;
  }
  .nav-label {
    font-weight: 500;
    word-break: break-all;
  }
  .nav-url {
    display: inline-block;
    max-width: 100%;
    padding: 1px 5px;
    font-family: var(--el-font-family-mono, ui-monospace, monospace);
    font-size: 12px;
    line-height: 18px;
    color: var(--el-text-color-regular);
    word-break: break-all;
    background: var(--el-fill-color);
    border-radius: 3px;
  }

  .badge-preview {
    color: #fff;
    border: none;
  }
  .color-dot {
    display: inline-block;
    width: 10px;
    height: 10px;
    margin-right: 6px;
    vertical-align: middle;
    border-radius: 50%;
  }

  .nav-form {
    .form-hint {
      margin: 4px 0 0;
    }
    .field-hint {
      width: 100%;
    }
    .w200 {
      width: 200px;
    }
    .w-full {
      width: 100%;
    }
  }

  .tips {
    padding: 12px 14px;
    margin-top: 14px;
    font-size: 12px;
    line-height: 22px;
    color: var(--el-text-color-regular);
    background: var(--el-fill-color-lighter);
    border-radius: 6px;

    p {
      margin: 0;
    }
    code {
      padding: 0 4px;
      font-family: var(--el-font-family-mono, ui-monospace, monospace);
      background: var(--el-fill-color);
      border-radius: 3px;
    }
  }

  .mb14 {
    margin-bottom: 14px;
  }
  .mt14 {
    margin-top: 14px;
  }
  .w260 {
    width: 260px;
  }
  .sr-only {
    position: absolute;
    width: 1px;
    height: 1px;
    overflow: hidden;
    clip: rect(0 0 0 0);
  }

  .save-bar {
    position: sticky;
    bottom: 0;
    z-index: 5;
    padding: 12px 0;
    margin-top: 14px;
    background: var(--el-bg-color);
    border-top: 1px solid var(--el-border-color-lighter);
  }
}
</style>