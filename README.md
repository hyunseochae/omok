# ⚫ 오목한판 ⚪

회원가입도 설치도 없이, 링크 하나로 친구와 바로 즐기는 실시간 웹 오목 게임입니다.

## 주요 기능

- **방 만들기 / 입장:** 4자리 방 코드와 초대 링크 (로그인 없음, 닉네임 비우면 랜덤)
- **15×15 자유 오목:** 3-3 허용, 6목 이상도 승리. 승리 라인 강조, 마지막 착수 위치 표시, 호버 미리보기
- **무르기 / 기권 / 다시 하기:** 무르기는 상대가 수락해야 하고, 재대결은 흑/백이 교대됩니다
- **턴 타이머:** 30초 / 60초 / 제한 없음 (시간 초과 시 랜덤 착수)
- **관전 & 응원:** 먼저 들어온 2명이 대전하고, 이후 입장하는 사람은 관전자가 됩니다 (최대 20명). 관전자는 응원할 선수를 고르거나 "선택 안함"을 고를 수 있고, 누가 누구를 응원하는지 선수 카드에 작게 표시됩니다
- **관전자 이펙트:** 관전자가 👍 👎 👏 🔥 😂 😱 등 12종 이모티콘 중 하나를 누르면 모두의 화면에 쏟아집니다. 대국 화면에는 현재 몇 수째인지(종료 후엔 총 몇 수)도 표시됩니다
- **관전자 수 추천:** 선수가 "관전자 추천 받기" 스위치를 켜면(기본 꺼짐), 관전자가 지금 둘 차례인 선수에게 수를 추천할 수 있습니다. 추천은 반투명한 돌과 관전자 이름으로 표시되며, 추천 받는 선수와 관전자에게만 보입니다(상대 선수에게는 안 보임)
- **채팅 2종 & 이모티콘, 효과음** (음소거 가능): 위쪽은 전체 채팅, 아래쪽은 팀 채팅(선수 + 그 선수의 응원단만 볼 수 있음). 응원 대상을 안 고른 관전자는 전체 채팅만 가능합니다
- **모바일 대응:** 한 번 터치로 미리보기, 한 번 더 터치(또는 버튼)로 착수 확정
- **재접속:** 새로고침이나 연결 끊김 후에도 같은 방으로 복귀

## 기술 스택

- Frontend: React (Vite) + TypeScript + Tailwind CSS v4
- Backend: Node.js + Express + Socket.io
- 프로덕션에서는 Express가 `client/dist`를 함께 서빙하므로 서버 한 대로 운영됩니다.

## 로컬 실행

Node.js 18 이상이 필요합니다.

```bash
npm run build   # 의존성 설치 + 클라이언트 빌드 (최초 1회)
npm start       # http://localhost:3000
```

개발 모드 (터미널 두 개):

```bash
npm run dev:server   # 서버 :3000 (파일 변경 시 자동 재시작)
npm run dev:client   # Vite 개발 서버 (Socket.io는 :3000으로 프록시)
```

## 배포 (Render 무료 티어)

1. 이 저장소를 GitHub에 올립니다.
2. [Render](https://render.com)에서 **New + → Web Service**로 저장소를 연결합니다.
3. 설정:
   - Runtime: `Node`
   - Build Command: `npm run build`
   - Start Command: `npm start`
   - Instance Type: `Free`
4. 생성된 `https://<이름>.onrender.com` 주소에서 방을 만들고 초대 링크를 친구에게 보내면 됩니다.

> 무료 티어는 15분간 접속이 없으면 잠들어서, 오랜만에 열면 첫 로딩에 30~50초가 걸릴 수 있습니다.
> 방 정보는 서버 메모리에만 저장되므로 서버가 재시작되면 진행 중인 방은 사라집니다.

## 프로젝트 구조

```
├── package.json        # 루트 build / start 스크립트
├── server/
│   ├── index.js        # Express + Socket.io 서버, 방/게임 상태 관리
│   └── game.js         # 보드 생성, 5목 승리 판정
└── client/
    └── src/
        ├── App.tsx             # 소켓 이벤트 처리, 화면 전환
        ├── lib.ts              # 소켓 연결, 클라이언트 ID, 효과음
        └── components/         # Lobby, Room, Board, Chat
```

## Socket.io 이벤트

| 이벤트 | 방향 | 설명 |
| :--- | :--- | :--- |
| `create_room` | C → S | 방 생성 `{ nickname, clientId, timeLimit }` |
| `join_room` | C → S | 방 입장 / 재접속 `{ roomId, nickname, clientId }` |
| `start_game` | C → S | 방장이 게임 시작 |
| `place_stone` | C → S | 착수 `{ x, y }` (서버가 턴과 빈 칸 검증) |
| `request_undo` / `respond_undo` | C → S | 무르기 요청 / 응답 `{ accepted }` |
| `resign` / `rematch` | C → S | 기권 / 재대결 (양쪽 모두 누르면 시작) |
| `send_message` | C → S | 채팅·이모티콘 `{ text, type, scope: "all" \| "team" }` |
| `set_support` | C → S | 관전자가 응원 대상 선택 `{ target: 선수 clientId \| null }` |
| `set_hints` | C → S | 선수가 관전자 추천 받기 켜기/끄기 `{ enabled }` |
| `suggest_move` | C → S | 관전자가 수 추천 `{ x, y }` (같은 칸 재전송 시 취소) |
| `react` | C → S | 관전자 이모티콘 `{ emoji }` (12종 중 하나) |
| `leave_room` | C → S | 방 나가기 (선수가 나가면 가장 먼저 들어온 관전자가 자리를 이어받음) |
| `room_update` | S → C | 방 전체 상태 동기화 (보드, 턴, 승자, 승리 라인 등) |
| `hints` | S → C | 본인에게 보여도 되는 추천 목록 (수신자별로 다르게 전송) |
| `reaction` | S → C | 관전자 이모티콘 이펙트 |
| `message` | S → C | 채팅 및 시스템 메시지 |

## 앞으로 할 일

- 렌주 룰 (흑돌 3-3, 4-4, 장목 금수)
