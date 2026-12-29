// 只向全空的本机内容库写入演示数据，不接触站点设置和现有账号。
import mysql from 'mysql2/promise';
import bcrypt from 'bcryptjs';
import { randomBytes, randomInt } from 'node:crypto';

const { DB_HOST, DB_PORT, DB_NAME, DB_USER, DB_PASSWORD } = process.env;
if (process.argv[2] !== '--local-demo' || DB_HOST !== '127.0.0.1' || DB_NAME !== 'isvrcms') {
  throw Error('仅支持本机 isvrcms 验收库，需显式指定 --local-demo');
}

const rows = [
  ['post', 0, '湖边写生的三次尝试：从晨雾里的第一笔，到日落时把远山、帆船和水面画进同一幅风景长卷', '同一个机位，从清晨坐到傍晚。第一张只铺了两层冷色，第二张加上雪线，最后一张留下灯塔附近最亮的一块水面。你更喜欢哪一种光线？', [2, 0, 1]],
  ['post', 3, '给画稿留一个不怕重名的导出文件名', '我用 LakesideSketchbookMorningLightStudyVersionThree 标记这组画稿，按日期建文件夹，把高清版和预览版分开存。'],
  ['post', 1, '今天的天空只有两种蓝', '雨刚停，屋檐下的积水比天空还亮。回家的路上顺手记下了这片蓝。', [0]],
  ['post', 2, '画面里只有远山和湖水时，怎样安排一条能把视线带向远方的小路？', '草稿里试过栈桥和船尾的浪花，都觉得太刻意。想看看大家怎样处理留白。'],
  ['article', 1, '水彩干湿练习：让远山的边缘慢慢消失', '先把纸面打湿，等反光变淡再铺第一层。第二层只画近岸，留下雾气穿过山谷的空隙。', [2]],
  ['post', 0, '从傍晚到入夜', '两张小稿只改了天空的颜色，灯塔也跟着亮了起来。', [1, 3]],
  ['post', 1, '不用相机的散步日记', '沿着河岸慢走半小时，只记下风向、倒影和树叶落在石阶上的声音。'],
  ['post', 3, '平板画稿导出到手机后颜色变淡，我是这样检查色彩空间和显示设置的', '导出前复制图层，分别保存为两种色彩配置，在同一块屏幕上切换比较。'],
  ['post', 2, '薄雾里的树该从哪里起笔？', '湿画法容易把树冠融成一团。是先铺天空，还是等底色干了再画树？', [2]],
  ['article', 0, '一本小速写本的四季', '春天记下新芽，夏天练习水面，秋天开始注意晚霞，冬天只画树枝的影子。', [1]],
  ['post', 0, '蓝紫色的夜晚', '没有使用纯黑，最暗的地方是两遍叠加的群青。', [3]],
  ['post', 1, '第一次参加户外写生，背包里哪些画具真的用得上？', '这次只带水笔、小调色盒和一本巴掌大的本子。坐在岸边画十分钟就能收拾出发。'],
  ['post', 0, '这个周末，带上画笔去湖边写生吧', '周六早上九点在湖边的小木桥集合。第一次参加也没关系，带一本速写本和喜欢的笔就够了。', [2, 0, 1]],
  ['post', 1, '大家用什么记录路上的颜色？', '我会从每张照片里挑三种颜色，回家后用它们画一张明信片。'],
  ['work', 0, '山湖来信 · 雪峰下的第一缕风', '风把云吹到了山的另一侧，湖面上只留下一艘小船。', [0]],
  ['work', 1, '灯塔亮起的时刻', '晚霞落进水里，码头上最后一艘船回来了。', [1]],
  ['work', 0, '穿过薄雾的夏天', '把绿松石色留给这片安静的水面。', [2]],
  ['article', 1, '把光线留在画里，试试这三个配色练习', '先在灰度里观察明暗，再给远山、湖面和岸边分别安排冷暖。', [3]],
  ['post', 2, '怎样让远处的树看起来有层次？', '画面缩小以后几层山林就连在了一起，想听听大家的处理办法。', [2]],
  ['work', 1, '夜航之前', '月亮升起时，天空还有一点温柔的粉。', [3]],
  ['post', 3, '分享一个整理素材的小习惯', '我给每组素材建了同名的配色文件，找参考时比翻相册快很多。'],
  ['article', 0, '从一条地平线开始画风景', '把地平线分别放在上、中、下三个位置，试试看同一个景色会发生哪些变化。', [0]],
  ['post', 1, '两张傍晚的练习，哪张更像秋天？', '同一个机位，用两套颜色把天色推迟了半小时。', [1, 3]],
  ['post', 0, '一人一张，分享你的窗外', '不用专门出门，也能把今天的天气记下来。'],
];
const conn = await mysql.createConnection({host: DB_HOST, port: Number(DB_PORT || 3306), database: DB_NAME, user: DB_USER, password: DB_PASSWORD});
const sql = async (q, args) => (await conn.query(q, args))[0];
const insert = async (table, values) => (await sql('INSERT INTO ?? SET ?', [table, values])).insertId;

