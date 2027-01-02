"""Битва умов. The designated presenter judges spoken answers and written final bets."""
import math
import random
import re
import secrets
import time

TOPICS = {
    'Космос': [
        ('Какая звезда ближе всего к Земле?', 'Солнце'),
        ('Какую планету называют красной?', 'Марс'),
        ('Как называется наша галактика?', 'Млечный Путь'),
        ('У какой планеты спутники Ио и Европа?', 'Юпитер'),
        ('Как называется ближайшая к Солнцу точка орбиты планеты?', 'Перигелий')],
    'На карте': [
        ('В какой стране находится Пиза?', 'Италия'),
        ('Какая река делит Лондон на два берега?', 'Темза'),
        ('Какие горы разделяют Испанию и Францию?', 'Пиренеи'),
        ('Назовите столицу Канады.', 'Оттава'),
        ('Какое море ограничено течениями и не имеет берегов?', 'Саргассово')],
    'За столом': [
        ('Из какой ягоды традиционно делают изюм?', 'Виноград'),
        ('Какой орех перемалывают с сахаром для классического марципана?', 'Миндаль'),
        ('Какое бобовое лежит в основе классического хумуса?', 'Нут'),
        ('Из какой крупы варят поленту?', 'Кукурузная'),
        ('Рыльца какого цветка превращают в шафран?', 'Крокус')],
    'Музыка': [
        ('Сколько струн у классической гитары?', 'Шесть'),
        ('Как зовут человека с палочкой перед оркестром?', 'Дирижёр'),
        ('Как называется пение без инструментального сопровождения?', 'А капелла'),
        ('Кто написал балет «Щелкунчик»?', 'Пётр Чайковский'),
        ('Как называется самый низкий женский певческий голос?', 'Контральто')],
    'Живой мир': [
        ('Какое животное строит плотины на реках?', 'Бобр'),
        ('Сколько ног у паука?', 'Восемь'),
        ('Какой орган помогает рыбам дышать под водой?', 'Жабры'),
        ('Как называется личинка лягушки?', 'Головастик'),
        ('Какое австралийское млекопитающее откладывает яйца и имеет клюв?', 'Утконос')],
    'Слова': [
        ('Какую букву добавляют к слову «рот», чтобы получить животное, живущее под землёй?', 'К — крот'),
        ('Как называются слова с противоположным значением?', 'Антонимы'),
        ('Как называют слово, которое одинаково читается в обе стороны?', 'Палиндром'),
        ('Как называется сочетание вроде «горячий лёд»?', 'Оксюморон'),
        ('Какая фигура речи преуменьшает размер, как в выражении «мальчик с пальчик»?', 'Литота')],
    'Спорт': [
        ('Сколько колец на олимпийском флаге?', 'Пять'),
        ('Сколько очков приносит точный штрафной бросок в баскетболе?', 'Одно'),
        ('В каком виде спорта используют камни и щётки на льду?', 'Кёрлинг'),
        ('Как называется нулевой счёт по-английски в теннисе?', 'Love'),
        ('Как называется победа в дзюдо одним чистым броском с высшей оценкой?', 'Иппон')],
    'Числа': [
        ('Сколько минут в полутора часах?', '90'),
        ('Сколько рёбер у куба?', '12'),
        ('Чему равно наименьшее двузначное простое число?', '11'),
        ('Сколько разных порядков возможно для четырёх разных книг на полке?', '24'),
        ('Сколько нулей в конце произведения всех целых чисел от 1 до 20?', '4')],
}

FINALS = [
    ('Время', 'Сколько раз за полные сутки минутная стрелка обгоняет часовую?', '22'),
    ('География', 'Какое государство занимает весь материк и остров Тасманию?', 'Австралия'),
    ('Логика', 'В ящике носки трёх цветов. Сколько нужно достать вслепую, чтобы наверняка получить пару одного цвета?', '4'),
    ('Литература', 'Кто придумал страну Лилипутию и отправил туда Гулливера?', 'Джонатан Свифт'),
]


DEFAULT_TIMERS = dict(choice=10, think=7, answer=10, oral=25, verdict=30, written=0, penalty=3, respect_pack=1)
TIMER_LIMITS = dict(choice=(5,120), think=(0,120), answer=(3,120), oral=(5,30), verdict=(5,15), written=(0,1), penalty=(1,10), respect_pack=(0,1))


HALL_TIMERS = dict(DEFAULT_TIMERS, choice=30, remove=30, give=30, interval=300,
                   oral=25, special=25, write=45, bet=30, verdict=30, round=3600,
                   reveal=2, image=5, partial=3, managed=0, progressive=0, deduct=1)
TIMER_LIMITS.update(oral=(5,120), verdict=(5,300), interval=(0,1000), special=(5,120),
                    remove=(1,120), give=(1,120), write=(1,120), bet=(1,120),
                    round=(30,10800), reveal=(1,20), image=(1,15), partial=(1,20),
                    managed=(0,1), progressive=(0,1), deduct=(0,1))


def start(room, pack=None):
    players = {t: p['name'] for t, p in room['players'].items()}
    si = room.get('si')
    if si:
        players = {t:n for t,n in players.items() if t not in si['accounts'] or time.time()-si['seen'].get(t,0)<25}
    if not players:
        raise ValueError('Пригласите хотя бы одного игрока')
    if pack is None:
        board = [dict(topic=name, price=100*(i+1), question=q, answer=a, media=[])
                 for name in random.sample(list(TOPICS), 5)
                 for i, (q, a) in enumerate(TOPICS[name])]
        for i, kind in zip(random.sample(range(1, 25), 5),
                           ['secret', 'stake', 'noRisk', 'secretPublicPrice', 'stakeAll']):
            board[i].update(kind=kind, exclude=True, prices=[100, 500])
        pack = dict(name='Разминка', boards=[board], finals=[
            dict(topic=t, question=q, answer=a, media=[]) for t, q, a in FINALS])
    room['party'] = dict(id='sigame', instance=secrets.token_urlsafe(12), round=1,
        phase='board', presenter=room['host'], presenter_name=room['host_name'],
        media_owner=room['host'], eligible=players, chooser=random.choice(list(players)),
        scores={t: dict(name=name, score=0) for t, name in players.items()},
        pack=pack, board=0, used=[], finals=list(range(len(pack['finals']))),
        ending=False, bets={}, answers={}, verdicts={}, timers=DEFAULT_TIMERS.copy(),
        duration=DEFAULT_TIMERS['choice'], deadline=time.time()+DEFAULT_TIMERS['choice'])


    if si:
        timers = si['timers'].copy()
        room['party'].update(timers=timers, duration=timers['choice'], deadline=time.time()+timers['choice'],
                             round_end=time.time()+timers['round'])


