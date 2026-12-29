<template>
  <div class="home card">
    <!-- 统计卡片 -->
    <el-row :gutter="16">
      <el-col v-for="item in statCards" :key="item.label" :xs="12" :sm="12" :md="6">
        <div class="stat-card">
          <div class="stat-top">
            <span class="stat-label">{{ item.label }}</span>
            <el-tag size="small" :type="item.tagType" effect="light">今日 +{{ item.today }}</el-tag>
          </div>
          <div class="stat-value">{{ item.value }}</div>
          <div class="stat-sub">{{ item.sub }}</div>
        </div>
      </el-col>
    </el-row>

    <!-- 图表 -->
    <el-row :gutter="16" class="mt16">
      <el-col :xs="24" :md="16">
        <el-card shadow="never">
          <template #header>近 7 天内容发布趋势</template>
          <ECharts :option="trendOption" :height="300" />
        </el-card>
      </el-col>
      <el-col :xs="24" :md="8">
        <el-card shadow="never">
          <template #header>内容类型分布</template>
          <ECharts :option="typeOption" :height="300" />
        </el-card>
      </el-col>
    </el-row>

    <!-- 待办 + 最新内容 -->
    <el-row :gutter="16" class="mt16">
      <el-col :xs="24" :md="8">
        <el-card shadow="never">
          <template #header>待办事项</template>
          <div class="todo-list">
            <div class="todo-item" @click="router.push('/content/list')">
              <el-icon color="#e6a23c"><Warning /></el-icon>
              <span>待审核内容</span>
              <el-badge :value="stats.pending || 0" :max="999" type="warning" />
            </div>
            <div class="todo-item" @click="router.push('/comment/report')">
              <el-icon color="#f56c6c"><Flag /></el-icon>
              <span>待处理举报</span>
              <el-badge :value="stats.reports || 0" :max="999" type="danger" />
            </div>
            <div class="todo-item" @click="router.push('/operate/bottle')">
              <el-icon color="#409eff"><Postcard /></el-icon>
              <span>留言墙条目</span>
              <el-badge :value="stats.walls || 0" :max="999" type="primary" />
            </div>
          </div>
        </el-card>
      </el-col>
      <el-col :xs="24" :md="16">
        <el-card shadow="never">
          <template #header>最新内容</template>
          <el-table :data="recent" size="small">
            <el-table-column prop="id" label="ID" width="70" />
            <el-table-column prop="title" label="标题" min-width="200" show-overflow-tooltip />
            <el-table-column label="类型" width="90">
              <template #default="{ row }">{{ typeName(row.type) }}</template>
            </el-table-column>
            <el-table-column label="状态" width="90">
              <template #default="{ row }">
                <el-tag size="small" :type="statusTag(row.status)">{{ statusName(row.status) }}</el-tag>
              </template>
            </el-table-column>
            <el-table-column prop="created_at" label="发布时间" width="160" :formatter="dateFormatter" />
          </el-table>
        </el-card>
      </el-col>
    </el-row>

    <!-- 最新用户 -->
    <el-card shadow="never" class="mt16">
      <template #header>最新注册用户</template>
      <el-table :data="recentUsers" size="small">
        <el-table-column prop="id" label="ID" width="70" />
        <el-table-column label="用户" min-width="180">
          <template #default="{ row }">
            <div class="user-cell">
              <el-avatar :size="28" :src="row.avatar || undefined">{{ (row.nickname || "U").slice(0, 1) }}</el-avatar>
              <span>{{ row.nickname }}</span>
              <span class="username">@{{ row.username }}</span>
            </div>
          </template>
        </el-table-column>
        <el-table-column label="角色" width="110">
          <template #default="{ row }">{{ roleName(row.role) }}</template>
        </el-table-column>
        <el-table-column label="状态" width="90">
          <template #default="{ row }">
            <el-tag size="small" :type="row.status === 1 ? 'success' : 'danger'">{{ row.status === 1 ? "正常" : "停用" }}</el-tag>
          </template>
        </el-table-column>
        <el-table-column prop="created_at" label="注册时间" width="160" :formatter="dateFormatter" />
      </el-table>
    </el-card>
  </div>
</template>

<script setup lang="ts" name="home">
import { Flag, Postcard, Warning } from "@element-plus/icons-vue";
import dayjs from "dayjs";
import { computed, onMounted, ref } from "vue";
import { useRouter } from "vue-router";

