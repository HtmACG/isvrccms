/**
 * 零依赖 Redis 客户端（RESP2 协议，node:net 实现）
 *
 * 设计目标：
 * 1. 不引入 npm 依赖 —— 生产镜像是 Next standalone，少一个包少一层风险；
 * 2. 永远不阻塞业务 —— 连不上/超时/未部署时所有命令立即失败，由上层缓存层降级为「直查数据库」；
 * 3. 没部署 Redis 时自动拉起本机 phpstudy 自带的 redis-server（默认 D:\phpstudy_pro\Extensions\redis3.0.504）。
 *
 * 环境变量（均可选）：
 *   REDIS_URL=redis://[:password@]host:port/db   一次性配置
 *   REDIS_HOST / REDIS_PORT / REDIS_PASSWORD / REDIS_DB
 *   REDIS_PREFIX        键前缀，默认 isvrcms:
 *   REDIS_DISABLE=1     彻底关闭 Redis（只走进程内缓存）
 *   REDIS_AUTOSTART=0   关闭「连不上就拉起本地 redis」的行为
 *   REDIS_FALLBACK_DIR  本地 redis 目录，默认 D:\phpstudy_pro\Extensions\redis3.0.504
 *   REDIS_TIMEOUT_MS    单条命令超时，默认 1200
 */
import net from 'node:net';
import path from 'node:path';
import { existsSync } from 'node:fs';
import { spawn } from 'node:child_process';

export type RedisStatus = 'disabled' | 'idle' | 'connecting' | 'ready' | 'down';

type Reply = string | number | null | Error | Reply[];

export interface RedisConfig {
  enabled: boolean;
  host: string;
  port: number;
  password: string;
  db: number;
  prefix: string;
  autoStart: boolean;
  fallbackDir: string;
  timeoutMs: number;
}

const DEFAULT_FALLBACK_DIR = 'D:\\phpstudy_pro\\Extensions\\redis3.0.504';
const VERSION_KEY = '__versions';

function flag(value: string | undefined, fallback: boolean) {
  if (value === undefined || value === '') return fallback;
  return ['1', 'true', 'yes', 'on'].includes(value.toLowerCase());
}

