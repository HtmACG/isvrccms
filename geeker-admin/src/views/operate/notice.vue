<template>
  <div class="table-box">
    <ProTable ref="proTable" title="通知记录" :columns="columns" :request-api="getTableList" :pagination="false">
      <template #tableHeader>
        <el-alert type="info" :closable="false" show-icon title="展示最近 100 条全站通知；发送全站广播请前往「运营管理 → 公告广播」" />
      </template>
    </ProTable>
  </div>
</template>

<script setup lang="tsx" name="operateNotice">
import dayjs from "dayjs";
import { reactive, ref } from "vue";

import { getNoticeListApi } from "@/api/modules/cms";
import ProTable from "@/components/ProTable/index.vue";
import { ColumnProps, ProTableInstance } from "@/components/ProTable/interface";

const proTable = ref<ProTableInstance>();
const getTableList = async (params: any) => {
  const res = await getNoticeListApi();
  let list = res.data || [];
  if (params.category && params.category !== "all") list = list.filter((r: any) => r.category === params.category);
  if (params.q) {
    const q = String(params.q).toLowerCase();
    list = list.filter((r: any) => [r.title, r.content, r.nickname, r.username].some(v => String(v || "").toLowerCase().includes(q)));
  }
  return { data: list };
};

const categoryName = (c: string) => (({ system: "系统", comment: "评论", like: "喜欢", follow: "关注", message: "私信" }) as any)[c] || c;
const categoryEnum = [
  { label: "系统", value: "system", tagType: "primary" },
  { label: "评论", value: "comment", tagType: "success" },
  { label: "喜欢", value: "like", tagType: "warning" },
  { label: "关注", value: "follow", tagType: "info" },
  { label: "全部类别", value: "all", tagType: "info" }
];

const columns = reactive<ColumnProps[]>([
  { type: "index", label: "#", width: 60 },
  { prop: "nickname", label: "接收用户", width: 140, search: { el: "input", key: "q", props: { placeholder: "标题 / 内容 / 用户" } } },
  {
    prop: "category",
    label: "类别",
    width: 100,
    enum: categoryEnum,
    search: { el: "select", props: { placeholder: "全部类别" } },
    render: scope => <el-tag size="small" effect="plain">{categoryName(scope.row.category)}</el-tag>
  },
  { prop: "title", label: "标题", minWidth: 200, showOverflowTooltip: true },
  { prop: "content", label: "内容", minWidth: 260, showOverflowTooltip: true },
  {
    prop: "is_read",
    label: "已读",
    width: 90,
    render: scope => (scope.row.is_read ? <el-tag size="small" type="success">已读</el-tag> : <el-tag size="small" type="info">未读</el-tag>)
  },
  { prop: "created_at", label: "发送时间", width: 160, render: scope => <span>{scope.row.created_at ? dayjs(scope.row.created_at).format("YYYY-MM-DD HH:mm") : "-"}</span> }
]);
</script>