import base64
import hmac
import asyncio
import secrets
import re
import time
import json
import os
import mimetypes
import logging
from pathlib import Path
from contextlib import asynccontextmanager, suppress

from fastapi import FastAPI, HTTPException, Request
from fastapi.responses import Response, FileResponse, JSONResponse
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel, Field, model_validator
from typing import Annotated, Literal

try:
    from .detective import CASE, ANSWERS, EXPLANATION
    from . import quiz as quiz_game
    from . import writing_game
    from . import si_files, si_rooms, party, codenames, tabletop, accounts, admin, sandbox, colonist, monopoly
except ImportError:
    from detective import CASE, ANSWERS, EXPLANATION
    import quiz as quiz_game
    import writing_game
    import party, si_files, si_rooms
    import codenames
    import tabletop
    import accounts
    import admin
    import sandbox
    import colonist
    import monopoly

rooms = {}
lock = asyncio.Lock()
ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ"
ROOM_LIFETIME = 6 * 60 * 60
PLAYER_TIMEOUT = 10 * 60
ROOMS_FILE = Path(os.getenv('ROOMS_FILE', '/data/rooms.json'))
SAVE_INTERVAL = 2
rooms_dirty = False
logger = logging.getLogger(__name__)


def mark_dirty():
    global rooms_dirty
    rooms_dirty = True


def write_rooms(text):
    ROOMS_FILE.parent.mkdir(parents=True, exist_ok=True)
    temporary = ROOMS_FILE.with_suffix('.' + secrets.token_hex(6) + '.tmp')
    temporary.write_text(text, encoding='utf-8')
    temporary.replace(ROOMS_FILE)


async def save_rooms():
    global rooms_dirty
    # Clear the flag before the snapshot so changes made while the file is written trigger the next save.
    rooms_dirty = False
    text = json.dumps({code: {**room, 'saved_at': time.time()} for code, room in rooms.items()}, ensure_ascii=False)
    try:
        await asyncio.to_thread(write_rooms, text)
    except OSError:
        rooms_dirty = True
        logger.warning('Could not save rooms to %s', ROOMS_FILE, exc_info=True)


async def clean_media():
    names = await asyncio.to_thread(si_files.stored_names)
    for name in si_files.orphans(rooms, names):
        await asyncio.to_thread(si_files.remove, name)


async def autosave():
    cleaned = -60
    while True:
        await asyncio.sleep(SAVE_INTERVAL)
        if time.monotonic()-cleaned >= 60:
            cleaned = time.monotonic()
            await clean_media()
        async with lock:
            now = time.time()
            for code,room in list(rooms.items()):
                if room.get('si'):
                    expire_si(code,room,now)
        if rooms_dirty:
            await save_rooms()

async def load_rooms():
    try:
        restored = json.loads(ROOMS_FILE.read_text(encoding='utf-8'))
        now = time.monotonic()
        for code, room in restored.items():
            if time.time() - room.pop('saved_at', 0) <= 24 * 60 * 60:
                if room.get('quiz',{}) and room['quiz'].get('id')=='adultquiz':room['quiz']=None
                room.setdefault('ready', {})
                room.setdefault('reactions', [])
                room.setdefault('scores', {})
                room.setdefault('video_room', secrets.token_hex(12))
                room.setdefault('video_password', secrets.token_hex(12))
                room['updated'] = now
                if si:=room.get('si'):
                    for t in si['left']:
                        si.setdefault('left_at',{}).setdefault(t,time.time())
                for token,player in room.get('players', {}).items():
                    player['seen'] = now if not room.get('si') or si_rooms.online(room['si'],token) else -100
                if room.get('monopoly'):
                    monopoly.restore(room['monopoly'])
                si_files.restore(room)
                rooms[code] = room
    except (OSError, ValueError, TypeError):
        pass

@asynccontextmanager
async def lifespan(app):
    await load_rooms()
    saver = asyncio.create_task(autosave())
    try:
        async with accounts.storage(app):
            yield
    finally:
        saver.cancel()
        with suppress(asyncio.CancelledError):
            await saver
        if rooms_dirty:
            await save_rooms()


app = FastAPI(title="Kaban Games", lifespan=lifespan)
app.include_router(accounts.router)


@app.middleware('http')
async def persist_rooms(request: Request, call_next):
    test_id = request.headers.get('x-kaban-test-room')
    if test_id is not None:
        try:
            if not request.url.path.startswith('/api/') or request.url.path.startswith(
                ('/api/account/', '/api/admin/')
            ) or request.url.path in ('/api/create', '/api/join'):
                raise HTTPException(404, 'Действие недоступно в тестовой комнате.')
            await admin.require_admin(request)
            session = sandbox.find(test_id, request.state.account_id)
        except HTTPException as error:
            return JSONResponse({'detail': error.detail}, status_code=error.status_code,
                                headers={'Cache-Control': 'private, no-store'})
        marker = sandbox.active_room.set(session)
        try:
            response = await call_next(request)
            response.headers['Cache-Control'] = 'private, no-store'
            return response
        finally:
            sandbox.active_room.reset(marker)
    response = await call_next(request)
    if request.url.path == '/api/monopoly/profile':
        response.headers['Cache-Control'] = 'private, no-store'
        return response
    if request.url.path.startswith(('/api/account/', '/api/admin/')):
        response.headers['Cache-Control'] = 'private, no-store'
        return response
    should_save = request.url.path not in ('/api/state', '/api/si/background', '/api/party/media', '/api/party/portraits', '/api/si/media/upload', '/api/si/media/list') or getattr(request.state, 'colonist_moved', False) or getattr(request.state, 'monopoly_moved', False)
    if request.method == 'POST' and request.url.path.startswith('/api/') and should_save:
        mark_dirty()
    return response


class Credentials(BaseModel):
    code: str = Field(max_length=4)
    token: str = Field(max_length=128)

GAME_MODES = {game: {'party': game != 'detective', 'standalone': game == 'detective'} for game in ('detective','quiz','croc','truth','who','finish','twotruths','screenwriter','emoji','truefalse','words','cinema','filmguess','carquiz','spy','reaction','bunker')}

for mode in ('boss','domination'):GAME_MODES[mode]={'party':False,'standalone':True}

GAME_MODES['codenames'] = {'party': False, 'standalone': True}
GAME_MODES['colonist'] = {'party': False, 'standalone': True}
GAME_MODES['monopoly'] = {'party': False, 'standalone': True}
GAME_MODES['sigame'] = {'party': True, 'standalone': True}
GAME_MODES['bunker'] = {'party': False, 'standalone': True}

class MonopolySettings(BaseModel):
    title: str = Field(min_length=1, max_length=42)
    seats: int = Field(ge=2, le=4)
    public: bool = False
    seconds: Literal[30, 60, 90] = 60
    rules: Literal['classic', 'fast'] = 'classic'

class GameState(BaseModel):
    game_id: str = Field(pattern='^(quiz|croc|truth|who|finish|twotruths|screenwriter|emoji|truefalse|words|cinema|filmguess|carquiz)$')
    host_prompt: str = Field(default='', max_length=500)
    host_answer: str = Field(default='', max_length=500)
    title: str = Field(max_length=80)
    prompt: str = Field(max_length=500)
    answer: str = Field(max_length=500)

class Update(Credentials):
    state: GameState | None

class QuizStart(Credentials):
    difficulty: Literal['normal','hard'] = 'hard'
    game_id: str = Field(max_length=20)
    rounds: Literal[5, 10, 15, 25, 50, 100] = 10

class WritingStart(Credentials):
    rounds: Literal[5, 10, 15, 25, 50, 100] = 5

class QuizAnswer(Credentials):
    instance: str = Field(max_length=40)
    choice: int
    round: int = Field(ge=1)

class WritingAction(Credentials):
    instance: str = Field(max_length=40)
    round: int = Field(ge=1)
    value: str = Field(max_length=200)

class SIOption(BaseModel):
    label: str = Field(min_length=1, max_length=40)
    text: str = Field(default='', max_length=500)
    media: int | None = Field(default=None, ge=0, le=15)

class SIQuestion(BaseModel):
    think: float | None = Field(default=None, ge=0, le=3600)
    kind: Literal['simple','stake','stakeAll','secret','secretPublicPrice','secretNoQuestion','noRisk','forAll'] = 'simple'
    theme: str = Field(default='', max_length=160)
    prices: list[Annotated[int, Field(ge=0, le=1000000)]] = Field(default_factory=list, max_length=101)
    exclude: bool = False
    topic: str = Field(min_length=1, max_length=160)
    question: str = Field(max_length=4000)
    answer: str = Field(min_length=1, max_length=2000)
    price: int = Field(ge=0, le=1000000)
    media: list[Literal['image','audio','video','html']] = Field(default_factory=list, max_length=16)
    # Media from this index on belongs to the answer.
    reveal: int | None = Field(default=None, ge=0, le=16)
    showtime: float | None = Field(default=None, ge=0, le=120)
    comment: str = Field(default='', max_length=2000)
    mode: Literal['text','number','point'] = 'text'
    deviation: float = Field(default=0, ge=0, le=1000000000, allow_inf_nan=False)
    limit: float | None = Field(default=None, ge=1, le=3600)
    options: list[SIOption] = Field(default_factory=list, max_length=12)
    right: str = Field(default='', max_length=80)

    @model_validator(mode='after')
    def check_answer(self):
        question = dict(media=self.media, reveal=self.reveal)
        if self.mode != 'text':
            if self.options:
                raise ValueError('Некорректный тип ответа')
            (party.sigame.parse_number if self.mode=='number' else party.sigame.parse_point)(self.right)
            if self.mode=='point' and 'image' not in party.sigame.question_media(question):
                raise ValueError('Нет картинки для точки')
        if self.options:
            labels = [o.label for o in self.options]
            if len(labels) < 2 or len(set(labels)) != len(labels) or self.right not in labels:
                raise ValueError('Некорректные варианты ответа')
            if any(o.media is not None and o.media >= len(self.media) for o in self.options):
                raise ValueError('Нет файла для варианта ответа')
        return self

class SIPack(BaseModel):
    name: str = Field(min_length=1, max_length=160)
    boards: list[Annotated[list[SIQuestion], Field(min_length=1, max_length=100)]] = Field(min_length=1, max_length=12)
    finals: list[SIQuestion] = Field(default_factory=list, max_length=50)

class Create(BaseModel):
    si: si_rooms.Options | None = None
    pack: SIPack | None = None
    client_id: str | None = Field(default=None, min_length=20, max_length=128)
    name: str = Field(max_length=20)
    game_id: str | None = Field(default=None, max_length=20)
    monopoly: MonopolySettings | None = None

class Join(BaseModel):
    client_id: str | None = Field(default=None, min_length=20, max_length=128)
    code: str = Field(max_length=4)
    name: str = Field(max_length=20)
    password: str = Field(default='', max_length=64)
    resume: str | None = Field(default=None, max_length=128)
    game_id: Literal['monopoly','sigame'] | None = None

class PartyStart(Credentials):
    presenter: str = Field(default='',max_length=40)
    pack: SIPack | None = None
    game_id: str = Field(max_length=20)
    rounds: Literal[5, 10, 15, 25, 50, 100] = 10

