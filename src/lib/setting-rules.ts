import { ApiError } from './http';

const switches = new Set('admin_2fa_required api_enable article_audit cache_enable captcha_enable captcha_login captcha_register code_login_enable comment_enable custom_code_enable favorite_enable font_heading_serif imagebed_default imagebed_enable like_enable link_target_blank mail_smtp_secure password_complex post_audit post_delete_enable post_edit_enable rate_limit_enable realname_enable realname_force register_audit register_email_verify register_enabled secret_wall_enable sensitive_filter_enable share_enable site_status upload_video_enable video_audit vote_enable watermark_enable'.split(' '));
const strings = new Set('agreement_cancel agreement_privacy agreement_rules agreement_service announcement api_author_uid api_ip_whitelist api_token custom_footer_code custom_head_code font_cjk font_cjk_custom font_code font_latin font_line_height font_scale font_size footer_bug_report footer_contact footer_copyright footer_email footer_feedback footer_help footer_official_group_qr footer_privacy footer_terms home_hero_desc home_hero_title home_page imagebed_token imagebed_url mail_from mail_from_name mail_smtp_host mail_smtp_pass mail_smtp_user nav_config oauth_qq_appid oauth_qq_appkey oauth_qq_callback_domain page_blocks page_config realname_aliyun_api_url realname_aliyun_appcode review_strategy site_browser_title site_close_notice site_description site_favicon site_icp site_keywords site_licenses site_logo site_logo_dark site_logo_light site_name site_police site_slogan site_url system_notice_avatar theme_color upload_image_types watermark_image watermark_text webmaster_email'.split(' '));
const ranges: Record<string, [number, number]> = {
  upload_user_hourly: [0, 100000],
  upload_user_quota_mb: [0, 1048576],
  password_min_length: [6, 32],
  login_fail_lock: [0, 20],
  session_timeout: [1, 43200],
  post_edit_window: [0, 10080],
  comment_max_depth: [1, 5],
  rate_limit_post: [1, 1000],
  rate_limit_comment: [1, 1000],
  sensitive_filter_min_length: [1, 10],
  mail_smtp_port: [1, 65535],
  upload_image_max_size: [1, 100],
  upload_image_max_count: [1, 18],
  upload_video_max_size: [1, 2048],
  creator_quota_mb: [0, 1048576],
  card_radius: [0, 32],
};
const choices: Record<string, string[]> = {
  site_logo_mode: ["combo", "image"],
  captcha_type: ["image", "slider"],
  sensitive_filter_mode: ["reject", "replace", "review"],
  upload_date_folders: ["month", "day"],
  image_compress_level: ["none", "low", "medium", "high"],
  watermark_type: ["text", "image"],
  watermark_position: ["bottom-right", "bottom-left", "top-right", "top-left", "center"],
  realname_provider: ["manual", "aliyun"],
};

export function validateSetting(key: string, value: unknown): string {
  const invalid = () => new ApiError(400, '未知配置项或值不合法：' + key.slice(0, 64));
  if (switches.has(key)) {
    if (value === true || value === 1 || value === '1') return '1';
    if (value === false || value === 0 || value === '0') return '0';
    throw invalid();
  }
  if (typeof value !== 'string' && typeof value !== 'number') throw invalid();
  const text = String(value);
  if (key === 'api_token' && text && (text.trim().length < 32 || text !== text.trim())) throw new ApiError(400, 'API 令牌至少 32 个字符且首尾不能有空格');
  if (Object.hasOwn(ranges,key)) {
    const [min,max] = ranges[key];
    const n = Number(text);
    if (!/^\d+$/.test(text) || !Number.isSafeInteger(n) || n < min || n > max) throw invalid();
    return String(n);
  }
  if (Object.hasOwn(choices,key) && choices[key].includes(text)) return text;
  if (!strings.has(key) || text.length > 262144) throw invalid();
  if (['page_blocks','nav_config','page_config'].includes(key)) {
    try {
      const data = JSON.parse(text);
      if (!data || typeof data !== 'object' || Array.isArray(data) !== (key === 'nav_config')) throw invalid();
    } catch { throw invalid(); }
  }
  return text;
}
