<template>
  <div class="card tf-setting">
    <el-alert type="info" :closable="false" show-icon class="tf-alert">
      <template #title>后台二步验证（身份验证器 App 动态码）</template>
      <div class="tf-alert-desc">
        开启「进入后台需要二步验证」后，所有管理员打开后台前都必须输入身份验证器显示的 6 位动态码；未绑定的管理员首次进入时会自动引导扫码绑定。管理员只要本人绑定了身份验证器，即使全局开关关闭，进入后台同样需要动态码。
      </div>
    </el-alert>

    <!-- 全局开关 -->
    <section class="tf-group">
      <div class="tf-group-head">
        <div>
          <h4 class="tf-group-title">进入后台是否需要二步验证</h4>
          <p class="tf-group-note">对应系统设置 · 注册登录 · 后台二步验证（admin_2fa_required），保存后立即生效</p>
        </div>
        <el-switch v-model="globalOn" :loading="savingGlobal" :disabled="!canSetting || savingGlobal || statusLoading" @change="onGlobalChange" />
      </div>
      <p v-if="!canSetting" class="tf-hint">当前角色没有「站点设置」权限，仅可查看开关状态，无法修改</p>
    </section>

    <!-- 当前账号绑定 -->
    <section class="tf-group">
      <div class="tf-group-head">
        <div>
          <h4 class="tf-group-title">当前账号的身份验证器</h4>
          <p class="tf-group-note">
            账号 {{ accountName }}
            <template v-if="status?.bound"> · 已绑定（{{ formatTime(status.enabledAt) }}）</template>
            <template v-else> · 未绑定</template>
          </p>
        </div>
        <el-tag :type="status?.bound ? 'success' : 'info'" effect="plain" size="small">{{ status?.bound ? "已绑定" : "未绑定" }}</el-tag>
      </div>

      <div v-if="statusLoading" class="tf-loading">正在获取绑定状态…</div>

      <!-- 未绑定：扫码绑定 -->
      <template v-else-if="status && !status.bound">
        <div v-if="setup" class="tf-qr-wrap">
          <img :src="setup.qr" alt="二步验证二维码" class="tf-qr" />
          <div class="tf-qr-side">
            <ol class="tf-steps">
              <li>在手机安装 Google Authenticator、Microsoft Authenticator 或 1Password 等身份验证器</li>
              <li>扫描左侧二维码，或手动输入下方密钥</li>
              <li>输入身份验证器显示的 6 位动态验证码并点击「确认绑定」</li>
            </ol>
            <div class="tf-kv">
              <span class="tf-label">密钥</span>
              <code class="tf-code">{{ setup.secret }}</code>
              <el-button size="small" text @click="copySecret">{{ copied ? "已复制" : "复制" }}</el-button>
              <el-button size="small" text :loading="setupLoading" @click="refreshSetup">重新生成</el-button>
            </div>
          </div>
        </div>
        <div v-else class="tf-empty">
          <el-button type="primary" :loading="setupLoading" @click="refreshSetup">获取绑定二维码</el-button>
        </div>

        <div v-if="setup" class="tf-code-row">
          <el-input v-model="code" class="tf-code-input" maxlength="6" inputmode="numeric" autocomplete="one-time-code" placeholder="6 位动态验证码" @input="onCodeInput" />
          <el-button type="primary" :loading="submitting" :disabled="code.length !== 6" @click="activate">确认绑定</el-button>
        </div>
      </template>

      <!-- 已绑定：解绑 -->
      <template v-else-if="status?.bound">
        <p class="tf-hint">需要先验证身份验证器当前的 6 位动态码，才能解除该账号的二步验证绑定（更换设备请先解绑后重新绑定）</p>
        <div class="tf-code-row">
          <el-input v-model="code" class="tf-code-input" maxlength="6" inputmode="numeric" autocomplete="one-time-code" placeholder="6 位动态验证码" @input="onCodeInput" />
          <el-button type="danger" plain :loading="submitting" :disabled="code.length !== 6" @click="disable">解绑身份验证器</el-button>
        </div>
      </template>

      <p v-if="error" class="tf-error">{{ error }}</p>
    </section>
  </div>