def ensure_roles(room):
    # Rooms saved before independent presenters used the room owner for both roles.
    g = room['party']
    g.setdefault('presenter', room['host'])
    g.setdefault('presenter_name', room['host_name'])
    g.setdefault('media_owner', room['host'])


def totals(g):
    rows = dict(g['scores'])
    if g.get('presenter_row'):
        rows[g['presenter']] = g['presenter_row']
    return rows


def log(g, text):
    g.setdefault('chat', []).append(dict(name='Игра', text=text, host=False))
    g['chat'] = g['chat'][-30:]


def change_presenter(g, target):
    old = g['presenter']
    seat = str(list(g['scores']).index(target))
    previous = g.get('presenter_row') or dict(name=g['presenter_name'], score=0)
    g['presenter_row'] = g['scores'][target]
    g['presenter'] = target
    g['presenter_name'] = g['presenter_row']['name']
    # Preserve the physical order of the other seats, but keep scores with people.
    g['scores'] = {old if t == target else t: previous if t == target else row
                   for t, row in g['scores'].items()}
    g['eligible'] = {t: row['name'] for t, row in g['scores'].items()}
    if g['chooser'] == target:
        g['chooser'] = old
    if g['phase'] == 'remove':
        g['order'] = [old if t == target else t for t in g['order']]
    images = g.setdefault('portraits', {})
    images['host'], images[seat] = (images.get(seat) or f'si-{(int(seat)+1)%6}',
                                    images.get('host') or 'si-0')
    g['portrait_version'] = g.get('portrait_version', 0) + 1
    g['round'] += 1
    log(g, 'Теперь ведёт ' + g['presenter_name'])


def kick(room, target):
    g = room['party']
    if not g:
        return
    if g['presenter']==target:
        if room['host'] not in g['scores']:
            room['party'] = None
            return
        change_presenter(g,room['host'])
    if target not in g['scores']:
        return
    if len(g['scores'])==1:
        room['party'] = None
        return
    index = list(g['scores']).index(target)
    if 'positions' in g:
        g['positions'].pop(index)
    images = g.get('portraits',{})
    g['portraits'] = {str(i):images.get(str(i+(i>=index)),'') for i in range(len(g['scores'])-1)}
    g['portraits']['host'] = images.get('host','')
    g['portrait_version'] = g.get('portrait_version',0)+1
    for key in ('scores','eligible','bets','answers','verdicts','stuns'):
        g.get(key,{}).pop(target,None)
    for key in ('order','tried','buzzers'):
        if target in g.get(key,[]):
            g[key].remove(target)
    if not g.get('buzzers'):
        g.pop('draw_at',None)
    if g.get('pending_presenter')==target:
        g.pop('pending_presenter')
    if g['chooser']==target:
        g['chooser'] = next(iter(g['scores']))
    if g.get('actor')==target:
        g['actor'] = None
        if g['phase'] in ('cost','judge'):
            advance(g,'result')
    if g['phase']=='auction' and g.get('leader')==target:
        advance(g,'result')
    if g['phase']=='review' and len(g['verdicts'])==len(g['scores']):
        advance(g,'finished' if g['ending'] else 'result')
    if g['phase']=='write' and len(g['answers'])==len(g['scores']):
        advance(g,'review')
    g['round'] += 1


def defer_change(g):
    return g['phase'] not in ('board', 'remove') and (g['phase'] != 'result' or bool(g['verdicts']))


def manage(room, token, kind, value):
    g = room['party']
    if token not in (room['host'], g['presenter']):
        raise ValueError('Управлять игрой могут хост и ведущий')
    if kind == 'presenter' and value == 'now' and token == room['host']:
        target = g.get('pending_presenter')
        if not target or (target != room['host'] and target not in room['players']):
            raise ValueError('Выберите нового ведущего')
        g.pop('pending_presenter')
        if g['phase'] != 'result':
            log(g, 'Хост завершил вопрос досрочно. Начисленные очки сохранены.')
            advance(g, 'result')
        change_presenter(g, target)
        return
    if kind == 'presenter' and value == 'cancel':
        g.pop('pending_presenter', None)
        return
    index, _, raw = value.partition(':')
    if index not in map(str, range(len(g['scores']))):
        raise ValueError('Выберите игрока')
    target = list(g['scores'])[int(index)]
    if kind == 'score':
        if not raw.removeprefix('-').isdecimal() or len(raw)>10 or abs(int(raw))>999999999:
            raise ValueError('Укажите целое число от −999999999 до 999999999')
        row = g['scores'][target]
        log(g, f"{row['name']} · счёт изменён с {row['score']} на {int(raw)}")
        row['score'] = int(raw)
        g['round'] += 1
        return
    if target != room['host'] and target not in room['players']:
        raise ValueError('Игрок вышел из комнаты')
    if kind=='turn':
        if g['phase'] not in ('board','result') or g['ending']:
            raise ValueError('Передать ход можно между вопросами')
        if target in room.get('si',{}).get('accounts',{}) and time.time()-room['si']['seen'].get(target,0)>=25:
            raise ValueError('Игрок вне комнаты')
        g['chooser'] = target
        if g['phase']=='board':
            advance(g,'board')
            if g.get('paused'):
                g['deadline'] = g['paused']+g['duration']
        else:
            g['round'] += 1
        log(g,'Ход передан · '+g['eligible'][target])
        return
    if room['players'].get(target,{}).get('bot'):
        raise ValueError('Бот не может вести игру')
    if g['phase'] == 'finished' or (g['ending'] and g['phase'] != 'remove'):
        raise ValueError('Финальный вопрос уже открыт')
    if not defer_change(g):
        g.pop('pending_presenter', None)
        change_presenter(g, target)
    else:
        g['pending_presenter'] = target
        log(g, 'После вопроса ведёт ' + g['eligible'][target])


