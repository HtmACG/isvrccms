/**
 * 顶部导航 tab 专用图标映射：统一使用 Phosphor 实心（fill）图标，
 * 与全站快捷操作条的实心图标风格一致，避免细线条小图标和导航文字并排时显得突兀。
 * key 必须与 src/lib/nav-config.ts 的 NAV_ICON_OPTIONS 白名单同步。
 */
import {
  ArrowSquareOut, Bell, BookOpen, Bookmark, ChatText, Crown, Envelope, FileText, Fire, Folder, Gear, Gift, Globe,
  Heart, House, Image, Info, Lightning, Link, MagnifyingGlass, MapPin, MusicNote, PencilLine, Rss, Shield, Sparkle,
  SquaresFour, Star, Tag, User, Users, VideoCamera, type Icon as PhosphorIcon,
} from '@phosphor-icons/react';

export const NAV_TAB_ICON_MAP: Record<string, PhosphorIcon> = {
  home: House,
  image: Image,
  'file-text': FileText,
  video: VideoCamera,
  'message-square': ChatText,
  'pen-line': PencilLine,
  search: MagnifyingGlass,
  bell: Bell,
  settings: Gear,
  user: User,
  users: Users,
  link: Link,
  'external-link': ArrowSquareOut,
  folder: Folder,
  'layout-grid': SquaresFour,
  star: Star,
  heart: Heart,
  bookmark: Bookmark,
  'book-open': BookOpen,
  flame: Fire,
  zap: Lightning,
  gift: Gift,
  crown: Crown,
  sparkles: Sparkle,
  globe: Globe,
  tag: Tag,
  shield: Shield,
  mail: Envelope,
  'map-pin': MapPin,
  info: Info,
  music: MusicNote,
  rss: Rss,
};