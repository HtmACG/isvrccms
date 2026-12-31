<template>
  <div class="card page-setting">
    <div class="page-head">
      <div>
        <h3 class="title">页面设置</h3>
        <p class="desc">
          配置各页面的积木布局（主栏 / 侧栏模块），模块的标题、条数与显示项点行内「设置」按钮在弹窗里配置。
          功能开关与页脚文案不在这里：前者在「系统设置 → 内容安全」，后者在「系统设置 → 站点信息 → 备案与页脚」。
        </p>
      </div>
    </div>
    <el-tabs v-model="activeTab">
      <el-tab-pane label="积木布局" name="blocks">
        <div class="blocks-toolbar">
          <el-select v-model="activePage" class="w260">
            <el-option v-for="p in BLOCK_PAGES" :key="p.key" :label="p.label" :value="p.key" />
          </el-select>
          <span class="page-desc">{{ currentPageDesc }}</span>
          <el-button @click="resetPage">恢复该页默认</el-button>
        </div>
        <el-row :gutter="16">
          <el-col v-for="region in (['main', 'side'] as const)" :key="region" :span="12">
            <div class="region-box">
              <div class="region-head">
                <span>{{ region === "main" ? "主栏模块" : "侧栏模块" }}</span>
                <el-dropdown trigger="click" @command="(t: string) => addBlock(region, t)">
                  <el-button type="primary" plain size="small">添加模块</el-button>
                  <template #dropdown>
                    <el-dropdown-menu>
                      <el-dropdown-item v-for="w in widgetsFor(region)" :key="w.type" :command="w.type">{{ w.label }}</el-dropdown-item>
                    </el-dropdown-menu>
                  </template>
                </el-dropdown>
              </div>
              <el-empty v-if="!layout(region).length" description="暂无模块，点击右上角添加" :image-size="60" />
              <div v-for="(item, idx) in layout(region)" :key="item.id" class="block-item">
                <div class="block-line">
                  <el-switch v-model="item.enabled" size="small" />
                  <span class="block-label">{{ metaOf(item.type).label }}</span>
                  <el-tag size="small" effect="plain" type="info">{{ item.type }}</el-tag>
                  <div class="block-ops">
                    <el-button link size="small" type="primary" @click="openConfig(region, idx)">设置</el-button>
                    <el-button link size="small" :disabled="idx === 0" @click="move(region, idx, -1)">上移</el-button>
                    <el-button link size="small" :disabled="idx === layout(region).length - 1" @click="move(region, idx, 1)">下移</el-button>
                    <el-button link size="small" type="danger" @click="layout(region).splice(idx, 1)">删除</el-button>
                  </div>
                </div>
              </div>
            </div>
          </el-col>
        </el-row>
      </el-tab-pane>
    </el-tabs>

    <!-- 模块详细设置弹窗：按模块类型渲染配置项，确定后写回布局，仍需「保存全部」落库 -->
    <el-dialog v-model="configVisible" :title="`模块设置 · ${editMeta?.label || ''}`" width="560px" append-to-body destroy-on-close>
      <template v-if="draft && editMeta">
        <el-form label-width="140px" class="config-form" @submit.prevent>
          <el-form-item label="启用模块">
            <el-switch v-model="draft.enabled" />
          </el-form-item>
          <el-form-item v-if="editMeta.titleable" label="自定义标题">
            <el-input v-model="draft.title" maxlength="40" placeholder="留空使用默认标题" />
          </el-form-item>
          <el-form-item v-if="editMeta.limit" :label="editMeta.limitLabel || '显示条数'">
            <el-input-number v-model="draft.limit" :min="editMeta.limit.min" :max="editMeta.limit.max" />
            <div class="opt-hint">范围 {{ editMeta.limit.min }} ~ {{ editMeta.limit.max }} 条</div>
          </el-form-item>
          <el-form-item v-if="editMeta.sorts" label="列表排序">
            <el-select v-model="draft.sort" class="w120">
              <el-option v-for="s in editMeta.sorts" :key="s.value" :label="s.label" :value="s.value" />
            </el-select>
          </el-form-item>
          <el-form-item v-for="opt in editMeta.options || []" :key="opt.key" :label="opt.label">
            <el-switch v-if="opt.type === 'switch'" v-model="draft.config[opt.key]" />
            <el-input-number v-else-if="opt.type === 'number'" v-model="draft.config[opt.key]" :min="opt.min" :max="opt.max" />
            <el-input v-else v-model="draft.config[opt.key]" maxlength="100" :placeholder="opt.hint || ''" />
            <div v-if="opt.hint" class="opt-hint">{{ opt.hint }}</div>
          </el-form-item>
        </el-form>
        <el-alert v-if="editMeta.note" :title="editMeta.note" type="info" :closable="false" show-icon />
        <el-empty
          v-if="!editMeta.titleable && !editMeta.limit && !editMeta.sorts && !(editMeta.options || []).length && !editMeta.note"
          description="该模块暂无更多可配置项"
          :image-size="60"
        />
      </template>
      <template #footer>
        <el-button @click="configVisible = false">取消</el-button>
        <el-button type="primary" @click="applyConfig">确定</el-button>
      </template>
    </el-dialog>

    <div class="save-bar">
      <el-button type="primary" :loading="saving" @click="save">保存全部</el-button>
      <el-button @click="load">还原</el-button>
    </div>
  </div>
