<template>
  <div class="table-box">
    <ProTable ref="proTable" title="评论列表" :columns="columns" :request-api="getTableList">
      <template #operation="scope">
        <el-button v-if="scope.row.status !== 'visible'" type="success" link @click="setStatus(scope.row, 'visible')">显示</el-button>
        <el-button v-else type="warning" link @click="setStatus(scope.row, 'hidden')">隐藏</el-button>
        <el-button type="danger" link :icon="Delete" @click="remove(scope.row)">删除</el-button>
      </template>
    </ProTable>
  </div>
</template>

<script setup lang="tsx" name="commentList">
import { Delete } from "@element-plus/icons-vue";
import dayjs from "dayjs";
import { reactive, ref } from "vue";

import { cmsDelete, cmsPage, cmsUpdate } from "@/api/modules/cms";
import ProTable from "@/components/ProTable/index.vue";
import { ColumnProps, ProTableInstance } from "@/components/ProTable/interface";
import { useHandleData } from "@/hooks/useHandleData";

const proTable = ref<ProTableInstance>();
const getTableList = (params: any) => cmsPage("comments", params);

const statusEnum = [
  { label: "正常", value: "visible", tagType: "success" },
  { label: "已隐藏", value: "hidden", tagType: "info" }
];

const columns = reactive<ColumnProps[]>([
  { type: "index", label: "#", width: 60 },
  { prop: "id", label: "ID", width: 80 },
  { prop: "content", label: "评论内容", minWidth: 260, showOverflowTooltip: true, search: { el: "input", key: "q", props: { placeholder: "评论内容 / 用户昵称" } } },
  { prop: "nickname", label: "评论用户", width: 140 },
  { prop: "content_title", label: "所属内容", minWidth: 180, showOverflowTooltip: true },
  { prop: "status", label: "状态", width: 100, enum: statusEnum, search: { el: "select", props: { placeholder: "全部状态" } } },
  { prop: "created_at", label: "评论时间", width: 160, render: scope => <span>{scope.row.created_at ? dayjs(scope.row.created_at).format("YYYY-MM-DD HH:mm") : "-"}</span> },
  { prop: "operation", label: "操作", fixed: "right", width: 160 }
]);

const setStatus = async (row: any, status: string) => {
  const done = await useHandleData(
    (p: any) => cmsUpdate("comments", p.id, { status: p.status }),
    { id: row.id, status },
    status === "visible" ? "恢复显示该评论" : "隐藏该评论"
  ).catch(() => false);
  if (done) proTable.value?.getTableList();
};

const remove = async (row: any) => {
  const done = await useHandleData((p: any) => cmsDelete("comments", p.id), { id: row.id }, "删除该评论").catch(() => false);
  if (done) proTable.value?.getTableList();
};
</script>