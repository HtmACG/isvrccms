<template>
  <div class="table-box">
    <ProTable ref="proTable" title="投票管理" :columns="columns" :request-api="getTableList" :pagination="false">
      <template #operation="scope">
        <el-button type="primary" link @click="preview(scope.row)">所属帖子</el-button>
        <el-button type="danger" link :icon="Delete" @click="remove(scope.row)">删除</el-button>
      </template>
    </ProTable>
  </div>
</template>

<script setup lang="tsx" name="contentVotes">
import { Delete } from "@element-plus/icons-vue";
import dayjs from "dayjs";
import { reactive, ref } from "vue";

import { cmsDelete, getVotesApi } from "@/api/modules/cms";
import ProTable from "@/components/ProTable/index.vue";
import { ColumnProps, ProTableInstance } from "@/components/ProTable/interface";
import { useHandleData } from "@/hooks/useHandleData";

const proTable = ref<ProTableInstance>();
const getTableList = async (params: any) => {
  const res = await getVotesApi();
  let list = res.data || [];
  if (params.q) {
    const q = String(params.q).toLowerCase();
    list = list.filter((r: any) => [r.question, r.content_title].some(v => String(v || "").toLowerCase().includes(q)));
  }
  return { data: list };
};

const columns = reactive<ColumnProps[]>([
  { type: "index", label: "#", width: 60 },
  { prop: "question", label: "投票问题", minWidth: 240, showOverflowTooltip: true, search: { el: "input", key: "q", props: { placeholder: "投票问题关键词" } } },
  { prop: "content_title", label: "所属帖子", minWidth: 200, showOverflowTooltip: true },
  {
    prop: "vote_type",
    label: "类型",
    width: 100,
    render: scope => <el-tag size="small" effect="plain">{scope.row.vote_type === "multi" ? "多选" : "单选"}</el-tag>
  },
  { prop: "option_count", label: "选项数", width: 90 },
  { prop: "total_votes", label: "总票数", width: 90 },
  { prop: "deadline", label: "截止时间", width: 160, render: scope => <span>{scope.row.deadline ? dayjs(scope.row.deadline).format("YYYY-MM-DD HH:mm") : "不限"}</span> },
  { prop: "created_at", label: "创建时间", width: 160, render: scope => <span>{scope.row.created_at ? dayjs(scope.row.created_at).format("YYYY-MM-DD HH:mm") : "-"}</span> },
  { prop: "operation", label: "操作", fixed: "right", width: 180 }
]);

const preview = (row: any) => window.open(`/detail/${row.content_id}`, "_blank");

const remove = async (row: any) => {
  const done = await useHandleData((p: any) => cmsDelete("votes", p.id), { id: row.id }, `删除投票「${row.question}」（含全部选项与投票记录）`).catch(() => false);
  if (done) proTable.value?.getTableList();
};
</script>