def configure(g, value):
    name, _, raw = value.partition(':')
    if name not in TIMER_LIMITS or not raw.isdecimal():
        raise ValueError('Неизвестная настройка таймера')
    low, high = TIMER_LIMITS[name]
    if not low <= int(raw) <= high:
        raise ValueError(f'Значение должно быть от {low} до {high}')
    g['timers'][name] = int(raw)
    if name == 'choice' and g['phase'] == 'board':
        g['duration'] = int(raw)
        g['deadline'] = (g.get('paused') or time.time()) + int(raw)


CLIP_LEAD = 1.2
SHOWN = ('buzz','judge','write','result','review','finished')


def clip_position(clip, now):
    return clip['pos'] + (max(0, now-clip['at']) if clip['on'] else 0)


def cue(g):
    """Run the shared clock of sounds and videos. Returns the delay before a new part starts."""
    phase = g['phase']
    q = current(g) if phase in SHOWN else None
    if q is None:
        g.pop('clip',None)
        return 0
    now = time.time()
    part = 'answer' if phase in ('result','review','finished') else 'question'
    clip = g.get('clip')
    if not clip or clip['part'] != part:
        shown = question_media(q)
        files = q.get('media',[])[len(shown):] if part=='answer' else shown
        # Everyone needs a moment to learn about the start, otherwise it can't be simultaneous.
        lead = CLIP_LEAD if {'audio','video'}.intersection(files) else 0
        g['clip'] = dict(part=part, at=now+lead, pos=0, on=True)
        return lead
    # A player who pressed the button answers in silence.
    run = not (phase=='judge' and g['kind']=='simple')
    if clip['on'] and not run:
        clip.update(pos=clip_position(clip,now), on=False)
    elif run and not clip['on']:
        clip.update(at=now+.5, on=True)
    return 0


def shift_clip(g, delay):
    if g.get('clip'):
        g['clip']['at'] += delay


def advance(g, phase, seconds=None, reading=0):
    # Version each turn so a delayed click can't judge a different player.
    g['round'] += 1
    g['phase'] = phase
    if phase in ('bet','picking','remove'):
        g['decisions'] = {}
    g.pop('draw_at',None)
    g.pop('buzzers',None)
    if phase != 'judge':
        g.pop('buzz_left',None)
        g.pop('buzz_total',None)
    timers = g['timers']
    if 'round' in timers:
        key = {'auction':'bet','cost':'give','result':'reveal'}.get(phase,phase)
        if key in ('bet','give','remove','write','reveal'):
            seconds = None if phase=='result' and timers['managed'] else timers[key]
    if phase == 'board':
        seconds = g['timers']['choice']
    if phase == 'judge':
        settings = g['timers']
        seconds = settings['oral'] if g['kind']=='simple' else pack_limit(g, current(g)) or settings.get('special',settings['oral'])
        g.update(written=bool(settings['written'] or graded(current(g))), reply=None, deciding=False)
    if phase == 'write':
        seconds = pack_limit(g, current(g)) or seconds
    if phase == 'result' and seconds:
        seconds = max(seconds, current(g).get('showtime') or 0)
    lead = cue(g)
    if phase == 'buzz':
        reading += lead
    elif seconds:
        seconds += lead
    g['duration'] = seconds or 0
    g['reading'] = reading
    g['deadline'] = time.time() + seconds + reading if seconds else None
    if phase in ('board','result','finished'):
        g['stuns'] = {}
    if phase == 'review':
        # Options, numbers, points and mini-games need no presenter.
        q, auto = current(g), g.get('auto',{})
        for t in list(g['scores']):
            if t not in g['verdicts'] and (graded(q) or t in auto):
                settle_answer(g, t, auto[t] if t in auto else correct(q, g['answers'].get(t)))


def update(room):
    g = room['party']
    ensure_roles(room)
    timers = g.setdefault('timers', DEFAULT_TIMERS.copy())
    if 'written' not in timers:
        g['timers'] = timers = {**DEFAULT_TIMERS, **timers}
    if g.get('vote'):
        if time.time()>=g['vote']['until']:
            settle(g)
        return
    if g['phase'] == 'judge' and not g['deadline']:
        advance(g, 'judge')
    if g['phase'] == 'board' and not g['deadline']:
        g['duration'] = timers['choice']
        g['deadline'] = (g.get('paused') or time.time()) + timers['choice']
    if g.get('paused'):
        return
    now = time.time()
    if auto_host(room):
        g['timers'].update(written=1,managed=0)
        if moderator(room,now):
            return
    if g.get('draw_at') and now >= g['draw_at']:
        g['actor'] = random.choice(g['buzzers'])
        g['tried'].append(g['actor'])
        advance(g,'judge')
        return
    if g['phase']=='board' and now >= g.get('round_end',math.inf):
        return next_board(g)
    if not g['deadline'] or now < g['deadline']:
        if room.get('si',{}).get('bots'):
            bot_step(room,now)
        return
    if g['phase']=='picking':
        select(g,g.pop('picked_cell'))
    elif g['phase'] == 'board':
        board = g['pack']['boards'][g['board']]
        free = [i for i in range(len(board)) if i not in g['used']]
        highlight(g,random.choice(free),automatic=True)
    elif g['phase']=='result':
        next_round(room)
    elif g['phase']=='give':
        give(g,random.choice([t for t in g['scores'] if t!=g['chooser']] or [g['chooser']]))
    elif g['phase']=='cost':
        g['price'] = min(g['prices'])
        advance(g,'judge')
    elif g['phase']=='auction':
        auction(g,'pass' if g['leader'] else 'bid',str(g['price']))
    elif g['phase']=='remove':
        g['finals'].remove(random.choice(g['finals']))
        g['order'].append(g['order'].pop(0))
        advance(g,'bet' if len(g['finals'])==1 else 'remove')
    elif g['phase']=='bet':
        advance(g,'write')
    elif g['phase'] == 'judge':
        if not g['deciding'] and not g['written']:
            start_decision(g, g['deadline'])
        if time.time() >= g['deadline']:
            judge(room, 'no')
    else:
        advance(g, 'result' if g['phase'] == 'buzz' else 'review')


