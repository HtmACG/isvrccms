<template>
  <div class="table-box">
    <ProTable ref="proTable" title="系统公告" :columns="columns" :request-api="getTableList" :pagination="false">
      <template #tableHeader>
        <el-button type="primary" :icon="CirclePlus" @click="openDialog()">发布公告</el-button>
        <el-button type="warning" plain :icon="Promotion" @click="broadcastVisible = true">全站广播</el-button>
        <el-button type="primary" plain :icon="Picture" @click="openAvatar">通知头像</el-button>
      </template>
      <template #operation="scope">
        <el-button type="primary" link :icon="EditPen" @click="openDialog(scope.row)">编辑</el-button>
        <el-button type="danger" link :icon="Delete" @click="remove(scope.row)">删除</el-button>
      </template>
    </ProTable>

    <el-dialog v-model="dialogVisible" :title="form.id ? '编辑公告' : '发布公告'" width="600px" draggable>
      <el-form ref="formRef" :model="form" :rules="rules" label-width="90px">
        <el-form-item label="标题" prop="title">
          <el-input v-model="form.title" />
        </el-form-item>
        <el-form-item label="内容" prop="content">
          <el-input v-model="form.content" type="textarea" :rows="5" />
        </el-form-item>
        <el-form-item label="立即发布">
          <el-switch v-model="form.status" :active-value="1" :inactive-value="0" />
        </el-form-item>
      </el-form>
      <template #footer>
        <el-button @click="dialogVisible = false">取消</el-button>
        <el-button type="primary" :loading="saving" @click="save">保存</el-button>
      </template>
    </el-dialog>

    <el-dialog v-model="broadcastVisible" title="全站广播" width="560px" draggable>
      <el-alert type="warning" :closable="false" :title="broadcastForm.scope === 'pick' ? '将向所选用户发送一条系统通知' : '将向所有正常状态用户发送一条系统通知，请谨慎操作'" class="mb12" />
      <el-form label-width="90px">
        <el-form-item label="接收范围">
          <el-radio-group v-model="broadcastForm.scope">
            <el-radio value="all">全部用户</el-radio>
            <el-radio value="pick">指定用户</el-radio>
          </el-radio-group>
        </el-form-item>
        <el-form-item v-if="broadcastForm.scope === 'pick'" label="选择用户">
          <el-select
            v-model="broadcastForm.userIds"
            multiple
            filterable
            remote
            reserve-keyword
            :remote-method="searchUsers"
            :loading="userSearching"
            placeholder="输入昵称 / 用户名搜索"
            style="width: 100%"
          >
            <el-option v-for="u in userOptions" :key="u.id" :label="`${u.nickname}（@${u.username}）`" :value="u.id" />
          </el-select>
        </el-form-item>
        <el-form-item label="标题">
          <el-input v-model="broadcastForm.title" placeholder="系统通知" />
        </el-form-item>
        <el-form-item label="内容">
          <el-input v-model="broadcastForm.content" type="textarea" :rows="4" />
        </el-form-item>
      </el-form>
      <template #footer>
        <el-button @click="broadcastVisible = false">取消</el-button>
        <el-button type="warning" :loading="broadcasting" @click="sendBroadcast">确认发送</el-button>
      </template>
    </el-dialog>
    <el-dialog v-model="avatarVisible" title="系统通知头像" width="480px" draggable>
      <el-alert type="info" :closable="false" title="展示在消息中心系统通知与公告行左侧；留空使用默认分类图标" class="mb12" />
      <div class="avatar-row">
        <el-avatar :size="64" shape="square" :src="avatar || undefined" class="avatar-preview">
          <el-icon :size="28"><Bell /></el-icon>
        </el-avatar>
        <div class="avatar-ops">
          <el-upload :show-file-list="false" :http-request="uploadAvatar" accept="image/*">
            <el-button type="primary" :loading="avatarUploading" :icon="Upload">上传头像</el-button>
          </el-upload>
          <el-button v-if="avatar" :icon="RefreshLeft" @click="saveAvatar('')">恢复默认</el-button>
        </div>
      </div>
      <el-form label-width="90px" class="mt12">
        <el-form-item label="图片地址">
          <el-input v-model="avatarInput" placeholder="上传后自动填入，也可粘贴外链地址" />
        </el-form-item>
      </el-form>
      <template #footer>
        <el-button @click="avatarVisible = false">取消</el-button>
        <el-button type="primary" :loading="avatarSaving" @click="saveAvatar(avatarInput.trim())">保存</el-button>
      </template>
    </el-dialog>
  </div>
</template>

<script setup lang="tsx" name="operateAnnouncement">
import { Bell, CirclePlus, Delete, EditPen, Picture, Promotion, RefreshLeft, Upload } from "@element-plus/icons-vue";
import dayjs from "dayjs";
import type { ElForm } from "element-plus";
import { ElMessage } from "element-plus";
import { reactive, ref } from "vue";

import { cmsCreate, cmsDelete, cmsList, cmsPage, cmsUpdate, getSettingsApi, saveSettingsApi, uploadFileApi } from "@/api/modules/cms";
import ProTable from "@/components/ProTable/index.vue";
import { ColumnProps, ProTableInstance } from "@/components/ProTable/interface";
import { useHandleData } from "@/hooks/useHandleData";

const proTable = ref<ProTableInstance>();
const getTableList = () => cmsList("announcements");