</template>

<script setup lang="ts" name="systemTwoFactor">
import { computed, onMounted, ref } from "vue";
import { ElMessage, ElMessageBox } from "element-plus";
import http from "@/api";
import { saveSettingsApi } from "@/api/modules/cms";
import { useUserStore } from "@/stores/modules/user";

interface TwoFactorStatus {
  globalRequired: boolean;
  bound: boolean;
  verified: boolean;
  enforced: boolean;
  required: boolean;
  enabledAt?: string | null;
}
interface SetupData {
  secret: string;
  otpauth: string;
  qr: string;
  issuer: string;
  account: string;
}

const userStore = useUserStore();
const status = ref<TwoFactorStatus | null>(null);
const setup = ref<SetupData | null>(null);
const code = ref("");
const error = ref("");
const copied = ref(false);
const statusLoading = ref(false);
const setupLoading = ref(false);
const submitting = ref(false);
const savingGlobal = ref(false);
const globalOn = ref(false);

const canSetting = computed(() => {
  const perms: string[] = (userStore.userInfo as any)?.permissions || ["*"];
  return perms.includes("*") || perms.includes("setting");
});
const accountName = computed(() => (userStore.userInfo as any)?.username || (userStore.userInfo as any)?.name || "管理员");

const formatTime = (raw?: string | null) => {
  if (!raw) return "-";
  const d = new Date(String(raw).replace(" ", "T"));
  if (Number.isNaN(d.getTime())) return String(raw);
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
};

const load = async () => {
  statusLoading.value = true;
  error.value = "";
  try {
    const { data } = await http.get<TwoFactorStatus>("/admin/2fa/status", {}, { loading: false });
    status.value = data || null;
    globalOn.value = Boolean(data?.globalRequired);
  } catch (e: any) {
    error.value = e?.message || e?.msg || "获取二步验证状态失败";
  } finally {
    statusLoading.value = false;
  }
};

/** 开关切换：写入设置项 admin_2fa_required（'1'/'0'） */
const onGlobalChange = async (val: string | number | boolean) => {
  const next = Boolean(val);
  savingGlobal.value = true;
  error.value = "";
  try {
    await saveSettingsApi({ admin_2fa_required: next ? "1" : "0" });
    ElMessage.success(next ? "已开启进入后台二步验证" : "已关闭进入后台二步验证");
    const prev = status.value;
    if (status.value) status.value.globalRequired = next;
    // 刚开启且本会话尚未通过二步验证：清掉后台缓存的会话信息并刷新，由路由守卫进入绑定 / 验证页
    if (next && !prev?.verified) {
      try {
        localStorage.removeItem("geeker-user");
      } catch {
        /* 忽略 */
      }
      window.location.reload();
      return;
    }
    await load();
  } catch (e: any) {
    globalOn.value = !next;
    error.value = e?.message || e?.msg || "保存失败";
  } finally {
    savingGlobal.value = false;
  }
};

const refreshSetup = async () => {
  error.value = "";
  setupLoading.value = true;
  try {
    const { data } = await http.post<SetupData>("/admin/2fa/setup", {}, { loading: false });
    setup.value = data || null;
    code.value = "";
  } catch (e: any) {
    error.value = e?.message || e?.msg || "生成绑定二维码失败";
  } finally {
    setupLoading.value = false;
  }
};

const onCodeInput = (val: string) => {
  code.value = String(val || "")
    .replace(/\D/g, "")
    .slice(0, 6);
  error.value = "";
};

const copySecret = async () => {
  if (!setup.value?.secret) return;
  try {
    await navigator.clipboard.writeText(setup.value.secret);
    copied.value = true;
    setTimeout(() => (copied.value = false), 1500);
  } catch {
    error.value = "复制失败，请手动选择密钥复制";
  }
};

const activate = async () => {
  if (!/^\d{6}$/.test(code.value)) {
    error.value = "请输入 6 位数字动态验证码";
    return;
  }
  error.value = "";
  submitting.value = true;
  try {
    await http.post("/admin/2fa/activate", { code: code.value }, { loading: false });
    ElMessage.success("二步验证已绑定");
    setup.value = null;
    code.value = "";
    await load();
  } catch (e: any) {
    error.value = e?.message || e?.msg || "绑定失败，请重试";
    code.value = "";
  } finally {
    submitting.value = false;
  }
};

