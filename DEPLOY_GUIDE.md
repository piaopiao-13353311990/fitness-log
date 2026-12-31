# 轻练 · 公网部署与三端云同步指南

> 只需要你自己的 GitHub 账号即可免费上线，全程无需安装任何复杂软件。

---

## 第一步：把 `app` 文件夹上传到你的 GitHub（约 2 分钟）

1. 在电脑浏览器登录你的 GitHub，点击右上角 **`+` → `New repository`**。
2. 仓库名填 `fitness-log`（可设为 **Private 私有** 或 Public 均可），点击 **`Create repository`**。
3. 在新仓库页面点击 **`uploading an existing file`**，把电脑上 `d:\桌面\健身记录\app` 文件夹里的**全部文件和文件夹**（`index.html`、`css/`、`js/`、`data/`、`videos/`、`manifest.json`、`sw.js`、`icon.svg`）直接拖进去，点 **`Commit changes`**。

---

## 第二步：免费部署到公网（二选一，约 2 分钟）

### 推荐：Cloudflare Pages（国内手机/iPad 访问通常最稳）
1. 打开 [dash.cloudflare.com](https://dash.cloudflare.com/) 注册/登录 → 左侧菜单 **`Workers & Pages`** → **`Create`** → **`Pages`** → **`Connect to Git`**。
2. 授权连接你的 GitHub，选中刚才建的 `fitness-log` 仓库。
3. 构建设置**全部留空**（因为我们是零构建纯静态应用），直接点 **`Save and Deploy`**。
4. 1 分钟后就会得到一个专属网址（如 `https://fitness-log.pages.dev`）——iPad、安卓手机、电脑打开这个网址即可使用！

### 备选：Vercel
1. 打开 [vercel.com](https://vercel.com/) → 点击 **`Continue with GitHub`** 登录。
2. 点 **`Add New...` → `Project`** → 选择 `fitness-log` → 直接点 **`Deploy`** 即可获得网址。

---

## 第三步：在 iPad / 安卓手机上「添加到主屏幕」

- **iPad / iPhone（Safari 打开网址）**：点右上角「分享图标 ⬆️」→ 选择 **「添加到主屏幕」** → 桌面就会出现「轻练」图标，点开全屏像原生 App！
- **安卓手机（Chrome / Edge 打开网址）**：点右上角菜单 `⋮` → **「添加到主屏幕 / 安装应用」**。

---

## 第四步：开启免费三端实时云同步（Supabase，约 3 分钟）

1. 打开 [supabase.com](https://supabase.com/) → 点击 **`Continue with GitHub`** 登录 → **`New Project`** 创建一个免费项目（地区建议选 `Singapore` 或 `Northeast Asia (Tokyo)`）。
2. 进入项目后，点击左侧 **`SQL Editor`**，粘贴以下建表语句并点击 **`Run`**：

```sql
create table if not exists public.fitness_sync (
  sync_id text primary key,
  payload jsonb not null,
  updated_at timestamptz default now()
);

alter table public.fitness_sync enable row level security;

create policy "Allow sync by sync_id"
  on public.fitness_sync
  for all
  using (true)
  with check (true);
```

3. 点击左侧 **`Project Settings` → `API`**，复制两项信息：
   - **Project URL**（形如 `https://xxxxx.supabase.co`）
   - **anon public** Key
4. 在「轻练」网页右上角点 **`⚙ 设置与云同步`**，粘贴这两项，再填一个你自己记得住的**个人同步口令**（如 `piaopiao-fit-2026`），点 **「保存并立即同步」**。
5. 以后在 iPad、安卓手机、电脑里填同样的三项，所有训练记录、打卡、进度和笔记就会自动实时同步！