class PartyAction(Credentials):
    instance: str = Field(max_length=40)
    round: int = Field(ge=0)
    action: str = Field(max_length=20)
    value: str = Field(default='', max_length=500)
    facts: list[str] | None = Field(default=None, max_length=3)
    lie: int | None = None

class Inspect(Credentials):
    item_id: str = Field(max_length=30)

class Theory(Credentials):
    suspect: str = Field(max_length=30)
    reason: str = Field(max_length=300)

class Accusation(Credentials):
    answers: dict[str, str]


def require_game(room, game_id):
    if room.get('selected_game') and room['selected_game'] != game_id:
        raise HTTPException(403, 'Эта комната создана для другой игры')
    if not room.get('selected_game') and not GAME_MODES.get(game_id, {}).get('party'):
        raise HTTPException(403, 'Эта игра доступна только в отдельной комнате')

def require_ready(room):
    connected = [token for token, player in room['players'].items() if time.monotonic() - player['seen'] < 20]
    if connected and any(not room['ready'].get(token, False) for token in connected):
        raise HTTPException(409, 'Подождите, пока все игроки отметятся готовыми')

def game_totals(game):
    if game.get('id') == 'sigame':
        return party.sigame.totals(game)
    return game.get('scores', {})


def merged_scores(room):
    merged = {token: dict(row) for token, row in room.get('scores', {}).items()}
    for key in ('quiz', 'party', 'writing'):
        for token, row in game_totals(room.get(key) or {}).items():
            total = merged.setdefault(token, {'name': row['name'], 'score': 0})
            total['score'] += row['score']
            total['name'] = row['name']
    return sorted(merged.values(), key=lambda row: -row['score'])

def archive_scores(room):
    for key in ('quiz', 'party', 'writing'):
        game = room.get(key)
        if not game: continue
        for token, row in game_totals(game).items():
            total = room['scores'].setdefault(token, {'name': row['name'], 'score': 0})
            total['name'] = row['name']
            total['score'] += row['score']
        room[key] = None

def release_si_player(room,target):
    si = room['si']
    if target==si['owner']:
        si['owner'] = room['host']
    slots = si_rooms.seats(room)
    if game:=room.get('party'):
        if 'positions' in game:
            slots[0] = game['presenter']
            for pos,t in zip(game['positions'],game['scores']):
                slots[pos+1] = t
    party.sigame.kick(room,target)
    if room.get('party'):
        game = room['party']
        slots[0] = game['presenter']
        for pos,t in zip(game.get('positions',[]),game['scores']):
            slots[pos+1] = t
    elif slots[0]==target:
        si_rooms.move_presenter(room,room['host'])
    if target in slots:
        slots[slots.index(target)] = None
    if target in si['left']:
        si['left'].remove(target)
    si.get('points',{}).pop(target,None)
    if target in si.get('bots',[]):
        si['bots'].remove(target)
    si['accounts'].pop(target,None)
    si.get('portraits',{}).pop(target,None)
    si['portrait_version'] = si.get('portrait_version',0)+1
    si['seen'].pop(target,None)
    si.get('left_at',{}).pop(target,None)
    room['players'].pop(target,None)
    room['ready'].pop(target,None)
    if si.get('first')==target:
        si.pop('first')
    mark_dirty()


def expire_si(code,room,now):
    si = room['si']
    humans = [t for t in si['accounts'] if t not in si.get('bots',[])]
    last = {t:si_rooms.last_seen(si,t) for t in humans}
    if now-max(last.values(),default=si.get('vacant_since',0)) >= si_rooms.EMPTY_SECONDS:
        del rooms[code]
        mark_dirty()
        return
    expired = [t for t in humans if now-last[t] >= si_rooms.RESERVE_SECONDS]
    if not expired:
        return
    # Keep the room settings until the empty-room timeout, without a live host credential.
    if len(expired)==len(humans):
        for t in list(room['players']):
            release_si_player(room,t)
        room.update(host=secrets.token_urlsafe(32),host_name='',host_client=None,host_avatar=None,
                    host_camera_on=False,host_camera_id=secrets.token_hex(12),party=None,ready={},scores={})
        room.update(video_room=secrets.token_hex(12),video_password=secrets.token_hex(12),reactions=[])
        si.update(accounts={},owner=None,seen={},left=[],left_at={},seats=[None]*(si['capacity']+1),
                  vacant_since=max(last.values()),portraits={},points={},chat=[])
        mark_dirty()
        return
    if room['host'] in expired:
        si_rooms.swap(room,max(last,key=last.get))
    for t in expired:
        release_si_player(room,t)


def prune():
    if sandbox.active_room.get() is not None:
        return
    now = time.monotonic()
    for code, room in list(rooms.items()):
        if now - room['updated'] > ROOM_LIFETIME:
            del rooms[code]
        else:
            room['ready'] = {key: value for key, value in room['ready'].items() if key in room['players'] or (room.get('si') and key == room['host'])}

def get_room(code):
    test = sandbox.active_room.get()
    room = (rooms if test is None else test.rooms).get(code.upper())
    if test is None and room and room.get('si'):
        expire_si(code.upper(),room,time.time())
        room = rooms.get(code.upper())
    if room is None:
        raise HTTPException(404, 'Комната не найдена. Проверьте код.')
    return room

def authenticate(room, token):
    host = secrets.compare_digest(room['host'], token)
    player = room['players'].get(token)
    if not host and not player:
        raise HTTPException(403, 'Подключение завершено. Войдите снова.')
    if si := room.get('si'):
        if token in si['left']:
            raise HTTPException(403, 'Подключение завершено. Войдите снова.')
        si['seen'][token] = time.time()
        si.get('left_at',{}).pop(token,None)
        if time.time()-si.get('heartbeat_saved',0)>=30:
            si['heartbeat_saved'] = time.time()
            mark_dirty()
        si_rooms.refresh(room)
        host = token == room['host']
        player = room['players'].get(token)
    if player:
        player['seen'] = time.monotonic()
    if sandbox.active_room.get() is not None:
        for participant in room['players'].values():
            participant['seen'] = time.monotonic()
    room['updated'] = time.monotonic()
    return host

def existing_client(client_id):
    if not client_id:
        return None
    for code, room in rooms.items():
        if room.get('si'): continue
        if room.get('host_client') == client_id:
            return {'code': code, 'token': room['host'], 'host': True, 'name': room['host_name']}
        for token, player in room['players'].items():
            if player.get('client_id') == client_id:
                player['seen'] = time.monotonic()
                return {'code': code, 'token': token, 'host': False, 'name': player['name']}
    return None

@app.get('/api/health')
async def health():
    return {'ok': True}


def new_room(token, name, game_id, client_id=None, avatar=None):
    room = {
        'host': token, 'host_client': client_id, 'host_name': name, 'host_avatar': avatar,
        'selected_game': game_id, 'ready': {}, 'reactions': [], 'scores': {},
        'video_room': secrets.token_hex(12), 'video_password': secrets.token_hex(12),
        'players': {}, 'state': None, 'detective': None, 'quiz': None,
        'writing': None, 'party': None, 'updated': time.monotonic(),
    }
    if game_id in ('boss', 'domination'):
        tabletop.setup(room, game_id)
    if game_id == 'codenames':
        codenames.setup(room)
    if game_id == 'colonist':
        colonist.setup(room)
    if game_id == 'monopoly':
        monopoly.setup(room)
    return room


@app.get('/api/si/rooms')
async def si_list():
    async with lock:
        prune()
        now = time.time()
        for code,room in list(rooms.items()):
            if room.get('si'):
                expire_si(code,room,now)
        return dict(rooms=[si_rooms.summary(code,r) for code,r in reversed(rooms.items()) if r.get('si')],
                    defaults=party.sigame.HALL_TIMERS,limits=party.sigame.TIMER_LIMITS)


@app.post('/api/create')
async def create(body: Create, request: Request):
    name = body.name.strip()
    profile = await accounts.current_profile(request)
    if body.game_id is not None and not GAME_MODES.get(body.game_id, {}).get('standalone'):
        raise HTTPException(400, 'Игра недоступна')
    if not name:
        raise HTTPException(400, 'Введите имя ведущего')
    settings = body.monopoly.model_dump() if body.monopoly else None
    if settings:
        settings['title'] = settings['title'].strip()
        if not settings['title']:
            raise HTTPException(400, 'Введите название партии')
    if body.game_id == 'sigame':
        opts = body.si or si_rooms.Options()
        salt = secrets.token_hex(16)
        password_hash = await asyncio.to_thread(si_rooms.digest, opts.password, salt) if opts.password else ''
    async with lock:
        prune()
        if body.game_id == 'sigame':
            timers = party.sigame.HALL_TIMERS.copy()
            try:
                for key, value in opts.timers.items():
                    party.sigame.configure({'phase':'setup','timers':timers},f'{key}:{value}')
            except ValueError as exc:
                raise HTTPException(400,str(exc))
        existing = existing_client(body.client_id)
        if existing:
            return existing
        if len(rooms) >= 5000:
            raise HTTPException(503, 'Сейчас нельзя создать комнату. Попробуйте позже.')
        while True:
            code = ''.join(secrets.choice(ALPHABET) for _ in range(4))
            if code != sandbox.TEST_CODE and code not in rooms:
                break
        token = secrets.token_urlsafe(32)
        rooms[code] = new_room(token, name, body.game_id, body.client_id, profile['avatar'] if profile else None)
        if body.game_id == 'sigame':
            si_rooms.setup(rooms[code], opts, request.state.account_id if profile else None,
                           body.pack.model_dump() if body.pack else None, timers, salt, password_hash)
        if body.game_id == 'monopoly':
            if settings:
                rooms[code]['monopoly']['settings'].update(settings)
            rooms[code]['host_account_id'] = request.state.account_id if profile else None
        return {'code': code, 'token': token, 'host': True, 'name': name}

