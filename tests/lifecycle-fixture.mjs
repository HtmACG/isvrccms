// 宝塔临时项目使用独立端口和空白示例库，测试库名和专用账号必须对应。
import assert from 'node:assert/strict';
import { randomBytes, randomInt } from 'node:crypto';
import mysql from 'mysql2/promise';
import bcrypt from 'bcryptjs';
import { chromium } from 'playwright-core';

export async function withSite(run) {
  const { CMS_TEST_LOCAL, SITE_URL:baseURL, DB_HOST, DB_USER, DB_NAME, DB_PORT, DB_PASSWORD } = process.env;
  assert.equal(CMS_TEST_LOCAL, '1');
  assert.equal(baseURL,'http://127.0.0.1:14327');
  assert.equal(DB_HOST,'127.0.0.1');
  assert.match(DB_NAME,/^cmsqa[a-z0-9]{6}$/);
  assert.equal(DB_USER,DB_NAME);
  const db = await mysql.createConnection({host:DB_HOST,user:DB_USER,database:DB_NAME,port:Number(DB_PORT),password:DB_PASSWORD,dateStrings:true});
  const sql = async (q,args=[]) => (await db.query(q,args))[0];
  const prefix = 'life'+randomBytes(5).toString('hex');
  const pass = randomBytes(16).toString('hex')+'Aa7!';
  const hash = await bcrypt.hash(pass,10);
  const users = [];
  let role, browser;
  try {
    browser = await chromium.launch({executablePath:process.env.CHROMIUM_PATH});
    const session = async (nickname,kind='user',adminRole=null) => {
      const ctx = await browser.newContext({baseURL,locale:'zh-CN',timezoneId:'Asia/Shanghai',reducedMotion:'reduce'});
      const {token} = await (await ctx.request.get('/api/auth/csrf')).json();
      const headers = {origin:baseURL,'x-csrf-token':token};
      const call = async(path,method='GET',data) => {
        const res = await ctx.request.fetch(path,{method,headers,data,maxRedirects:0});
        const text = await res.text();
        return {status:res.status(), text, data:res.headers()['content-type']?.includes('application/json') ? JSON.parse(text).data : null};
      };
      const username = prefix + users.length;
      let id;
      if (nickname) {
        id = (await sql('INSERT INTO users(fur_id,username,nickname,email,password,role,admin_role_id,avatar) VALUES (?,?,?,?,?,?,?,?)',
          [randomInt(20000000,90000000),username,nickname,username+'@example.invalid',hash,kind,adminRole,'/brand/avatar-lin.png'])).insertId;
        users.push(id);
        assert.equal((await call('/api/auth/login','POST',{username,password:pass})).status,200);
      }
      const page = async (width=1366,height=850) => {
        const p = await browser.newPage({baseURL,viewport:{width,height},hasTouch:width<1024,isMobile:width<1024,locale:'zh-CN',timezoneId:'Asia/Shanghai',reducedMotion:'reduce',storageState:await ctx.storageState()});
        await p.addInitScript(()=>localStorage.setItem('isvrc_agreement_v1','1'));
        p.setDefaultTimeout(11000);
        return p;
      };
      return {id,call,page};
    };
    role = (await sql('INSERT INTO admin_roles(code,name,permissions) VALUES (?,?,?)',[prefix,'内容审核',JSON.stringify(['content:view','content:review'])])).insertId;
    const writer = await session('山海画室','creator'), editor = await session('青松','user',role), admin = await session('编辑部','super');
    const fan = await session('竹影'), other = await session('林间'), guest=await session();
    await sql("INSERT INTO follows(follower_id,target_type,target_id) VALUES (?,'user',?)",[fan.id,writer.id]);
    let serial=0;
    const seed = async (type,status,title,extra={}) => {
      const i=++serial;
      const image='/brand/demo/scenes/'+(i%8)+'.webp';
      const date = new Date(Date.now()-i*90000);
      const fields={user_id:writer.id,type,status,title,slug:prefix+'-'+i,content:'沿着海岸线往北走，夕阳落在山间，回程的帆船刚好驶过湖心。',
        cover: i%2 ? image : null,summary:'记录傍晚的山与海，分享一组色彩练习。',images:JSON.stringify(type==='work'?[image]:[]),
        video_url:type==='video'?'/brand/demo/scenes/0.mp4':null,created_at:date,updated_at:date,
        published_at:status==='published'?date:null,review_required:['pending','rejected'].includes(status)?1:0,visibility:'public',...extra};
      const {insertId:id} = await sql('INSERT INTO contents SET ?', [fields]);
      return {...fields,id};
    };
    await run({sql,writer,editor,admin,fan,other,guest,seed,prefix,baseURL});
  } finally {
    try {
      if(browser) await browser.close();
      if(users.length) {
        for(const table of ['view_history','notifications','favorites','likes','comments']) await sql('DELETE FROM '+table+' WHERE user_id IN (?)',[users]);
        await sql('DELETE FROM follows WHERE follower_id IN (?)',[users]);
        await sql('DELETE FROM content_tags WHERE content_id IN (SELECT id FROM contents WHERE user_id IN (?))',[users]);
        await sql('DELETE FROM contents WHERE user_id IN (?)',[users]);
        await sql('DELETE FROM users WHERE id IN (?) AND username LIKE ?',[users,prefix+'%']);
      }
      if(role) await sql('DELETE FROM admin_roles WHERE id=? AND code=?',[role,prefix]);
    } finally { await db.end(); }
  }
}
