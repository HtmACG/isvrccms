// 在 seed-preview 的本机示例库上扩充内容。所有写入使用同一事务，重复执行跳过。
import assert from 'node:assert/strict';
import { randomBytes, randomInt } from 'node:crypto';
import { stat } from 'node:fs/promises';
import mysql from 'mysql2/promise';
import bcrypt from 'bcryptjs';
import sharp from 'sharp';

const { DB_HOST:host, DB_NAME:database, DB_PASSWORD:password, DB_USER:user, DB_PORT:port, SITE_URL } = process.env;
if (process.argv[2] !== '--local-demo' || host !== '127.0.0.1' || database !== 'isvrcms' ||
    !/^http:\/\/(127\.0\.0\.1|192\.168\.31\.100):4300$/.test(SITE_URL || '')) throw Error('仅用于本机示例库');
const dir = '/brand/demo/scenes/';
const image = i => dir + i + '.webp';
const video = i => dir + i + '.mp4';
const scenes = [
  ['帆影', '白帆从山脚经过，远山留出一道窄窄的亮边。','画帆时先留白，再用暗色压住船舷。','沿着倒影横着运笔，让船身在水面上稳下来。'],
  ['风车', '风从山脊翻过来，叶片依次扫过天空。','先画旋转的轴心，再从中心分出三个方向。','山坡的弧线向下倾斜，正好衬出塔身的垂直。'],
  ['山间列车', '车厢掠过长桥，树梢间断断续续地闪着光。','只画一节车厢，复制后再给每扇窗留不同的亮度。','用桥墩做标尺，控制每节车厢的长度。'],
  ['临水小城', '屋顶挤在岸边，窗户的亮点顺着坡道排开。','把屋顶按前后分成三组，远处只留下轮廓。','留几扇暗窗，别让亮点排得过于整齐。'],
  ['岬角灯塔', '船从岬角外慢慢靠近，塔顶比岸边的松林高出一截。','塔身两条略微收拢的线先确定方向。','把最亮的颜色留给塔顶和迎光的一侧。'],
  ['松林', '高低不一的松树把天空切成形状各异的小块。','从树与树之间的空隙开始，先画负形。','近景可以多留几根枝条，远处合成一整片。'],
  ['风中的沙丘', '沙丘背光的那一面很冷，坡顶的风车转得缓慢。','沿着沙脊铺一层薄色，用干笔扫出阴影。','用大块的平涂表现寂静，把细节集中在风车附近。'],
  ['跨河铁桥', '列车从河对岸开来，桥孔下还能看见远山。','透过桥孔看远处，暗部不要填到没有层次。','最后画铁轨，让水平线和桥孔的弧线相互呼应。']
];
const studies = [
  ['晨光','把浅黄和蓝灰放在一起，保留纸面最亮的部分。','亮部面积缩小后，光线反而更集中。'],
  ['山色','先看远处的色块，再按距离调整明暗。','远景只要再淡一层，空间就能拉开。'],
  ['留白','把画面缩到一张邮票大小，删掉最琐碎的线。','空出来的地方让视线停了一会儿。'],
  ['冷暖','只选一对冷暖色，混合出中间的灰色。','两种颜色混出的灰比直接用黑更柔和。']
];
const names = ['禾下','许知夏','拾光社','小舟','阿澄','松间雨','纸月','海风邮局','一川','墨点','木棉','鲸落','小满','川北','七月橘','青石巷','晚星','风铃','初晴','南枝','山茶','鹿野','夜读者','岛屿慢信'];
const labels = ['风景速写','色彩研究','插画练习','构图笔记','动画练习','水彩技巧','城市漫游','画具分享','数字绘画','户外观察','日落时分','临摹打卡'];
const ago = minutes => new Date(Date.now() - minutes * 60000);
const db = await mysql.createConnection({host, database, user, password, port:Number(port || 3306)});
const sql = async (q, args=[]) => (await db.query(q,args))[0];
const add = async (table, data) => (await sql('INSERT INTO ?? SET ?', [table,data])).insertId;
const prefix = 'studio-v211-';
async function populate() {
  const old = await sql("SELECT COUNT(*) n FROM contents WHERE slug LIKE 'studio-v211-%'");
  if (old[0].n) { console.log('已存在扩展内容，跳过主体写入'); return; }
  const original = await sql('SELECT slug FROM contents');
  assert.ok(original.length && original.every(c=>/^demo-lake-(extra-)?\d+$/.test(c.slug)), '拒绝写入非示例内容库');
  const boards = (await sql("SELECT id FROM forum_boards WHERE slug LIKE 'demo-board-%' ORDER BY slug")).map(b=>b.id);
  assert.equal(boards.length,5);
  const ids=[],tags=[],posts=[];
  const categories={};
  for (const [i,name] of names.entries()) {
    const secret = i===0 && process.env.PREVIEW_LOGIN_PASSWORD || randomBytes(32).toString('hex');
    assert.ok(secret.length>=16);
    ids.push(await add('users',{username:'studio_demo_'+i,fur_id:randomInt(10000000,99999999),nickname:name,
      password:await bcrypt.hash(secret,10),role:i%3===2?'user':'creator',avatar:image(i),cover:image(i%8),
      bio:'示例账号 · '+scenes[i%8][1],user_tags:labels[i%12]+','+labels[(i+4)%12],created_at:ago((70-i)*1440)}));
  }
  for (const [i,name] of labels.entries()) tags.push(await add('tags',{name,slug:prefix+'tag-'+i}));
  for (const [kind,items] of Object.entries({article:['技法拆解','出行笔记','工具箱'],work:['场景设计','城市印象','自然观察'],post:['创作讨论','随笔','提问','经验分享']})) {
    categories[kind]=[];
    for (const [i,name] of items.entries()) categories[kind].push(await add('categories',{kind,name,slug:prefix+kind+'-'+i}));
  }
  const topics=['画画时最常用的三种颜色','速写本里最舍不得撕的一页','带什么去户外画画','如何整理没画完的草稿','想在下次练习里尝试哪种光线','看过之后想去的地方','一张图从草稿到完成的过程','想为哪张画配一段文字'];
  for (let i=0;i<32;i++) {
    const [subject,scene,tip,detail]=scenes[i%8], [theme,task,answer]=studies[Math.floor(i/8)];
    const text=scene+task;
    const prompts=[
      ['work',theme+' · '+subject,scene+answer],
      ['post',subject+'的'+theme+'练习，哪一笔最难取舍？',text+'我把两次尝试放在一起，想听听大家的意见。'],
      ['article','画面里的'+theme+'：用'+subject+'练习空间和层次',text],
      ['post',subject+'手记｜'+['早起半小时的收获','换个视角看远处','散步时发现的形状','晚归路上的颜色'][Math.floor(i/8)],scene+detail],
      ['post','请教一下，'+subject+'的'+theme+'应该怎样表现？',scene+'我试着这样画：'+task+'还有别的办法吗？'],
      ['post','从草稿到成图：'+subject+'的'+theme+'处理',tip+task+answer]
    ];
    if(i<8) prompts.push(['video',subject+' · 六秒风景动画',scene+'试着跟随画面里的飞鸟，观察远近景之间的变化。']);
    for(const [j,[type,title,summary]] of prompts.entries()){
      const n=posts.length;
      const bid=j===1?0:j===3?1:j===4?2:3;
      // 视频与发帖编辑器共用帖子分类。
      const group=categories[type==='video'?'post':type];
      const author=type==='post'?n%ids.length:(i%8)*3+(j===2?1:0);
      const uid=ids[author],peer=k=>ids[(author+1+k)%ids.length];
      const mins=360+n*168, created_at=ago(mins);
      const pictures=j===1?[image(i),image((i+8)%32)]:j===4?[]:j===3&&i%2?[]:[image(i)];
      const body=type==='article'?'<p>'+scene+'</p><h2>观察'+subject+'</h2><p>'+tip+detail+'</p><h2>'+theme+'练习</h2><p>'+task+answer+'</p><img src="'+image(i)+'" alt="'+subject+'"><h2>回看画稿</h2><p>把第一稿和现在的画并排放在一起，看看'+subject+'的轮廓是否仍然清晰。'+studies[(Math.floor(i/8)+1)%4][1]+'</p>':'<p>'+summary+'</p>';
      const likes=n%9,favorites=n%4,comments=n%6,views=1+n%16;
      const id=await add('contents',{type,title,slug:prefix+n,user_id:uid,summary,content:body,
        board_id:type==='post'?boards[bid]:null,category_id:group[type==='post'?bid:i%group.length],
        cover:pictures[0]||null,images:JSON.stringify(pictures),video_url:type==='video'?video(i):null,
        format:type==='work'?'image':type==='post'?'words':type,status:'published',is_featured:Number(n%7===0),
        allow_comment:Number(comments>0||n%12!==0),visibility:'public',published_at:created_at,created_at,
        like_count:likes,favorite_count:favorites,comment_count:comments,view_count:views});
      posts.push({id,title,uid,type,created_at});
      for (const t of new Set([i%12,(i+j+1)%12,j===6?4:8])) {
        await add('content_tags',{content_id:id,tag_id:tags[t]});
        await sql('UPDATE tags SET post_count=post_count+1 WHERE id=?',[tags[t]]);
      }
      for (let k=0;k<views;k++)await add('view_history',{user_id:peer(k),content_id:id,viewed_at:ago(mins-5-k)});
      for (let k=0;k<likes;k++)await add('likes',{user_id:peer(k),target_type:'content',target_id:id,created_at:ago(mins-23-k)});
      for (let k=0;k<favorites;k++)await add('favorites',{user_id:peer(k),content_id:id,created_at:ago(mins-36-k)});
      let root;
      for(let k=0;k<comments;k++){
        const msg=[answer,'谢谢！下一张我会试试把近景再简化一点。',detail,'想看一张只用两种颜色的版本。',tip][k];
        const cid=await add('comments',{user_id:k===1?uid:peer(k+1),is_author:Number(k===1),content_id:id,content:msg,parent_id:k===1?root:null,created_at:ago(mins-46-k*8),like_count:k===0?1:0});
        if(!k){root=cid;await add('comment_likes',{user_id:peer(6),comment_id:cid,created_at:ago(mins-49)})}
      }
      if(j===1&&i<8){
        const vote_id=await add('votes',{content_id:id,question:'下一次想讨论什么？'+topics[i],created_at});
        const options=[];
        for(const item of ['构图与留白','光影与色彩','画具与材料'])options.push(await add('vote_options',{vote_id,text:item}));
        for(let k=0;k<i+3;k++){
          const option_id=options[k%3];
          await add('vote_records',{vote_id,option_id,user_id:peer(k),created_at:ago(mins-50-k)});
          await sql('UPDATE vote_options SET vote_count=vote_count+1 WHERE id=?',[option_id]);
        }
      }
    }
  }
  for(let i=0;i<ids.length;i++){
    const uid=ids[i],other=ids[(i+1)%ids.length];
    for(let j=1;j<=3;j++)await add('follows',{follower_id:uid,target_type:'user',target_id:ids[(i+j)%ids.length],created_at:ago(1500+i*9+j)});
    await add('follows',{follower_id:uid,target_type:'board',target_id:boards[i%4],created_at:ago(1800+i)});
    await add('secret_walls',{user_id:uid,content:scenes[i%8][1]+studies[i%4][2],is_anonymous:Number(i%3===0),created_at:ago(390+i*75)});
    const mine=posts.filter(p=>p.uid===uid&&p.type==='post');
    for(const [k,post] of mine.entries())await add('notifications',{user_id:uid,category:'system',title:'示例投稿已发布',content:post.title,link:'/detail/'+post.id,target_type:'content',target_id:post.id,is_read:Number(k>0),created_at:post.created_at});
    const conversation_id=await add('conversations',{created_at:ago(1800+i)});
    for(const user_id of [uid,other])await add('conversation_members',{conversation_id,user_id,joined_at:ago(1800+i)});
    let last;
    for(const [j,content] of ['这周一起画'+scenes[i%8][0]+'吗？','好呀，想先试试哪一部分？',scenes[i%8][2],studies[i%4][1],'我带上速写本。','到时候交换画稿看看。'].entries())
      last=await add('messages',{conversation_id,sender_id:j%2?other:uid,content,created_at:ago(460+i*10-j)});
    await sql('UPDATE conversations SET last_message_id=?,updated_at=? WHERE id=?',[last,ago(455+i*10),conversation_id]);
    await sql('UPDATE conversation_members SET last_read_message_id=? WHERE conversation_id=? AND user_id=?',[last,conversation_id,other]);
    const status=['draft','pending','rejected','offline'][i%4];
    await add('contents',{user_id:uid,type:'post',format:'words',title:'练习本 · '+scenes[i%8][0]+'与'+studies[Math.floor(i/8)][0],slug:prefix+'draft-'+i,content:'<p>'+scenes[i%8][1]+'</p>',board_id:boards[i%4],status,review_reason:status==='rejected'?'示例退稿，请补充创作过程。':null,created_at:ago(6500+i)});
  }
  for(let i=0;i<40;i++){
    const url=i<32?image(i):video(i-32),path='public'+url;
    const {size}=await stat(path);assert.ok(size>1024);
    const {width,height}=i<32?await sharp(path).metadata():{width:768,height:432};
    await add('media_files',{url,name:url.split('/').pop(),kind:i<32?'image':'video',size,width,height,duration:i<32?null:6,user_id:ids[(i%8)*3],storage_driver:'local',created_at:ago(42000-i)});
  }
  for(const [page,type] of [['home','post'],['articles','article'],['explore','work']]){
    const rows=posts.filter(p=>p.type===type);
    for(let i=0;i<5;i++){
      const idx=(i+['home','articles','explore'].indexOf(page)*2)%8;
      const target=rows[type==='post'?idx*4:idx];
      await add('banners',{title:scenes[idx][0]+' · '+studies[0][0],image:image(idx),link:(type==='article'?'/article/'+prefix+posts.indexOf(target):type==='work'?'/work/'+target.id:'/detail/'+target.id),page,position:['main','main','main','side_top','side_bottom'][i],sort:i});
    }
  }
  for(const [i,[title,content]] of [['如何参加写生活动','打开绘画交流板块，选择帖子后用评论分享想法。'],['整理你的收藏','点击作品下方的收藏，在个人中心查看。'],['管理新消息','在个人设置的通知设置中选择要接收的消息。']].entries())
    await add('announcements',{title:'示例 · '+title,content,status:1,published_at:ago(600+i*1440),created_at:ago(600+i*1440)});
  for(const [i,[name,url]] of [['速写作品集','/explore'],['创作手记','/articles'],['风景放映室','/videos'],['留言墙','/bottle']].entries())
    await add('friend_links',{name:'示例 · '+name,url,logo:image(i),description:scenes[i][1],sort:i,status:'approved'});
  console.log('本次新增公开内容',posts.length,'，首个视频及投票帖',posts.find(p=>p.type==='video').id,posts[1].id);
}