def reading_left(g, now):
    if g['phase'] != 'buzz' or not g.get('reading'):
        return 0
    return max(0, g['deadline'] - g['duration'] - now)


def next_round(room):
    g = room['party']
    if g.get('vote') or g.get('paused') or g['phase'] != 'result':
        raise ValueError('Вопрос ещё не завершён')
    g.update(bets={}, answers={}, verdicts={})
    target = g.pop('pending_presenter', None)
    if target and (target == room['host'] or target in room['players']):
        change_presenter(g, target)
    if len(g['used']) == len(g['pack']['boards'][g['board']]):
        next_board(g)
    else:
        advance(g, 'board')


def next_board(g):
    g.update(answers={}, bets={}, verdicts={}, missed=[], points={}, auto={})
    if g['board'] + 1 < len(g['pack']['boards']):
        g['board'] += 1
        if 'round_end' in g:
            g['round_end'] = time.time()+g['timers']['round']
        g['used'] = []
        advance(g, 'board')
    elif not g['finals']:
        advance(g, 'finished')
    else:
        g.update(ending=True, order=sorted(g['scores'], key=lambda t: g['scores'][t]['score']))
        advance(g, 'remove' if len(g['finals']) > 1 else 'bet')


def cell_id(g):
    return -1-g['finals'][0] if g['ending'] else g['used'][-1]


def current(g):
    if g['phase'] in ('board', 'picking', 'remove') or (g['phase']=='finished' and not g['ending']):
        return None
    if g['ending']:
        return g['pack']['finals'][g['finals'][0]]
    return g['pack']['boards'][g['board']][g['used'][-1]]


def highlight(g, cell, automatic=False):
    if 'positions' not in g:
        return select(g,cell,automatic)
    g['picked_cell'] = cell
    advance(g,'picking',1.5)


def select(g, cell, automatic=False):
    g['decisions']={}
    g['picked_at'] = time.time()
    g['picked_by'] = 'Автовыбор' if automatic else g['eligible'][g['chooser']]
    g['used'].append(cell)
    q = g['pack']['boards'][g['board']][cell]
    kind = q.get('kind', 'simple')
    g.update(kind=kind, actor=None, tried=[], missed=[], points={}, auto={}, price=q['price'], prices=q.get('prices') or [q['price']])
    if kind == 'stake':
        others = [t for t in g['scores'] if t != g['chooser']]
        g.update(order=[g['chooser']] + sorted(others, key=lambda t: g['scores'][t]['score']),
                 all_in=False, leader=None)
        advance(g, 'auction')
    elif kind.startswith('secret'):
        advance(g, 'give')
    elif kind == 'stakeAll':
        advance(g, 'bet')
    elif kind == 'forAll':
        # Everyone plays for the price of the question, so the bets are already known.
        g['bets'] = {t: q['price'] for t in g['scores']}
        advance(g, 'write', 30)
    elif kind == 'noRisk':
        g.update(actor=g['chooser'], price=q['price']*2)
        advance(g, 'judge')
    else:
        timers = g['timers']
        reading = q.get('think') if timers['respect_pack'] else None
        g['stuns'] = {}
        if reading is None and 'image' in timers and 'image' in question_media(q):
            reading = timers['partial'] if timers['progressive'] else timers['image']
        advance(g, 'buzz', pack_limit(g, q) or timers['answer'], timers['think'] if reading is None else reading)


def give(g, target):
    if target == g['chooser'] and current(g).get('exclude') and len(g['scores']) > 1:
        raise ValueError('Передайте вопрос сопернику')
    g['actor'] = target
    if g['kind'] == 'secretNoQuestion':
        g['price'] = max(g['prices'])
        g['scores'][target]['score'] += g['price']
        g['chooser'] = target
        advance(g, 'result')
    elif len(g['prices']) == 1:
        g['price'] = g['prices'][0]
        advance(g, 'judge')
    else:
        advance(g, 'cost')


def auction(g, kind, value):
    queue = g['order']
    bidder = queue[0]
    limit = g['scores'][bidder]['score']
    if kind == 'pass' and g['leader']:
        queue.pop(0)
    elif kind == 'bid' and value.isdecimal():
        amount = int(value)
        nominal = not g['leader'] and amount == g['price']
        if not nominal and (amount <= g['price'] or amount > limit or (g['all_in'] and amount != limit)):
            raise ValueError('Недопустимая ставка')
        g.update(leader=bidder, price=amount, all_in=amount == limit and limit > 0)
        queue.append(queue.pop(0))
    else:
        raise ValueError('Начните с номинала или повысьте ставку')
    queue[:] = [t for t in queue if t == g['leader'] or g['scores'][t]['score'] > g['price']]
    if len(queue) == 1:
        g['actor'] = g['leader']
        advance(g, 'judge')
    else:
        advance(g, 'auction')


def start_decision(g, start):
    g['deciding'] = True
    g['duration'] = g['timers']['verdict']
    g['deadline'] = start + g['duration']


def auto_host(room):
    return room['party']['presenter'] in (room.get('si') or {}).get('bots', [])


def pack_limit(g, q):
    return q.get('limit') if g['timers'].get('respect_pack') else None


def visible_media(g):
    q = current(g)
    return q['media'] if g['phase'] in ('result','review','finished') else question_media(q)


def option_text(option):
    return ' · '.join(filter(None, (option['label'], option['text'])))


def find_option(q, value):
    return next((o for o in q['options'] if value in (o['label'], option_text(o))), None)


def graded(q):
    return bool(q.get('options')) or q.get('mode') in ('number','point')


def question_media(q):
    return q.get('media',[])[:q.get('reveal')]


def parse_number(value):
    value = value.strip().replace(',','.').replace('−','-')
    if not re.fullmatch(r'[+-]?\d{1,15}(\.\d{1,9})?', value, re.ASCII):
        raise ValueError('Введите число')
    return float(value)