/** 解析 redis:// 或 rediss:// 形式的连接串 */
function parseRedisUrl(raw: string) {
  const url = new URL(raw);
  const db = url.pathname.replace(/^\//, '');
  return {
    host: url.hostname || '127.0.0.1',
    port: Number(url.port || 6379),
    password: decodeURIComponent(url.password || ''),
    db: db ? Number(db) : 0,
  };
}

export function redisConfig(): RedisConfig {
  const url = process.env.REDIS_URL?.trim();
  const parsed = url ? parseRedisUrl(url) : null;
  // 构建期不连 Redis：静态预渲染阶段不需要缓存，也避免长连接把 build 进程挂住
  const buildPhase = process.env.NEXT_PHASE === 'phase-production-build';
  return {
    enabled: !flag(process.env.REDIS_DISABLE, false) && !buildPhase,
    host: process.env.REDIS_HOST || parsed?.host || '127.0.0.1',
    port: Number(process.env.REDIS_PORT || parsed?.port || 6379),
    password: process.env.REDIS_PASSWORD ?? parsed?.password ?? '',
    db: Number(process.env.REDIS_DB ?? parsed?.db ?? 0),
    prefix: process.env.REDIS_PREFIX || 'isvrcms:',
    autoStart: flag(process.env.REDIS_AUTOSTART, true),
    fallbackDir: process.env.REDIS_FALLBACK_DIR || DEFAULT_FALLBACK_DIR,
    timeoutMs: Number(process.env.REDIS_TIMEOUT_MS || 1200),
  };
}

/* ------------------------------- RESP 编解码 ------------------------------- */

function encodeCommand(args: (string | number)[]): Buffer {
  const parts: Buffer[] = [Buffer.from(`*${args.length}\r\n`, 'utf8')];
  for (const arg of args) {
    const payload = Buffer.from(String(arg), 'utf8');
    parts.push(Buffer.from(`$${payload.length}\r\n`, 'utf8'), payload, Buffer.from('\r\n', 'utf8'));
  }
  return Buffer.concat(parts);
}

function readLine(buf: Buffer, start: number): { line: string; offset: number } | null {
  const idx = buf.indexOf('\r\n', start, 'latin1');
  if (idx === -1) return null;
  return { line: buf.toString('utf8', start, idx), offset: idx + 2 };
}

function readReply(buf: Buffer, start: number): { value: Reply; offset: number } | null {
  if (start >= buf.length) return null;
  const type = String.fromCharCode(buf[start]);
  const head = readLine(buf, start + 1);
  if (!head) return null;
  const { line, offset } = head;
  switch (type) {
    case '+':
      return { value: line, offset };
    case '-':
      return { value: new Error(line), offset };
    case ':':
      return { value: Number(line), offset };
    case '$': {
      const len = Number(line);
      if (len === -1) return { value: null, offset };
      if (buf.length < offset + len + 2) return null;
      return { value: buf.toString('utf8', offset, offset + len), offset: offset + len + 2 };
    }
    case '*': {
      const count = Number(line);
      if (count === -1) return { value: null, offset };
      const items: Reply[] = [];
      let cursor = offset;
      for (let i = 0; i < count; i++) {
        const item = readReply(buf, cursor);
        if (!item) return null;
        items.push(item.value);
        cursor = item.offset;
      }
      return { value: items, offset: cursor };
    }
    default:
      return { value: new Error(`未知 RESP 类型: ${type}`), offset };
  }
}

/* -------------------------------- 连接实现 -------------------------------- */

interface Pending {
  resolve: (value: Reply) => void;
  reject: (error: Error) => void;
  timer: ReturnType<typeof setTimeout>;
}

class RedisClient {
  readonly config: RedisConfig;
  private socket: net.Socket | null = null;
  private buffer: Buffer = Buffer.alloc(0);
  private pending: Pending[] = [];
  private state: RedisStatus = 'idle';
  private connecting: Promise<boolean> | null = null;
  private reconnectTimer: ReturnType<typeof setTimeout> | null = null;
  private backoff = 500;
  private nextAttemptAt = 0;
  private startTried = false;
  /** 自动拉起只尝试一次，避免反复 spawn */
  private autoStartTried = false;
  private lastError = '';
  /** 握手阶段（AUTH/SELECT/PING）允许在 ready 之前发命令 */
  private handshake = false;

  constructor(config: RedisConfig) {
    this.config = config;
    if (!config.enabled) this.state = 'disabled';
  }

  status(): RedisStatus {
    return this.state;
  }

  error(): string {
    return this.lastError;
  }

  /** 惰性连接：连接中复用同一个 Promise；失败后按退避策略冷却，避免每个请求都等超时 */
  async ensure(): Promise<boolean> {
    if (this.state === 'disabled') return false;
    if (this.state === 'ready' && this.socket) return true;
    if (this.connecting) return this.connecting;
    if (Date.now() < this.nextAttemptAt) return false;
    this.connecting = this.connectOnce().finally(() => {
      this.connecting = null;
    });
    return this.connecting;
  }

  private async connectOnce(): Promise<boolean> {
    let ok = await this.openSocket();
    // 首次连接失败：如果本机装了 redis 但没启动，自动拉起再试一次（每进程只尝试一次）
    if (!ok && !this.autoStartTried) {
      this.autoStartTried = true;
      const started = await this.startLocal();
      if (started.started) ok = await this.openSocket();
    }
    if (!ok) {
      this.state = 'down';
      this.nextAttemptAt = Date.now() + this.backoff;
      this.backoff = Math.min(this.backoff * 2, 30_000);
      return false;
    }
    this.state = 'ready';
    this.lastError = '';
    this.backoff = 500;
    this.nextAttemptAt = 0;
    return true;
  }

  private openSocket(): Promise<boolean> {
    return new Promise((resolve) => {
      this.state = 'connecting';
      const { host, port, timeoutMs } = this.config;
      const socket = net.connect({ host, port });
      let settled = false;
      const finish = (ok: boolean, reason = '') => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        if (!ok) {
          this.lastError = reason;
          socket.removeAllListeners();
          socket.destroy();
        }
        resolve(ok);
      };
      const timer = setTimeout(() => finish(false, `连接 ${host}:${port} 超时`), Math.max(500, timeoutMs));

      socket.setNoDelay(true);
      socket.setKeepAlive(true, 15_000);
      socket.once('connect', async () => {
        this.socket = socket;
        this.buffer = Buffer.alloc(0);
        this.handshake = true;
        socket.on('data', (chunk) => this.onData(chunk));
        socket.on('error', (error) => this.onError(error));
        socket.on('close', () => this.onClose());
        try {
          if (this.config.password) await this.command('AUTH', this.config.password);
          if (this.config.db) await this.command('SELECT', this.config.db);
          const pong = await this.command('PING');
          if (pong !== 'PONG') throw new Error(`PING 返回异常: ${String(pong)}`);
          this.handshake = false;
          finish(true);
        } catch (error) {
          this.handshake = false;
          finish(false, (error as Error).message);
        }
      });
      socket.once('error', (error) => finish(false, error.message));
    });
  }

  private onData(chunk: Buffer) {
    this.buffer = this.buffer.length ? Buffer.concat([this.buffer, chunk]) : chunk;
    let offset = 0;
    for (;;) {
      const reply = readReply(this.buffer, offset);
      if (!reply) break;
      offset = reply.offset;
      const pending = this.pending.shift();
      if (!pending) continue;
      clearTimeout(pending.timer);
      if (reply.value instanceof Error) pending.reject(reply.value);
      else pending.resolve(reply.value);
    }
    if (offset) this.buffer = this.buffer.subarray(offset);
  }

  private onError(error: Error) {
    this.lastError = error.message;
  }

  private onClose() {
    this.socket = null;
    this.state = 'down';
    this.failAll(new Error('Redis 连接已关闭'));
    this.nextAttemptAt = Date.now() + this.backoff;
    this.backoff = Math.min(this.backoff * 2, 30_000);
    if (this.reconnectTimer) clearTimeout(this.reconnectTimer);
    // 后台静默重连，业务请求不等待
    this.reconnectTimer = setTimeout(() => {
      this.reconnectTimer = null;
      void this.ensure();
    }, this.backoff);
    this.reconnectTimer.unref?.();
  }

  private failAll(error: Error) {
    const list = this.pending;
    this.pending = [];
    for (const item of list) {
      clearTimeout(item.timer);
      item.reject(error);
    }
  }

  command(...args: (string | number)[]): Promise<Reply> {
    return new Promise<Reply>((resolve, reject) => {
      if (this.state !== 'ready' && !this.handshake) {
        reject(new Error('Redis 未就绪'));
        return;
      }
      if (!this.socket) {
        reject(new Error('Redis 未连接'));
        return;
      }
      const timer = setTimeout(() => {
        // 超时后迟到的响应会打乱应答顺序，直接重置连接
        this.lastError = '命令超时';
        this.destroy(new Error('Redis 命令超时'));
      }, this.config.timeoutMs);
      this.pending.push({ resolve, reject, timer });
      this.socket.write(encodeCommand(args));
    });
  }

  destroy(error: Error) {
    this.failAll(error);
    if (this.socket) {
      this.socket.removeAllListeners();
      this.socket.destroy();
      this.socket = null;
    }
    this.state = 'down';
    this.nextAttemptAt = Date.now() + this.backoff;
  }

  /** 未部署时拉起本机 redis-server（仅 Windows + 本机地址 + 未显式禁用） */
  async startLocal(): Promise<{ started: boolean; detail: string }> {
    const { host, port, autoStart, fallbackDir } = this.config;
    if (!autoStart) return { started: false, detail: '已通过 REDIS_AUTOSTART=0 关闭自动拉起' };
    if (process.platform !== 'win32') return { started: false, detail: '非 Windows 环境，跳过本地自启' };
    if (!['127.0.0.1', 'localhost', '::1'].includes(host)) return { started: false, detail: 'Redis 指向远程主机，跳过本地自启' };
    const exe = path.join(fallbackDir, 'redis-server.exe');
    if (!existsSync(exe)) return { started: false, detail: `未找到 ${exe}` };
    if (await probePort(host, port)) return { started: true, detail: 'Redis 已在运行' };
    if (this.startTried) return { started: false, detail: '本进程已尝试过拉起，不再重复' };
    this.startTried = true;

    const conf = ['redis-service.conf', 'redis.windows-service.conf', 'redis.conf']
      .map((name) => path.join(/* turbopackIgnore: true */ fallbackDir, name))
      .find((file) => existsSync(file));
    // 命令行参数优先级高于配置文件：保证监听端口与 REDIS_PORT 一致
    const args = conf ? [conf, '--port', String(port)] : ['--port', String(port)];
    try {
      const child = spawn(exe, args, {
        cwd: fallbackDir,
        detached: true,
        stdio: 'ignore',
        windowsHide: true,
      });
      child.on('error', () => undefined);
      child.unref();
    } catch (error) {
      return { started: false, detail: `拉起失败：${(error as Error).message}` };
    }
    for (let i = 0; i < 25; i++) {
      await sleep(120);
      if (await probePort(host, port)) {
        this.nextAttemptAt = 0;
        return { started: true, detail: `已拉起 ${exe}` };
      }
    }
    return { started: false, detail: '进程已启动但端口未就绪，请查看 redis-service.log' };
  }

  /** 断线重连（配置变更后调用） */
  reset() {
    this.destroy(new Error('连接被重置'));
    this.nextAttemptAt = 0;
    this.backoff = 500;
  }
}

