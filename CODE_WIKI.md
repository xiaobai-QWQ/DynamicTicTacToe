# Code Wiki: 动态井字棋 - 联机对战版

## 1. 项目概述

**项目名称**: Dynamic Tic-Tac-Toe

**版本**: 1.0.0

**描述**: 一个有趣的动态井字棋游戏，支持联机对战和积分榜功能。经典井字棋玩法 + 动态消失机制，最多保留 6 颗棋子，超过后最早的棋子会消失。

---

## 2. 项目架构

### 2.1 目录结构

```
DynamicTicTacToe/
├── package.json       # Node.js 依赖配置
├── server.js          # WebSocket 后端服务器
├── index.html       # 联机版游戏界面
├── tictactoe.html   # 单机版游戏界面
└── README.md        # 项目说明文档
```

### 2.2 技术栈

| 类别 | 技术 |
|------|------|
| **后端** | Node.js + Express |
| **实时通信** | WebSocket (ws 库) |
| **前端** | 原生 HTML/CSS/JavaScript |
| **架构模式** | 客户端-服务端架构 |

---

## 3. 核心模块详解

### 3.1 后端服务器 (server.js)

#### 3.1.1 模块职责
负责处理 WebSocket 连接、游戏逻辑、房间管理、积分系统。

#### 3.1.2 关键数据结构

```javascript
// 房间管理
- rooms: Map<roomId, Room>  // 存储所有游戏房间
- players: Map<playerName, WebSocket>  // 存储在线玩家

// 房间结构
{
  id: string,
  name: string,
  host: WebSocket,
  hostName: string,
  players: WebSocket[],
  playerNames: string[],
  board: Array(9)[],  // 3x3棋盘,
  pieceQueue: Array,
  currentPlayer: 'X'|'O',
  status: 'waiting'|'playing'|'finished',
  moveCount: number
}

// 玩家积分
playerScores: Map<playerName, score>
```

#### 3.1.3 核心函数

| 函数名 | 行号 | 功能描述 |
|--------|------|--------|
| `broadcastLobby()` | 22-45 | 向所有大厅玩家广播房间列表和积分榜 |
| `checkWin(board)` | 47-55 | 检查是否有玩家获胜 |
| `updateScore(playerName, points)` | 57-60 | 更新玩家积分 |

#### 3.1.4 WebSocket 消息类型

| 消息类型 | 方向 | 功能 |
|----------|------|------|
| `setName` | 客户端→服务器 | 设置玩家昵称 |
| `createRoom` | 客户端→服务器 | 创建游戏房间 |
| `joinRoom` | 客户端→服务器 | 加入游戏房间 |
| `makeMove` | 客户端→服务器 | 落子操作 |
| `leaveRoom` | 客户端→服务器 | 离开房间 |
| `returnToLobby` | 客户端→服务器 | 返回大厅 |
| `welcome` | 服务器→客户端 | 欢迎消息 |
| `lobbyUpdate` | 服务器→客户端 | 大厅信息更新 |
| `roomCreated` | 服务器→客户端 | 房间创建成功 |
| `gameStart` | 服务器→客户端 | 游戏开始 |
| `move` | 服务器→客户端 | 落子更新 |
| `gameOver` | 服务器→客户端 | 游戏结束 |
| `opponentLeft` | 服务器→客户端 | 对手离开 |

---

### 3.2 联机版客户端 (index.html)

#### 3.2.1 模块职责
提供用户界面、WebSocket 连接管理、游戏渲染。

#### 3.2.2 核心变量

| 变量名 | 类型 | 描述 |
|--------|------|------|
| `ws` | WebSocket | WebSocket 连接对象 |
| `playerName` | string | 玩家昵称 |
| `mySymbol` | 'X'\|'O' | 玩家棋子符号 |
| `currentTurn` | 'X'\|'O' | 当前回合 |
| `pieceQueue` | Array | 棋子队列 |
| `gameOver` | boolean | 游戏是否结束 |

#### 3.2.3 核心函数

| 函数名 | 行号 | 功能 |
|--------|------|------|
| `setName()` | 493-503 | 设置玩家昵称 |
| `connectWebSocket()` | 505-522 | 建立 WebSocket 连接 |
| `handleMessage(message)` | 524-556 | 处理服务器消息 |
| `createRoom()` | 558-561 | 创建房间 |
| `joinRoom(roomId)` | 563-565 | 加入房间 |
| `startGame(data)` | 578-608 | 开始游戏 |
| `handleCellClick(e)` | 610-616 | 处理棋盘点击 |
| `renderBoard(board)` | 618-628 | 渲染棋盘 |
| `updateFading()` | 630-645 | 更新棋子淡化效果 |
| `updateRoomList(rooms)` | 654-670 | 更新房间列表 |
| `updateScoreList(scores)` | 672-686 | 更新积分榜 |

---

### 3.3 单机版客户端 (tictactoe.html)

#### 3.3.1 核心类: DynamicTicTacToe