def parse_point(value):
    # "x,y" or "x,y,aspect ratio", where x and y are shares of the image size.
    parts = value.split(',')
    if len(parts) not in (2,3) or any(not re.fullmatch(r'\d{1,4}(\.\d{1,20})?', p.strip(), re.ASCII) for p in parts):
        raise ValueError('Отметьте точку на картинке')
    x, y, aspect = [float(p) for p in parts] + [1.0]*(3-len(parts))
    if x > 1 or y > 1:
        raise ValueError('Отметьте точку на картинке')
    return x, y, aspect or 1.0


def deviation(q):
    return max(.02, q.get('deviation') or 0) if q['mode']=='point' else q.get('deviation') or 0


def accept(q, value):
    if q.get('options'):
        option = find_option(q, value)
        if not option:
            raise ValueError('Выберите доступный вариант')
        return option_text(option)
    if q['mode'] == 'number':
        return f'{parse_number(value):.9f}'.rstrip('0').rstrip('.')
    x, y, _ = parse_point(value)
    return f'{x:.4f},{y:.4f}'


def correct(q, reply):
    if not graded(q):
        return matches(q, reply)
    if not reply:
        return False
    if q.get('options'):
        return reply == option_text(find_option(q, q['right']))
    if q['mode'] == 'number':
        return abs(parse_number(reply)-parse_number(q['right'])) <= deviation(q)+1e-9
    x, y, _ = parse_point(reply)
    right_x, right_y, aspect = parse_point(q['right'])
    return math.hypot((x-right_x)*aspect, y-right_y) <= deviation(q)+1e-9


def bot_answer(g, skill):
    q = current(g)
    if not graded(q):
        return q['answer'] if random.random()<skill else 'Не знаю'
    if not q.get('options'):
        if random.random() < skill:
            return ','.join(q['right'].split(',')[:2]) if q['mode']=='point' else q['right']
        if q['mode'] == 'point':
            return f'{random.random():.2f},{random.random():.2f}'
        return str(int(parse_number(q['right'])+random.choice((-1,1))*(int(deviation(q))+random.randint(1,10))))
    left = [o for o in q['options'] if o['label'] not in g.get('missed',[])]
    wrong = [o for o in left if o['label']!=q['right']]
    return q['right'] if not wrong or random.random()<skill else random.choice(wrong)['label']


def choose(room, value):
    g = room['party']
    q = current(g)
    reply = accept(q, value)
    good = correct(q, reply)
    if q.get('options'):
        label = find_option(q, reply)['label']
        if label in g.get('missed',[]):
            raise ValueError('Выберите доступный вариант')
        if not good:
            g.setdefault('missed',[]).append(label)
    elif q['mode'] == 'point':
        g.setdefault('points',{})[g['actor']] = reply
    g['reply'] = reply
    judge(room, 'yes' if good else 'no')


def settle_answer(g, target, good):
    row = g['scores'][target]
    before = row['score']
    bet = price = g['bets'].get(target, 0)
    answer = g['answers'].get(target)
    if not g['ending'] and g['kind'] == 'forAll':
        price = g['price']
        # Silence counts as a wrong answer.
        bet = price if good or g['timers'].get('deduct',1) else 0
        g['bets'][target] = bet
    g['verdicts'][target] = 'yes' if good else 'no'
    row['score'] += bet if good else -bet
    record(g, target, good, before, price, answer)
    if len(g['verdicts']) == len(g['scores']):
        advance(g, 'finished' if g['ending'] else 'result')


def matches(q, reply):
    def normal(s):
        return ''.join(c for c in s.casefold().replace('ё','е') if c.isalnum() or c in '+-')
    text = normal(reply or '')
    return bool(text and any(text == normal(a) for a in q['answer'].split(' / ')))


def moderator(room, now):
    g = room['party']
    phase = g['phase']
    if phase == 'judge' and g['deciding']:
        judge(room, 'yes' if matches(current(g), g['reply']) else 'no')
        return True
    if phase == 'review':
        for i, t in enumerate(g['scores']):
            if t not in g['verdicts']:
                good = matches(current(g), g['answers'].get(t))
                apply_action(room, g['presenter'], 'yes' if good else 'no', str(i))
        return True
    if phase == 'bet' and len(g['bets']) == len(g['scores']):
        advance(g,'write')
        return True
    return False


def record(g, target, correct, before, price, reply):
    if reply and current(g).get('mode') == 'point':
        reply = 'Метка на картинке'
    row = g['scores'][target]
    row['attempts'] = row.get('attempts',0) + 1
    row['right'] = row.get('right',0) + int(correct)
    g['last_question']=current(g)['question']
    g['last_answer']=current(g)['answer']
    g.setdefault('decisions',{})[target] = dict(correct=correct, before=before, price=price,
        delta=g['scores'][target]['score']-before, reply=reply or '', chooser=g['chooser'],
        penalty=price if g['ending'] or g['kind']=='stakeAll' or (g['kind']!='noRisk' and g['timers'].get('deduct',1)) else 0)


def jury(room, subject):
    g = room['party']
    si = room.get('si') or {}
    return [t for t in [*g['scores'],g['presenter']] if t!=subject and t not in si.get('bots',[])
            and (not si or time.time()-si['seen'].get(t,0)<25)]


def settle(g):
    vote = g.pop('vote')
    t = vote['subject']
    d = g['decisions'][t]
    accepted = sum(vote['votes'].values())*2 > len(vote['jury']) and t in g['scores']
    d['closed'] = True
    if accepted:
        d['overturned'] = True
        correction = (-d['penalty'] if d['correct'] else d['price']) - d['delta']
        g['scores'][t]['score'] += correction
        row = g['scores'][t]
        row['right'] = max(0,row.get('right',0) + (-1 if d['correct'] else 1))
        verdict = 'no' if d['correct'] else 'yes'
        if t in g['verdicts']:
            g['verdicts'][t] = verdict
        elif verdict=='yes':
            g['chooser'] = t
        elif g['chooser']==t and d['chooser'] in g['scores']:
            g['chooser'] = d['chooser']
    log(g, 'Апелляция принята' if accepted else 'Решение осталось в силе')
    g['round'] += 1
    delay=time.time()-vote['started']
    for key in ('deadline','round_end','bot_at'):
        if g.get(key): g[key]+=delay
    shift_clip(g,delay)


