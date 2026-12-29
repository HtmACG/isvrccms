<template>
  <div class="table-box">
    <el-row :gutter="12" class="stat-row">
      <el-col :span="8">
        <div class="card stat-card">
          <div class="stat-label">媒体总数</div>
          <div class="stat-value">{{ stats.total }}</div>
        </div>
      </el-col>
      <el-col :span="8">
        <div class="card stat-card">
          <div class="stat-label">照片</div>
          <div class="stat-value">{{ stats.image }}</div>
        </div>
      </el-col>
      <el-col :span="8">
        <div class="card stat-card">
          <div class="stat-label">视频</div>
          <div class="stat-value">{{ stats.video }}</div>
        </div>
      </el-col>
    </el-row>

    <ProTable ref="proTable" title="媒体库" :columns="columns" :request-api="getTableList" :init-param="initParam">
      <template #tableHeader>
        <el-upload class="media-upload" :show-file-list="false" accept="image/*,video/*" multiple :disabled="uploading > 0" :http-request="doUpload">
          <el-button type="primary" :icon="Upload" :loading="uploading > 0">上传媒体</el-button>
        </el-upload>
        <el-button type="primary" plain :loading="filling" @click="fillMeta">补全元信息</el-button>
      </template>
      <template #operation="scope">
        <el-button type="primary" link @click="copyUrl(scope.row)">复制链接</el-button>
        <el-button type="danger" link :icon="Delete" @click="remove(scope.row)">删除</el-button>
      </template>
    </ProTable>
  </div>
</template>

<script setup lang="tsx" name="contentMedia">
import { Delete, Upload } from "@element-plus/icons-vue";
import dayjs from "dayjs";
import { ElMessage, type UploadRequestOptions } from "element-plus";
import { onMounted, reactive, ref } from "vue";

import { cmsDelete, cmsPage, fillMediaMetaApi, uploadFileApi } from "@/api/modules/cms";
import ProTable from "@/components/ProTable/index.vue";
import { ColumnProps, ProTableInstance } from "@/components/ProTable/interface";
import { useHandleData } from "@/hooks/useHandleData";

const proTable = ref<ProTableInstance>();
const initParam = reactive({ kind: "" });
const getTableList = (params: any) => cmsPage("media", params);

const stats = reactive({ total: 0, image: 0, video: 0 });
const loadStats = async () => {
  const [all, image, video] = await Promise.all([
    cmsPage("media", { pageNum: 1, pageSize: 1 }),
    cmsPage("media", { pageNum: 1, pageSize: 1, kind: "image" }),
    cmsPage("media", { pageNum: 1, pageSize: 1, kind: "video" })
  ]);
  stats.total = all.data.total;
  stats.image = image.data.total;
  stats.video = video.data.total;
};
onMounted(loadStats);

const kindEnum = [
  { label: "照片", value: "image", tagType: "success" },
  { label: "视频", value: "video", tagType: "warning" }
];

const fmtSize = (n: number) => {
  if (!n) return "-";
  if (n > 1024 * 1024) return `${(n / 1024 / 1024).toFixed(1)} MB`;
  return `${(n / 1024).toFixed(1)} KB`;
};
const fmtDur = (s?: number | null) => {
  if (!s || !Number.isFinite(s)) return "-";
  return `${Math.floor(s / 60)}:${String(Math.round(s % 60)).padStart(2, "0")}`;
};

/** 浏览器探测图片/视频元信息，批量回写（旧数据无分辨率/时长时一键补全） */
const filling = ref(false);
const probeImage = (url: string) =>
  new Promise<{ width: number; height: number } | null>(res => {
    const img = new Image();
    const t = setTimeout(() => res(null), 8000);
    img.onload = () => { clearTimeout(t); res({ width: img.naturalWidth, height: img.naturalHeight }); };
    img.onerror = () => { clearTimeout(t); res(null); };
    img.src = url;
  });
const probeVideo = (url: string) =>
  new Promise<{ width: number; height: number; duration: number } | null>(res => {
    const v = document.createElement("video");
    const t = setTimeout(() => res(null), 8000);
    v.preload = "metadata";
    v.onloadedmetadata = () => { clearTimeout(t); res({ width: v.videoWidth, height: v.videoHeight, duration: v.duration }); };
    v.onerror = () => { clearTimeout(t); res(null); };
    v.src = url;
  });
