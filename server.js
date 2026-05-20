const express = require('express');
const http = require('http');
const WebSocket = require('ws');
const path = require('path');
const fs = require('fs');

const app = express();
const server = http.createServer(app);
const wss = new WebSocket.Server({ server });

app.use(express.static(path.join(__dirname)));

const SCORES_FILE = path.join(__dirname, 'scores.json');
const rooms = new Map();
const playerScores = new Map();
const players = new Map();

const winPatterns = [
    [0, 1, 2], [3, 4, 5], [6, 7, 8],
    [0, 3, 6], [1, 4, 7], [2, 5, 8],
    [0, 4, 8], [2, 4, 6]
];

function loadScores() {
    try {
        if (fs.existsSync(SCORES_FILE)) {
            const data = JSON.parse(fs.readFileSync(SCORES_FILE, 'utf8'));
            for (const [name, score] of Object.entries(data)) {
                playerScores.set(name, score);
            }
            console.log(`已加载 ${playerScores.size} 条积分记录`);
        }
    } catch (error) {
        console.error('加载积分数据失败:', error.message);
    }
}

function saveScores() {
    try {
        const data = Object.fromEntries(playerScores);
        fs.writeFileSync(SCORES_FILE, JSON.stringify(data, null, 2), 'utf8');
    } catch (error) {
        console.error('保存积分数据失败:', error.message);
    }
}

function broadcastLobby() {
    const roomList = Array.from(rooms.values()).map(room => ({
        id: room.id,
        name: room.name,
        host: room.hostName,
        playerCount: room.players.filter(p => p.readyState === WebSocket.OPEN).length,
        status: room.status
    }));

    const scoreList = Array.from(playerScores.entries())
        .map(([name, score]) => ({ name, score }))
        .sort((a, b) => b.score - a.score)
        .slice(0, 10);

    const msg = JSON.stringify({
        type: 'lobbyUpdate',
        rooms: roomList,
        scores: scoreList
    });

    wss.clients.forEach(client => {
        if (client.readyState === WebSocket.OPEN && client.inLobby) {
            client.send(msg);
        }
    });
}

function checkWin(board) {
    for (const pattern of winPatterns) {
        const [a, b, c] = pattern;
        if (board[a] && board[a] === board[b] && board[a] === board[c]) {
            return { winner: board[a], pattern };
        }
    }
    return null;
}

function isBoardFull(board) {
    return board.every(cell => cell !== null);
}

function updateScore(playerName, points) {
    const currentScore = playerScores.get(playerName) || 0;
    playerScores.set(playerName, currentScore + points);
    saveScores();
}

function resetRoom(room) {
    room.board = Array(9).fill(null);
    room.pieceQueue = [];
    room.currentPlayer = 'X';
    room.status = 'playing';
    room.moveCount = 0;
}

function removePlayerFromRoom(ws) {
    if (!ws.roomId) return;
    const room = rooms.get(ws.roomId);
    if (!room) {
        ws.roomId = null;
        ws.playerSymbol = null;
        ws.inLobby = true;
        return;
    }

    room.players = room.players.filter(p => p !== ws);
    room.playerNames = room.playerNames.filter(n => n !== ws.playerName);

    if (room.players.length === 0) {
        rooms.delete(ws.roomId);
    } else {
        resetRoom(room);
        room.status = 'waiting';
        room.players[0].playerSymbol = 'X';
        room.players[0].wantPlayAgain = false;
        room.players[0].send(JSON.stringify({ type: 'opponentLeft' }));
    }

    ws.roomId = null;
    ws.playerSymbol = null;
    ws.wantPlayAgain = false;
    ws.inLobby = true;
    broadcastLobby();
}