</template>

<script setup lang="ts" name="systemPage">
import { ElMessage } from "element-plus";
import { computed, onMounted, reactive, ref } from "vue";

import { getSettingsApi, saveSettingsApi } from "@/api/modules/cms";

/** 与后端 src/lib/blocks.ts 保持一致的页面与模块元数据（后端零改动，前端复刻） */
interface BlockItem {
  id: string;
  type: string;
  enabled: boolean;
  title?: string;
  limit?: number;
  sort?: string;
  /** 模块详细配置（是否显示头像 / 用户名等），只存与默认值不同的键 */
  config?: Record<string, boolean | number | string>;
}
interface PageLayout {
  main: BlockItem[];
  side: BlockItem[];
}
/** 详细配置项元数据：与后端 BlockOptionMeta 一致，弹窗按它渲染控件 */
interface OptionMeta {
  key: string;
  label: string;
  type: "switch" | "number" | "text";
  def: boolean | number | string;
  min?: number;
  max?: number;
  hint?: string;
}
interface WidgetMeta {
  type: string;
  label: string;
  regions: ("main" | "side")[];
  pages?: string[];
  titleable: boolean;
  limit: { min: number; max: number; def: number } | null;
  sorts?: { value: string; label: string }[];
  options?: OptionMeta[];
  /** 条数控件的自定义标签，如「显示评论数量」 */
  limitLabel?: string;
  /** 无独立配置项时的说明 */
  note?: string;
}

const BLOCK_PAGES = [
  { key: "home", label: "首页 / 论坛", desc: "帖子流页面，首页与论坛共用" },
  { key: "articles", label: "文章列表页", desc: "文章频道列表与筛选" },
  { key: "article", label: "文章详情页", desc: "文章正文页，含目录、作者、推荐等" },
  { key: "work", label: "图文详情页", desc: "图片页，图片可点开弹窗查看" },
  { key: "detail", label: "帖子 / 视频详情页", desc: "帖子与视频正文页" },
  { key: "explore", label: "图文探索页", desc: "瀑布流页面，默认无侧栏" },
  { key: "videos", label: "视频列表页", desc: "视频频道列表" },
  { key: "category", label: "分类页", desc: "分类下的帖子列表" },
  { key: "tag", label: "标签页", desc: "标签下的全部内容" }
];

const CONTENT_SORTS = [
  { value: "hot", label: "最热" },
  { value: "latest", label: "最新" },
  { value: "liked", label: "最多喜欢" }
];