def challenge(room, token, kind, value):
    g = room['party']
    vote = g.get('vote')
    if kind=='vote':
        if not vote or token not in vote['jury'] or token in vote['votes'] or value not in ('yes','no'):
            raise ValueError('Голос недоступен')
        vote['votes'][token] = value=='yes'
        if len(vote['votes'])==len(vote['jury']):
            settle(g)
        return
    if vote or g['phase'] not in ('board','result','finished') or token not in g['scores'] or g.get('paused'):
        raise ValueError('Апелляция недоступна')
    if value not in map(str,range(len(g['scores']))):
        raise ValueError('Выберите ответ')
    t = list(g['scores'])[int(value)]
    d = g.get('decisions',{}).get(t)
    voters = jury(room,t)
    if not d or d.get('closed') or d['correct']==(token==t) or not voters:
        raise ValueError('Нет права на пересмотр или нет судей')
    g['vote'] = dict(subject=t, jury=voters, votes={}, started=time.time(), until=time.time()+20)
    g['round'] += 1
    log(g,'Апелляция · '+g['scores'][t]['name'])


def ballot_view(room,g,token,data):
    if g['phase'] not in ('board','result','finished'):
        return
    vote=g.get('vote')
    if vote:
        t=vote['subject']
        d=g['decisions'][t]
        data['vote']=dict(question=g['last_question'],answer=g['last_answer'],name=g['scores'].get(t,{}).get('name','Игрок'), reply=d['reply'],
            correct=d['correct'],yes=sum(vote['votes'].values()),count=len(vote['votes']),
            total=len(vote['jury']),left=max(0,math.ceil(vote['until']-time.time())),
            canVote=token in vote['jury'] and token not in vote['votes'])
    elif token in g['scores']:
        data['appeals']=[dict(index=i,name=g['scores'][t]['name'],correct=d['correct'])
            for i,t in enumerate(g['scores']) if (d:=g.get('decisions',{}).get(t))
            and not d.get('closed') and d['correct']!=(token==t) and jury(room,t)]



def judge(room, kind):
    g = room['party']
    scores = g['scores']
    actor = g['actor']
    before = scores[actor]['score']
    if kind == 'yes' or (g['kind'] != 'noRisk' and g['timers'].get('deduct',1)):
        scores[actor]['score'] += g['price'] if kind == 'yes' else -g['price']
    record(g,actor,kind=='yes',before,g['price'],g.get('reply'))
    if kind == 'yes':
        g['chooser'] = actor
    options = current(g).get('options')
    # With one option left the answer is known, so nobody else may buzz in.
    playable = not options or len(options)-len(g.get('missed',[])) > 1
    if kind == 'no' and g['kind']=='simple' and playable and (set(room['players']) | {room['host']}).intersection(scores).difference(g['tried']):
        g['actor'] = None
        left = g.get('buzz_left',0)
        total = g.get('buzz_total',g['timers']['answer'])
        if left<=0:
            return advance(g,'result')
        advance(g,'buzz',left)
        g['duration'] = total
    else:
        advance(g, 'result')


def bot_step(room, now):
    g = room['party']
    phase = g['phase']
    if phase not in ('board','buzz','judge','give','cost','auction','remove','bet','write'):
        return
    if reading_left(g,now) or g.get('draw_at'):
        return
    if g.get('bot_round') != g['round']:
        g.update(bot_round=g['round'],bot_at=now+min(g['duration']*.5,random.uniform(1.2,2.7)))
        return
    if now < g['bot_at']:
        return
    bots = list(room['si']['bots'])
    random.shuffle(bots)
    for t in bots:
        if t not in g['scores']:
            continue
        p=room['players'].get(t,{})
        skill={'easy':.35,'normal':.7,'expert':.91}[p.get('skill','normal')]
        risk={'careful':.3,'balanced':.58,'bold':.9}[p.get('style','balanced')]
        if phase=='board' and t==g['chooser']:
            board = g['pack']['boards'][g['board']]
            free=[i for i in range(len(board)) if i not in g['used']]
            free.sort(key=lambda i:board[i]['price'])
            highlight(g,free[0] if risk<.5 else free[-1] if risk>.8 else random.choice(free))
            return
        if phase=='buzz' and t not in g['tried']:
            return apply_action(room,t,'buzz' if random.random()<risk else 'pass','')
        if phase=='judge' and t==g['actor'] and not g['deciding']:
            answer = bot_answer(g, skill)
            if graded(current(g)):
                return choose(room, answer)
            g['reply'] = answer
            start_decision(g,now)
            return
        if phase=='give' and t==g['chooser']:
            return give(g,random.choice([p for p in g['scores'] if p!=t] or [t]))
        if phase=='cost' and t==g['actor']:
            return apply_action(room,t,'cost',str(random.choice(g['prices'])))
        if phase in ('auction','remove') and g['order'][0]==t:
            if phase=='remove':
                return apply_action(room,t,'remove',str(random.choice(g['finals'])))
            return auction(g,'pass' if g['leader'] else 'bid',str(g['price']))
        if phase=='bet' and t not in g['bets']:
            g['bets'][t] = max(0,int(g['scores'][t]['score']*risk))
        if phase=='write' and t not in g['answers']:
            apply_action(room,t,'write',bot_answer(g, skill))
            if g['phase']!='write':
                return


def action(room, token, kind, value):
    g = room['party']
    version = g['round']
    update(room)
    if version != g['round']:
        return
    return apply_action(room,token,kind,value)


