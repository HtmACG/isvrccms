<template>
  <div class="table-box">
    <ProTable ref="proTable" title="用户列表" :columns="columns" :request-api="getTableList">
      <template #tableHeader>
        <el-button type="primary" :icon="Plus" @click="openCreate">新增用户</el-button>
      </template>
      <template #nickname="scope">
        <div class="user-cell">
          <el-avatar :size="28" :src="scope.row.avatar || undefined">{{ (scope.row.nickname || "U").slice(0, 1) }}</el-avatar>
          <div class="user-name">
            <span>{{ scope.row.nickname }}</span>
            <span class="username">@{{ scope.row.username }}</span>
          </div>
        </div>
      </template>
      <template #operation="scope">
        <div class="op-cell">
          <el-button type="primary" link :icon="EditPen" @click="openDialog(scope.row)">编辑</el-button>
          <el-dropdown trigger="click" @command="(cmd: string) => onCommand(cmd, scope.row)">
            <el-button type="info" link>更多</el-button>
            <template #dropdown>
              <el-dropdown-menu>
                <el-dropdown-item command="detail">注册信息</el-dropdown-item>
                <el-dropdown-item v-if="scope.row.status === 1" command="disable">禁用</el-dropdown-item>
                <el-dropdown-item v-else-if="scope.row.status === 0" command="enable">启用</el-dropdown-item>
                <el-dropdown-item v-if="scope.row.status !== 2 && scope.row.role !== 'super'" command="ban" divided>封禁</el-dropdown-item>
                <el-dropdown-item v-if="scope.row.status === 2" command="unban">解禁</el-dropdown-item>
                <template v-if="isSuper">
                  <el-dropdown-item command="resetPass">重置密码</el-dropdown-item>
                  <el-dropdown-item command="forceLogout">强制下线</el-dropdown-item>
                  <el-dropdown-item v-if="scope.row.role !== 'super'" command="remove" divided>删除用户</el-dropdown-item>
                </template>
              </el-dropdown-menu>
            </template>
          </el-dropdown>
        </div>
      </template>
    </ProTable>

    <!-- 编辑用户 -->
    <el-dialog v-model="dialogVisible" :title="`编辑用户：${current?.nickname || ''}`" width="560px" draggable>
      <el-form label-width="100px">
        <el-form-item label="昵称">
          <el-input v-model="form.nickname" maxlength="30" placeholder="用户昵称" />
        </el-form-item>
        <el-form-item label="邮箱">
          <el-input v-model="form.email" :disabled="!isSuper" placeholder="选填" />
        </el-form-item>
        <el-form-item label="账号状态">
          <el-switch v-model="form.status" :active-value="1" :inactive-value="0" active-text="正常" inactive-text="停用" />
        </el-form-item>
        <template v-if="isSuper">
          <el-form-item label="系统角色">
            <el-select v-model="form.role">
              <el-option label="普通用户" value="user" />
              <el-option label="创作者" value="creator" />
              <el-option label="管理员" value="admin" />
              <el-option label="超级管理员" value="super" />
            </el-select>
          </el-form-item>
          <el-form-item label="后台角色">
            <el-select v-model="form.admin_role_id" clearable placeholder="无（仅系统角色生效）">
              <el-option v-for="r in roles" :key="r.id" :label="`${r.name}（${r.code}）`" :value="r.id" />
            </el-select>
          </el-form-item>
        </template>
        <el-alert
          v-if="current && current.status === 2"
          type="warning"
          :closable="false"
          title="该用户处于封禁状态：保存不会自动解封，请在「更多 → 解禁」操作"
          class="mb12"
        />
        <el-alert
          v-if="!isSuper"
          type="info"
          :closable="false"
          title="修改邮箱、角色调整、重置密码、强制下线、删除用户仅超级管理员可操作"
          class="mb12"
        />
      </el-form>
      <template #footer>
        <el-button @click="dialogVisible = false">取消</el-button>
        <el-button type="primary" :loading="saving" @click="save">保存</el-button>
      </template>
    </el-dialog>

    <!-- 新增用户 -->
    <el-dialog v-model="createVisible" title="新增用户" width="560px" draggable>
      <el-form ref="createFormRef" :model="createForm" :rules="createRules" label-width="100px">
        <el-form-item label="用户名" prop="username">
          <el-input v-model="createForm.username" maxlength="24" placeholder="3-24 位字母、数字或下划线" />
        </el-form-item>
        <el-form-item label="昵称" prop="nickname">
          <el-input v-model="createForm.nickname" maxlength="30" placeholder="选填，默认同用户名" />
        </el-form-item>
        <el-form-item label="密码" prop="password">
          <el-input v-model="createForm.password" type="password" show-password placeholder="至少 6 位" autocomplete="new-password" />
        </el-form-item>
        <el-form-item label="邮箱" prop="email">
          <el-input v-model="createForm.email" placeholder="选填" />
        </el-form-item>
        <el-form-item v-if="isSuper" label="系统角色">
          <el-select v-model="createForm.role">
            <el-option label="普通用户" value="user" />
            <el-option label="管理员" value="admin" />
          </el-select>
        </el-form-item>
        <el-form-item label="账号状态">
          <el-switch v-model="createForm.status" :active-value="1" :inactive-value="0" active-text="正常" inactive-text="停用" />
        </el-form-item>
      </el-form>
      <template #footer>
        <el-button @click="createVisible = false">取消</el-button>
        <el-button type="primary" :loading="creating" @click="createUser">创建</el-button>
      </template>
    </el-dialog>

    <!-- 封禁用户 -->
    <el-dialog v-model="banVisible" :title="`封禁用户：${banRow?.nickname || ''}`" width="480px" draggable>
      <el-form label-width="90px">
        <el-form-item label="封禁原因">
          <el-input v-model="banForm.reason" type="textarea" :rows="2" maxlength="120" show-word-limit placeholder="选填，将公示于前台小黑屋" />
        </el-form-item>
        <el-form-item label="解封时间">
          <el-date-picker v-model="banForm.until" type="datetime" placeholder="留空为永久封禁" value-format="YYYY-MM-DDTHH:mm:ss" style="width: 100%" />
        </el-form-item>
        <el-alert type="warning" :closable="false" title="封禁后该用户所有会话立即失效，无法登录与互动，并公示于前台小黑屋" />
      </el-form>
      <template #footer>
        <el-button @click="banVisible = false">取消</el-button>
        <el-button type="danger" :loading="banning" @click="confirmBan">确认封禁</el-button>
      </template>
    </el-dialog>

    <!-- 注册信息详情 -->
    <el-drawer v-model="detailVisible" :title="`注册信息：${detailRow?.nickname || ''}`" size="420px">
      <el-descriptions v-if="detailRow" :column="1" border>
        <el-descriptions-item label="用户名">{{ detailRow.username }}</el-descriptions-item>
        <el-descriptions-item label="注册时间">{{ fmtTime(detailRow.created_at) }}</el-descriptions-item>
        <el-descriptions-item label="注册 IP">{{ detailRow.reg_ip || "-" }}</el-descriptions-item>
        <el-descriptions-item label="注册地址">{{ detailRow.reg_location || "-" }}</el-descriptions-item>
        <el-descriptions-item label="国家">{{ detailRow.reg_country || "-" }}</el-descriptions-item>
        <el-descriptions-item label="运营商">{{ detailRow.reg_isp || "-" }}</el-descriptions-item>
        <el-descriptions-item label="设备">{{ detailRow.reg_device || "-" }}</el-descriptions-item>
        <el-descriptions-item label="浏览器">{{ detailRow.reg_browser || "-" }}</el-descriptions-item>
        <el-descriptions-item label="操作系统">{{ detailRow.reg_os || "-" }}</el-descriptions-item>
        <el-descriptions-item label="绑定 QQ">
          <el-tag size="small" :type="detailRow.bind_qq ? 'success' : 'info'">{{ detailRow.bind_qq ? "已绑定" : "未绑定" }}</el-tag>
        </el-descriptions-item>
        <el-descriptions-item label="最近登录">{{ fmtTime(detailRow.last_login_at) }}</el-descriptions-item>
        <el-descriptions-item label="最近登录 IP">{{ detailRow.last_login_ip || "-" }}</el-descriptions-item>
        <el-descriptions-item label="关注数">{{ detailRow.following_count ?? 0 }}</el-descriptions-item>
        <el-descriptions-item label="粉丝数">{{ detailRow.follower_count ?? 0 }}</el-descriptions-item>
        <el-descriptions-item label="收藏数">{{ detailRow.favorite_count ?? 0 }}</el-descriptions-item>
        <el-descriptions-item label="评论数">{{ detailRow.comment_count ?? 0 }}</el-descriptions-item>
        <el-descriptions-item label="帖子数">{{ detailRow.post_count ?? 0 }}</el-descriptions-item>
        <el-descriptions-item label="图文数">{{ detailRow.work_count ?? 0 }}</el-descriptions-item>
        <el-descriptions-item label="视频数">{{ detailRow.video_count ?? 0 }}</el-descriptions-item>
        <el-descriptions-item label="文章数">{{ detailRow.article_count ?? 0 }}</el-descriptions-item>
      </el-descriptions>
      <el-alert
        v-if="detailRow && !detailRow.reg_ip && !detailRow.reg_location"
        type="info"
        :closable="false"
        class="mt12"
        title="该用户注册于本功能上线前，未采集到注册环境信息"
      />
    </el-drawer>
  </div>