const WIDGETS: WidgetMeta[] = [
  { type: "search", label: "搜索框", regions: ["main", "side"], titleable: false, limit: null, options: [
    { key: "placeholder", label: "搜索框提示文字", type: "text", def: "", hint: "留空使用默认提示" },
    { key: "showButton", label: "显示搜索按钮", type: "switch", def: true }
  ] },
  { type: "hot-articles", label: "文章列表", regions: ["main", "side"], titleable: true, limit: { min: 3, max: 20, def: 6 }, sorts: CONTENT_SORTS, options: [
    { key: "showRank", label: "显示排名序号", type: "switch", def: true },
    { key: "showTime", label: "显示发布时间", type: "switch", def: true }
  ] },
  { type: "hot-posts", label: "论坛列表", regions: ["main", "side"], titleable: true, limit: { min: 3, max: 20, def: 5 }, sorts: CONTENT_SORTS, options: [
    { key: "showRank", label: "显示排名序号", type: "switch", def: true },
    { key: "showAuthor", label: "显示作者昵称", type: "switch", def: true },
    { key: "showComments", label: "显示评论数", type: "switch", def: true },
    { key: "showTime", label: "显示发布时间", type: "switch", def: true }
  ] },
  { type: "videos", label: "视频列表", regions: ["main", "side"], titleable: true, limit: { min: 3, max: 20, def: 6 }, sorts: CONTENT_SORTS, options: [
    { key: "showRank", label: "显示排名序号", type: "switch", def: true },
    { key: "showViews", label: "显示播放量", type: "switch", def: true }
  ] },
  { type: "recent-comments", label: "最近评论", regions: ["main", "side"], titleable: true, limit: { min: 3, max: 12, def: 6 }, limitLabel: "显示评论数量", options: [
    { key: "showAvatar", label: "显示头像", type: "switch", def: true },
    { key: "showName", label: "显示用户名", type: "switch", def: true },
    { key: "showTime", label: "显示评论时间", type: "switch", def: true },
    { key: "showContent", label: "显示评论内容", type: "switch", def: true },
    { key: "showSource", label: "显示评论来源", type: "switch", def: true, hint: "「评论于《内容标题》」一行" }
  ] },
  { type: "tags", label: "标签云", regions: ["main", "side"], titleable: true, limit: null, options: [
    { key: "count", label: "显示标签数量", type: "number", def: 0, min: 0, max: 100, hint: "0 表示显示全部" },
    { key: "showHash", label: "显示 # 前缀", type: "switch", def: true }
  ] },
  { type: "toc", label: "文章目录", regions: ["side"], pages: ["article"], titleable: true, limit: null, note: "目录根据正文标题自动生成，过长时前台自动折叠，暂无其他配置项。" },
  { type: "author", label: "作者卡片", regions: ["main", "side"], pages: ["article", "work", "detail"], titleable: false, limit: null, options: [
    { key: "showBio", label: "显示作者简介", type: "switch", def: true },
    { key: "showStats", label: "显示数据统计", type: "switch", def: true, hint: "发布 / 粉丝 / 关注三格" },
    { key: "showRecent", label: "显示最近发布", type: "switch", def: true },
    { key: "recentCount", label: "最近发布条数", type: "number", def: 3, min: 1, max: 6 }
  ] },
  { type: "related", label: "相关推荐", regions: ["main", "side"], pages: ["article", "work", "detail"], titleable: true, limit: { min: 3, max: 12, def: 6 }, options: [
    { key: "showAuthor", label: "显示作者昵称", type: "switch", def: true },
    { key: "showViews", label: "显示浏览量", type: "switch", def: true }
  ] },
  { type: "report", label: "举报提示", regions: ["main", "side"], pages: ["article", "work", "detail"], titleable: false, limit: null, options: [
    { key: "text", label: "提示文案", type: "text", def: "", hint: "留空使用默认文案，举报按钮始终保留" }
  ] },
  { type: "live", label: "实时动态", regions: ["main", "side"], titleable: true, limit: { min: 3, max: 12, def: 6 }, options: [
    { key: "showAvatar", label: "显示头像", type: "switch", def: true },
    { key: "showTime", label: "显示时间", type: "switch", def: true }
  ] },
  { type: "active-users", label: "活跃用户", regions: ["main", "side"], titleable: true, limit: { min: 3, max: 20, def: 8 }, limitLabel: "显示用户数量", options: [
    { key: "showAvatar", label: "显示头像", type: "switch", def: true },
    { key: "showTime", label: "显示最近活跃时间", type: "switch", def: true }
  ] },
  { type: "random", label: "随便看看", regions: ["main", "side"], titleable: true, limit: { min: 3, max: 10, def: 5 }, options: [
    { key: "showSummary", label: "显示内容摘要", type: "switch", def: true },
    { key: "showMeta", label: "显示评论数与作者", type: "switch", def: true },
    { key: "showShuffle", label: "显示「换一批」按钮", type: "switch", def: true }
  ] },
  { type: "announcement", label: "站点公告", regions: ["main", "side"], titleable: false, limit: null, note: "公告内容取自系统设置中的站点公告，本模块只控制是否显示与摆放位置。" },
  { type: "stats", label: "站点数据", regions: ["main", "side"], titleable: true, limit: null, options: [
    { key: "showUsers", label: "显示注册用户数", type: "switch", def: true },
    { key: "showPosts", label: "显示论坛帖子数", type: "switch", def: true },
    { key: "showArticles", label: "显示文章数", type: "switch", def: true },
    { key: "showWorks", label: "显示图文数", type: "switch", def: true }
  ] },
  { type: "links", label: "友情链接", regions: ["main", "side"], titleable: true, limit: { min: 3, max: 20, def: 8 }, options: [
    { key: "showLogo", label: "显示站点图标", type: "switch", def: true },
    { key: "newTab", label: "新窗口打开链接", type: "switch", def: true }
  ] }
];