function sendGameState(room, ws) {
    if (room.status === 'waiting') {
        ws.send(JSON.stringify({ type: 'roomCreated', roomId: room.id }));
    } else if (room.status === 'playing') {
        const playerIndex = room.players.indexOf(ws);
        const opponentIndex = 1 - playerIndex;
        ws.send(JSON.stringify({
            type: 'gameStart',
            symbol: ws.playerSymbol,
            opponent: room.playerNames[opponentIndex] || '未知',
            board: room.board,
            currentPlayer: room.currentPlayer
        }));
    } else if (room.status === 'finished') {
        const playerIndex = room.players.indexOf(ws);
        const opponentIndex = 1 - playerIndex;
        ws.send(JSON.stringify({
            type: 'gameStart',
            symbol: ws.playerSymbol,
            opponent: room.playerNames[opponentIndex] || '未知',
            board: room.board,
            currentPlayer: room.currentPlayer
        }));
        const result = checkWin(room.board);
        if (result) {
            const winnerName = room.playerNames[room.players.findIndex(p => p.playerSymbol === result.winner)];
            ws.send(JSON.stringify({
                type: 'gameOver',
                winner: winnerName,
                winnerSymbol: result.winner,
                winPattern: result.pattern,
                board: room.board,
                pieceQueue: room.pieceQueue
            }));
        } else {
            ws.send(JSON.stringify({
                type: 'gameDraw',
                board: room.board,
                pieceQueue: room.pieceQueue
            }));
        }
        ws.send(JSON.stringify({ type: 'opponentWantsRematch' }));
    }
}

function cleanupStaleRooms() {
    const now = Date.now();
    for (const [roomId, room] of rooms) {
        const activePlayers = room.players.filter(p => p.readyState === WebSocket.OPEN);
        if (activePlayers.length === 0) {
            rooms.delete(roomId);
            continue;
        }
        if (room.status === 'waiting' && now - room.createdAt > 30 * 60 * 1000) {
            activePlayers.forEach(p => {
                p.send(JSON.stringify({ type: 'opponentLeft' }));
                p.roomId = null;
                p.playerSymbol = null;
                p.inLobby = true;
            });
            rooms.delete(roomId);
        }
    }
    broadcastLobby();
}