@app.post('/api/join')
async def join(body: Join, request: Request):
    profile = await accounts.current_profile(request)
    candidate = ''
    if body.password:
        async with lock:
            si = get_room(body.code).get('si')
        if si and si['key']:
            candidate = await asyncio.to_thread(si_rooms.digest, body.password, si['salt'])
    async with lock:
        prune()
        room = get_room(body.code)
        if body.game_id and room.get('selected_game') != body.game_id:
            raise HTTPException(409, 'По этому коду открыта другая игра.')
        if room.get('si'):
            resumed = si_rooms.enter(room,body,request.state.account_id if profile else None,candidate)
            if resumed:
                return resumed
        existing = existing_client(body.client_id)
        if existing:
            if existing['code'] != body.code.upper():
                raise HTTPException(409, 'Сначала выйди из текущего лобби.')
            return existing
        name = body.name.strip()
        if not name:
            raise HTTPException(400, 'Введите имя')
        existing_names = [room['host_name'], *[p['name'] for p in room['players'].values()]]
        if name.casefold() in {n.casefold() for n in existing_names}:
            raise HTTPException(400, 'Этот ник уже занят в лобби')
        guest_limit = {'domination': 24, 'boss': max(tabletop.BOSS_PLAYER_COUNTS) - 1}
        if len(room['players']) >= guest_limit.get(room.get('selected_game'), 15):
            raise HTTPException(400, 'Комната заполнена')
        island = room.get('colonist')
        if island and (island['phase'] != 'lobby' or len(room['players']) + island['bots'] >= 3):
            raise HTTPException(409, 'Партия уже началась или все места заняты. Попроси ведущего освободить место до старта.')
        city = room.get('monopoly')
        account = request.state.account_id if profile else None
        if city:
            if city['phase'] != 'lobby' or 1 + len(room['players']) + city['bots'] >= city['settings']['seats']:
                raise HTTPException(409, 'Партия уже началась или все места заняты.')
            if account is not None and any(member[3] == account for member in monopoly.humans(room)):
                raise HTTPException(409, 'Этот аккаунт уже в партии. Вернись с устройства, на котором вошёл.')
        token = secrets.token_urlsafe(32)
        if (si:=room.get('si')) and 'vacant_since' in si:
            si.pop('vacant_since')
            si.update(owner=token,accounts={token:account},seen={token:time.time()})
            si['seats'][0] = token
            room.update(host=token,host_name=name,host_client=body.client_id,
                        host_avatar=profile['avatar'] if profile else None,updated=time.monotonic())
            return dict(code=body.code.upper(), token=token, host=True, name=name)
        room['players'][token] = {'name': name, 'client_id': body.client_id, 'seen': time.monotonic()}
        room['players'][token]['avatar'] = profile['avatar'] if profile else None
        if si := room.get('si'):
            si['accounts'][token] = account
            si_rooms.seats(room)
            si['seen'][token] = time.time()
            si_rooms.refresh(room)
            return dict(code=body.code.upper(), token=token, host=token==room['host'],name=name)
        if city:
            room['players'][token]['account_id'] = account
        room['updated'] = time.monotonic()
        return {'code': body.code.upper(), 'token': token, 'host': False}

@app.post('/api/state')
async def state(body: Credentials, request: Request):
    async with lock:
        prune()
        room = get_room(body.code)
        is_host = authenticate(room, body.token)
        if (test := sandbox.active_room.get()) is not None:
            try: sandbox.autoplay(test, body.token)
            except ValueError: pass
        state = room['state']
        if state is not None and not is_host:
            state = {k: v for k, v in state.items() if k not in ('host_prompt', 'host_answer')}
        si_game = room.get('party') or {}
        version = si_game.get('round')
        result = {'tabletop':tabletop.view(room,body.token), 'codenames': codenames.view(room, body.token), 'selected_game': room.get('selected_game'), 'is_host': is_host, 'my_camera': (room.setdefault('host_camera_id', secrets.token_hex(12)) if is_host else room['players'][body.token].setdefault('camera_id', secrets.token_hex(12))), 'host_camera_on': bool(room.get('host_camera_on')), 'host_camera': room.setdefault('host_camera_id', secrets.token_hex(12)), 'host_name': room['host_name'], 'host_avatar': room.get('host_avatar'), 'video': {'code': body.code.upper(), 'room': room['video_room'], 'password': room['video_password'], 'name': room['host_name'] if is_host else room['players'][body.token]['name']}, 'players': [{'id': p.setdefault('public_id', secrets.token_urlsafe(12)), 'camera_id': p.setdefault('camera_id', secrets.token_hex(12)), 'camera_on': bool(p.get('camera_on')), 'name': p['name'], 'avatar': p.get('avatar'), 'ready': room['ready'].get(token, False), 'connected': time.monotonic() - p['seen'] < 20} for token, p in room['players'].items()], 'connected_count': sum(time.monotonic() - p['seen'] < 20 for p in room['players'].values()), 'ready_count': sum(room['ready'].get(t, False) and time.monotonic() - p['seen'] < 20 for t, p in room['players'].items()), 'me_ready': True if is_host else room['ready'].get(body.token, False), 'reactions': room['reactions'][-20:], 'scores': merged_scores(room), 'state': state, 'detective': detective_view(room['detective']), 'quiz': quiz_game.view(room, body.token), 'writing': writing_game.view(room, body.token), 'party': party.view(room, body.token), 'active_game': room['selected_game'] if room.get('selected_game') in ('boss','domination') else 'codenames' if room.get('selected_game') == 'codenames' else 'detective' if room['detective'] is not None else (room['quiz']['id'] if room.get('quiz') else ('finish' if room.get('writing') else (room['party']['id'] if room.get('party') else (state['game_id'] if state else None))))}
        test = sandbox.active_room.get()
        if test is None and si_game.get('id') == 'sigame' and version != si_game['round']:
            mark_dirty()
        if si := room.get('si'):
            if si_game:
                game = result['party']
                game['presenterSeconds'] = si_rooms.remaining(si,si_game['presenter'])
                for row in game['scores']:
                    row['reservedSeconds'] = si_rooms.remaining(si,list(si_game['scores'])[row['index']])
                for i in game.get('reserved',{}):
                    game.setdefault('reservedSeconds',{})[i] = si_rooms.remaining(si,si['seats'][i+1])
            result['si'] = dict(si_rooms.summary(body.code,room),customBackground=bool(si.get('background')),voice=si['voice'],
                                timers=si['timers'] if not si_game else {})
            if not si_game:
                result['si'].update(si_rooms.waiting(room,body.token))
                if si_files.sync(room):
                    for seat,t in zip(result['si']['seats'],si_rooms.seats(room)):
                        if seat:
                            seat['loaded'] = si_files.loaded(room,t)
        if si or si_game.get('id')=='sigame':
            result['media'] = si_files.summary(room,body.token)
            if si_game.get('id')=='sigame':
                game = result['party']
                si_files.decorate(room,body.token,game)
                game['presenterLoaded'] = si_files.loaded(room,si_game['presenter'])
                for row in game['scores']:
                    row['loaded'] = si_files.loaded(room,list(si_game['scores'])[row['index']])
        unsaved = None
        if (island := room.get('colonist')):
            request.state.colonist_moved = colonist.bot_step(island, paced=True)
            result.update(colonist=colonist.view(room, body.token), active_game='colonist')
        if (city := room.get('monopoly')):
            if test is None:
                moved = monopoly.tick(city, time.time())
                if moved:
                    city['rev'] += 1
                request.state.monopoly_moved = monopoly.bot_step(city, paced=True) or moved
                unsaved = city
            result.update(monopoly=monopoly.view(room, body.token), active_game='monopoly')
        if test is not None:
            result['sandbox_participants'] = test.participants()
            result['video'] = None
    # The database write happens outside the global lock so a slow PostgreSQL cannot stall every room.
    if unsaved is not None and await save_monopoly_result(unsaved, request):
        mark_dirty()
    return result


async def save_monopoly_result(game, request):
    if game['phase'] != 'finished' or game.get('stats_saved'):
        return False
    db = getattr(request.app.state, 'account_db', None)
    if db is None:
        return False
    from asyncpg import PostgresError

    rows = []
    for seat, player in enumerate(game['players']):
        if player['account'] is None:
            continue
        won = seat in game['winners'] and not player['resigned']
        outcome = ('win' if len(game['winners']) == 1 else 'draw') if won else 'loss'
        rows.append(dict(account_id=player['account'], outcome=outcome, capital=monopoly.net_worth(game, seat)))
    try:
        if rows:
            await db.execute('''
                INSERT INTO monopoly_results (match_id, account_id, room_title, rules, outcome, capital, finished_at)
                SELECT $1, result.account_id, $2, $3, result.outcome, result.capital, to_timestamp($4)
                FROM jsonb_to_recordset($5::jsonb) AS result(account_id bigint, outcome text, capital integer)
                JOIN accounts ON accounts.id = result.account_id
                ON CONFLICT (match_id, account_id) DO NOTHING
            ''', game['id'], game['settings']['title'], game['settings']['rules'], game['finished_at'], json.dumps(rows))
    except (PostgresError, OSError, TimeoutError):
        logger.warning('Monopoly stats pending for match %s', game['id'], exc_info=True)
        return False
    game['stats_saved'] = True
    return True


@app.get('/api/monopoly/rooms')
async def monopoly_rooms():
    async with lock:
        prune()
        waiting = []
        for code, room in rooms.items():
            game = room.get('monopoly')
            if game and game['phase'] == 'lobby' and game['settings']['public']:
                occupied = 1 + len(room['players']) + game['bots']
                waiting.append(dict(code=code, occupied=occupied, free=game['settings']['seats'] - occupied,
                                    participants=[dict(name=room['host_name'], avatar=room.get('host_avatar'), bot=False)] +
                                    [dict(name=p['name'], avatar=p.get('avatar'), bot=False) for p in room['players'].values()] +
                                    [dict(name=f'Бот {i + 1}', avatar=None, bot=True) for i in range(game['bots'])],
                                    **game['settings']))
        return JSONResponse(waiting[:100], headers={'Cache-Control': 'no-store'})