const DEFAULT_BLOCKS: Record<string, PageLayout> = {
  home: { main: [], side: [
    { id: "home-random", type: "random", enabled: true, limit: 5 },
    { id: "home-active-users", type: "active-users", enabled: true, limit: 8 },
    { id: "home-hot-posts", type: "hot-posts", enabled: true, limit: 5, sort: "hot" },
    { id: "home-live", type: "live", enabled: true, limit: 6 },
    { id: "home-announcement", type: "announcement", enabled: true }
  ] },
  articles: { main: [], side: [
    { id: "articles-search", type: "search", enabled: true },
    { id: "articles-active-users", type: "active-users", enabled: true, limit: 8 },
    { id: "articles-comments", type: "recent-comments", enabled: true, limit: 6 },
    { id: "articles-hot", type: "hot-articles", enabled: true, limit: 6, sort: "hot" },
    { id: "articles-tags", type: "tags", enabled: true }
  ] },
  article: { main: [], side: [
    { id: "article-toc", type: "toc", enabled: true },
    { id: "article-author", type: "author", enabled: true },
    { id: "article-related", type: "related", enabled: true, limit: 6 },
    { id: "article-active-users", type: "active-users", enabled: true, limit: 8 },
    { id: "article-report", type: "report", enabled: true }
  ] },
  work: { main: [], side: [
    { id: "work-author", type: "author", enabled: true },
    { id: "work-related", type: "related", enabled: true, limit: 6 },
    { id: "work-report", type: "report", enabled: true }
  ] },
  detail: { main: [], side: [
    { id: "detail-author", type: "author", enabled: true },
    { id: "detail-related", type: "related", enabled: true, limit: 6 },
    { id: "detail-report", type: "report", enabled: true }
  ] },
  explore: { main: [], side: [] },
  videos: { main: [], side: [
    { id: "videos-search", type: "search", enabled: true },
    { id: "videos-tags", type: "tags", enabled: true }
  ] },
  category: { main: [], side: [
    { id: "category-search", type: "search", enabled: true },
    { id: "category-tags", type: "tags", enabled: true }
  ] },
  tag: { main: [], side: [
    { id: "tag-search", type: "search", enabled: true },
    { id: "tag-tags", type: "tags", enabled: true }
  ] }
};

const clone = (l: PageLayout): PageLayout => ({ main: l.main.map(b => ({ ...b })), side: l.side.map(b => ({ ...b })) });

