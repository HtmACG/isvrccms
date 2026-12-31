// 抓取公开 RSS/Atom 订阅源并填充本机开发库的文章内容。
// 仅允许本机开发库 isvrcms，不连接或修改任何生产环境数据库。
import mysql from 'mysql2/promise';
import bcrypt from 'bcryptjs';
import sanitizeHtml from 'sanitize-html';
import { createHash, randomBytes, randomInt } from 'node:crypto';

const { DB_HOST, DB_PORT, DB_NAME, DB_USER, DB_PASSWORD } = process.env;
if (DB_HOST !== '127.0.0.1' || DB_NAME !== 'isvrcms') {
  throw Error('仅支持本机开发库 127.0.0.1 / isvrcms，已拒绝执行');
}

const FEEDS = [
  {
    slug: 'ithome', name: 'IT之家', url: 'https://www.ithome.com/rss/', limit: 24,
    category: '科技资讯', categorySlug: 'tech-news', categoryDesc: '来自 IT之家的互联网与科技资讯',
    avatar: '/brand/avatar-admin.png',
  },
  {
    slug: 'sspai', name: '少数派', url: 'https://sspai.com/feed', limit: 10,
    category: '数字生活', categorySlug: 'digital-life', categoryDesc: '来自少数派的数字生活与效率内容',
    avatar: '/brand/avatar-lin.png',
  },
  {
    slug: 'freebuf', name: 'FreeBuf', url: 'https://www.freebuf.com/feed', limit: 20,
    category: '网络安全', categorySlug: 'security', categoryDesc: '来自 FreeBuf 的网络安全动态',
    avatar: '/brand/avatar-gu.png',
  },
  {
    slug: 'ifanr', name: '爱范儿', url: 'https://www.ifanr.com/feed', limit: 20,
    category: '消费电子', categorySlug: 'consumer-tech', categoryDesc: '来自爱范儿的消费电子与汽车科技内容',
    avatar: '/brand/avatar-shen.png',
  },
  {
    slug: 'leiphone', name: '雷峰网', url: 'https://www.leiphone.com/feed', limit: 20,
    category: '人工智能', categorySlug: 'ai-industry', categoryDesc: '来自雷峰网的人工智能与产业动态',
    avatar: '/brand/avatar-default.png',
  },
];

const XML_ENTITIES = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ' };

function decodeXml(value) {
  return String(value ?? '')
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1')
    .replace(/&#x([0-9a-f]+);/gi, (_, hex) => {
      const code = Number.parseInt(hex, 16);
      return Number.isFinite(code) ? String.fromCodePoint(code) : '';
    })
    .replace(/&#(\d+);/g, (_, dec) => {
      const code = Number(dec);
      return Number.isFinite(code) ? String.fromCodePoint(code) : '';
    })
    .replace(/&([a-z][a-z0-9]+);/gi, (all, name) => XML_ENTITIES[name.toLowerCase()] ?? all);
}

function plainText(value) {
  return sanitizeHtml(decodeXml(value), { allowedTags: [], allowedAttributes: {} })
    .replace(/\s+/g, ' ')
    .trim();
}

function tag(block, name) {
  const escaped = name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const match = block.match(new RegExp(`<${escaped}(?:\\s[^>]*)?>([\\s\\S]*?)<\\/${escaped}>`, 'i'));
  return match ? match[1].trim() : '';
}