wss.on('connection', (ws) => {
    ws.inLobby = true;

    ws.on('message', (data) => {
        try {
            const message = JSON.parse(data);

            switch (message.type) {
                case 'setName': {
                    const name = (message.name || '').trim();
                    if (!name || name.length > 20) {
                        ws.send(JSON.stringify({ type: 'error', message: '昵称无效' }));
                        return;
                    }
                    if (players.has(name)) {
                        const oldWs = players.get(name);
                        if (oldWs !== ws && oldWs.readyState === WebSocket.OPEN) {
                            oldWs.send(JSON.stringify({ type: 'kicked', reason: '同名玩家已登录' }));
                            oldWs.close();
                        }
                    }
                    ws.playerName = name;
                    players.set(name, ws);

                    if (ws.roomId && rooms.has(ws.roomId)) {
                        ws.inLobby = false;
                        sendGameState(rooms.get(ws.roomId), ws);
                    } else {
                        broadcastLobby();
                    }
                    break;
                }

                case 'createRoom': {
                    if (!ws.playerName) {
                        ws.send(JSON.stringify({ type: 'error', message: '请先设置昵称' }));
                        return;
                    }
                    const roomId = Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
                    rooms.set(roomId, {
                        id: roomId,
                        name: message.roomName || `${ws.playerName}'s Room`,
                        host: ws,
                        hostName: ws.playerName,
                        players: [ws],
                        playerNames: [ws.playerName],
                        board: Array(9).fill(null),
                        pieceQueue: [],
                        currentPlayer: 'X',
                        status: 'waiting',
                        moveCount: 0,
                        createdAt: Date.now()
                    });
                    ws.roomId = roomId;
                    ws.playerSymbol = 'X';
                    ws.inLobby = false;
                    ws.wantPlayAgain = false;
                    ws.send(JSON.stringify({ type: 'roomCreated', roomId }));
                    broadcastLobby();
                    break;
                }

                case 'joinRoom': {
                    if (!ws.playerName) {
                        ws.send(JSON.stringify({ type: 'error', message: '请先设置昵称' }));
                        return;
                    }
                    const room = rooms.get(message.roomId);
                    if (!room) {
                        ws.send(JSON.stringify({ type: 'error', message: '房间不存在' }));
                        return;
                    }
                    if (room.players.length >= 2) {
                        ws.send(JSON.stringify({ type: 'error', message: '房间已满' }));
                        return;
                    }
                    room.players.push(ws);
                    room.playerNames.push(ws.playerName);
                    room.status = 'playing';
                    ws.roomId = message.roomId;
                    ws.playerSymbol = 'O';
                    ws.inLobby = false;
                    ws.wantPlayAgain = false;

                    room.players.forEach((player, index) => {
                        player.send(JSON.stringify({
                            type: 'gameStart',
                            symbol: index === 0 ? 'X' : 'O',
                            opponent: room.playerNames[1 - index],
                            board: room.board,
                            currentPlayer: room.currentPlayer
                        }));
                    });
                    broadcastLobby();
                    break;
                }

                case 'makeMove': {
                    const gameRoom = rooms.get(ws.roomId);
                    if (!gameRoom || gameRoom.status !== 'playing') return;
                    if (gameRoom.currentPlayer !== ws.playerSymbol) return;

                    const index = message.index;
                    if (typeof index !== 'number' || index < 0 || index > 8 || gameRoom.board[index]) return;

                    gameRoom.board[index] = ws.playerSymbol;
                    gameRoom.pieceQueue.push({ index, player: ws.playerSymbol });
                    gameRoom.moveCount++;

                    if (gameRoom.pieceQueue.length > 6) {
                        const removed = gameRoom.pieceQueue.shift();
                        gameRoom.board[removed.index] = null;
                    }

                    const result = checkWin(gameRoom.board);

                    if (result) {
                        gameRoom.status = 'finished';
                        updateScore(ws.playerName, 10);

                        gameRoom.players.forEach((player) => {
                            player.send(JSON.stringify({
                                type: 'gameOver',
                                winner: ws.playerName,
                                winnerSymbol: ws.playerSymbol,
                                winPattern: result.pattern,
                                board: gameRoom.board,
                                pieceQueue: gameRoom.pieceQueue
                            }));
                        });
                        broadcastLobby();
                    } else if (isBoardFull(gameRoom.board)) {
                        gameRoom.status = 'finished';

                        gameRoom.players.forEach((player) => {
                            player.send(JSON.stringify({
                                type: 'gameDraw',
                                board: gameRoom.board,
                                pieceQueue: gameRoom.pieceQueue
                            }));
                        });
                        broadcastLobby();
                    } else {
                        gameRoom.currentPlayer = gameRoom.currentPlayer === 'X' ? 'O' : 'X';

                        gameRoom.players.forEach((player) => {
                            player.send(JSON.stringify({
                                type: 'move',
                                board: gameRoom.board,
                                pieceQueue: gameRoom.pieceQueue,
                                currentPlayer: gameRoom.currentPlayer,
                                moveCount: gameRoom.moveCount
                            }));
                        });
                    }
                    break;
                }

                case 'playAgain': {
                    const playRoom = rooms.get(ws.roomId);
                    if (!playRoom) return;
                    if (playRoom.status !== 'finished') return;

                    ws.wantPlayAgain = true;

                    const bothWant = playRoom.players.every(p => p.wantPlayAgain);
                    if (bothWant) {
                        resetRoom(playRoom);
                        playRoom.players.forEach(p => { p.wantPlayAgain = false; });

                        playRoom.players.forEach((player, index) => {
                            player.send(JSON.stringify({
                                type: 'gameStart',
                                symbol: index === 0 ? 'X' : 'O',
                                opponent: playRoom.playerNames[1 - index],
                                board: playRoom.board,
                                currentPlayer: playRoom.currentPlayer
                            }));
                        });
                        broadcastLobby();
                    } else {
                        playRoom.players.forEach(player => {
                            if (player !== ws && player.readyState === WebSocket.OPEN) {
                                player.send(JSON.stringify({ type: 'opponentWantsRematch' }));
                            }
                        });
                        ws.send(JSON.stringify({ type: 'waitingForRematch' }));
                    }
                    break;
                }

                case 'leaveRoom':
                    removePlayerFromRoom(ws);
                    break;

                case 'returnToLobby':
                    removePlayerFromRoom(ws);
                    break;
            }
        } catch (error) {
            console.error('处理消息出错:', error.message);
        }
    });

    ws.on('close', () => {
        removePlayerFromRoom(ws);
        if (ws.playerName) {
            players.delete(ws.playerName);
        }
        broadcastLobby();
    });

    ws.send(JSON.stringify({ type: 'welcome' }));
    broadcastLobby();
});

loadScores();

setInterval(cleanupStaleRooms, 5 * 60 * 1000);

const PORT = process.env.PORT || 3000;
server.listen(PORT, () => {
    console.log(`服务器已启动: http://localhost:${PORT}`);
});