</template>

<script setup lang="tsx" name="userList">
import { EditPen, Plus } from "@element-plus/icons-vue";
import dayjs from "dayjs";
import { ElMessage, ElMessageBox, type FormInstance, type FormRules } from "element-plus";
import { computed, onMounted, reactive, ref } from "vue";

import { cmsCreate, cmsDelete, cmsList, cmsPage, cmsUpdate } from "@/api/modules/cms";
import ProTable from "@/components/ProTable/index.vue";
import { ColumnProps, ProTableInstance } from "@/components/ProTable/interface";
import { useHandleData } from "@/hooks/useHandleData";
import { useUserStore } from "@/stores/modules/user";

const userStore = useUserStore();
const isSuper = computed(() => (userStore.userInfo as any).role === "super");

const proTable = ref<ProTableInstance>();
const getTableList = (params: any) => cmsPage("users", params);

const roles = ref<any[]>([]);
onMounted(async () => {
  if (isSuper.value) {
    try {
      const { data } = await cmsList<any>("roles");
      roles.value = data || [];
    } catch {
      roles.value = [];
    }
  }
});

const roleEnum = [
  { label: "超级管理员", value: "super", tagType: "danger" },
  { label: "管理员", value: "admin", tagType: "warning" },
  { label: "创作者", value: "creator", tagType: "success" },
  { label: "普通用户", value: "user", tagType: "info" }
];

