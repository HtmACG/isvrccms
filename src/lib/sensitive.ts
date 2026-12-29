import { query } from './db';
import { getSettings, truthy, numeric } from './settings';
import { ApiError } from './http';

export async function moderate(input: string) {
  const settings = await getSettings();
  if (!truthy(settings.sensitive_filter_enable, true)) return { text: input, hit: false };
  const words = await query<{ word: string }>('SELECT word FROM sensitive_words WHERE enabled=1');
  if (!words.length) return { text: input, hit: false };
  // 最小检测长度：长度低于该值的敏感词不参与检测（1 表示全部检测），避免短词误伤
  // 默认 3 与 setup-db.mjs 的种子值一致；缺键的老库不应比新建库更严，否则同一批词在两套库里表现不同。
  const minLen = Math.max(1, numeric(settings.sensitive_filter_min_length, 3));
  let output = input;
  let hit = false;
  for (const { word } of words) {
    if (!word || word.length < minLen) continue;
    const escaped = word.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const re = new RegExp(escaped, 'gi');
    if (re.test(output)) {
      hit = true;
      if ((settings.sensitive_filter_mode || 'reject') === 'replace') output = output.replace(re, '***');
    }
  }
  if (hit && (settings.sensitive_filter_mode || 'reject') === 'reject') {
    throw new ApiError(400, `内容包含敏感词「${words.find((w) => w.word.length >= minLen && input.toLowerCase().includes(w.word.toLowerCase()))?.word || ''}」，请修改后再提交`, 'bad_request');
  }
  return { text: output, hit };
}