function linkOf(block) {
  const text = decodeXml(tag(block, 'link')).trim();
  if (text && /^https?:\/\//i.test(text)) return text;
  const href = block.match(/<link\b[^>]*\bhref=["']([^"']+)["']/i)?.[1];
  return href ? decodeXml(href).trim() : '';
}

function normalizeUrl(raw) {
  try {
    const url = new URL(decodeXml(raw).trim());
    for (const key of [...url.searchParams.keys()]) {
      if (/^(utm_|spm$|from$|share|ref$)/i.test(key)) url.searchParams.delete(key);
    }
    url.hash = '';
    return url.href;
  } catch {
    return decodeXml(raw).trim();
  }
}

function absoluteImage(raw, base) {
  let src = decodeXml(raw || '').trim();
  if (!src) return null;
  if (src.startsWith('//')) src = `https:${src}`;
  if (!/^https?:\/\//i.test(src)) {
    try { src = new URL(src, base).href; } catch { return null; }
  }
  return /^https?:\/\//i.test(src) && src.length <= 500 ? src : null;
}

function sanitizeContent(raw, base) {
  const decoded = decodeXml(raw);
  return sanitizeHtml(decoded, {
    allowedTags: [
      'p', 'br', 'strong', 'b', 'em', 'i', 'u', 's', 'del', 'blockquote', 'ul', 'ol', 'li',
      'h2', 'h3', 'h4', 'h5', 'pre', 'code', 'a', 'img', 'figure', 'figcaption',
      'table', 'thead', 'tbody', 'tr', 'th', 'td', 'hr', 'span', 'div',
    ],
    allowedAttributes: {
      a: ['href', 'title'],
      img: ['src', 'alt', 'title'],
    },
    allowedSchemes: ['http', 'https', 'mailto'],
    allowedSchemesByTag: { img: ['http', 'https'] },
    transformTags: {
      a: (_tag, attrs) => {
        const href = String(attrs.href || '').trim();
        if (!/^https?:\/\//i.test(href) && !href.startsWith('mailto:')) return { tagName: 'span', attribs: {} };
        return { tagName: 'a', attribs: { href, target: '_blank', rel: 'noopener noreferrer' } };
      },
      img: (_tag, attrs) => {
        const src = absoluteImage(attrs.src, base);
        if (!src) return { tagName: 'span', attribs: {} };
        return { tagName: 'img', attribs: { src, alt: String(attrs.alt || '').slice(0, 120), loading: 'lazy' } };
      },
    },
    exclusiveFilter: (frame) => ['span', 'div', 'p'].includes(frame.tag) && !frame.text.trim() && !frame.mediaChildren?.length,
  }).trim();
}

function firstImage(rawHtml, sanitizedHtml, block, base) {
  const fromClean = sanitizedHtml.match(/<img\b[^>]*\bsrc="([^"]+)"/i)?.[1];
  const candidates = [
    fromClean,
    decodeXml(rawHtml).match(/<img\b[^>]*\bsrc=["']([^"']+)["']/i)?.[1],
    block.match(/<media:content\b[^>]*\burl=["']([^"']+)["']/i)?.[1],
    block.match(/<media:thumbnail\b[^>]*\burl=["']([^"']+)["']/i)?.[1],
    block.match(/<enclosure\b[^>]*\burl=["']([^"']+)["']/i)?.[1],
    tag(block, 'image'),
    decodeXml(block.match(/<image\b[^>]*>([\s\S]*?)<\/image>/i)?.[1] || '').match(/https?:\/\/[^\s<"']+/i)?.[0],
  ];
  for (const candidate of candidates) {
    const image = absoluteImage(candidate, base);
    if (image) return image;
  }
  return null;
}

function extractItems(xml, feed) {
  const blocks = [...xml.matchAll(/<(item|entry)(?:\s[^>]*)?>[\s\S]*?<\/\1>/gi)].map((m) => m[0]);
  const items = [];
  for (const [index, block] of blocks.entries()) {
    const title = plainText(tag(block, 'title')).slice(0, 240);
    const rawLink = linkOf(block);
    const link = normalizeUrl(rawLink);
    if (!title || !/^https?:\/\//i.test(link)) continue;

    const rawContent = tag(block, 'content:encoded') || tag(block, 'content') || tag(block, 'description') || tag(block, 'summary');
    const html = sanitizeContent(rawContent, link);
    const text = plainText(rawContent).replace(/\s*查看全文\s*$/g, '').trim();
    if (!text && !html) continue;

    const dateRaw = tag(block, 'pubDate') || tag(block, 'published') || tag(block, 'updated') || tag(block, 'dc:date');
    const parsedDate = new Date(decodeXml(dateRaw));
    const publishedAt = Number.isNaN(parsedDate.getTime())
      ? new Date(Date.now() - index * 6 * 60 * 1000)
      : parsedDate;

    const sourceUrl = link;
    const guid = plainText(tag(block, 'guid')) || sourceUrl || title;
    const contentBody = (html || `<p>${text}</p>`) +
      `<hr><p><small>内容来自 RSS 订阅源 <strong>${escapeHtml(feed.name)}</strong> · <a href="${escapeHtml(sourceUrl)}" target="_blank" rel="noopener noreferrer">查看原文</a></small></p>`;
    const summary = text.length > 260 ? `${text.slice(0, 260)}…` : (text || title);
    const cover = firstImage(rawContent, html, block, link);

    items.push({
      feed,
      title,
      slug: `rss-${createHash('sha1').update(`${feed.slug}|${guid}|${sourceUrl}`).digest('hex').slice(0, 12)}`,
      summary: summary.slice(0, 480),
      content: contentBody,
      cover,
      sourceUrl,
      guid,
      publishedAt,
    });
  }
  return items
    .sort((a, b) => b.publishedAt.getTime() - a.publishedAt.getTime())
    .slice(0, feed.limit);
}

function escapeHtml(value) {
  return String(value ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

async function fetchFeed(feed) {
  const response = await fetch(feed.url, {
    headers: {
      'user-agent': 'Mozilla/5.0 (compatible; IsvrcCMS-RSS-Importer/1.0)',
      accept: 'application/rss+xml, application/atom+xml, application/xml, text/xml, */*',
    },
    signal: AbortSignal.timeout(25000),
    redirect: 'follow',
  });
  if (!response.ok) throw Error(`HTTP ${response.status}`);
  const xml = await response.text();
  if (!/<(?:rss|feed|rdf:RDF)\b/i.test(xml)) throw Error('响应不是 RSS/Atom XML');
  return extractItems(xml, feed);
}

const conn = await mysql.createConnection({
  host: DB_HOST,
  port: Number(DB_PORT || 3306),
  database: DB_NAME,
  user: DB_USER,
  password: DB_PASSWORD,
  charset: 'utf8mb4',
});
const query = async (sql, args = []) => (await conn.query(sql, args))[0];

try {
  const feedResults = await Promise.all(FEEDS.map(async (feed) => {
    try {
      const items = await fetchFeed(feed);
      return { feed, items };
    } catch (error) {
      console.warn(`[skip] ${feed.name}: ${error.message}`);
      return { feed, items: [] };
    }
  }));
  const allItems = feedResults.flatMap((r) => r.items);
  if (!allItems.length) throw Error('所有 RSS 订阅源均未获取到内容，已取消写入');
  allItems.sort((a, b) => b.publishedAt.getTime() - a.publishedAt.getTime());

  await conn.beginTransaction();
  const categoryIds = new Map();
  const authorIds = new Map();
  const tagIds = new Map();
  let nextFurId = Number((await query('SELECT GREATEST(COALESCE(MAX(fur_id), 20000), 20000) + 1 AS n FROM users'))[0].n);

  for (const [i, feed] of FEEDS.entries()) {
    let rows = await query("SELECT id FROM categories WHERE kind='article' AND slug=? LIMIT 1", [feed.categorySlug]);
    let categoryId = rows[0]?.id;
    if (!categoryId) {
      const result = await query('INSERT INTO categories(kind,name,slug,description,sort,status) VALUES (?,?,?,?,?,1)', [
        'article', feed.category, feed.categorySlug, feed.categoryDesc, 20 + i,
      ]);
      categoryId = result.insertId;
    } else {
      await query('UPDATE categories SET name=?,description=?,status=1 WHERE id=?', [feed.category, feed.categoryDesc, categoryId]);
    }
    categoryIds.set(feed.slug, categoryId);

    const username = `rss_${feed.slug}`;
    rows = await query('SELECT id FROM users WHERE username=? LIMIT 1', [username]);
    let authorId = rows[0]?.id;
    if (!authorId) {
      const result = await query(
        'INSERT INTO users(fur_id,username,nickname,password,avatar,bio,role,status) VALUES (?,?,?,?,?,?,?,1)',
        [nextFurId++, username, feed.name, await bcrypt.hash(randomBytes(24).toString('hex'), 10), feed.avatar, `RSS 订阅账号 · ${feed.name}`, 'user'],
      );
      authorId = result.insertId;
    } else {
      await query('UPDATE users SET nickname=?,avatar=?,status=1 WHERE id=?', [feed.name, feed.avatar, authorId]);
    }
    authorIds.set(feed.slug, authorId);

    for (const [tagIndex, tagInfo] of [
      { name: feed.name, slug: `src-${feed.slug}` },
      { name: feed.category, slug: `cat-${feed.categorySlug}` },
    ].entries()) {
      let tagRows = await query('SELECT id FROM tags WHERE slug=? LIMIT 1', [tagInfo.slug]);
      let tagId = tagRows[0]?.id;
      if (!tagId) {
        tagId = (await query('INSERT INTO tags(name,slug,description) VALUES (?,?,?)', [
          tagInfo.name, tagInfo.slug, tagInfo.name + ' RSS 内容',
        ])).insertId;
      }
      tagIds.set(`${feed.slug}:${tagIndex}`, tagId);
    }
  }

  let inserted = 0;
  let updated = 0;
  for (const [index, item] of allItems.entries()) {
    const authorId = authorIds.get(item.feed.slug);
    const categoryId = categoryIds.get(item.feed.slug);
    const existing = (await query("SELECT id FROM contents WHERE type='article' AND slug=? LIMIT 1", [item.slug]))[0];
    const extra = JSON.stringify({
      rss: true,
      rss_source: item.feed.name,
      rss_feed_url: item.feed.url,
      rss_source_url: item.sourceUrl,
      rss_guid: item.guid,
    });
    const values = [
      item.title, item.summary, item.content, item.cover, item.cover ? JSON.stringify([item.cover]) : null,
      authorId, categoryId, item.publishedAt, extra, index % 7 === 0 ? 1 : 0,
    ];
    let contentId;
    if (existing) {
      await query(
        `UPDATE contents SET title=?, summary=?, content=?, cover=?, images=?, user_id=?, category_id=?,
         published_at=?, extra=?, is_featured=?, status='published', visibility='public', deleted_at=NULL WHERE id=?`,
        [...values, existing.id],
      );
      contentId = existing.id;
      updated++;
    } else {
      const result = await query(
        `INSERT INTO contents(type,format,title,slug,summary,content,cover,images,user_id,category_id,published_at,created_at,extra,is_featured,status,visibility,allow_comment,review_required)
         VALUES ('article','article',?,?,?,?,?,?,?,?,?,?,?,?,'published','public',1,0)`,
        [item.title, item.slug, item.summary, item.content, item.cover, item.cover ? JSON.stringify([item.cover]) : null,
          authorId, categoryId, item.publishedAt, item.publishedAt, extra, index % 7 === 0 ? 1 : 0],
      );
      contentId = result.insertId;
      inserted++;
    }

    await query('DELETE FROM content_tags WHERE content_id=?', [contentId]);
    for (const tagId of [tagIds.get(`${item.feed.slug}:0`), tagIds.get(`${item.feed.slug}:1`)]) {
      if (tagId) {
        await query('INSERT IGNORE INTO content_tags(content_id,tag_id) VALUES (?,?)', [contentId, tagId]);
      }
    }
  }

  await query('UPDATE tags t SET post_count=(SELECT COUNT(*) FROM content_tags ct WHERE ct.tag_id=t.id)');
  await query(
    "INSERT INTO settings(skey,svalue) VALUES ('home_page','articles') ON DUPLICATE KEY UPDATE svalue='articles'",
  );
  await query(
    "INSERT INTO settings(skey,svalue) VALUES ('site_name','IsvrcCMS') ON DUPLICATE KEY UPDATE svalue=IF(svalue IS NULL OR svalue='', 'IsvrcCMS', svalue)",
  );
  await conn.commit();

  console.log(JSON.stringify({
    database: DB_NAME,
    fetched: allItems.length,
    inserted,
    updated,
    feeds: feedResults.map((r) => ({ source: r.feed.name, items: r.items.length })),
  }, null, 2));
} catch (error) {
  await conn.rollback();
  throw error;
} finally {
  await conn.end();
}