const columns = reactive<ColumnProps[]>([
  { type: "index", label: "#", width: 60 },
  { prop: "id", label: "ID", width: 70 },
  { prop: "title", label: "标题", minWidth: 180, showOverflowTooltip: true },
  { prop: "content", label: "内容", minWidth: 260, showOverflowTooltip: true },
  { prop: "status", label: "状态", width: 100, render: scope => (scope.row.status ? <el-tag size="small" type="success">已发布</el-tag> : <el-tag size="small" type="info">草稿</el-tag>) },
  { prop: "published_at", label: "发布时间", width: 170, render: scope => <span>{scope.row.published_at ? dayjs(scope.row.published_at).format("YYYY-MM-DD HH:mm") : "-"}</span> },
  { prop: "operation", label: "操作", fixed: "right", width: 160 }
]);

const dialogVisible = ref(false);
const saving = ref(false);
const formRef = ref<InstanceType<typeof ElForm>>();
const form = reactive<any>({ id: 0, title: "", content: "", status: 1 });
const rules = {
  title: [{ required: true, message: "请输入标题", trigger: "blur" }],
  content: [{ required: true, message: "请输入内容", trigger: "blur" }]
};

const openDialog = (row?: any) => {
  Object.assign(form, row ? { ...row, status: row.status ? 1 : 0 } : { id: 0, title: "", content: "", status: 1 });
  dialogVisible.value = true;
};

const save = () => {
  formRef.value?.validate(async valid => {
    if (!valid) return;
    saving.value = true;
    try {
      const body = { title: form.title, content: form.content, status: form.status };
      if (form.id) await cmsUpdate("announcements", form.id, body);
      else await cmsCreate("announcements", body);
      ElMessage.success("已保存");
      dialogVisible.value = false;
      proTable.value?.getTableList();
    } finally {
      saving.value = false;
    }
  });
};

const remove = async (row: any) => {
  const done = await useHandleData((p: any) => cmsDelete("announcements", p.id), { id: row.id }, `删除公告「${row.title}」`).catch(() => false);
  if (done) proTable.value?.getTableList();
};

const broadcastVisible = ref(false);
const broadcasting = ref(false);
const broadcastForm = reactive<{ title: string; content: string; scope: "all" | "pick"; userIds: number[] }>({ title: "", content: "", scope: "all", userIds: [] });
const userOptions = ref<any[]>([]);
const userSearching = ref(false);

const searchUsers = async (q: string) => {
  if (!q.trim()) {
    userOptions.value = [];
    return;
  }
  userSearching.value = true;
  try {
    const res = await cmsPage("users", { q: q.trim(), pageNum: 1, pageSize: 8 });
    userOptions.value = res.data.list || [];
  } catch {
    /* 拦截器已提示 */
  } finally {
    userSearching.value = false;
  }
};

const sendBroadcast = async () => {
  if (!broadcastForm.content.trim()) return ElMessage.warning("请输入广播内容");
  if (broadcastForm.scope === "pick" && !broadcastForm.userIds.length) return ElMessage.warning("请选择接收用户");
  broadcasting.value = true;
  try {
    const body: any = { title: broadcastForm.title || "系统通知", content: broadcastForm.content };
    if (broadcastForm.scope === "pick") body.userIds = broadcastForm.userIds;
    const res = await cmsCreate("broadcast", body);
    ElMessage.success(`通知已发送给 ${res.data?.count ?? 0} 位用户`);
    broadcastVisible.value = false;
    broadcastForm.title = "";
    broadcastForm.content = "";
    broadcastForm.scope = "all";
    broadcastForm.userIds = [];
    userOptions.value = [];
  } finally {
    broadcasting.value = false;
  }
};

/* 系统通知头像：存 settings.system_notice_avatar，前台消息中心系统通知/公告行左侧展示 */
const avatarVisible = ref(false);
const avatar = ref("");
const avatarInput = ref("");
const avatarUploading = ref(false);
const avatarSaving = ref(false);

const openAvatar = async () => {
  avatarVisible.value = true;
  try {
    const res = await getSettingsApi();
    avatar.value = res.data?.system_notice_avatar || "";
    avatarInput.value = avatar.value;
  } catch {
    /* 拦截器已提示 */
  }
};

const saveAvatar = async (url: string) => {
  avatarSaving.value = true;
  try {
    await saveSettingsApi({ system_notice_avatar: url });
    avatar.value = url;
    avatarInput.value = url;
    ElMessage.success(url ? "系统通知头像已更新" : "已恢复默认图标");
  } catch {
    /* 拦截器已提示 */
  } finally {
    avatarSaving.value = false;
  }
};

const uploadAvatar = async (option: any) => {
  avatarUploading.value = true;
  try {
    const res = await uploadFileApi(option.file);
    await saveAvatar(res.data.url);
  } catch (e: any) {
    ElMessage.error(e?.msg || e?.message || "上传失败");
  } finally {
    avatarUploading.value = false;
  }
};
</script>

<style scoped lang="scss">
.mb12 {
  margin-bottom: 12px;
}
.mt12 {
  margin-top: 12px;
}
.avatar-row {
  display: flex;
  gap: 16px;
  align-items: center;
}
.avatar-ops {
  display: flex;
  gap: 8px;
}
.avatar-preview {
  border: 1px solid var(--el-border-color-light);
  background: var(--el-fill-color-light);
}
</style>