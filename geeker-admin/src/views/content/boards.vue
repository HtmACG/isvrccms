<template>
  <div class="table-box">
    <ProTable ref="proTable" title="板块管理" :columns="columns" :request-api="getTableList" :pagination="false">
      <template #tableHeader>
        <el-button type="primary" :icon="Plus" @click="openCreate">新增板块</el-button>
      </template>
      <template #icon="scope">
        <img v-if="isUrl(scope.row.icon)" :src="scope.row.icon" class="board-icon-img" alt="" />
        <component :is="boardIcon(scope.row)" v-else class="board-icon-line" />
      </template>
      <template #operation="scope">
        <el-button type="primary" link :icon="EditPen" @click="openEdit(scope.row)">编辑</el-button>
        <el-button type="danger" link :icon="Delete" @click="remove(scope.row)">删除</el-button>
      </template>
    </ProTable>

    <el-dialog v-model="dialogVisible" :title="current ? `编辑板块：${current.name}` : '新增板块'" width="520px" draggable>
      <el-form ref="formRef" :model="form" :rules="rules" label-width="90px">
        <el-form-item label="板块名称" prop="name">
          <el-input v-model="form.name" maxlength="50" placeholder="如：随笔 / 插画 / 摄影" />
        </el-form-item>
        <el-form-item label="板块标识" prop="slug">
          <el-input v-model="form.slug" maxlength="60" placeholder="英文标识，留空自动生成" />
        </el-form-item>
        <el-form-item label="图标" prop="icon">
          <el-input v-model="form.icon" placeholder="图片地址（选填）；留空按板块名称自动匹配线性图标" />
        </el-form-item>
        <el-form-item label="描述">
          <el-input v-model="form.description" maxlength="200" placeholder="板块简介（选填），展示在板块页顶部" />
        </el-form-item>
        <el-form-item label="排序">
          <el-input-number v-model="form.sort" :min="0" :max="999" />
        </el-form-item>
        <el-form-item label="状态">
          <el-switch v-model="form.status" :active-value="1" :inactive-value="0" active-text="启用" inactive-text="停用" />
        </el-form-item>
      </el-form>
      <template #footer>
        <el-button @click="dialogVisible = false">取消</el-button>
        <el-button type="primary" :loading="saving" @click="save">保存</el-button>
      </template>
    </el-dialog>
  </div>
</template>

<script setup lang="tsx" name="contentBoards">
import { Delete, EditPen, Plus } from "@element-plus/icons-vue";
import { ElMessage, type FormInstance, type FormRules } from "element-plus";
import { reactive, ref } from "vue";
import {
  BookOpen,
  CalendarDays,
  Camera,
  Clapperboard,
  Code2,
  Coffee,
  Gamepad2,
  HelpCircle,
  Megaphone,
  MessagesSquare,
  Music,
  Palette,
  PenLine,
  ShoppingBag
} from "lucide-vue-next";

import { cmsCreate, cmsDelete, cmsList, cmsUpdate } from "@/api/modules/cms";
import ProTable from "@/components/ProTable/index.vue";
import { ColumnProps, ProTableInstance } from "@/components/ProTable/interface";
import { useHandleData } from "@/hooks/useHandleData";

const proTable = ref<ProTableInstance>();
const getTableList = async () => {
  const { data } = await cmsList<any>("boards");
  return { data: data || [] };
};

const isUrl = (v: string) => /^(https?:|\/)/.test(v || "");

// 与前台 src/lib/board-icon.tsx 同一套语义映射：emoji 一律不渲染
const iconRules: [RegExp, any][] = [
  [/suibi|随笔|日记|生活|日常/i, PenLine],
  [/chahua|插画|绘画|手绘|约稿/i, Palette],
  [/sheying|摄影|照片|拍照/i, Camera],
  [/wenda|问答|求助|答疑/i, HelpCircle],
  [/gonggao|公告|站务|版务/i, Megaphone],
  [/jishu|技术|代码|开发|编程/i, Code2],
  [/youxi|游戏|电竞/i, Gamepad2],
  [/yinyue|音乐|歌/i, Music],
  [/yingshi|影视|视频|番剧/i, Clapperboard],
  [/dushu|读书|书评|小说/i, BookOpen],
  [/xianliao|闲聊|灌水|吐槽|茶馆/i, Coffee],
  [/huodong|活动|聚会|线下/i, CalendarDays],
  [/jiaoyi|交易|闲置|集市/i, ShoppingBag]
];
const boardIcon = (row: any) => {
  const key = `${row.slug || ""} ${row.name || ""}`;
  for (const [re, Icon] of iconRules) if (re.test(key)) return Icon;
  return MessagesSquare;
};

const columns = reactive<ColumnProps[]>([
  { type: "index", label: "#", width: 60 },
  { prop: "id", label: "ID", width: 70 },
  { prop: "icon", label: "图标", width: 70 },
  { prop: "name", label: "板块名称", minWidth: 120 },
  { prop: "slug", label: "标识", minWidth: 120, showOverflowTooltip: true },
  { prop: "description", label: "描述", minWidth: 180, showOverflowTooltip: true, render: scope => <span>{scope.row.description || "-"}</span> },
  { prop: "post_count", label: "帖子数", width: 90 },
  { prop: "sort", label: "排序", width: 80 },
  {
    prop: "status",
    label: "状态",
    width: 90,
    render: scope => (scope.row.status === 1 ? <el-tag size="small" type="success">启用</el-tag> : <el-tag size="small" type="info">停用</el-tag>)
  },
  { prop: "operation", label: "操作", fixed: "right", width: 140 }
]);

const dialogVisible = ref(false);
const saving = ref(false);
const current = ref<any>(null);
const formRef = ref<FormInstance>();
const form = reactive({ name: "", slug: "", icon: "", description: "", sort: 0, status: 1 });
const rules: FormRules = {
  name: [{ required: true, message: "请填写板块名称", trigger: "blur" }],
  slug: [{ pattern: /^[a-zA-Z0-9_-]*$/, message: "仅限字母、数字、下划线、连字符", trigger: "blur" }],
  icon: [{ pattern: /^(https?:|\/)/, message: "仅支持图片地址，禁止使用 emoji 表情", trigger: "blur" }]
};

const openCreate = () => {
  current.value = null;
  Object.assign(form, { name: "", slug: "", icon: "", description: "", sort: 0, status: 1 });
  dialogVisible.value = true;
};
const openEdit = (row: any) => {
  current.value = row;
  Object.assign(form, { name: row.name, slug: row.slug, icon: row.icon || "", description: row.description || "", sort: row.sort, status: row.status });
  dialogVisible.value = true;
};

const save = () => {
  formRef.value?.validate(async valid => {
    if (!valid) return;
    saving.value = true;
    try {
      if (current.value) await cmsUpdate("boards", current.value.id, { ...form });
      else await cmsCreate("boards", { ...form, slug: form.slug || undefined });
      ElMessage.success("已保存");
      dialogVisible.value = false;
      proTable.value?.getTableList();
    } finally {
      saving.value = false;
    }
  });
};

const remove = async (row: any) => {
  const done = await useHandleData(
    (p: any) => cmsDelete("boards", p.id),
    { id: row.id },
    `删除板块「${row.name}」（板块内帖子将归入全站，不会删除帖子）`
  ).catch(() => false);
  if (done) proTable.value?.getTableList();
};
</script>

<style scoped lang="scss">
.board-icon-img {
  width: 26px;
  height: 26px;
  object-fit: cover;
  border-radius: 6px;
}
.board-icon-line {
  width: 20px;
  height: 20px;
  color: var(--el-text-color-secondary);
}
</style>