function sleep(ms: number) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/** 端口探活：不建业务连接，只判断有没有服务在听 */
export function probePort(host: string, port: number, timeout = 700): Promise<boolean> {
  return new Promise((resolve) => {
    const socket = net.connect({ host, port });
    const done = (value: boolean) => {
      socket.removeAllListeners();
      socket.destroy();
      resolve(value);
    };
    socket.setTimeout(timeout);
    socket.once('connect', () => done(true));
    socket.once('timeout', () => done(false));
    socket.once('error', () => done(false));
  });
}

/* -------------------------------- 全局单例 -------------------------------- */

const GLOBAL_KEY = Symbol.for('isvrcms.redis.client');

function client(): RedisClient {
  const store = globalThis as unknown as Record<symbol, RedisClient | undefined>;
  if (!store[GLOBAL_KEY]) store[GLOBAL_KEY] = new RedisClient(redisConfig());
  return store[GLOBAL_KEY]!;
}

/* --------------------------------- 命令层 --------------------------------- */

export const redis = {
  config: () => client().config,
  status: () => client().status(),
  error: () => client().error(),
  ready: () => client().status() === 'ready',
  ensure: () => client().ensure(),
  startLocal: () => client().startLocal(),
  reset: () => client().reset(),

  async ping(): Promise<string | null> {
    if (!(await client().ensure())) return null;
    try {
      const value = await client().command('PING');
      return typeof value === 'string' ? value : null;
    } catch {
      return null;
    }
  },

  async get(key: string): Promise<string | null> {
    if (!(await client().ensure())) return null;
    try {
      const value = await client().command('GET', key);
      return typeof value === 'string' ? value : null;
    } catch {
      return null;
    }
  },

  async set(key: string, value: string, ttlSeconds?: number): Promise<boolean> {
    if (!(await client().ensure())) return false;
    try {
      const args: (string | number)[] = ['SET', key, value];
      if (ttlSeconds && ttlSeconds > 0) args.push('EX', Math.round(ttlSeconds));
      const reply = await client().command(...args);
      return reply === 'OK';
    } catch {
      return false;
    }
  },

  async del(...keys: string[]): Promise<number> {
    if (!keys.length) return 0;
    if (!(await client().ensure())) return 0;
    try {
      const reply = await client().command('DEL', ...keys);
      return typeof reply === 'number' ? reply : 0;
    } catch {
      return 0;
    }
  },

  async incr(key: string): Promise<number | null> {
    if (!(await client().ensure())) return null;
    try {
      const reply = await client().command('INCR', key);
      return typeof reply === 'number' ? reply : null;
    } catch {
      return null;
    }
  },

  async expire(key: string, ttlSeconds: number): Promise<boolean> {
    if (!(await client().ensure())) return false;
    try {
      const reply = await client().command('EXPIRE', key, Math.round(ttlSeconds));
      return reply === 1;
    } catch {
      return false;
    }
  },

  async hincrby(key: string, field: string, delta = 1): Promise<number | null> {
    if (!(await client().ensure())) return null;
    try {
      const reply = await client().command('HINCRBY', key, field, delta);
      return typeof reply === 'number' ? reply : null;
    } catch {
      return null;
    }
  },

  async hgetall(key: string): Promise<Record<string, string> | null> {
    if (!(await client().ensure())) return null;
    try {
      const reply = await client().command('HGETALL', key);
      if (!Array.isArray(reply)) return null;
      const out: Record<string, string> = {};
      for (let i = 0; i < reply.length; i += 2) {
        out[String(reply[i])] = String(reply[i + 1] ?? '');
      }
      return out;
    } catch {
      return null;
    }
  },

  /** 按前缀扫描（SCAN 分批，避免 KEYS 阻塞） */
  async scan(match: string, limit = 5000): Promise<string[]> {
    if (!(await client().ensure())) return [];
    const keys: string[] = [];
    let cursor = '0';
    try {
      do {
        const reply = await client().command('SCAN', cursor, 'MATCH', match, 'COUNT', 200);
        if (!Array.isArray(reply)) break;
        cursor = String(reply[0]);
        const batch = reply[1];
        if (Array.isArray(batch)) for (const key of batch) keys.push(String(key));
        if (keys.length >= limit) break;
      } while (cursor !== '0');
    } catch {
      return keys;
    }
    return keys;
  },

  /** 只删除本项目的键，绝不 FLUSHDB（同实例可能还有别的业务） */
  async flushPrefix(): Promise<number> {
    const { prefix } = client().config;
    const keys = await redis.scan(`${prefix}*`);
    let removed = 0;
    for (let i = 0; i < keys.length; i += 100) {
      removed += await redis.del(...keys.slice(i, i + 100));
    }
    return removed;
  },

  async info(): Promise<{ version: string; usedMemory: string; connectedClients: string; uptime: string } | null> {
    if (!(await client().ensure())) return null;
    try {
      const reply = await client().command('INFO');
      if (typeof reply !== 'string') return null;
      const read = (field: string) => reply.match(new RegExp(`^${field}:(.*)$`, 'm'))?.[1]?.trim() || '';
      return {
        version: read('redis_version'),
        usedMemory: read('used_memory_human'),
        connectedClients: read('connected_clients'),
        uptime: read('uptime_in_seconds'),
      };
    } catch {
      return null;
    }
  },

  versionKey: VERSION_KEY,
};
