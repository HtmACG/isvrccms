const userFields = ['nickname', 'email', 'role', 'admin_role_id', 'status', 'newPassword', 'forceLogout'];

// 仅记录固定字段名和操作结果，禁止序列化请求体或第三方响应。
export function auditDetail(action: string, detail: unknown) {
  const data = detail as Record<string, unknown> | undefined;
  const fields = data?.fields;
  if (action === 'user.update' && Array.isArray(fields)) {
    return JSON.stringify({ result: 'ok', fields: userFields.filter(k => fields.includes(k)) });
  }
  if (action === 'settings.update' && Number.isSafeInteger(data?.keys)) {
    return JSON.stringify({ result: 'ok', keys: data?.keys });
  }
  return JSON.stringify({ result: 'ok' });
}