try {
  await conn.beginTransaction();
  for (const t of ['contents','forum_boards','categories','tags','comments','content_tags','likes','favorites']) {
    if ((await sql('SELECT 1 FROM ?? LIMIT 1', [t])).length) throw Error('已有数据，取消填充');
  }
  const authors = [], boards = [], tags = [], categories = {};
  const names = ['林间小鹿','海盐汽水','阿川','晚风手记','蓝墨水'];
  for (const [i, nickname] of names.entries()) {
    authors.push(await insert('users', {
      username: 'ui_demo_' + i, fur_id: randomInt(10000000, 99999999), nickname,
      avatar: '/brand/avatar-' + ['lin','gu','shen','default','admin'][i] + '.png',
      password: await bcrypt.hash(randomBytes(32).toString('hex'), 10),
      created_at: new Date(Date.now() - 7 * 86400000),
    }));
  }
  for (const [i, name] of ['绘画交流','生活随笔','问答求助','技术分享','站务公告'].entries()) {
    boards.push(await insert('forum_boards', { name, slug: 'demo-board-' + i, sort: i, description: ['分享作品和创作过程','聊聊身边的小事','一起解决创作难题','分享实用工具与技巧','社区动态与活动通知'][i] }));
  }
  for (const kind of ['work','article']) {
    categories[kind] = [];
    for (const [i,name] of (kind === 'work' ? ['风景插画','色彩练习'] : ['创作手记','绘画教程']).entries()) {
      categories[kind].push(await insert('categories', {kind, name, slug: 'demo-' + kind + i}));
    }
  }
  for (const [i,name] of ['周末写生','灵感收集','画画日常','旅行速写'].entries()) {
    tags.push(await insert('tags', {name, slug: 'demo-tag-' + i}));
  }
  for (const [i,[type, section, title, summary, pics = []]] of rows.entries()) {
    const images = pics.map(n => '/brand/demo/' + n + '.webp');
    const time = new Date(Date.now() - (18 + i * 77) * 60000);
    const id = await insert('contents', {
      type, title, summary, content: '<p>' + summary + '</p>', slug: 'demo-lake-' + i,
      user_id: authors[i % authors.length], format: type === 'work' ? 'image' : type === 'post' ? 'words' : type,
      board_id: type === 'post' ? boards[section] : null, category_id: categories[type]?.[section] ?? null,
      images: JSON.stringify(images), cover: images[0] ?? null, status: 'published', is_featured: Number(i % 3 === 0),
      published_at: time, created_at: time, like_count: 4 - i % 5, comment_count: 2 - i % 3, favorite_count: 1 - i % 2,
    });
    for (const tag of [i % 4, (i+2) % 4]) {
      await insert('content_tags', {content_id: id, tag_id: tags[tag]});
      await sql('UPDATE tags SET post_count=post_count+1 WHERE id=?', [tags[tag]]);
    }
    const other = n => authors[(i + n + 1) % authors.length];
    for (let j=0; j<4-i%5; j++) await insert('likes', {user_id:other(j),target_type:'content',target_id:id});
    if (i % 2 === 0) await insert('favorites',{user_id:other(0),content_id:id});
    for (let j=0; j<2-i%3; j++) await insert('comments',{user_id:other(j),content_id:id,content:['喜欢清晨的雾气，层次很柔和。','傍晚的倒影很有气氛。','我也想试试。','谢谢分享。','很喜欢这个想法。'][Math.min(4,i*2+j)]});
  }
  await conn.commit();
  console.log('已写入 %d 篇示例内容',rows.length);
} catch (e) {
  await conn.rollback();
  throw e;
} finally { await conn.end(); }
