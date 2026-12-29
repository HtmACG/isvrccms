<template>
  <div class="table-box">
    <ProTable ref="proTable" title="留言墙" :columns="columns" :request-api="getTableList">
      <template #operation="scope">
        <el-button v-if="scope.row.status !== 1" type="success" link @click="review(scope.row, 1)">通过</el-button>
        <el-button v-if="scope.row.status !== 2" type="warning" link @click="review(scope.row, 2)">驳回</el-button>
        <el-button type="danger" link :icon="Delete" @click="remove(scope.row)">删除</el-button>
      </template>
    </ProTable>
  </div>
</template>

<script setup lang="tsx" name="operateBottle">
import { Delete } from "@element-plus/icons-vue";
import dayjs from "dayjs";
import { reactive, ref } from "vue";

import { cmsDelete, cmsPage, cmsUpdate } from "@/api/modules/cms";
import ProTable from "@/components/ProTable/index.vue";
import { ColumnProps, ProTableInstance } from "@/components/ProTable/interface";
import { useHandleData } from "@/hooks/useHandleData";

const proTable = ref<ProTableInstance>();
const getTableList = (params: any) => cmsPage("bottle", params);

const statusEnum = [
  { label: "待审核", value: 0, tagType: "warning" },
  { label: "已展示", value: 1, tagType: "success" },
  { label: "已驳回", value: 2, tagType: "danger" }
];

const columns = reactive<ColumnProps[]>([
  { type: "index", label: "#", width: 60 },
  { prop: "id", label: "ID", width: 80 },
  { prop: "content", label: "留言内容", minWidth: 280, showOverflowTooltip: true },
  { prop: "author", label: "作者", width: 140, render: scope => <span>{scope.row.author || "匿名"}</span> },
  { prop: "status", label: "状态", width: 100, enum: statusEnum, search: { el: "select", props: { placeholder: "全部状态" } } },
  { prop: "created_at", label: "留言时间", width: 160, render: scope => <span>{scope.row.created_at ? dayjs(scope.row.created_at).format("YYYY-MM-DD HH:mm") : "-"}</span> },
  { prop: "operation", label: "操作", fixed: "right", width: 200 }
]);

const review = async (row: any, status: number) => {
  const done = await useHandleData(
    (p: any) => cmsUpdate("bottle", p.id, { status: p.status }),
    { id: row.id, status },
    status === 1 ? "通过该留言" : "驳回该留言"
  ).catch(() => false);
  if (done) proTable.value?.getTableList();
};

const remove = async (row: any) => {
  const done = await useHandleData((p: any) => cmsDelete("bottle", p.id), { id: row.id }, "彻底删除该留言").catch(() => false);
  if (done) proTable.value?.getTableList();
};
</script>