const fmtTime = (v: string) => (v ? dayjs(v).format("YYYY-MM-DD HH:mm") : "-");

const columns = reactive<ColumnProps[]>([
  { type: "index", label: "#", width: 60 },
  { prop: "id", label: "ID", width: 80 },
  { prop: "nickname", label: "用户", minWidth: 180, search: { el: "input", key: "q", props: { placeholder: "用户名 / 昵称 / 邮箱" } } },
  { prop: "email", label: "邮箱", minWidth: 160, showOverflowTooltip: true, render: scope => <span>{scope.row.email || "-"}</span> },
  { prop: "role", label: "系统角色", width: 110, enum: roleEnum, search: { el: "select", props: { placeholder: "全部角色" } } },
  { prop: "admin_role", label: "后台角色", width: 120, render: scope => <span>{scope.row.admin_role?.name || "-"}</span> },
  { prop: "reg_location", label: "注册地", width: 120, showOverflowTooltip: true, render: scope => <span>{scope.row.reg_location || "-"}</span> },
  {
    prop: "binds",
    label: "第三方绑定",
    width: 130,
    render: scope => (
      <div class="bind-cell">
        <el-tag size="small" type={scope.row.bind_qq ? "primary" : "info"} effect={scope.row.bind_qq ? "light" : "plain"}>
          QQ
        </el-tag>
      </div>
    )
  },
  { prop: "following_count", label: "关注", width: 70 },
  { prop: "follower_count", label: "粉丝", width: 70 },
  { prop: "favorite_count", label: "收藏", width: 70 },
  { prop: "comment_count", label: "评论", width: 70 },
  {
    prop: "content_count",
    label: "作品",
    width: 80,
    render: scope => (
      <el-tooltip placement="top" content={`帖子 ${scope.row.post_count ?? 0} · 图文 ${scope.row.work_count ?? 0} · 视频 ${scope.row.video_count ?? 0} · 文章 ${scope.row.article_count ?? 0}`}>
        <span class="works-count">{scope.row.content_count ?? 0}</span>
      </el-tooltip>
    )
  },
  { prop: "status", label: "状态", width: 90, render: scope => (scope.row.status === 1 ? <el-tag size="small" type="success">正常</el-tag> : scope.row.status === 2 ? <el-tag size="small" type="danger">封禁</el-tag> : <el-tag size="small" type="warning">停用</el-tag>) },
  { prop: "created_at", label: "注册时间", width: 160, render: scope => <span>{fmtTime(scope.row.created_at)}</span> },
  { prop: "operation", label: "操作", fixed: "right", width: 120 }
]);

