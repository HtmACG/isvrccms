/** 列表、通知和订阅共用同一条公开地址。 */
export function contentHref(item: { type: string; id: number; slug?: string | null }) {
  if (item.type === 'article') return '/article/' + encodeURIComponent(item.slug || item.id);
  if (item.type === 'work' || item.type === 'video') return '/' + item.type + '/' + item.id;
  return '/detail/' + item.id;
}