/** 与后端 src/lib/blocks.ts 的 BLOCK_CONFIG_VERSION / 升级默认模块保持一致 */
const BLOCKS_VERSION = 2;
const UPGRADE_SIDE_WIDGETS: Record<string, BlockItem> = {
  home: { id: "home-active-users", type: "active-users", enabled: true, limit: 8 },
  articles: { id: "articles-active-users", type: "active-users", enabled: true, limit: 8 },
  article: { id: "article-active-users", type: "active-users", enabled: true, limit: 8 }
};
const metaOf = (type: string): WidgetMeta => WIDGETS.find(w => w.type === type) || WIDGETS[0];

const activeTab = ref("blocks");
const activePage = ref("home");
const blocks = reactive<Record<string, PageLayout>>({});
const saving = ref(false);

const currentPageDesc = computed(() => BLOCK_PAGES.find(p => p.key === activePage.value)?.desc || "");
const layout = (region: "main" | "side"): BlockItem[] => {
  if (!blocks[activePage.value]) blocks[activePage.value] = clone(DEFAULT_BLOCKS[activePage.value] || { main: [], side: [] });
  return blocks[activePage.value][region];
};
const widgetsFor = (region: "main" | "side") =>
  WIDGETS.filter(w => w.regions.includes(region) && (!w.pages || w.pages.includes(activePage.value)));

const addBlock = (region: "main" | "side", type: string) => {
  const meta = metaOf(type);
  const item: BlockItem = { id: `${type}-${Date.now().toString(36)}`, type, enabled: true };
  if (meta.limit) item.limit = meta.limit.def;
  if (meta.sorts) item.sort = "hot";
  layout(region).push(item);
};
const move = (region: "main" | "side", idx: number, dir: number) => {
  const arr = layout(region);
  const [item] = arr.splice(idx, 1);
  arr.splice(idx + dir, 0, item);
};
const resetPage = () => {
  blocks[activePage.value] = clone(DEFAULT_BLOCKS[activePage.value] || { main: [], side: [] });
  ElMessage.success("该页已恢复默认布局（保存后生效）");
};

/* ---------- 模块详细设置弹窗 ---------- */
interface BlockDraft {
  id: string;
  type: string;
  enabled: boolean;
  title: string;
  limit: number;
  sort: string;
  config: Record<string, any>;
}
const configVisible = ref(false);
const editTarget = ref<{ region: "main" | "side"; index: number } | null>(null);
const draft = ref<BlockDraft | null>(null);
const editMeta = computed<WidgetMeta | null>(() => (draft.value ? metaOf(draft.value.type) : null));

const openConfig = (region: "main" | "side", index: number) => {
  const item = layout(region)[index];
  if (!item) return;
  const meta = metaOf(item.type);
  const config: Record<string, any> = {};
  (meta.options || []).forEach(o => {
    config[o.key] = item.config?.[o.key] ?? o.def;
  });
  draft.value = {
    id: item.id,
    type: item.type,
    enabled: item.enabled,
    title: item.title || "",
    limit: item.limit ?? meta.limit?.def ?? 0,
    sort: item.sort || "hot",
    config
  };
  editTarget.value = { region, index };
  configVisible.value = true;
};

const applyConfig = () => {
  if (!draft.value || !editTarget.value) return;
  const d = draft.value;
  const meta = metaOf(d.type);
  const next: BlockItem = { id: d.id, type: d.type, enabled: d.enabled };
  if (meta.titleable && d.title.trim()) next.title = d.title.trim();
  if (meta.limit) next.limit = Math.min(meta.limit.max, Math.max(meta.limit.min, Math.round(Number(d.limit) || meta.limit.def)));
  if (meta.sorts) next.sort = meta.sorts.some(s => s.value === d.sort) ? d.sort : "hot";
  const cfg: Record<string, boolean | number | string> = {};
  (meta.options || []).forEach(o => {
    let v = d.config[o.key];
    if (o.type === "switch") v = Boolean(v);
    else if (o.type === "number") {
      const n = Number(v);
      v = Number.isFinite(n) ? Math.min(o.max ?? n, Math.max(o.min ?? n, Math.round(n))) : o.def;
    } else v = String(v ?? "").trim();
    if (v !== o.def) cfg[o.key] = v;
  });
  if (Object.keys(cfg).length) next.config = cfg;
  layout(editTarget.value.region).splice(editTarget.value.index, 1, next);
  configVisible.value = false;
  ElMessage.success("模块设置已更新，点击「保存全部」后生效");
};