def apply_action(room, token, kind, value):
    g = room['party']
    host = token == g['presenter']
    if kind in ('appeal','vote'):
        return challenge(room,token,kind,value)
    if g.get('vote') and kind!='chat':
        raise ValueError('Идёт голосование')
    if kind == 'timer' and (host or token == room['host']):
        return configure(g, value)
    if kind in ('score','presenter','turn'):
        return manage(room, token, kind, value)
    phase = g['phase']
    scores = g['scores']
    player = token in scores and not host
    if kind == 'chat' and (player or host) and value.strip():
        author = g['presenter_name'] if host else scores[token]['name']
        g.setdefault('chat', []).append(dict(name=author, text=value.strip()[:240], host=host))
        g['chat'] = g['chat'][-30:]
        return
    if (host or (auto_host(room) and token==room['host'])) and kind == 'pause' and phase != 'finished':
        now = time.time()
        if g.get('paused'):
            for key in ('round_end','draw_at','bot_at'):
                if g.get(key):
                    g[key] += now - g['paused']
            if g['deadline']:
                g['deadline'] += now - g['paused']
            shift_clip(g, now-g['paused'])
            for t in g.get('stuns', {}):
                g['stuns'][t] += now - g['paused']
            g['paused'] = None
        else:
            g['paused'] = now
        g['round'] += 1
        return
    if g.get('paused'):
        raise ValueError('Игра на паузе')
    target = list(scores)[int(value)] if value in map(str, range(len(scores))) else None
    if phase == 'board' and kind == 'pick' and (host or token == g['chooser']):
        board = g['pack']['boards'][g['board']]
        if value not in map(str, range(len(board))) or int(value) in g['used']:
            raise ValueError('Выберите свободную ячейку')
        highlight(g, int(value))
        if host:
            g['picked_by'] = g['presenter_name']
    elif phase == 'give' and kind == 'give' and target and (host or token == g['chooser']):
        give(g, target)
    elif phase == 'cost' and kind == 'cost' and (host or token == g['actor']) and value in map(str,g['prices']):
        g['price'] = int(value)
        advance(g, 'judge')
    elif phase == 'auction' and (host or token == g['order'][0]):
        auction(g, kind, value)
    elif phase == 'remove' and kind == 'remove' and (host or token == g['order'][0]) and value in map(str,g['finals']):
        g['finals'].remove(int(value))
        g['order'].append(g['order'].pop(0))
        advance(g, 'bet' if len(g['finals']) == 1 else 'remove')
    elif phase == 'buzz' and player and kind in ('buzz', 'pass') and token not in g['tried']:
        now = time.time()
        stuns = g.setdefault('stuns', {})
        if stuns.get(token, 0) > now:
            return
        if reading_left(g, now) or (kind == 'buzz' and value == 'early'):
            if kind == 'buzz':
                stuns[token] = now + g['timers']['penalty']
            return
        if token in g.get('buzzers',[]):
            return
        if kind=='buzz' and not g.get('buzzers'):
            # Freeze on the first valid press, before the simultaneous-press draw.
            g['buzz_left'] = max(0,g['deadline']-now)
            g['buzz_total'] = g['duration']
        if kind == 'buzz' and g['timers'].get('interval'):
            g.setdefault('buzzers',[]).append(token)
            g.setdefault('draw_at',min(g['deadline'],now+g['timers']['interval']/1000))
            return
        if kind == 'buzz':
            g['actor'] = token
            g['tried'].append(token)
            advance(g, 'judge')
            return
        g['tried'].append(token)
        if not (set(room['players']) | {room['host']}).intersection(scores).difference(g['tried']):
            advance(g, 'result')
    elif phase == 'judge' and host and kind in ('yes', 'no'):
        if g['written'] and not g['reply'] and kind == 'yes':
            raise ValueError('Ответ ещё не отправлен')
        judge(room, kind)
    elif kind == 'auto' and value in ('yes','no') and 'html' in question_media(current(g) or {}) and (
            (phase == 'judge' and token == g['actor'] and not g['deciding']) or
            (phase == 'write' and player and token not in g['answers'])):
        # A mini-game from the pack reports the result itself.
        if phase == 'judge':
            g['reply'] = 'Мини-игра'
            return judge(room, value)
        g.setdefault('auto',{})[token] = value == 'yes'
        g['answers'][token] = 'Мини-игра'
        if set(g['answers']) == set(scores):
            advance(g, 'review')
    elif phase == 'judge' and kind == 'reply' and token == g['actor'] and g['written'] and not g['deciding'] and value.strip():
        if graded(current(g)):
            return choose(room, value)
        g['reply'] = value.strip()[:240]
        start_decision(g, time.time())
    elif phase == 'buzz' and host and kind == 'skip':
        advance(g, 'result')
    elif phase == 'board' and host and kind == 'final':
        next_board(g)
    elif phase == 'bet' and player and kind == 'bet' and token not in g['bets']:
        if not value.isdecimal() or not 0 <= int(value) <= max(0, scores[token]['score']):
            raise ValueError('Ставка не может превышать ваш счёт')
        g['bets'][token] = int(value)
    elif phase == 'bet' and host and kind == 'open':
        advance(g, 'write', 30)
    elif phase == 'write' and player and kind == 'write' and token not in g['answers'] and value.strip():
        q = current(g)
        g['answers'][token] = accept(q, value) if graded(q) else value.strip()[:160]
        if q.get('mode') == 'point':
            g.setdefault('points',{})[token] = g['answers'][token]
        if set(g['answers']) == set(scores):
            advance(g, 'review')
    elif phase == 'write' and host and kind == 'close':
        advance(g, 'review')
    elif phase == 'review' and host and kind in ('yes', 'no') and target:
        if target in g['verdicts'] or (kind == 'yes' and target not in g['answers']):
            raise ValueError('Ответ недоступен')
        settle_answer(g, target, kind == 'yes')
    else:
        raise ValueError('Действие сейчас недоступно')