/** 上传媒体：多选逐个串行上传（避免并发全屏 loading 抖动），视频先探测分辨率/时长随表单上报 */
const uploading = ref(0);
let uploadQueue: Promise<any> = Promise.resolve();
const doUpload = (options: UploadRequestOptions) => {
  uploading.value++;
  uploadQueue = uploadQueue.then(async () => {
    const file = options.file as File;
    try {
      let meta: { width: number; height: number; duration: number } | null = null;
      if (file.type.startsWith("video/")) {
        const objectUrl = URL.createObjectURL(file);
        meta = await probeVideo(objectUrl);
        URL.revokeObjectURL(objectUrl);
      }
      await uploadFileApi(file, meta ?? undefined);
      ElMessage.success(`「${file.name}」上传成功`);
    } finally {
      uploading.value--;
      if (!uploading.value) {
        proTable.value?.getTableList();
        loadStats();
      }
    }
  });
  return uploadQueue;
};

const fillMeta = async () => {
  filling.value = true;
  try {
    const all = await cmsPage("media", { pageNum: 1, pageSize: 1000 });
    const missing = (all.data.list as any[]).filter(r => !r.width || (r.kind === "video" && !r.duration));
    if (!missing.length) { ElMessage.info("所有媒体元信息已完整"); return; }
    const items: any[] = [];
    for (const r of missing) {
      const meta = r.kind === "video" ? await probeVideo(r.url) : await probeImage(r.url);
      if (meta) items.push({ url: r.url, ...meta });
    }
    if (!items.length) { ElMessage.warning("未能探测到元信息（资源不可达）"); return; }
    const res = await fillMediaMetaApi(items);
    ElMessage.success(`已补全 ${res.data.updated} 条元信息`);
    proTable.value?.getTableList();
  } finally {
    filling.value = false;
  }
};

const columns = reactive<ColumnProps[]>([
  { type: "index", label: "#", width: 60 },
  {
    prop: "url",
    label: "预览",
    width: 110,
    render: scope =>
      scope.row.kind === "video" ? (
        <video src={scope.row.url} style="width:80px;height:56px;object-fit:cover;border-radius:6px;background:#000" preload="metadata" />
      ) : (
        <el-image src={scope.row.url} fit="cover" style="width:80px;height:56px;border-radius:6px" preview-src-list={[scope.row.url]} preview-teleported lazy />
      )
  },
  { prop: "name", label: "文件名", minWidth: 220, showOverflowTooltip: true },
  { prop: "kind", label: "类型", width: 100, enum: kindEnum, search: { el: "select", props: { placeholder: "全部媒体" } } },
  { prop: "size", label: "大小", width: 110, render: scope => <span>{fmtSize(scope.row.size)}</span> },
  { prop: "resolution", label: "分辨率", width: 110, render: scope => <span>{scope.row.width && scope.row.height ? `${scope.row.width}×${scope.row.height}` : "-"}</span> },
  { prop: "duration", label: "时长", width: 80, render: scope => <span>{scope.row.kind === "video" ? fmtDur(scope.row.duration) : "-"}</span> },
  { prop: "user_id", label: "上传者 UID", width: 110 },
  { prop: "storage_driver", label: "存储", width: 90 },
  { prop: "created_at", label: "上传时间", width: 160, render: scope => <span>{scope.row.created_at ? dayjs(scope.row.created_at).format("YYYY-MM-DD HH:mm") : "-"}</span> },
  { prop: "operation", label: "操作", fixed: "right", width: 170 }
]);

const copyUrl = async (row: any) => {
  const url = `${location.origin}${row.url}`;
  try {
    await navigator.clipboard.writeText(url);
    ElMessage.success("链接已复制");
  } catch {
    ElMessage.info(url);
  }
};

const remove = async (row: any) => {
  const done = await useHandleData((p: any) => cmsDelete("media", p.id), { id: row.id }, `删除媒体「${row.name}」`).catch(() => false);
  if (done) {
    proTable.value?.getTableList();
    loadStats();
  }
};
</script>

<style scoped lang="scss">
.media-upload {
  display: inline-block;
  margin-right: 12px;
  vertical-align: middle;
}
.stat-row {
  margin-bottom: 12px;
  .stat-card {
    padding: 14px 18px;
    .stat-label {
      font-size: 13px;
      color: var(--el-text-color-secondary);
    }
    .stat-value {
      margin-top: 4px;
      font-size: 24px;
      font-weight: 600;
    }
  }
}
</style>