import { getOverviewApi } from "@/api/modules/cms";
import type { ECOption } from "@/components/ECharts/config";
import ECharts from "@/components/ECharts/index.vue";

const router = useRouter();

const stats = ref<any>({});
const trend = ref<any[]>([]);
const types = ref<any[]>([]);
const recent = ref<any[]>([]);
const recentUsers = ref<any[]>([]);

const typeName = (t: string) => (({ post: "帖子", work: "图文", article: "文章", video: "视频" }) as any)[t] || t;
const statusName = (s: string) =>
  (({ published: "已发布", pending: "待审核", rejected: "未通过", draft: "草稿", offline: "已下架" }) as any)[s] || s;
const statusTag = (s: string) =>
  (({ published: "success", pending: "warning", rejected: "danger", draft: "info", offline: "info" }) as any)[s] || "info";
const roleName = (r: string) => (({ super: "超级管理员", admin: "管理员", user: "用户" }) as any)[r] || r;
const dateFormatter = (_row: any, _col: any, value: string) => (value ? dayjs(value).format("YYYY-MM-DD HH:mm") : "-");

const statCards = computed(() => [
  {
    label: "用户总数",
    value: stats.value.users || 0,
    today: stats.value.today_users || 0,
    sub: `活跃 ${stats.value.active_users || 0}`,
    tagType: "primary" as const
  },
  {
    label: "内容总数",
    value: stats.value.contents || 0,
    today: stats.value.today_contents || 0,
    sub: `已发布 ${stats.value.published || 0}`,
    tagType: "success" as const
  },
  {
    label: "评论总数",
    value: stats.value.comments || 0,
    today: stats.value.today_comments || 0,
    sub: "可见评论",
    tagType: "warning" as const
  },
  {
    label: "待审核",
    value: stats.value.pending || 0,
    today: 0,
    sub: `待处理举报 ${stats.value.reports || 0}`,
    tagType: "danger" as const
  }
]);

const trendOption = computed<ECOption>(() => ({
  tooltip: { trigger: "axis" },
  grid: { left: 40, right: 20, top: 30, bottom: 30 },
  xAxis: { type: "category", data: trend.value.map(t => dayjs(t.day).format("MM-DD")) },
  yAxis: { type: "value", minInterval: 1 },
  series: [{ name: "发布量", type: "line", smooth: true, areaStyle: { opacity: 0.15 }, data: trend.value.map(t => t.count) }]
}));

const typeOption = computed<ECOption>(() => ({
  tooltip: { trigger: "item" },
  legend: { bottom: 0 },
  series: [
    {
      type: "pie",
      radius: ["40%", "68%"],
      label: { formatter: "{b}: {c}" },
      data: types.value.map(t => ({ name: typeName(t.type), value: t.count }))
    }
  ]
}));

onMounted(async () => {
  const { data } = await getOverviewApi();
  stats.value = data.stats || {};
  trend.value = data.trend || [];
  types.value = data.types || [];
  recent.value = data.recent || [];
  recentUsers.value = data.recentUsers || [];
});
</script>

<style scoped lang="scss">
.home {
  padding: 16px;
  .mt16 {
    margin-top: 16px;
  }
  .stat-card {
    box-sizing: border-box;
    padding: 18px 20px;
    margin-bottom: 16px;
    background: var(--el-bg-color-overlay);
    border: 1px solid var(--el-border-color-lighter);
    border-radius: 8px;
    .stat-top {
      display: flex;
      align-items: center;
      justify-content: space-between;
      .stat-label {
        font-size: 13px;
        color: var(--el-text-color-secondary);
      }
    }
    .stat-value {
      margin-top: 10px;
      font-size: 30px;
      font-weight: 700;
      color: var(--el-text-color-primary);
    }
    .stat-sub {
      margin-top: 6px;
      font-size: 12px;
      color: var(--el-text-color-secondary);
    }
  }
  .todo-list {
    display: flex;
    flex-direction: column;
    gap: 12px;
    .todo-item {
      display: flex;
      gap: 10px;
      align-items: center;
      padding: 12px 14px;
      cursor: pointer;
      background: var(--el-fill-color-light);
      border-radius: 6px;
      span {
        flex: 1;
        font-size: 13px;
      }
      &:hover {
        background: var(--el-fill-color);
      }
    }
  }
  .user-cell {
    display: flex;
    gap: 8px;
    align-items: center;
    .username {
      font-size: 12px;
      color: var(--el-text-color-secondary);
    }
  }
}
</style>