/* 编辑 */
const dialogVisible = ref(false);
const saving = ref(false);
const current = ref<any>(null);
const form = reactive<any>({ nickname: "", email: "", status: 1, role: "user", admin_role_id: null });

const openDialog = (row: any) => {
  current.value = row;
  form.nickname = row.nickname;
  form.email = row.email || "";
  form.status = row.status;
  form.role = row.role;
  form.admin_role_id = row.admin_role_id || null;
  dialogVisible.value = true;
};

const save = async () => {
  saving.value = true;
  try {
    const body: any = { nickname: form.nickname, email: form.email, status: form.status };
    if (isSuper.value) {
      body.role = form.role;
      body.admin_role_id = form.admin_role_id || null;
    }
    await cmsUpdate("users", current.value.id, body);
    ElMessage.success("已保存");
    dialogVisible.value = false;
    proTable.value?.getTableList();
  } finally {
    saving.value = false;
  }
};

/* 新增 */
const createVisible = ref(false);
const creating = ref(false);
const createFormRef = ref<FormInstance>();
const createForm = reactive({ username: "", nickname: "", password: "", email: "", role: "user", status: 1 });
const createRules: FormRules = {
  username: [
    { required: true, message: "请输入用户名", trigger: "blur" },
    { pattern: /^[a-zA-Z0-9_]{3,24}$/, message: "3-24 位字母、数字或下划线", trigger: "blur" }
  ],
  password: [
    { required: true, message: "请输入密码", trigger: "blur" },
    { min: 6, message: "密码至少 6 位", trigger: "blur" }
  ],
  email: [{ type: "email", message: "邮箱格式不正确", trigger: "blur" }]
};

const openCreate = () => {
  Object.assign(createForm, { username: "", nickname: "", password: "", email: "", role: "user", status: 1 });
  createVisible.value = true;
};

const createUser = () => {
  createFormRef.value?.validate(async valid => {
    if (!valid) return;
    creating.value = true;
    try {
      await cmsCreate("users", { ...createForm, email: createForm.email || undefined, nickname: createForm.nickname || undefined });
      ElMessage.success("用户已创建");
      createVisible.value = false;
      proTable.value?.getTableList();
    } finally {
      creating.value = false;
    }
  });
};