| 方法名 | 行号 | 功能 |
|--------|------|------|
| `constructor()` | 345-352 | 初始化游戏 |
| `init()` | 354-366 | 绑定事件监听器 |
| `handleClick(e)` | 368-375 | 处理点击 |
| `makeMove(index)` | 377-396 | 执行落子 |
| `switchPlayer()` | 398-402 | 切换玩家 |
| `checkWin()` | 404-418 | 检查胜利 |
| `render()` | 420-433 | 渲染界面 |
| `updateFading()` | 435-449 | 更新棋子淡化效果 |
| `reset()` | 457-467 | 重置游戏 |

---

## 4. 游戏规则与算法

### 4.1 胜利模式

```javascript
const winPatterns = [
  [0, 1, 2],  // 第一行
  [3, 4, 5],  // 第二行
  [6, 7, 8],  // 第三行
  [0, 3, 6],  // 第一列
  [1, 4, 7],  // 第二列
  [2, 5, 8],  // 第三列
  [0, 4, 8],  // 主对角线
  [2, 4, 6]   // 副对角线
];
```

### 4.2 动态棋子消失机制

- 棋盘上最多保留 **6 颗棋子
- 当落第 7 颗子时，最早的棋子从队列中移除
- 使用 **pieceQueue** 数组维护棋子顺序
- 视觉提示：
  - 队列长度 ≥ 5 时，第 1 颗棋子显示 `fading-2（下一手消失）
  - 队列长度 ≥ 5 时，第 2 颗棋子显示 `fading-1（快消失）

### 4.3 积分规则

- 获胜一局获得 **10 分**
- 积分榜只保留前 **10 名**玩家

---

## 5. 依赖关系

### 5.1 package.json

```json
{
  "dependencies": {
    "express": "^4.18.2",    // Web 服务器框架
    "ws": "^8.14.2"          // WebSocket 库
  }
}
```

### 5.2 模块依赖图

```
server.js
├── express (静态文件服务)
├── ws (WebSocket 服务)
└── http (HTTP 服务器)
└── path (路径处理)

index.html
└── WebSocket API (浏览器原生)
└── DOM API (浏览器原生)

tictactoe.html
└── DOM API (浏览器原生)
```

---

## 6. 运行方式

### 6.1 环境要求

- Node.js (推荐 v14+ 或更高版本）

### 6.2 安装与启动

1. **安装依赖**
```bash
npm install
```

2. **启动服务器**
```bash
npm start
# 或
npm run dev
```

3. **访问游戏**

- 联机版: 打开浏览器访问 `http://localhost:3000`
- 单机版: 直接双击打开 `tictactoe.html`

### 6.3 端口配置

- 默认端口: **3000**
- 可通过环境变量 `PORT` 自定义端口

---

## 7. 数据流

### 7.1 联机对战流程

```
1. 玩家输入昵称 → 发送 `setName`
2. 大厅显示房间列表和积分榜
3. 创建房间 → 发送 `createRoom` 或加入房间 → `joinRoom`
4. 等待对手加入 → 房间状态变为 `playing`
5. 双方轮流落子 → 发送 `makeMove`
6. 服务器验证落子 → 检查胜利 → 发送 `move` 或 `gameOver`
7. 更新积分榜 → 发送 `lobbyUpdate`
```

### 7.2 消息交互时序

```
客户端 A          服务器          客户端 B
   |               |               |
   |-- setName ---->|               |
   |               |-- lobbyUpdate ->|
   |-- createRoom->|               |
   |<-- roomCreated-|               |
   |               |-- lobbyUpdate ->|
   |               |<-- joinRoom --|
   |<-- gameStart-|-- gameStart ->|
   |-- makeMove --->|               |
   |<-- move -------|-- move ----->|
   |               |<-- makeMove --|
   |<-- move -------|-- move ----->|
   |<-- gameOver --|-- gameOver ->|
   |               |-- lobbyUpdate ->|
```

---

## 8. 关键特性与实现细节

### 8.1 视觉效果

- **渐变色背景**: 使用 `linear-gradient(135deg, #667eea 0%, #764ba2 100%)`
- **棋子颜色**:
  - X: `#e74c3c` (红色系)
  - O: `#3498db` (蓝色系)
- **淡化效果**: `fading-1` (半透明, `fading-2` 更透明

### 8.2 安全与错误处理

- 所有外部输入验证
- WebSocket 断线重连机制 (3秒重试)
- 游戏状态合法性检查
- 防止非法落子忽略

---

## 9. 扩展点与优化建议

### 9.1 可扩展功能

- AI 对手
- 游戏历史记录
- 聊天功能
- 自定义棋盘大小
- 音效
- 持久化存储积分
- 用户认证

### 9.2 性能优化

- 房间清理空房间定时清理
- 积分排行榜分页加载

---

## 10. 文件索引

| 文件 | 行数 | 描述 |
|------|------|
| [package.json](file:///e:\桌面\#\package.json) | 14 | 项目配置 |
| [server.js](file:///e:\桌面\#\server.js) | 237 | 后端服务器 |
| [index.html](file:///e:\桌面\#\index.html) | 715 | 联机版客户端 |
| [tictactoe.html](file:///e:\桌面\#\tictactoe.html) | 473 | 单机版客户端 |
| [README.md](file:///e:\桌面\#\README.md) | 69 | 项目说明 |

---

*文档生成时间: 2026-05-19*
