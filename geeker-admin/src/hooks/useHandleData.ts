import { ElMessage, ElMessageBox } from "element-plus";

import { HandleData } from "./interface";

/**
 * @description 操作单条数据信息 (二次确认【删除、禁用、启用、重置密码】)
 * @param {Function} api 操作数据接口的api方法 (必传)
 * @param {Object} params 携带的操作数据参数 {id,params} (必传)
 * @param {String} message 提示信息 (必传)
 * @param {String} confirmType icon类型 (不必传,默认为 warning)
 * @returns {Promise}
 */
export const useHandleData = async (
  api: (params: any) => Promise<any>,
  params: any = {},
  message: string,
  confirmType: HandleData.MessageType = "warning"
) => {
  const confirmed = await ElMessageBox.confirm(`是否${message}？`, "确认操作", {
    confirmButtonText: "确定",
    cancelButtonText: "取消",
    type: confirmType,
    draggable: true
  }).then(() => true, () => false);
  if (!confirmed || !(await api(params))) return false;
  ElMessage.success("操作成功");
  return true;
};