/* 详情 */
const detailVisible = ref(false);
const detailRow = ref<any>(null);

const onCommand = (cmd: string, row: any) => {
  if (cmd === "detail") {
    detailRow.value = row;
    detailVisible.value = true;
    return;
  }
  if (cmd === "disable" || cmd === "enable") return setStatus(row, cmd === "enable" ? 1 : 0);
  if (cmd === "ban") {
    banRow.value = row;
    banForm.reason = "";
    banForm.until = "";
    banVisible.value = true;
    return;
  }
  if (cmd === "unban") return unban(row);
  if (cmd === "resetPass") return resetPass(row);
  if (cmd === "forceLogout") return forceLogout(row);
  if (cmd === "remove") return removeUser(row);
};

const setStatus = async (row: any, status: number) => {
  const done = await useHandleData(
    (p: any) => cmsUpdate("users", p.id, { status: p.status }),
    { id: row.id, status },
    status === 1 ? `启用用户「${row.nickname}」` : `禁用用户「${row.nickname}」`
  ).catch(() => false);
  if (done) proTable.value?.getTableList();
};

/* 封禁 / 解禁 */
const banVisible = ref(false);
const banning = ref(false);
const banRow = ref<any>(null);
const banForm = reactive({ reason: "", until: "" });

const confirmBan = async () => {
  banning.value = true;
  try {
    await cmsUpdate("users", banRow.value.id, { ban: true, ban_reason: banForm.reason || undefined, ban_until: banForm.until || undefined });
    ElMessage.success("已封禁，前台小黑屋同步公示");
    banVisible.value = false;
    proTable.value?.getTableList();
  } finally {
    banning.value = false;
  }
};

const unban = async (row: any) => {
  const done = await useHandleData(
    (p: any) => cmsUpdate("users", p.id, { ban: false }),
    { id: row.id },
    `解禁用户「${row.nickname}」`
  ).catch(() => false);
  if (done) proTable.value?.getTableList();
};

const resetPass = async (row: any) => {
  const { value } = await ElMessageBox.prompt(`为「${row.nickname}」设置新密码（至少 6 位）`, "重置密码", {
    confirmButtonText: "确定",
    cancelButtonText: "取消",
    inputType: "password",
    inputValidator: (v: string) => (v && v.length >= 6 ? true : "新密码至少 6 位")
  }).catch(() => ({ value: "" }));
  if (!value) return;
  await cmsUpdate("users", row.id, { newPassword: value });
  ElMessage.success("密码已重置，该用户所有会话已失效");
};

const forceLogout = async (row: any) => {
  const done = await useHandleData(
    (p: any) => cmsUpdate("users", p.id, { forceLogout: true }),
    { id: row.id },
    `强制下线用户「${row.nickname}」`
  ).catch(() => false);
  if (done) proTable.value?.getTableList();
};

const removeUser = async (row: any) => {
  const done = await useHandleData(
    (p: any) => cmsDelete("users", p.id),
    { id: row.id },
    `删除用户「${row.nickname}」（其内容将移入回收站、评论隐藏、第三方绑定解除，不可恢复）`
  ).catch(() => false);
  if (done) proTable.value?.getTableList();
};
</script>

<style scoped lang="scss">
.op-cell {
  display: flex;
  gap: 8px;
  align-items: center;
  :deep(.el-dropdown) {
    line-height: 1;
  }
  :deep(.el-button) {
    height: auto;
    padding: 0;
  }
}
.user-cell {
  display: flex;
  gap: 8px;
  align-items: center;
  .user-name {
    display: flex;
    flex-direction: column;
    line-height: 1.3;
    .username {
      font-size: 12px;
      color: var(--el-text-color-secondary);
    }
  }
}
.bind-cell {
  display: flex;
  gap: 4px;
  justify-content: center;
}
.works-count {
  cursor: default;
  border-bottom: 1px dashed var(--el-border-color);
}
.mb12 {
  margin-bottom: 12px;
}
.mt12 {
  margin-top: 12px;
}
</style>