const disable = async () => {
  if (!/^\d{6}$/.test(code.value)) {
    error.value = "请输入 6 位数字动态验证码";
    return;
  }
  try {
    await ElMessageBox.confirm("解绑后该账号不再需要动态码（若全局开关开启，仍会被要求重新绑定）。确认解绑？", "解绑身份验证器", {
      type: "warning",
      confirmButtonText: "确认解绑",
      cancelButtonText: "取消"
    });
  } catch {
    return;
  }
  error.value = "";
  submitting.value = true;
  try {
    await http.post("/admin/2fa/disable", { code: code.value }, { loading: false });
    ElMessage.success("已解除二步验证绑定");
    code.value = "";
    setup.value = null;
    await load();
  } catch (e: any) {
    error.value = e?.message || e?.msg || "解绑失败，请重试";
    code.value = "";
  } finally {
    submitting.value = false;
  }
};

onMounted(load);
</script>

<style scoped lang="scss">
.tf-setting {
  display: flex;
  flex-direction: column;
  gap: 18px;
}
.tf-alert {
  :deep(.el-alert__content) {
    line-height: 1.7;
  }
}
.tf-alert-desc {
  font-size: 13px;
  line-height: 1.7;
}
.tf-group {
  border: 1px solid var(--el-border-color-light, #e4e7ed);
  border-radius: 6px;
  padding: 16px 18px;
}
.tf-group-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 16px;
}
.tf-group-title {
  margin: 0 0 4px;
  font-size: 14px;
  font-weight: 600;
  color: var(--el-text-color-primary, #303133);
}
.tf-group-note {
  margin: 0;
  font-size: 12px;
  color: var(--el-text-color-secondary, #909399);
  line-height: 1.6;
}
.tf-hint {
  margin: 10px 0 0;
  font-size: 12px;
  color: var(--el-text-color-secondary, #909399);
  line-height: 1.6;
}
.tf-loading {
  padding: 14px 0;
  font-size: 13px;
  color: var(--el-text-color-secondary, #909399);
}
.tf-qr-wrap {
  display: flex;
  gap: 18px;
  margin-top: 14px;
  padding: 14px;
  border: 1px solid var(--el-border-color-lighter, #ebeef5);
  border-radius: 6px;
  background: var(--el-fill-color-lighter, #fafafa);
}
.tf-qr {
  width: 160px;
  height: 160px;
  flex-shrink: 0;
  background: #fff;
  border: 1px solid var(--el-border-color-light, #e4e7ed);
  border-radius: 4px;
}
.tf-qr-side {
  min-width: 0;
  flex: 1;
  display: flex;
  flex-direction: column;
  gap: 10px;
}
.tf-steps {
  margin: 0;
  padding-left: 18px;
  font-size: 13px;
  line-height: 1.8;
  color: var(--el-text-color-regular, #606266);
}
.tf-kv {
  display: flex;
  align-items: center;
  gap: 8px;
  flex-wrap: wrap;
}
.tf-label {
  font-size: 12px;
  color: var(--el-text-color-secondary, #909399);
}
.tf-code {
  font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
  font-size: 13px;
  color: var(--el-text-color-primary, #303133);
  word-break: break-all;
  letter-spacing: 0.5px;
}
.tf-empty {
  margin-top: 14px;
}
.tf-code-row {
  display: flex;
  align-items: center;
  gap: 10px;
  margin-top: 14px;
  max-width: 420px;
}
.tf-code-input {
  flex: 1;
  :deep(.el-input__inner) {
    text-align: center;
    letter-spacing: 4px;
    font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
  }
}
.tf-error {
  margin: 10px 0 0;
  font-size: 13px;
  color: var(--el-color-danger, #f56c6c);
}
@media (max-width: 720px) {
  .tf-qr-wrap {
    flex-direction: column;
  }
  .tf-qr {
    align-self: center;
  }
}
</style>