@app.get('/api/monopoly/profile')
async def monopoly_profile(request: Request):
    profile = await accounts.current_profile(request)
    if profile is None:
        raise HTTPException(401, 'Войди в аккаунт KABAN GAMES.')
    db = request.app.state.account_db
    async with db.acquire() as connection:
        totals = await connection.fetchrow('''
            SELECT count(*) AS matches, count(*) FILTER (WHERE outcome = 'win') AS wins,
                   count(*) FILTER (WHERE outcome = 'loss') AS losses, count(*) FILTER (WHERE outcome = 'draw') AS draws
            FROM monopoly_results WHERE account_id = $1
        ''', request.state.account_id)
        history = await connection.fetch('''
            SELECT match_id, room_title, rules, outcome, capital, finished_at
            FROM monopoly_results WHERE account_id = $1 ORDER BY finished_at DESC, match_id DESC LIMIT 25
        ''', request.state.account_id)
    xp = 10 * totals['matches'] + 10 * totals['wins'] + 5 * totals['draws']
    return dict(profile=profile, stats=dict(totals), history=[dict(row) for row in history],
                progress=dict(level=1 + xp // 100, xp=xp))


class MonopolyAction(Credentials):
    match_id: str = Field(max_length=40)
    rev: int = Field(ge=0)
    action: Literal['add_bot', 'remove_bot', 'start', 'roll', 'bail', 'release', 'buy', 'auction', 'bid', 'pass', 'end',
                    'upgrade', 'sell', 'mortgage', 'redeem', 'pay', 'bankrupt', 'surrender', 'offer', 'accept', 'decline', 'cancel', 'chat']
    tile: str | None = Field(default=None, max_length=2)
    take_tile: str | None = Field(default=None, max_length=2)
    give_tiles: list[Annotated[str, Field(pattern=r'^\d{1,2}$')]] | None = Field(default=None, max_length=28)
    take_tiles: list[Annotated[str, Field(pattern=r'^\d{1,2}$')]] = Field(default_factory=list, max_length=28)
    give_cash: int = Field(default=0, ge=0, le=100_000)
    take_cash: int = Field(default=0, ge=0, le=100_000)
    target: int | None = Field(default=None, ge=0, le=3)
    price: int | None = Field(default=None, ge=0, le=100_000)
    text: str = Field(default='', max_length=300)
    deal_id: str | None = Field(default=None, max_length=16)


@app.post('/api/monopoly/action')
async def monopoly_action(body: MonopolyAction, request: Request):
    async with lock:
        room = get_room(body.code)
        host = authenticate(room, body.token)
        require_game(room, 'monopoly')
        game = room['monopoly']
        now = time.time()
        test = sandbox.active_room.get()
        if test is None and monopoly.tick(game, now):
            game['rev'] += 1
        if body.match_id != game['id'] or (body.action != 'chat' and body.rev != game['rev']):
            raise HTTPException(409, 'Положение в партии изменилось. Повтори действие.')
        try:
            if body.action == 'chat':
                message = body.text.strip()
                monopoly.require(message, 'Введи сообщение.')
                name = room['host_name'] if host else room['players'][body.token]['name']
                monopoly.feed(game, message, name)
                game['chat'] = [*game['chat'][-79:], dict(id=secrets.token_hex(6), name=name, text=message)]
            else:
                if body.action in ('add_bot', 'remove_bot', 'start'):
                    monopoly.require(host and game['phase'] == 'lobby', 'Настройки меняет ведущий до старта.')
                    if body.action == 'add_bot':
                        monopoly.require(1 + len(room['players']) + game['bots'] < game['settings']['seats'], 'Все места заняты.')
                        game['bots'] += 1
                    elif body.action == 'remove_bot':
                        monopoly.require(game['bots'] > 0, 'В комнате нет ботов.')
                        game['bots'] -= 1
                    else:
                        monopoly.start(room, now)
                else:
                    monopoly.move(game, monopoly.seat_for(game, body.token), body.model_dump(), now)
                game['rev'] += 1
                game['next_bot'] = now + .8
        except ValueError as error:
            raise HTTPException(409, str(error)) from error
        result = {'monopoly': monopoly.view(room, body.token)}
    if test is None and await save_monopoly_result(game, request):
        mark_dirty()
    return result


class ColonistAction(Credentials):
    instance: str = Field(max_length=40)
    rev: int = Field(ge=0)
    action: Literal['add_bot', 'remove_bot', 'start', 'reset', 'configure', 'home', 'road', 'city', 'roll',
                    'discard', 'robber', 'steal', 'bank', 'offer', 'accept', 'decline', 'confirm',
                    'cancel', 'buy', 'play', 'finish_roads', 'end', 'chat']
    give_items: dict[Literal['wood', 'brick', 'wool', 'grain', 'ore'], Annotated[int, Field(ge=0, le=19)]] = Field(default_factory=dict)
    take_items: dict[Literal['wood', 'brick', 'wool', 'grain', 'ore'], Annotated[int, Field(ge=0, le=19)]] = Field(default_factory=dict)
    to: int | None = Field(default=None, ge=0, le=3)
    partner: int | None = Field(default=None, ge=0, le=3)
    seconds: int = Field(default=120, ge=0, le=300)
    target: int | None = Field(default=None, ge=0, le=100)
    give: str = Field(default='', max_length=12)
    take: str = Field(default='', max_length=12)
    give_count: int = Field(default=1, ge=1, le=19)
    take_count: int = Field(default=1, ge=1, le=19)
    offer_id: str = Field(default='', max_length=16)
    counts: dict[Literal['wood', 'brick', 'wool', 'grain', 'ore'], Annotated[int, Field(ge=0, le=19)]] = Field(default_factory=dict)
    card: str = Field(default='', max_length=12)
    resources: list[Literal['wood', 'brick', 'wool', 'grain', 'ore']] = Field(default_factory=list, max_length=2)
    text: str = Field(default='', max_length=240)


@app.post('/api/colonist/action')
async def colonist_action(body: ColonistAction):
    async with lock:
        room = get_room(body.code)
        host = authenticate(room, body.token)
        require_game(room, 'colonist')
        game = room['colonist']
        if body.instance != game['instance'] or (body.action != 'chat' and body.rev != game['rev']):
            raise HTTPException(409, 'Поле обновилось. Повтори действие.')
        try:
            if body.action == 'chat':
                name = room['host_name'] if host else room['players'][body.token]['name']
                colonist.send_chat(game, body.token, name, body.text)
            elif body.action in ('add_bot', 'remove_bot', 'start', 'reset', 'configure'):
                colonist.require(host, 'Настройки меняет только ведущий.')
                if body.action == 'configure':
                    colonist.configure(game, body.seconds)
                    game['rev'] += 1
                elif body.action == 'reset':
                    colonist.require(game['phase'] == 'finished', 'Партия ещё не закончена.')
                    bots = game['bots']
                    colonist.setup(room, game.get('turn_seconds', 120))
                    room['colonist']['bots'] = bots
                else:
                    colonist.require(game['phase'] == 'lobby', 'Партия уже идёт.')
                    if body.action == 'start':
                        colonist.require(all(room['ready'].get(token) for token in room['players']),
                                         'Дождись готовности игроков или освободи ушедшие места.')
                        colonist.start(room)
                    elif body.action == 'add_bot':
                        colonist.require(len(room['players']) + game['bots'] < 3, 'Все места заняты.')
                        game['bots'] += 1
                    else:
                        colonist.require(game['bots'] > 0, 'В комнате нет ботов.')
                        game['bots'] -= 1
                    game['rev'] += 1
            else:
                colonist.require(game['phase'] != 'lobby', 'Сначала запусти партию.')
                colonist.move(game, colonist.seat_for(game, body.token), body.model_dump())
        except ValueError as error:
            raise HTTPException(409, str(error)) from error
        return {'ok': True}


class ManagePlayer(Credentials):
    player_id: str = Field(max_length=64)
    action: Literal['kick', 'transfer']

@app.post('/api/manage-player')
async def manage_player(body: ManagePlayer):
    async with lock:
        room = get_room(body.code)
        if not authenticate(room, body.token):
            raise HTTPException(403, 'Только ведущий управляет участниками')
        target = next((token for token, player in room['players'].items() if player.get('public_id') == body.player_id), None)
        if not target:
            raise HTTPException(404, 'Игрок уже вышел из комнаты')
        if si := room.get('si'):
            if body.action == 'transfer':
                if room['players'][target].get('bot') or not si_rooms.online(si,target) or not si_rooms.online(si,si['owner']):
                    raise HTTPException(409,'Передача недоступна, пока хост или игрок вне комнаты')
                si['owner'] = target
                si_rooms.swap(room,target)
                return {'ok':True}
            release_si_player(room,target)
            return {'ok':True}
        if body.action == 'transfer':
            if (room.get('party') or {}).get('id') == 'sigame':
                party.sigame.ensure_roles(room)
            try: tabletop.transfer_host(room, target)
            except ValueError as error: raise HTTPException(409, str(error))
        player = room['players'].pop(target)
        if body.action == 'kick':
            colonist.replace_player(room.get('colonist'), target)
            if room.get('monopoly'):
                monopoly.leave(room['monopoly'], target)
        if room.get('codenames', {}).get('phase') == 'setup': room['codenames']['seats'].pop(target, None)
        if body.action=='kick' and room.get('tabletop', {}).get('phase') == 'setup': room['tabletop']['members'].pop(target,None)
        room['ready'].pop(target, None)
        if body.action == 'transfer':
            old_token, old_name = room['host'], room['host_name']
            room['players'][old_token] = {'name': old_name, 'seen': time.monotonic(), 'public_id': secrets.token_urlsafe(12), 'camera_id': room.get('host_camera_id', secrets.token_hex(12)), 'client_id': room.get('host_client')}
            room['players'][old_token]['avatar'] = room.get('host_avatar')
            if room.get('monopoly'):
                room['players'][old_token]['account_id'] = room.get('host_account_id')
                room['host_account_id'] = player.get('account_id')
            room['host_avatar'] = player.get('avatar')
            room['host_camera_id'] = player.get('camera_id', secrets.token_hex(12))
            room['host'], room['host_name'] = target, player['name']
            room['host_client'] = player.get('client_id')
        return {'ok': True}

class CodenamesAction(Credentials):
    instance: str = Field(max_length=40)
    turn: int = Field(default=0, ge=0)
    action: Literal['seat', 'ready', 'configure', 'start', 'reset', 'clue', 'guess', 'end_turn', 'invalid_clue', 'expel']
    target: str = Field(default='', max_length=4)
    team: Literal['red', 'blue', 'green', 'spectator'] = 'spectator'
    role: Literal['captain', 'operative'] = 'operative'
    traitor: bool = False
    seconds: Literal[0, 60, 90, 120, 180, 300] = 0
    team_count: Literal[2, 3] = 2
    theme: Literal['normal', 'minecraft', 'cs2', 'dota2'] = 'normal'
    time_red: int = Field(default=60, ge=0, le=3600)
    time_blue: int = Field(default=60, ge=0, le=3600)
    time_green: int = Field(default=60, ge=0, le=3600)
    bonus: int = Field(default=0, ge=0, le=120)
    text: str = Field(default='', max_length=200)
    word: str = Field(default='', max_length=200)
    number: int = Field(default=1, ge=0, le=9)
    card_id: str = Field(default='', max_length=3)

@app.post('/api/codenames/action')
async def codenames_action(body: CodenamesAction):
    async with lock:
        room = get_room(body.code)
        authenticate(room, body.token)
        require_game(room, 'codenames')
        if not room.get('codenames'): codenames.setup(room)
        try: codenames.action(room, body.token, body)
        except ValueError as error: raise HTTPException(409, str(error))
        return {'ok': True}

class TabletopAction(Credentials):
    comm_mode: Literal['text','voice'] = 'text'
    talk_seconds: int = Field(default=300,ge=60,le=900)
    negotiation: str = Field(default='',max_length=32)
    instance: str = Field(max_length=40)
    revision: int = Field(ge=0)
    action: Literal['seat','ready','configure','start','reset','advance','chat','show','check','vote','send','reward','done','invest','shield','eco','research','build','transfer','sanction','attack','negotiate','accept','decline','close','announce','present']
    team: str = Field(default='join',max_length=16)
    target: str = Field(default='',max_length=32)
    city: str = Field(default='',max_length=2)
    text: str = Field(default='',max_length=500)
    seconds: int = Field(default=300,ge=60,le=1800)
    amount: int = Field(default=0,ge=-1000,le=1000)
    screen: Literal['eco','cities'] | None = None

@app.post('/api/tabletop/action')
async def tabletop_action(body:TabletopAction):
    async with lock:
        room=get_room(body.code)
        authenticate(room,body.token)
        if room.get('selected_game') not in ('boss','domination'):
            raise HTTPException(403,'Создайте отдельную комнату для этой игры')
        if not room.get('tabletop'):tabletop.setup(room,room['selected_game'])
        try:tabletop.action(room,body.token,body.model_dump())
        except ValueError as error:raise HTTPException(409,str(error))
        return {'ok':True}

@app.post('/api/ready')
async def set_ready(body: Credentials):
    async with lock:
        room = get_room(body.code)
        is_host = authenticate(room, body.token)
        if not is_host: room['ready'][body.token] = not room['ready'].get(body.token, False)
        return {'ready': room['ready'].get(body.token, True)}

class CameraState(Credentials):
    on: bool


@app.post('/api/camera')
async def set_camera(body: CameraState):
    """Remember who broadcasts a camera, so game screens can show it next to the player."""
    async with lock:
        room = get_room(body.code)
        if authenticate(room, body.token):
            room['host_camera_on'] = body.on
        else:
            room['players'][body.token]['camera_on'] = body.on
        return {'on': body.on}


class Reaction(Credentials):
    emoji: str = Field(pattern='^(😂|🔥|👀|👏|❤️|😮)$')

@app.post('/api/reaction')
async def send_reaction(body: Reaction):
    async with lock:
        room = get_room(body.code)
        is_host = authenticate(room, body.token)
        name = room['host_name'] if is_host else room['players'][body.token]['name']
        room['reactions'].append({'id': secrets.token_urlsafe(8), 'name': name, 'emoji': body.emoji, 'at': time.time()})
        room['reactions'] = [item for item in room['reactions'] if time.time() - item['at'] < 12][-20:]
        return {'ok': True}

@app.post('/api/update')
async def update(body: Update):
    async with lock:
        prune()
        room = get_room(body.code)
        if not authenticate(room, body.token):
            raise HTTPException(403, 'Только ведущий управляет игрой')
        if body.state:
            require_game(room, body.state.game_id)
        archive_scores(room)
        room['state'] = body.state.model_dump() if body.state else None
        room['detective'] = None
        room['quiz'] = None
        room['writing'] = None
        room['party'] = None
        return {'ok': True}

@app.post('/api/quiz/start')
async def quiz_start(body: QuizStart):
    async with lock:
        prune()
        room = get_room(body.code)
        if not authenticate(room, body.token): raise HTTPException(403, 'Только ведущий запускает игру')
        require_game(room, body.game_id)
        require_ready(room)
        archive_scores(room)
        try: quiz_game.start(room, body.game_id, body.rounds, body.difficulty)
        except ValueError as error: raise HTTPException(400, str(error))
        room['state'] = None
        room['detective'] = None
        room['writing'] = None
        room['party'] = None
        return quiz_game.view(room, body.token)

@app.post('/api/quiz/answer')
async def quiz_answer(body: QuizAnswer):
    async with lock:
        prune()
        room = get_room(body.code)
        authenticate(room, body.token)
        if not room.get('quiz'): raise HTTPException(400, 'Игра не запущена')
        if body.instance != room['quiz']['instance']: raise HTTPException(409, 'Игра уже сменилась')
        if body.round != room['quiz']['index'] + 1: raise HTTPException(409, 'Раунд сменился — ответ не принят')
        try: quiz_game.answer(room, body.token, body.choice)
        except ValueError as error: raise HTTPException(400, str(error))
        return quiz_game.view(room, body.token)

@app.post('/api/quiz/next')
async def quiz_next(body: Credentials):
    async with lock:
        prune()
        room = get_room(body.code)
        if not authenticate(room, body.token): raise HTTPException(403, 'Только ведущий управляет раундами')
        if not room.get('quiz'): raise HTTPException(400, 'Игра не запущена')
        quiz_game.finish_if_needed(room)
        try: quiz_game.next_round(room)
        except ValueError as error: raise HTTPException(400, str(error))
        return quiz_game.view(room, body.token)

@app.post('/api/writing/start')
async def writing_start(body: WritingStart):
    async with lock:
        prune(); room = get_room(body.code)
        if not authenticate(room, body.token): raise HTTPException(403, 'Только ведущий запускает игру')
        require_game(room, 'finish')
        require_ready(room)
        archive_scores(room)
        try: writing_game.start(room, body.rounds)
        except ValueError as error: raise HTTPException(400, str(error))
        room['state'] = None; room['detective'] = None; room['quiz'] = None; room['party'] = None
        return writing_game.view(room, body.token)

@app.post('/api/writing/{action}')
async def writing_action(action: str, body: WritingAction):
    async with lock:
        prune(); room = get_room(body.code); authenticate(room, body.token)
        game = room.get('writing')
        if not game: raise HTTPException(400, 'Игра не запущена')
        if body.instance != game['instance'] or body.round != game['index'] + 1: raise HTTPException(409, 'Раунд сменился')
        try:
            if action == 'submit': writing_game.submit(room, body.token, body.value)
            elif action == 'vote': writing_game.vote(room, body.token, body.value)
            else: raise HTTPException(404, 'Неизвестное действие')
        except ValueError as error: raise HTTPException(400, str(error))
        return writing_game.view(room, body.token)

@app.post('/api/writing-next')
async def writing_next(body: Credentials):
    async with lock:
        prune(); room = get_room(body.code)
        if not authenticate(room, body.token): raise HTTPException(403, 'Только ведущий управляет раундами')
        if not room.get('writing'): raise HTTPException(400, 'Игра не запущена')
        writing_game.update(room)
        try: writing_game.next_round(room)
        except ValueError as error: raise HTTPException(400, str(error))
        return writing_game.view(room, body.token)

class SISlotAction(Credentials):
    action: Literal['add','remove']
    capacity: int = Field(ge=1,le=15)
    player_id: str | None = Field(default=None,max_length=64)


@app.post('/api/si/slots')
async def si_slots(body: SISlotAction):
    async with lock:
        room = get_room(body.code)
        host = authenticate(room,body.token)
        si = room.get('si')
        game = room.get('party')
        if not si or not host:
            raise HTTPException(403,'Местами управляет хост')
        if si['capacity'] != body.capacity or (game and game['phase']=='finished'):
            raise HTTPException(409,'Состояние изменилось, повторите действие')
        slots = si_rooms.seats(room)
        if body.action=='add':
            if body.capacity>=15 or (game and game.get('ending')):
                raise HTTPException(409,'Нельзя добавить место')
            slots.append(None)
        else:
            if body.capacity<=1:
                raise HTTPException(409,'Нужно оставить хотя бы одно место')
            if body.player_id is not None:
                target = next((t for t,p in room['players'].items() if p.get('public_id')==body.player_id),None)
                if not target or target not in slots[1:] or (game and target==game['presenter']):
                    raise HTTPException(409,'Выберите игрока')
                if game and target in game['scores'] and len(game['scores'])<=1:
                    raise HTTPException(409,'Нельзя удалить последнего игрока')
                index = slots.index(target)
                release_si_player(room,target)
            else:
                index = max((i for i,t in enumerate(slots) if i and t is None),default=0)
                if not index:
                    raise HTTPException(409,'Все места заняты')
            slots.pop(index)
            if game:
                game['positions'] = [pos-int(pos>=index) for pos in game['positions']]
        si['capacity'] = len(slots)-1
        room['updated'] = time.monotonic()
        return dict(capacity=si['capacity'])


class SIWaitingAction(Credentials):
    add_bot: bool = False
    skill: Literal['easy','normal','expert']='normal'
    style: Literal['careful','balanced','bold']='balanced'
    present: bool=False
    control: Literal['timer','turn','score'] | None = None
    value: str = Field(default='',max_length=64)
    message: str = Field(default='',max_length=240)
    seat: int | None = Field(default=None,ge=0,le=15)


@app.post('/api/si/waiting')
async def si_waiting(body: SIWaitingAction):
    async with lock:
        room = get_room(body.code)
        host = authenticate(room,body.token)
        si = room.get('si')
        if not si or room.get('party'):
            raise HTTPException(409,'Лобби недоступно')
        if body.control:
            slots = si_rooms.seats(room)
            if not host and slots[0]!=body.token:
                raise HTTPException(403,'Только хост и ведущий управляют игрой')
            if body.control=='timer':
                try:
                    party.sigame.configure(dict(phase='waiting',timers=si['timers']),body.value)
                except ValueError as exc:
                    raise HTTPException(400,str(exc))
            else:
                index,_,amount = body.value.partition(':')
                if index not in map(str,range(len(slots)-1)) or not (target:=slots[int(index)+1]):
                    raise HTTPException(409,'Выберите участника')
                if body.control=='turn':
                    if not si_rooms.online(si,target):
                        raise HTTPException(409,'Игрок вне комнаты')
                    si['first'] = target
                elif amount.removeprefix('-').isdecimal() and abs(int(amount))<=999999999:
                    si.setdefault('points',{})[target] = int(amount)
                else:
                    raise HTTPException(400,'Недопустимый счёт')
        elif body.add_bot:
            if not host:
                raise HTTPException(403,'Только хост добавляет ботов')
            si_rooms.add_bot(room,body.skill,body.style,body.present)
        elif body.seat is not None:
            slots = si_rooms.seats(room)
            if not host or body.seat>=len(slots) or slots[body.seat] in si.get('bots',[]) or not si_rooms.online(si,slots[body.seat]):
                raise HTTPException(403,'Выберите подключённого ведущего')
            si_rooms.move_presenter(room,slots[body.seat])
            si['portrait_version'] = si.get('portrait_version',0)+1
        elif body.message.strip():
            name = room['host_name'] if host else room['players'][body.token]['name']
            si['chat'] = (si.get('chat',[])+[dict(name=name,text=body.message.strip())])[-30:]
        return {'ok':True}


# Short-lived WebRTC signalling. SDP and ICE are never part of a room snapshot.
rtc_sessions = {}

def rtc_servers(camera):
    host = os.getenv('TURN_HOST')
    if not host:
        return []
    try:
        secret = Path('/run/turn/key').read_bytes().strip()
    except OSError:
        return []
    if len(secret) != 64:
        return []
    # coturn REST authentication. Rotate every 10 minutes for new connections.
    username = f"{int(time.time()) // 600 * 600 + 7200}:{camera}"
    password = base64.b64encode(hmac.digest(secret, username.encode(), 'sha1')).decode()
    return [{'urls': [f'turn:{host}:3478?transport={mode}' for mode in ('udp','tcp')],
             'username': username, 'credential': password}]


class RTCEvent(BaseModel):
    to: str = Field(max_length=64)
    kind: Literal['offer','answer','ice']
    data: str = Field(max_length=12000)

class RTCPoll(Credentials):
    session: str = Field(pattern=r'^[a-zA-Z0-9-]{12,64}$')
    events: list[RTCEvent] = Field(default_factory=list,max_length=64)
    mic: bool = False
    video: bool = False
    viewer: bool = False

@app.post('/api/rtc')
async def rtc(body: RTCPoll,request: Request):
    accounts.require_same_origin(request)
    room=get_room(body.code)
    host=authenticate(room,body.token)
    now=time.monotonic()
    group=room['video_room']
    for key,peer in list(rtc_sessions.items()):
        if now-peer['seen']>14:
            del rtc_sessions[key]
    peers={k[1]:p for k,p in rtc_sessions.items() if k[0]==group and
           (p['token']==room['host'] or p['token'] in room['players']) and
           p['token'] not in (room.get('si') or {}).get('left',{})}
    key=(group,body.session)
    own=rtc_sessions.get(key)
    if own and own['token']!=body.token:
        raise HTTPException(403,'Недоступный сеанс')
    if not own:
        # A separate receive-only session may display the camera wall.
        for sid,p in list(peers.items()):
            if p['token']==body.token and p['viewer']==body.viewer:
                rtc_sessions.pop((group,sid),None)
                del peers[sid]
        own=rtc_sessions[key]=dict(token=body.token,queue=[],viewer=body.viewer)
    if own['viewer']!=body.viewer:
        raise HTTPException(409,'Смена режима')
    camera=room.setdefault('host_camera_id',secrets.token_hex(12)) if host else room['players'][body.token].setdefault('camera_id',secrets.token_hex(12))
    own.update(seen=now, camera=camera, active=not body.viewer and (body.video or body.mic))
    for event in body.events:
        target=peers.get(event.to)
        if target and target is not own and len(target['queue'])<128:
            target['queue'].append(dict(sender=body.session,kind=event.kind,data=event.data))
    messages,own['queue']=own['queue'],[]
    return dict(iceServers=rtc_servers(camera), messages=messages, peers=[dict(id=sid,camera=p['camera'],viewer=p['viewer'])
        for sid,p in peers.items() if p is not own and (own['active'] or p['active'])])

class FriendRequest(BaseModel):
    action: Literal['list','add','accept','remove','invite','message']='list'
    username: str = Field(default='',max_length=24)
    text: str = Field(default='',max_length=300)
    code: str = Field(default='',max_length=4)
    token: str = Field(default='',max_length=128)

presence={}

@app.post('/api/si/friends')
async def friends(body: FriendRequest,request: Request):
    accounts.require_same_origin(request)
    if not await accounts.current_profile(request):
        raise HTTPException(401,'Войдите в аккаунт')
    uid=request.state.account_id
    db=accounts.database(request)
    now=time.monotonic()
    for k,t in list(presence.items()):
        if now-t>40: presence.pop(k,None)
    presence[uid]=now
    if body.action!='list':
        other=await db.fetchval('SELECT id FROM accounts WHERE username=$1',body.username.lower())
        if not other or other==uid:
            raise HTTPException(400,'Проверь логин друга')
        a,b=sorted((uid,other))
        if body.action=='add':
            await db.execute('INSERT INTO si_friends(a,b,sender) VALUES($1,$2,$3) ON CONFLICT DO NOTHING',a,b,uid)
        elif body.action=='accept':
            await db.execute('UPDATE si_friends SET accepted=true WHERE a=$1 AND b=$2 AND sender=$3',a,b,other)
        elif body.action=='remove':
            await db.execute('DELETE FROM si_friends WHERE a=$1 AND b=$2',a,b)
        else:
            code=''
            if body.action=='invite':
                room=get_room(body.code)
                authenticate(room,body.token)
                if not room.get('si'): raise HTTPException(400,'Нужна комната SiGame')
                code=body.code
            elif not body.text.strip(): raise HTTPException(400,'Пустое сообщение')
            await db.execute("""UPDATE si_friends SET messages=(messages || jsonb_build_array(
                jsonb_build_object('by',$3::bigint,'text',$4::text,'code',$5::text)))
                - CASE WHEN jsonb_array_length(messages)>=30 THEN 0 ELSE 100 END
                WHERE a=$1 AND b=$2 AND accepted""",a,b,uid,body.text.strip(),code)
    rows=await db.fetch("""SELECT u.id,u.nickname,u.username,f.sender,f.accepted,f.messages::text AS history
        FROM si_friends f JOIN accounts u ON u.id=CASE WHEN f.a=$1 THEN f.b ELSE f.a END
        WHERE f.a=$1 OR f.b=$1 ORDER BY u.username""",uid)
    return [dict(username=r['username'], nickname=r['nickname'], incoming=r['sender']!=uid,
        accepted=r['accepted'], online=r['accepted'] and r['id'] in presence,
        messages=[dict(mine=m['by']==uid,text=m['text'],code=m['code']) for m in json.loads(r['history'])]) for r in rows]


class SIAvatar(BaseModel):
    avatar: str = Field(default='', max_length=32768, pattern=r'^(|si-[0-5]|brand|detective|domination|hat|bunker|monopoly|boss|codenames|data:image/jpeg;base64,/9j/[A-Za-z0-9+/]+={0,2})$')


@app.get('/api/account/si-portrait')
async def get_si_portrait(request: Request):
    if not await accounts.current_profile(request):
        raise HTTPException(401, 'Войдите в аккаунт')
    avatar = await accounts.database(request).fetchval(
        'SELECT sigame_avatar FROM accounts WHERE id = $1', request.state.account_id)
    return {'avatar': avatar or ''}


@app.post('/api/account/si-portrait')
async def save_si_portrait(body: SIAvatar, request: Request):
    accounts.require_same_origin(request)
    if not await accounts.current_profile(request):
        raise HTTPException(401, 'Войдите в аккаунт')
    await accounts.database(request).execute(
        'UPDATE accounts SET sigame_avatar = $1 WHERE id = $2', body.avatar, request.state.account_id)
    return {'avatar': body.avatar}


class SIPortraits(Credentials, SIAvatar):
    instance: str = Field(max_length=40)
    mode: Literal['read', 'join', 'save'] = 'read'



@app.post('/api/party/portraits')
async def si_portraits(body: SIPortraits, request: Request):
    accounts.require_same_origin(request)
    room = get_room(body.code)
    authenticate(room, body.token)
    g = room.get('party')
    waiting = not g and room.get('si') and body.instance=='waiting'
    if waiting:
        g = room['si']
    elif not g or g['id'] != 'sigame' or body.instance != g['instance']:
        raise HTTPException(409, 'Партия сменилась')
    if not waiting:
        party.sigame.ensure_roles(room)
    if body.mode != 'read' and (waiting or body.token == g['presenter'] or body.token in g['scores']):
        avatar = body.avatar
        if sandbox.active_room.get() is None and await accounts.current_profile(request):
            db = accounts.database(request)
            if body.mode == 'save':
                await db.execute('UPDATE accounts SET sigame_avatar = $1 WHERE id = $2',
                                 avatar, request.state.account_id)
            else:
                avatar = await db.fetchval('SELECT sigame_avatar FROM accounts WHERE id = $1',
                                           request.state.account_id) or ''
        seat = body.token if waiting else 'host' if body.token == g['presenter'] else str(list(g['scores']).index(body.token))
        portraits = g.setdefault('portraits', {})
        if portraits.get(seat, '') != avatar:
            portraits[seat] = avatar
            g['portrait_version'] = g.get('portrait_version', 0) + 1
            if sandbox.active_room.get() is None:
                mark_dirty()
    images = g.get('portraits', {})
    if waiting:
        images = {('host' if i==0 else str(i-1)):images.get(t,'')
                  for i,t in enumerate(si_rooms.seats(room)) if t}
    return {'version': g.get('portrait_version', 0), 'images': images}


watchers = {}

def is_watcher(room,token):
    g=room.get('party')
    return bool(g and watchers.get(token)==g.get('instance') and token in watchers)


class Watch(BaseModel):
    version: int=-1
    code: str=Field(max_length=4)
    password: str=Field(default='',max_length=128)
    token: str=Field(default='',max_length=128)


@app.post('/api/si/watch')
async def watch(body: Watch,request:Request):
    accounts.require_same_origin(request)
    room=get_room(body.code)
    si=room.get('si')
    g=room.get('party')
    if not si or not g or g['id']!='sigame':
        raise HTTPException(409,'Трансляция закончилась')
    token=body.token
    if not token:
        if si['key']:
            candidate=await asyncio.to_thread(si_rooms.digest,body.password,si['salt'])
            if not secrets.compare_digest(candidate,si['key']):
                raise HTTPException(403,'Неверный пароль комнаты')
        if len(watchers)>=2048:
            raise HTTPException(429,'Слишком много зрителей')
        token=secrets.token_urlsafe(32)
        watchers[token]=g['instance']
        asyncio.get_running_loop().call_later(21600,watchers.pop,token,None)
    if not is_watcher(room,token):
        raise HTTPException(403,'Войдите в трансляцию заново')
    view=party.sigame.view(room,token)
    view.update(spectating=True,chat=[],reserves=[],presenterId=None)
    for row in view['scores']:
        row.pop('publicId',None)
    si_files.decorate(room,token,view)
    result=dict(game=view,token=token,media=si_files.summary(room,token))
    if not body.token or body.version!=view['portraitVersion']:
        result['images']=g.get('portraits',{})
    return result


# Keep only short-lived media chunks outside the persisted room state.
si_media = {}


class SIChunk(Credentials):
    instance: str = Field(max_length=40)
    board: int
    cell: int
    item: int = Field(ge=0, le=15)
    part: int = Field(ge=0, le=63)
    data: str | None = Field(default=None, max_length=524288, pattern=r'^[A-Za-z0-9+/=]*$')
    last: bool = False


@app.post('/api/si/background')
async def background(body: Credentials):
    room = get_room(body.code)
    if not is_watcher(room, body.token):
        authenticate(room, body.token)
    return {'image': (room.get('si') or {}).get('background','')}


@app.post('/api/party/media')
async def si_chunk(body: SIChunk):
    room = get_room(body.code)
    if body.data is not None or not is_watcher(room,body.token):
        authenticate(room, body.token)
    g = room.get('party')
    if not g or g['id'] != 'sigame' or body.instance != g['instance']:
        raise HTTPException(409, 'Партия сменилась')
    question = party.sigame.current(g)
    if not question or g['phase'] not in ('buzz','judge','result','write','review','finished'):
        raise HTTPException(409, 'Медиа ещё не открыто')
    cell = party.sigame.cell_id(g)
    if not question or body.board != g['board'] or body.cell != cell or body.item >= len(party.sigame.visible_media(g)):
        raise HTTPException(409, 'Вопрос сменился')
    key = (body.instance, body.board, cell, body.item, body.part)
    if body.data is not None:
        if body.token != g.get('media_owner',room['host']):
            raise HTTPException(403, 'Файлы передаёт загрузивший пак')
        if key not in si_media:
            if len(si_media) >= 256:
                raise HTTPException(429, 'Слишком много медиа, попробуйте позже')
            asyncio.get_running_loop().call_later(180, si_media.pop, key, None)
        si_media[key] = (body.data, body.last)
        return {}
    if key not in si_media:
        si_files.wanted[key[:4]] = time.time()
    return si_media.get(key)


@app.get('/api/si/time')
async def si_time(response: Response):
    response.headers['Cache-Control'] = 'no-store'
    return {'now': time.time()*1000}


class SIMediaList(Credentials):
    section: str = Field(max_length=40)
    loaded: int = Field(default=0, ge=0, le=100)


@app.post('/api/si/media/list')
async def si_media_list(body: SIMediaList):
    async with lock:
        room = get_room(body.code)
        member = not is_watcher(room, body.token)
        if member:
            authenticate(room, body.token)
        store = si_files.sync(room) if sandbox.active_room.get() is None else None
        if not store or store['section'] != body.section:
            raise HTTPException(409, 'Раунд сменился')
        return si_files.listing(room, body.token, body.loaded, member)


@app.post('/api/si/media/upload')
async def si_media_upload(request: Request):
    # Credentials travel in headers: the body is the encrypted file and addresses get into logs.
    head = request.headers
    slot, key = head.get('x-si-slot',''), head.get('x-si-key','')
    size, offset = head.get('x-si-size',''), head.get('x-si-offset','')
    if not re.fullmatch('[0-9]{1,9}',size) or not re.fullmatch('[0-9]{1,9}',offset) or not re.fullmatch('([0-9a-f]{64})?',key):
        raise HTTPException(400, 'Некорректный файл')
    size, offset = int(size), int(offset)

    def store():
        room = get_room(head.get('x-si-room','')[:4])
        authenticate(room, head.get('x-si-token',''))
        found = si_files.sync(room) if sandbox.active_room.get() is None else None
        if not found or found['section'] != head.get('x-si-section'):
            raise HTTPException(409, 'Раунд сменился')
        if head['x-si-token'] != si_files.uploader(room):
            raise HTTPException(403, 'Файлы загружает тот, кто выбрал пак')
        return found

    async with lock:
        current = store()
        if not size:
            # The uploader can't send this file.
            if slot in current['slots'] and slot not in current['items']:
                si_files.skip(current, slot)
                mark_dirty()
            return {'skip': True}
    if not key:
        raise HTTPException(400, 'Некорректный файл')
    data = bytearray()
    async for part in request.stream():
        data += part
        if len(data) > si_files.CHUNK_BYTES:
            raise HTTPException(413, 'Слишком большая часть файла')
    try:
        async with lock:
            upload = si_files.reserve(rooms, store(), slot, size, offset, len(data), key)
        try:
            await asyncio.to_thread(si_files.write, upload['id'], offset, data)
        except OSError:
            logger.warning('Could not save pack media', exc_info=True)
            async with lock:
                current = store()
                si_files.uploads.pop((current['section'], slot), None)
                si_files.skip(current, slot)
            si_files.remove(upload['id'])
            raise si_files.Full
        async with lock:
            try:
                current = store()
            except HTTPException:
                current = None
            ready = si_files.finish(current, slot, upload)
    except si_files.Busy:
        raise HTTPException(409, 'Файл уже загружают или раунд сменился')
    except si_files.Full:
        mark_dirty()
        return {'skip': True}
    if ready:
        mark_dirty()
    return {'ready': ready}


@app.get('/api/si/media/{name}')
async def si_media_file(name: str):
    path = si_files.FOLDER / name
    if not re.fullmatch('[0-9a-f]{32}', name) or not path.is_file():
        raise HTTPException(404, 'Файл уже удалён')
    return FileResponse(path, media_type='application/octet-stream', headers={
        'Cache-Control': 'private, max-age=21600, immutable', 'X-Content-Type-Options': 'nosniff'})


@app.post('/api/party/start')
async def party_start(body: PartyStart):
    async with lock:
        prune(); room = get_room(body.code)
        if not authenticate(room, body.token): raise HTTPException(403, 'Только ведущий запускает игру')
        require_game(room, body.game_id)
        presenter = None
        if si := room.get('si'):
            if room.get('party'):
                raise HTTPException(409,'Игра уже началась')
            if body.presenter:
                presenter = next((t for t,p in room['players'].items()
                                  if not p.get('bot') and p.get('public_id')==body.presenter and si_rooms.online(si,t)),None)
                if not presenter:
                    raise HTTPException(409,'Выберите подключённого ведущего')
            else:
                presenter = si_rooms.seats(room)[0]
                if not si_rooms.online(si,presenter):
                    raise HTTPException(409,'Назначьте ведущего из участников в комнате')
        require_ready(room)
        archive_scores(room)
        pack = body.pack.model_dump() if body.pack else room.get('si',{}).get('pack')
        try:
            party.start(room, body.game_id, body.rounds, pack)
            if si:
                g = room['party']
                if presenter != room['host']:
                    party.sigame.change_presenter(g,presenter)
                si_rooms.move_presenter(room,presenter)
                slots = si_rooms.seats(room)[1:]
                g['positions'] = [slots.index(t) for t in g['scores']]
                if si.get('first') in g['scores']:
                    g['chooser'] = si['first']
                for t,row in g['scores'].items():
                    row['score'] = si.get('points',{}).get(t,0)
                si.pop('first',None)
                si['points'] = {t:v for t,v in si.get('points',{}).items() if t not in g['scores'] and t!=presenter}
                g['chat'] = si.get('chat',[]).copy()
                images = si.get('portraits',{})
                g['portraits'] = {str(i):images.get(t,'') for i,t in enumerate(g['scores'])}
                g['portraits']['host'] = images.get(presenter,'')
            if si and si['pack'] and not body.pack:
                room['party']['media_owner'] = si['uploader']
        except ValueError as error: raise HTTPException(400, str(error))
        room['state'] = None; room['detective'] = None; room['quiz'] = None; room['writing'] = None
        return party.view(room, body.token)

@app.post('/api/party/action')
async def party_action(body: PartyAction):
    async with lock:
        prune(); room = get_room(body.code); authenticate(room, body.token)
        game = room.get('party')
        if not game: raise HTTPException(400, 'Игра не запущена')
        if body.instance != game['instance'] or body.round != game['round']: raise HTTPException(409, 'Раунд сменился')
        try: party.action(room, body.token, body.action, body.value, body.facts, body.lie)
        except ValueError as error: raise HTTPException(400, str(error))
        return party.view(room, body.token)

@app.post('/api/party/next')
async def party_next(body: Credentials):
    async with lock:
        prune(); room = get_room(body.code)
        owner = authenticate(room, body.token)
        g = room.get('party') or {}
        allowed = body.token == g.get('presenter', room['host']) if g.get('id') == 'sigame' else owner
        if not allowed: raise HTTPException(403, 'Только ведущий начинает раунд')
        if not room.get('party'): raise HTTPException(400, 'Игра не запущена')
        party.update(room)
        try: party.next_round(room)
        except ValueError as error: raise HTTPException(400, str(error))
        return party.view(room, body.token)

def detective_view(progress):
    if progress is None:
        return None
    opened = set(progress['opened'])
    return {
        'instance': progress.setdefault('instance', secrets.token_hex(12)),
        'board': progress.setdefault('board', {'cards': {}, 'links': [], 'timeline': []}),
        'title': CASE['title'], 'intro': CASE['intro'],
        'items': [{**{k: item[k] for k in ('id', 'group', 'title', 'icon')},
                   'text': item['text'] if item['id'] in opened else None,
                   'image': item.get('image') if item['id'] in opened else None,
                   'caption': item.get('caption'),
                   'requires_ids': item.get('requires', []),
                   'portrait_position': item.get('portrait_position'),
                   'locked': not set(item.get('requires', [])).issubset(opened),
                   'requires': [i['title'] for i in CASE['items'] if i['id'] in item.get('requires', []) and i['id'] not in opened]} for item in CASE['items']],
        'questions': CASE['questions'], 'result': progress['result'],
        'theories': list(progress.get('theories', {}).values()),
    }

def new_investigation():
    return {'instance': secrets.token_hex(12), 'board': {'cards': {}, 'links': [], 'timeline': []}, 'opened': [], 'result': None, 'theories': {}}


@app.post('/api/detective/start')
async def detective_start(body: Credentials):
    async with lock:
        prune()
        room = get_room(body.code)
        if not authenticate(room, body.token):
            raise HTTPException(403, 'Только ведущий начинает дело')
        require_game(room, 'detective')
        require_ready(room)
        room['detective'] = new_investigation()
        room['state'] = None
        room['quiz'] = None
        room['writing'] = None
        room['party'] = None
        return detective_view(room['detective'])

def inspect_evidence(progress, item_id):
    if progress is None:
        raise HTTPException(400, 'Дело ещё не начато')
    if not any(item['id'] == item_id for item in CASE['items']):
        raise HTTPException(404, 'Улика не найдена')
    item = next(i for i in CASE['items'] if i['id'] == item_id)
    if not set(item.get('requires', [])).issubset(progress['opened']):
        raise HTTPException(400, 'Сначала изучите связанные материалы')
    if item_id not in progress['opened']:
        progress['opened'].append(item_id)
    return detective_view(progress)


@app.post('/api/detective/inspect')
async def detective_inspect(body: Inspect):
    async with lock:
        prune()
        room = get_room(body.code)
        authenticate(room, body.token)
        progress = room['detective']
        return inspect_evidence(progress, body.item_id)

class BoardAction(Credentials):
    instance: str = Field(max_length=40)
    action: Literal['pin', 'move', 'remove', 'link', 'unlink', 'event', 'update_event', 'delete_event']
    item_id: str = Field(default='', max_length=40)
    target: str = Field(default='', max_length=40)
    entry_id: str = Field(default='', max_length=40)
    label: str = Field(default='', max_length=120)
    time: str = Field(default='', pattern=r'^(?:[0-2][0-9]:[0-5][0-9])?$')
    text: str = Field(default='', max_length=300)
    x: int = Field(default=30, ge=0, le=800)
    y: int = Field(default=30, ge=0, le=500)

@app.post('/api/detective/board')
async def detective_board(body: BoardAction):
    async with lock:
        room = get_room(body.code)
        is_host = authenticate(room, body.token)
        progress = room.get('detective')
        if not progress or body.instance != progress.setdefault('instance', secrets.token_hex(12)):
            raise HTTPException(409, 'Расследование сменилось. Обновите страницу.')
        if progress['result'] is not None:
            raise HTTPException(409, 'Дело закрыто. Доска доступна для просмотра.')
        board = progress.setdefault('board', {'cards': {}, 'links': [], 'timeline': []})
        if body.action in ('pin', 'move', 'remove', 'link') and body.item_id not in progress['opened']:
            raise HTTPException(400, 'Сначала изучите этот материал')
        if body.action == 'pin':
            board['cards'].setdefault(body.item_id, {'x': body.x, 'y': body.y})
        elif body.action == 'move':
            if body.item_id not in board['cards']: raise HTTPException(409, 'Карточку сняли с доски')
            board['cards'][body.item_id] = {'x': body.x, 'y': body.y}
        elif body.action == 'remove':
            board['cards'].pop(body.item_id, None)
            board['links'] = [link for link in board['links'] if body.item_id not in (link['source'], link['target'])]
        elif body.action == 'link':
            if body.item_id == body.target or any(key not in board['cards'] for key in (body.item_id, body.target)):
                raise HTTPException(400, 'Выберите две разные карточки на доске')
            if not body.label.strip(): raise HTTPException(400, 'Подпишите связь')
            existing = next((link for link in board['links'] if {link['source'], link['target']} == {body.item_id, body.target}), None)
            if existing: existing['label'] = body.label.strip()
            else:
                if len(board['links']) >= 100: raise HTTPException(400, 'На доске уже 100 связей')
                board['links'].append({'id': secrets.token_hex(8), 'source': body.item_id, 'target': body.target, 'label': body.label.strip()})
        elif body.action == 'unlink':
            board['links'] = [link for link in board['links'] if link['id'] != body.entry_id]
        elif body.action in ('event', 'update_event'):
            if not body.text.strip(): raise HTTPException(400, 'Опишите событие')
            if body.time and int(body.time[:2]) > 23: raise HTTPException(400, 'Проверьте время')
            if body.item_id and body.item_id not in progress['opened']: raise HTTPException(400, 'Материал ещё не изучен')
            if body.action == 'event' and len(board['timeline']) >= 100: raise HTTPException(400, 'В хронологии уже 100 событий')
            name = room['host_name'] if is_host else room['players'][body.token]['name']
            if body.action == 'update_event':
                entry = next((event for event in board['timeline'] if event['id'] == body.entry_id), None)
                if not entry: raise HTTPException(409, 'Событие уже удалено другим участником')
                entry.update({'time': body.time, 'text': body.text.strip(), 'item_id': body.item_id, 'editor': name})
            else:
                board['timeline'].append({'id': secrets.token_hex(8), 'time': body.time, 'text': body.text.strip(), 'item_id': body.item_id, 'author': name})
        elif body.action == 'delete_event':
            board['timeline'] = [event for event in board['timeline'] if event['id'] != body.entry_id]
        return {'ok': True}

@app.post('/api/detective/theory')
async def detective_theory(body: Theory):
    async with lock:
        prune()
        room = get_room(body.code)
        is_host = authenticate(room, body.token)
        progress = room['detective']
        if progress is None or progress['result'] is not None:
            raise HTTPException(400, 'Обсуждение сейчас недоступно')
        if body.suspect not in ('Марина', 'Олег', 'Вера', 'Пока не знаю'):
            raise HTTPException(400, 'Выберите подозреваемого')
        reason = body.reason.strip()
        if not reason:
            raise HTTPException(400, 'Добавьте краткое обоснование')
        name = room['host_name'] if is_host else room['players'][body.token]['name']
        progress['theories'][body.token] = {'name': name, 'suspect': body.suspect, 'reason': reason}
        return detective_view(progress)

def submit_accusation(progress, answers):
    if progress is None:
        raise HTTPException(400, 'Дело ещё не начато')
    if progress['result'] is not None:
        raise HTTPException(400, 'Обвинение уже отправлено')
    if any(answers.get(q['id']) not in q['options'] for q in CASE['questions']):
        raise HTTPException(400, 'Ответьте на все вопросы')
    progress['result'] = {
        'score': sum(answers[key] == value for key, value in ANSWERS.items()),
        'answers': ANSWERS, 'submitted': answers, 'explanation': EXPLANATION,
    }
    return detective_view(progress)


@app.post('/api/detective/accuse')
async def detective_accuse(body: Accusation):
    async with lock:
        prune()
        room = get_room(body.code)
        if not authenticate(room, body.token):
            raise HTTPException(403, 'Обвинение отправляет ведущий')
        progress = room['detective']
        return submit_accusation(progress, body.answers)

def detective_check():
    progress = new_investigation()
    initial = detective_view(progress)
    if any(item['text'] or item['image'] for item in initial['items']) or initial['result']:
        raise ValueError('Материалы дела раскрыты до осмотра.')
    pending = {item['id'] for item in initial['items']}
    while pending:
        accessible = [item['id'] for item in detective_view(progress)['items']
                      if item['id'] in pending and not item['locked']]
        if not accessible:
            raise ValueError('Часть улик невозможно открыть.')
        for item_id in accessible:
            inspect_evidence(progress, item_id)
            pending.remove(item_id)
    verdict = submit_accusation(progress, ANSWERS)['result']
    if verdict['score'] != len(initial['questions']):
        raise ValueError('Вердикт неправильно оценил ответы.')
    return f'Осмотрено улик: {len(progress["opened"])} · правильное обвинение принято'


app.include_router(admin.build_router(GAME_MODES, detective_check))


class SandboxCreate(BaseModel):
    game: str = Field(max_length=20)
    bots: int = Field(ge=1, le=max(tabletop.BOSS_PLAYER_COUNTS) - 1)


class SandboxSeat(BaseModel):
    seat: str | None = Field(default=None, max_length=12)


def sandbox_session(session, seat=None):
    participants = session.participants()
    participant = next((player for player in participants if
                        player['id'] == seat or (seat is None and player['host'])), None)
    if participant is None:
        raise HTTPException(404, 'Это место больше недоступно.')
    room = session.room
    room['updated'] = time.monotonic()
    return {
        'code': sandbox.TEST_CODE, 'token': session.seats[participant['id']],
        'name': participant['name'], 'host': participant['host'], 'seat': participant['id'],
        'participants': participants,
    }


def sandbox_detective_step(room, bots):
    progress = room['detective']
    if not bots or progress['result'] is not None:
        return 0
    evidence = next((item for item in detective_view(progress)['items']
                     if not item['locked'] and item['id'] not in progress['opened']), None)
    if evidence is None:
        return 0
    inspect_evidence(progress, evidence['id'])
    bot = bots[(len(progress['opened']) - 1) % len(bots)]
    progress['theories'][bot] = {
        'name': room['players'][bot]['name'], 'suspect': 'Пока не знаю',
        'reason': f"Изучил материал «{evidence['title']}». Стоит сверить его с хронологией.",
    }
    return 1


@app.get('/api/admin/sandbox')
async def list_sandboxes(request: Request, profile: admin.Admin):
    async with lock:
        return {'rooms': [session.summary() for session in sandbox.owned_by(request.state.account_id)]}


@app.post('/api/admin/sandbox')
async def create_sandbox(body: SandboxCreate, request: Request, profile: admin.Admin):
    if body.game not in GAME_MODES:
        raise HTTPException(404, 'Режим не найден.')
    if body.game == 'colonist' and body.bots > 3:
        raise HTTPException(400, 'В Колонисте можно добавить до трёх ботов.')
    if body.game == 'monopoly' and body.bots > 3:
        raise HTTPException(400, 'В Монополии можно добавить до трёх ботов.')
    if body.game == 'boss' and body.bots + 1 not in tabletop.BOSS_PLAYER_COUNTS:
        raise HTTPException(400, 'Для тестовой партии нужно 9, 13 или 17 ботов.')
    if body.game != 'boss' and body.bots > 12:
        raise HTTPException(422, 'Для этой игры можно добавить до 12 ботов.')
    async with lock:
        room = new_room(secrets.token_urlsafe(32), profile['nickname'], body.game, avatar=profile['avatar'])
        if body.game == 'monopoly':
            room['monopoly']['settings']['seats'] = body.bots + 1
        return sandbox.create(request.state.account_id, body.game, body.bots, room).summary()


@app.post('/api/admin/sandbox/{test_id}/seat')
async def choose_sandbox_seat(test_id: str, body: SandboxSeat, request: Request, profile: admin.Admin):
    async with lock:
        return sandbox_session(sandbox.find(test_id, request.state.account_id), body.seat)


@app.post('/api/admin/sandbox/{test_id}/step')
async def step_sandbox(test_id: str, body: SandboxSeat, request: Request, profile: admin.Admin):
    async with lock:
        session = sandbox.find(test_id, request.state.account_id)
        seat = sandbox_session(session, body.seat)['seat']
        try:
            count = sandbox.step(session, seat, sandbox_detective_step)
        except ValueError as error:
            raise HTTPException(409, str(error)) from error
        return {'actions': count, 'participants': session.participants()}


@app.delete('/api/admin/sandbox/{test_id}')
async def close_sandbox(test_id: str, request: Request, profile: admin.Admin):
    async with lock:
        session = sandbox.find(test_id, request.state.account_id)
        del sandbox.sessions[session.id]
        session.rooms.clear()
        return {'ok': True}


@app.post('/api/si/disconnect')
async def si_disconnect(body: Credentials):
    # A page may reload or another tab may still be open. The next poll cancels this soft disconnect.
    async with lock:
        room = get_room(body.code)
        si = room.get('si')
        if si and body.token in si['seen'] and body.token not in si.get('bots',[]):
            si['seen'].pop(body.token)
            si.setdefault('left_at',{})[body.token] = time.time()
            if body.token in room['players']:
                room['players'][body.token]['seen'] = -100
            si_rooms.refresh(room)
        return {'ok':True}


@app.post('/api/leave')
async def leave(body: Credentials, request: Request):
    async with lock:
        prune()
        room = get_room(body.code)
        host = authenticate(room, body.token)
        if si := room.get('si'):
            si['left'].append(body.token)
            si.setdefault('left_at',{})[body.token] = time.time()
            si['seen'].pop(body.token,None)
            if not host:
                room['players'][body.token]['seen'] = -100
            room['ready'].pop(body.token,None)
            si_rooms.refresh(room)
            return {'ok':True}
        city = room.get('monopoly')
        if city and sandbox.active_room.get() is None:
            monopoly.leave(city, body.token)
            if host and city['phase'] != 'lobby' and room['players']:
                token, guest = next(iter(room['players'].items()))
                del room['players'][token]
                room.update(host=token, host_name=guest['name'], host_client=guest.get('client_id'),
                            host_avatar=guest.get('avatar'), host_account_id=guest.get('account_id'),
                            host_camera_id=guest.get('camera_id', secrets.token_hex(12)))
                room['ready'].pop(token, None)
                return {'ok': True}
            if host and city['phase'] != 'lobby':
                if city['phase'] != 'finished':
                    monopoly.finish(city)
                await save_monopoly_result(city, request)
                if getattr(request.app.state, 'account_db', None) and not city.get('stats_saved'):
                    raise HTTPException(503, 'Результат сохраняется. Попробуй выйти ещё раз.')
        if host:
            test = sandbox.active_room.get()
            del (rooms if test is None else test.rooms)[body.code.upper()]
        else:
            room['players'].pop(body.token, None)
            colonist.replace_player(room.get('colonist'), body.token)
            if room.get('codenames', {}).get('phase') == 'setup': room['codenames']['seats'].pop(body.token, None)
            if room.get('tabletop', {}).get('phase') == 'setup': room['tabletop']['members'].pop(body.token,None)
            room['ready'].pop(body.token, None)
        return {'ok': True}

static = Path(__file__).resolve().parent / 'static'
mimetypes.add_type('image/webp', '.webp')
if static.is_dir():
    app.mount('/images', StaticFiles(directory=static / 'images', check_dir=False), name='images')
    app.mount('/car-logos', StaticFiles(directory=static / 'car-logos', check_dir=False), name='car-logos')
    app.mount('/evidence', StaticFiles(directory=static / 'evidence', check_dir=False), name='evidence')
    app.mount('/assets', StaticFiles(directory=static / 'assets'), name='assets')
    @app.get('/favicon.svg')
    async def favicon():
        return FileResponse(static / 'favicon.svg', media_type='image/svg+xml')

    @app.get('/kaban-logo.svg')
    async def logo():
        return FileResponse(static / 'kaban-logo.svg', media_type='image/svg+xml')

    @app.get('/')
    @app.get('/games')
    @app.get('/join')
    @app.get('/create')
    @app.get('/account/login')
    @app.get('/account/register')
    @app.get('/profile')
    @app.get('/local')
    @app.get('/display')
    @app.get('/sigame')
    @app.get('/monopoly')
    @app.get('/monopoly/profile')
    @app.get('/admin')
    @app.get('/test-room/{test_id}')
    @app.get('/test-room/{test_id}/{test_path:path}')
    @app.get('/lobby/{code}')
    @app.get('/lobby/{code}/game/{game_id}')
    async def index(code: str = '', game_id: str = ''):
        return FileResponse(static / 'index.html')