def view(room, token):
    update(room)
    g = room['party']
    phase = g['phase']
    host = g['presenter'] == token
    reveal = phase == 'review' or (phase in ('finished','result') and bool(g['verdicts']))
    now = (g.get('vote') or {}).get('started') or g.get('paused') or time.time()
    left = max(0, (g['deadline'] or 0) - now)
    if phase=='buzz' and g.get('draw_at'):
        left = g.get('buzz_left',left)
    reading = reading_left(g, now)
    rows = []
    for i, (t, score) in enumerate(g['scores'].items()):
        stun = max(0, g.get('stuns', {}).get(t, 0) - now)
        row = dict(score, stunMs=math.ceil(1000 * stun), index=i, me=t == token, chooser=t==g['chooser'],
                   owner=t==room['host'], publicId=room['players'].get(t, {}).get('public_id'),
                   pending=t==g.get('pending_presenter'),
                   betPlaced=t in g['bets'], sent=t in g['answers'])
        if phase in ('result','finished','board','buzz','judge') and t in g.get('decisions',{}):
            decision = g['decisions'][t]
            row['reaction'] = 'right' if decision['correct'] != decision.get('overturned',False) else 'wrong'
        if reveal:
            row.update(bet=g['bets'].get(t, 0), answer=g['answers'].get(t), verdict=g['verdicts'].get(t))
        rows.append(row)
    data = {k: g[k] for k in ('instance','round','phase','used','board','ending')}
    data['customBackground']=bool((room.get('si') or {}).get('background'))
    data['autoHost']=auto_host(room)
    ballot_view(room,g,token,data)
    pack = g['pack']
    data.update(pack=pack['name'], boards=len(pack['boards']), hasFinal=bool(pack['finals']))
    data.update(hostName=g['presenter_name'], isPresenter=host, isOwner=token==room['host'],
                ownerName=room['host_name'], mediaOwner=token==g['media_owner'],
                presenterId=room['players'].get(g['presenter'], {}).get('public_id'),
                presenterOwner=g['presenter']==room['host'],
                pendingName=g['eligible'].get(g.get('pending_presenter')),
                deferred=defer_change(g),
                portraitVersion=g.get('portrait_version', 0),
                paused=bool(g.get('paused')), chat=g.get('chat', []), actorIndex=next(
                    (i for i,t in enumerate(g['scores']) if t==g.get('actor')), None))
    data.update(game_id='sigame', title='Битва умов', scores=sorted(rows, key=lambda r: -r['score']),
                chooser=g['eligible'][g['chooser']], canPick=host or token == g['chooser'],
                remaining=math.ceil(left), remainingMs=math.ceil(left*1000),
                durationMs=round(g.get('duration',left)*1000), readingMs=math.ceil(reading*1000),
                readDurationMs=round(g.get('reading',0)*1000), timers=g['timers'].copy())
    if 'positions' in g:
        si = room['si']
        data['seatCount'] = si['capacity']
        data['reserved'] = {i: (room['host_name'] if t==room['host'] else room['players'][t]['name'])
                            for i,t in enumerate(si['seats'][1:]) if t and i not in g['positions']}
        data['reserves'] = [dict(name=data['reserved'][i],publicId=room['players'][t].get('public_id'))
                            for i,t in enumerate(si['seats'][1:]) if i in data['reserved'] and t in room['players']]
        for i,t in enumerate(g['scores']):
            rows[i].update(bot=t in si.get('bots',[]),position=g['positions'][i],offline=time.time()-si['seen'].get(t,0)>=25)
    data['drawing'] = phase=='buzz' and bool(g.get('draw_at'))
    data['reading'] = bool(reading)
    if reading:
        data.update(remaining=0, remainingMs=0, durationMs=0, readingMs=0, readDurationMs=0)
        if not (host or token == room['host']):
            data['timers'].pop('think', None)
    if phase == 'judge':
        data.update(written=g['written'], deciding=g['deciding'], myTurn=token==g['actor'])
        if host or token == g['actor']:
            data['reply'] = g['reply']
    if phase=='picking':
        data.update(phase='board',highlight=g['picked_cell'],canPick=False,remaining=0,remainingMs=0,durationMs=0)
    if phase in ('board','picking'):
        data['cells'] = [dict(topic=c['topic'], price=c['price']) for c in pack['boards'][g['board']]]
    if phase in ('auction','remove'):
        turn = g['order'][0]
        data.update(turn=g['eligible'][turn], canMove=host or turn==token, limit=g['scores'][turn]['score'])
        if phase == 'auction':
            data.update(leader=g['eligible'].get(g['leader']), allIn=g['all_in'], price=g['price'])
        else:
            data['themes'] = [dict(index=i,name=pack['finals'][i]['topic']) for i in g['finals']]
    q = current(g)
    if q is None:
        return data
    data['kind'] = 'stakeAll' if g['ending'] else g['kind']
    if phase == 'give':
        data.update(exclude=q.get('exclude') and len(rows)>1)
    if phase == 'cost' or (phase=='give' and g['kind']=='secretPublicPrice'):
        data.update(prices=g['prices'], canCost=host or token==g['actor'], actor=g['eligible'].get(g['actor']))
    if phase!='give' or g['kind']=='secretPublicPrice':
        data['topic'] = q.get('theme') or q['topic']
    if phase in ('buzz','judge','result') and g['kind']!='stakeAll':
        eligible = phase == 'buzz' and token in g['eligible'] and token not in g['tried']
        stunned = g.get('stuns', {}).get(token, 0) > now
        data.update(price=g['price'], actor=g['eligible'].get(g['actor']), eligibleBuzz=eligible,
                    canBuzz=eligible and token not in g.get('buzzers',[]) and not reading and not g.get('paused') and not stunned)
    if phase in ('buzz','judge','result','write','review','finished'):
        shown = phase in ('result','review','finished')
        media = visible_media(g)
        data.update(media=media, cell=cell_id(g), question=q['question'], mode=q.get('mode','text'),
                    reveal=len(question_media(q)), comment=q.get('comment','') if shown else '')
        clip = g.get('clip')
        if clip:
            running = clip['on'] and not g.get('paused') and not g.get('vote')
            data['clip'] = dict(part=clip['part'], at=round(clip['at']*1000) if running else None,
                                pos=clip['pos'] if running else clip_position(clip,now))
        if q.get('mode') == 'point':
            item = len(question_media(q))-1-question_media(q)[::-1].index('image')
            data['pointItem'] = item
            data['points'] = [] if phase=='write' else [
                dict(name=g['scores'][t]['name'], **dict(zip(('x','y'), parse_point(p))), good=correct(q,p))
                for t,p in g.get('points',{}).items() if t in g['scores']]
            if shown or host:
                data['target'] = dict(zip(('x','y','aspect'), parse_point(q['right'])), radius=deviation(q))
            for row in rows:
                if row.get('answer'):
                    row['answer'] = 'Метка на картинке'
        if q.get('options'):
            data.update(options=q['options'], missed=[] if g['ending'] else g.get('missed',[]))
        if g['kind'] == 'forAll' and not g['ending']:
            data['price'] = g['price']
    if phase in ('result','review','finished') or (host and phase in ('buzz','judge','write')):
        data['answer'] = q['answer']
    if phase=='bet':
        data['myBet'] = g['bets'].get(token)
    return data

