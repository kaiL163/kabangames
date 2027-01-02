"""Presence and permanent seats for standalone quiz rooms."""
import hashlib
import secrets
import time
from fastapi import HTTPException
from pydantic import BaseModel, Field


RESERVE_SECONDS = 5 * 60
EMPTY_SECONDS = 15 * 60


def last_seen(si,token):
    return si['seen'].get(token,si.get('left_at',{}).get(token,0))


def remaining(si,token):
    if online(si,token):
        return 0
    return max(0,RESERVE_SECONDS-int(time.time()-last_seen(si,token)))


class Options(BaseModel):
    background: str = Field(default='', max_length=120000, pattern=r'^(data:image/jpeg;base64,[a-zA-Z0-9+/]+=*)?$')
    title: str = Field(default='', max_length=60)
    password: str = Field(default='', max_length=64)
    capacity: int = Field(default=4, ge=1, le=15)
    timers: dict[str, int] = Field(default_factory=dict)
    voice: str = Field(default='', max_length=300, pattern=r'^(https://[^\s]+)?$')


def digest(password, salt):
    return hashlib.pbkdf2_hmac('sha256', password.encode(), salt.encode(), 320000).hex()


def setup(room, opts, account, pack, timers, salt, key):
    owner = room['host']
    room['si'] = dict(title=opts.title.strip() or 'Игра · ' + room['host_name'],
        capacity=opts.capacity, background=opts.background, owner=owner, uploader=owner, accounts={owner:account}, voice=opts.voice,
        salt=salt, key=key,
        pack=pack, timers=timers, seen={owner:time.time()}, left=[])


def seats(room):
    # Slot zero is the presenter. Administrative host changes never move a seat.
    si = room['si']
    members = {room['host'], *room['players']}
    if 'seats' not in si:
        si['seats'] = [si['owner']] + [None]*si['capacity']
    slots = si['seats']
    for i,t in enumerate(slots):
        if t not in members:
            slots[i] = None
    for player in room['players'].values():
        player.setdefault('public_id',secrets.token_urlsafe(12))
    for t in si['accounts']:
        if t in members and t not in slots:
            slots[slots.index(None)] = t
    return slots


def waiting(room, token):
    si = room['si']
    result = []
    for t in seats(room):
        if not t:
            result.append(None)
            continue
        host = t == room['host']
        p = room['players'].get(t,{})
        result.append(dict(name=room['host_name'] if host else p['name'],
                           id=p.get('public_id'), skill=p.get('skill'), style=p.get('style'), bot=bool(p.get('bot')), host=host, me=t==token,
                           connected=online(si,t), reservedSeconds=remaining(si,t), score=si.get('points',{}).get(t,0),
                           chooser=t==si.get('first'), ready=host or bool(room['ready'].get(t))))
    return dict(seats=result, chat=si.get('chat',[]), portraitVersion=si.get('portrait_version',0))


def move_presenter(room, target):
    slots = seats(room)
    i = slots.index(target)
    slots[0],slots[i] = target,slots[0]


def summary(code, room):
    si = room['si']
    g = room.get('party')
    names = {room['host']:room['host_name'], **{t:p['name'] for t,p in room['players'].items()}}
    return dict(code=code, title=si['title'], capacity=si['capacity'], locked=bool(si['key']),
                host=room['host_name'], started=bool(g), count=len(room['players']),
                names=[n for t,n in names.items() if online(si,t)],
                pack=((g or si).get('pack') or {}).get('name','Разминка'))


def add_bot(room, skill='normal', style='balanced', present=False):
    si = room['si']
    if len(room['players']) >= si['capacity']:
        raise HTTPException(409,'Нет свободных мест')
    names = {p['name'].casefold() for p in room['players'].values()} | {room['host_name'].casefold()}
    name = next(f'Бот {i}' for i in range(1,18) if f'бот {i}' not in names)
    if present:
        name='Профессор Кабан' if 'профессор кабан' not in names else name
    token = secrets.token_urlsafe(32)
    room['players'][token] = dict(name=name, seen=time.monotonic(), bot=True,skill=skill,style=style)
    room['ready'][token] = True
    si['accounts'][token] = None
    si.setdefault('bots',[]).append(token)
    seats(room)
    if present:
        move_presenter(room,token)
        si['timers'].update(written=1,managed=0)
        si['portrait_version']=si.get('portrait_version',0)+1


def online(si, token):
    return token in si.get('bots',[]) or time.time()-si['seen'].get(token,0)<25


def swap(room, target):
    old = room['host']
    player = room['players'].pop(target)
    room['players'][old] = dict(name=room['host_name'], avatar=room.get('host_avatar'),
        camera_id=room.get('host_camera_id') or secrets.token_hex(12),
        camera_on=room.get('host_camera_on', False), client_id=room.get('host_client'),
        seen=time.monotonic() if online(room['si'],old) else -100)
    room.update(host=target, host_name=player['name'], host_client=player.get('client_id'),
        host_avatar=player.get('avatar'), host_camera_id=player.get('camera_id') or secrets.token_hex(12),
        host_camera_on=player.get('camera_on',False))


def refresh(room):
    si = room['si']
    for t in si.get('bots',[]):
        si['seen'][t] = time.time()
        room['players'][t]['seen'] = time.monotonic()
    host = room['host']
    if si['owner'] != host and online(si,si['owner']):
        swap(room,si['owner'])
    elif not online(si,host):
        other = next((t for t in room['players'] if t not in si.get('bots',[]) and online(si,t)),None)
        if other:
            swap(room,other)
    g = room.get('party')
    if not g or g['phase']=='finished':
        return
    if 'positions' in g and g['phase']=='board':
        for pos,t in enumerate(seats(room)[1:]):
            if t and pos not in g['positions'] and online(si,t):
                name = room['host_name'] if t==room['host'] else room['players'][t]['name']
                g['positions'].append(pos)
                g['scores'][t] = dict(name=name,score=si.get('points',{}).pop(t,0))
                g['eligible'][t] = name
                g['round'] += 1
    if not online(si,g['presenter']):
        if not g.get('paused'):
            g.update(paused=time.time(), waiting=True)
    elif g.pop('waiting',False) and g.get('paused'):
        delay = time.time()-g['paused']
        for k in ('deadline','round_end','draw_at'):
            if g.get(k):
                g[k] += delay
        if g.get('clip'):
            g['clip']['at'] += delay
        for t in g.get('stuns',{}):
            g['stuns'][t] += delay
        g['paused'] = None


def enter(room, body, account, candidate):
    si = room['si']
    for t, uid in si['accounts'].items():
        if (uid is not None and uid == account) or (uid is None and t == body.resume):
            if t in si['left']:
                si['left'].remove(t)
                si.get('left_at',{}).pop(t,None)
            si['seen'][t] = time.time()
            if t in room['players']:
                room['players'][t]['seen'] = time.monotonic()
            refresh(room)
            room['updated'] = time.monotonic()
            return dict(code=body.code.upper(), token=t, host=t==room['host'],
                        name=room['host_name'] if t==room['host'] else room['players'][t]['name'])
    if si['key'] and not secrets.compare_digest(si['key'],candidate):
        raise HTTPException(403,'Неверный пароль комнаты')
    game = room.get('party')
    if game and (game.get('ending') or game['phase']=='finished' or 'positions' not in game):
        raise HTTPException(409,'В финале можно только вернуться на своё место')
    if len(room['players'])>=si['capacity']:
        raise HTTPException(409,'Доступен только возврат на своё место')