const load = async () => {
  const { data } = await getSettingsApi();
  Object.keys(blocks).forEach(k => delete blocks[k]);
  let parsed: any = {};
  try {
    parsed = JSON.parse(data?.page_blocks || "{}");
  } catch {
    parsed = {};
  }
  const version = Number(parsed?._v || 0);
  BLOCK_PAGES.forEach(p => {
    const l = parsed?.[p.key];
    if (l && typeof l === "object") {
      const layout: PageLayout = { main: Array.isArray(l.main) ? l.main.map((b: any) => ({ ...b })) : [], side: Array.isArray(l.side) ? l.side.map((b: any) => ({ ...b })) : [] };
      const upgrade = UPGRADE_SIDE_WIDGETS[p.key];
      if (version < BLOCKS_VERSION && upgrade && !layout.side.some(b => b.type === upgrade.type)) {
        layout.side.push({ ...upgrade });
      }
      blocks[p.key] = layout;
    } else {
      blocks[p.key] = clone(DEFAULT_BLOCKS[p.key] || { main: [], side: [] });
    }
  });
};

const save = async () => {
  saving.value = true;
  try {
    // 只提交积木布局：功能开关与页脚已统一收到「系统设置」，这里不再碰那些键
    await saveSettingsApi({ page_blocks: JSON.stringify({ _v: BLOCKS_VERSION, ...blocks }) });
    ElMessage.success("页面设置已保存");
    await load();
  } finally {
    saving.value = false;
  }
};

onMounted(load);
</script>

<style scoped lang="scss">
.page-setting {
  padding: 16px 20px;
  .page-head {
    margin-bottom: 6px;

    .title {
      margin: 0 0 4px;
      font-size: 16px;
      font-weight: 600;
    }
    .desc {
      max-width: 860px;
      margin: 0;
      font-size: 12px;
      line-height: 18px;
      color: var(--el-text-color-secondary);
    }
  }
  .blocks-toolbar {
    display: flex;
    gap: 12px;
    align-items: center;
    margin-bottom: 14px;
    .page-desc {
      flex: 1;
      font-size: 13px;
      color: var(--el-text-color-secondary);
    }
  }
  .w260 {
    width: 260px;
  }
  .w120 {
    width: 120px;
  }
  .region-box {
    padding: 12px;
    border: 1px solid var(--el-border-color-lighter);
    border-radius: 8px;
    .region-head {
      display: flex;
      align-items: center;
      justify-content: space-between;
      margin-bottom: 10px;
      font-weight: 600;
    }
  }
  .block-item {
    padding: 8px 10px;
    margin-bottom: 8px;
    background: var(--el-fill-color-lighter);
    border-radius: 6px;
    .block-line {
      display: flex;
      gap: 8px;
      align-items: center;
      .block-label {
        font-size: 14px;
      }
      .block-ops {
        margin-left: auto;
      }
    }
  }
  .save-bar {
    position: sticky;
    bottom: 0;
    z-index: 5;
    padding: 12px 0;
    background: var(--el-bg-color);
    border-top: 1px solid var(--el-border-color-lighter);
  }

  @media (max-width: 768px) {
    .blocks-toolbar {
      flex-wrap: wrap;
    }
  }
}

/* 弹窗 append-to-body 后脱离 .page-setting，样式放顶层才能命中 */
.config-form {
  .opt-hint {
    width: 100%;
    font-size: 12px;
    line-height: 18px;
    color: var(--el-text-color-secondary);
  }
  .el-input,
  .el-select {
    max-width: 420px;
  }
}
</style>