// 由已有的互动记录生成通知，收藏夹只归类本批账号收藏的示例作品。
async function addCollections() {
  const members = await sql("SELECT id FROM users WHERE username REGEXP '^studio_demo_[0-9]+$' ORDER BY id");
  assert.equal(members.length, 24);
  for (const [i, {id}] of members.entries()) {
    const [existing] = await sql('SELECT id FROM favorite_folders WHERE user_id=? AND name=?', [id, '写生参考']);
    if (existing) continue;
    const folder = await add('favorite_folders', {user_id:id, name:'写生参考'});
    await sql(`UPDATE favorites f JOIN contents c ON c.id=f.content_id
      SET f.folder_id=? WHERE f.user_id=? AND c.slug LIKE 'studio-v211-%' AND MOD(c.id,2)=0`,[folder,id]);
    const items = await sql(`SELECT c.id, c.title, u.nickname, u.id actor_id, l.created_at FROM contents c
      JOIN likes l ON l.target_type='content' AND l.target_id=c.id JOIN users u ON u.id=l.user_id
      WHERE c.user_id=? AND c.type='post' AND c.slug LIKE 'studio-v211-%' AND u.username REGEXP '^studio_demo_[0-9]+$'
      ORDER BY l.created_at DESC, l.id DESC LIMIT 4`, [id]);
    for (const item of items) {
      await add('notifications', {user_id:id, actor_id:item.actor_id, category:'like', title:'收到新喜欢',
        content:item.nickname+' 喜欢了你的内容', preview:item.title, target_type:'content', target_id:item.id,
        link:'/detail/'+item.id, created_at:item.created_at, is_read:1});
    }
    if (i < 3) {
      const [post] = await sql("SELECT id FROM contents WHERE user_id<>? AND type='post' AND status='published' AND slug LIKE 'studio-v211-%' ORDER BY id LIMIT ?,1",[id,i]);
      await add('reports', {reporter_id:id, target_type:'content',target_id:post.id,reason:'其他',detail:'示例工单 · 请核对帖子所属板块',images:'[]'});
    }
  }
}
try {
  await db.beginTransaction();
  await populate();
  await addCollections();
  await db.commit();
  console.log('事务完成');
} catch(e) {
  await db.rollback();
  console.error('已回滚',e.code || e.name,e.sqlMessage?.replace(/'.*?'/g,'…') || e.message.slice(0,80));
  process.exitCode=1;
} finally { await db.end(); }
