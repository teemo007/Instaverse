# Kapsule 站内通知实现笔记

对应 [API #32](https://github.com/teemo007/Instaverse-api/issues/32) 和 [Web #36](https://github.com/teemo007/Instaverse/issues/36)。下文中 API 路径相对于 Instaverse-api，Web 路径相对于 Instaverse。

## 先做一道预测题

你发了一张照片。Alice 和 Carol 先后点赞。你打开这条通知后，Carol 又取消点赞。现在铃铛应该显示多少？再看一次列表，会看到谁？

| 操作 | 该帖的通知 | 未读条数（假设没有其他消息） |
|---|---|---|
| Alice 点赞 | Alice liked your post. | 1 |
| Carol 点赞 | Carol and 1 other liked your post. | 1 |
| 你点击这条通知 | 仍是同一行，未读圆点消失 | 0 |
| Carol 取消点赞 | Alice liked your post. | 0 |
| Alice 也取消 | 这一行消失 | 0 |

这里有三个不同的量。帖子里的 `likes` 保存点赞者 ID，通知里的 `count` 表示这组里有多少位其他用户，铃铛的 `unreadCount` 统计有多少行未读。自己给自己点赞可以改变帖子上的数字，但不会触发提醒。

## 1. 跟着一次点赞走完整条路径

```mermaid
sequenceDiagram
    participant B as Alice 的浏览器
    participant API as Express
    participant DB as MongoDB
    participant A as 作者的浏览器
    B->>API: PATCH /stories/:id/likeStroy
    API->>DB: 在事务中切换 likes 并取得更新后的帖子
    API->>DB: 同一 session 调用 syncLikes 更新通知
    DB-->>API: 提交事务
    API-->>B: 返回帖子
    A->>API: GET /notifications/unread
    API-->>A: unreadCount = 1
    A->>API: GET /notifications
    API-->>A: items, nextCursor, unreadCount
    A->>API: POST /notifications/:id/read
    API-->>A: unreadCount = 0
    A->>A: 打开 /p/:storyId
```

**第一站**是 API 的 `controllers/stories.ts`。搜索 `likeStory`。路径中的 `likeStroy` 沿用项目已有拼写。MongoDB 先用更新管道切换点赞，`returnDocument: "after"` 让代码直接拿到更新后的点赞列表，省去一次可能读到过期数据的预查询。

**第二站**是 `services/notifications.ts` 的 `syncLikes`。先排除作者，剩下的最后一位是最近还保留点赞的人，因为现有管道把新点赞者追加到数组尾部。新点赞使用 `upsert`，有记录就更新，没有就插入。取消点赞只修改名字和人数，保留原来的时间和已读状态。最后一人取消时删除该行。

**第三站**是 `models/notification.ts`。想象给每一行分配一个抽屉，抽屉标签由三部分组成。

```ts
schema.index({ recipient: 1, kind: 1, source: 1 }, { unique: true });
```

| kind | recipient 收件人 | actor 操作者 | source 分组依据 | 入口 |
|---|---|---|---|---|
| like | 帖子作者 | 最近仍点赞的人 | 帖子 ID | 帖子详情 |
| comment | 帖子作者 | 评论者 | 新评论 ID | 指定评论 |
| reply | 被直接回复的人 | 回复者 | 新回复 ID | 指定回复 |
| accepted | 原申请人 | 接受申请的人 | 接受人的 ID | 好友主页 |

所以同一帖子的两个赞共用一行，两条内容完全相同、ID 不同的评论则分别占一行。评论事件重放只执行 `$setOnInsert`，已存在的行不会重新变成未读。重新成为好友会更新那两个人之间的同方向提醒。收到新申请的提示继续由 Friends 处理。

**去重的边界**是已有事件的 ID。原点赞接口是切换操作，调用两次会回到原状态。重复提交一次新评论也会生成新 ID。不要自动重试这两种写入。通知的单条已读接口可以重复调用，因为每次都把 `unread` 设成 `false`。

## 2. 为什么要用事务

在 `controllers/comments.ts` 读一遍 `addComment`。它用 `findOneAndUpdate` 给帖子加上评论 ID，同时只取回帖主 ID，随后保存评论并调用 `notify`。回复同理，查询条件同时约束父评论和帖子，收件人来自父评论的 `user_id`。在 `routes/friends.ts` 里，只有申请接收者能把 pending 改为 accepted，第二次接受返回 409。

这些步骤都把同一个 MongoDB `session` 传给各自的写入。任何一步抛错，整组写入一起回滚。代价是通知写入失败也会让原互动失败。可以打开 `tests/notifications.test.ts`，找到 `a failed notification write rolls the like back`，看看测试怎样故意让通知写入失败，并直接从数据库确认点赞列表仍为空。

上线前需要支持事务的 MongoDB 副本集或分片集群，并确认新集合的三个索引建好。建议先发布 API，再发布 Web。不会批量生成历史提醒。旧帖收到新赞时，人数按当前所有有效点赞者计算。

## 3. 一个用户为什么读不到别人的通知

打开 API 的 `routes/notifications.ts`。认证中间件根据会话设置 `req.userId`。所有查询和更新都用这个值限定收件人，客户端不能指定收件人。写请求还需通过项目已有的 CSRF 校验。响应使用 `Cache-Control: no-store`。

| API 请求 | 作用 | 观察点 |
|---|---|---|
| GET /notifications/unread | 只查未读数 | 角标轮询无需下载整页 |
| GET /notifications?limit=20 | 取最新一页 | 默认 20 条，可选 1–50 |
| GET /notifications?before=… | 取更早的记录 | 原样传回 nextCursor，由 Axios 编码 |
| POST /notifications/:id/read | 标记一条 | 其他人的 ID 返回 404，格式错误返回 400 |
| POST /notifications/read-all | 标记自己的所有未读 | 包括尚未翻到的页 |

浏览器 Network 面板中的请求会多一个 `/api` 前缀，见 Web 的 `src/api/client.ts`。已读请求提交空 JSON 对象，响应都带最新未读总数。

**分页为什么要两个字段？** 假设两条通知的时间精确到毫秒也相同。只用“早于上一页最后时间”会跳过另一条。这里按 `occurredAt` 和 `_id` 双降序排序，下一页选时间更早的行，或同一时刻 ID 更小的行。额外多取一行判断是否还有下一页。一页的操作者统一查询，只取公开名字、头像和 ID。

## 4. React 如何更新铃铛和页面

按下面顺序读 Web 代码，可以把每一步和浏览器里的行为对应起来。

1. [RootLayout.tsx](../src/components/layout/RootLayout.tsx) 登录后启动 [usePolling.ts](../src/app/usePolling.ts)。初次立即请求，正常情况下每轮结束 30 秒后再查一次。标签页隐藏时暂停，恢复可见时刷新，失败后延长间隔。
2. [notificationsSlice.ts](../src/features/notifications/notificationsSlice.ts) 通过 Redux Toolkit 的 `createAsyncThunk` 发请求。pending 记录请求 ID，fulfilled 只处理匹配的结果。标记已读成功时清掉旧角标请求 ID，避免慢请求把 0 改回 1。退出或切换账号时重置通知状态。
3. [AppBar.tsx](../src/components/layout/AppBar.tsx) 从同一份状态读取未读数，桌面侧栏和手机顶栏共用。点击铃铛经过登录保护进入 `/notifications`，页面代码按需加载。
4. [Notifications.tsx](../src/features/notifications/Notifications.tsx) 首次加载替换列表，翻页追加并按 ID 去重。轮询发现总数变化时提供刷新按钮，保留当前翻页位置。总数相同的变化（例如又有人给同一帖点赞）可用右上角手动刷新查看。
5. 点开未读行先向服务端提交已读。写入失败会显示提示，仍可访问有效目标。刷新后已读状态取自数据库。已删除的帖子会由 [PostPage.tsx](../src/features/stories/components/PostPage.tsx) 显示不可用状态。

## 5. 练习一次回复跳转

假设 Alice 在你的照片下评论，Carol 回复 Alice。此时你收到评论通知，Alice 收到回复通知。用 Alice 的账号点击后，地址形如 `/p/帖子ID?comment=回复ID`。

- [PostPage](../src/features/stories/components/PostPage.tsx) 把查询参数交给 [Story](../src/features/stories/components/Story.tsx)。登录用户带有目标 ID 时自动拉取评论并打开弹窗。
- [Comment](../src/features/comments/components/Comment.tsx) 渲染顶层评论。[ReplyList](../src/features/comments/components/ReplyList.tsx) 用已有的 `buildReplyThread` 找出各楼层的后代。只有包含目标的那一组自动展开。
- 目标行得到 `aria-current` 和背景高亮，挂载时通过 `scrollIntoView` 滚动到可见位置。评论已不存在时显示提示。

**自己试试**。用两个独立浏览器会话登录测试账号。先在作者端打开开发者工具的 Network 面板，用 `notifications` 筛选。另一个账号点赞，再评论。观察角标、打开列表、点击评论、刷新页面。再从作者账号回复，切到另一个账号检查回复链接。不要复制或分享 Cookie、请求头或授权信息。

## 6. 如何复现测试

API 目录下，先让 `SOCIAL_TEST_URI` 指向自己启动的本机 MongoDB 测试副本集。测试夹具只接受本机地址，会创建并清理独立的临时数据库。未设置该变量时 MongoDB 集成测试会跳过。

```bash
node --import tsx --test tests/notifications.test.ts tests/stories-likes.test.ts tests/comments-validation.test.ts
```

Web 目录下，以下测试使用 jsdom 和模拟 HTTP 响应，无需连接线上服务。

```bash
npm test -- src/features/notifications src/components/layout/AppBar.test.tsx src/features/stories/components/PostPage.test.tsx src/app/store.test.ts
```

**练习**。在 [Notifications.test.tsx](../src/features/notifications/Notifications.test.tsx) 的参数表中加一条普通评论，验证路径包含评论 ID。再尝试把最后一个测试里旧请求的返回值从 7 改成 99，想想为什么最终角标仍应是 0。
