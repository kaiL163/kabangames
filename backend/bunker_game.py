"""«Бункер»: a catastrophe, a bunker with too few places and a vote over who stays outside.

Hidden traits never leave the server until their owner reveals them (or the game ends).
"""
import random
import secrets
import time

try:
    from . import bunker_cards as cards
except ImportError:
    import bunker_cards as cards

TRAITS = [('biology', 'Пол и возраст'), ('body', 'Телосложение'), ('character', 'Черта характера'),
          ('profession', 'Профессия'), ('health', 'Здоровье'), ('hobby', 'Хобби'), ('phobia', 'Фобия'),
          ('inventory', 'Крупный инвентарь'), ('baggage', 'Рюкзак'), ('fact', 'Доп. сведение')]
TRAIT_KEYS = [key for key, _ in TRAITS]
LABELS = dict(TRAITS)
ROUNDS = 5
PER_ROUND = 2  # ten traits over five rounds
SPECIALS_EACH = 2
MIN_PLAYERS, MAX_PLAYERS = 4, 16
REVEAL_SECONDS = {1: 120}
REVEAL_DEFAULT = 90
DISCUSS_SECONDS = 180
VOTE_SECONDS = 60
DEFENSE_SECONDS = 30  # per player in a tie
EXILE_SECONDS = 12
FEATURES = 5
SPECIAL_PHASES = ('reveal', 'discuss', 'vote', 'defense', 'revote')
HOST_TIMERS = (15, 30, 60)


def players(room):
    return {room['host']: room['host_name'], **{key: player['name'] for key, player in room['players'].items()}}


def years(age):
    if age % 10 == 1 and age % 100 != 11:
        return f'{age} год'
    if age % 10 in (2, 3, 4) and age % 100 not in (12, 13, 14):
        return f'{age} года'
    return f'{age} лет'


def places_word(n):
    return 'место' if n % 10 == 1 and n % 100 != 11 else 'места' if n % 10 in (2, 3, 4) and n % 100 not in (12, 13, 14) else 'мест'


def deal_card(decks, key, values):
    if not decks.get(key):
        decks[key] = random.sample(range(len(values)), len(values))
    return values[decks[key].pop()]


def biology():
    woman = random.random() < .5
    age = random.choice([random.randint(18, 35), random.randint(18, 50), random.randint(25, 70), random.randint(60, 90)])
    stage = ('молодая' if woman else 'молодой') if age <= 30 else ('взрослая' if woman else 'взрослый') if age <= 55 \
        else ('пожилая' if woman else 'пожилой') if age <= 75 else ('старая' if woman else 'старый')
    gender = 'Женщина' if woman else 'Мужчина'
    return dict(text=f'{gender}, {years(age)} ({stage})', gender=gender, age=age)


def new_trait(decks, key):
    """A fresh card for one trait; also used when the host replaces a trait."""
    if key == 'biology':
        return biology()
    if key == 'body':
        return dict(text=f"{random.choice(cards.BODY)} (рост {random.randint(150, 205)} см)")
    if key == 'profession':
        name, tag = deal_card(decks, 'profession', cards.PROFESSIONS)
        return dict(text=f'{name} ({random.choice(cards.LEVELS)})', tag=tag)
    if key == 'health':
        name, tag, degree = deal_card(decks, 'health', cards.HEALTH)
        return dict(text=f'{name} ({random.choice(cards.DEGREES)})' if degree else name, tag=tag)
    if key == 'hobby':
        return dict(text=f"{deal_card(decks, 'hobby', cards.HOBBIES)} ({random.choice(cards.HOBBY_LEVELS)})")
    source = {'character': cards.CHARACTERS, 'phobia': cards.PHOBIAS, 'inventory': cards.INVENTORY,
              'baggage': cards.BAGGAGE, 'fact': cards.FACTS}[key]
    return dict(text=deal_card(decks, key, source))


def schedule(count, places, first=1):
    """Kicks per round: none in round one, the rest spread so the last rounds are the hardest."""
    rounds = [0] * ROUNDS
    voting = list(range(max(1, first), ROUNDS))
    for index in range(max(0, count - places)):
        rounds[voting[len(voting) - 1 - index % len(voting)]] += 1
    return rounds


def catastrophe(exclude=None):
    options = [item for item in cards.CATASTROPHES if item[0] != exclude]
    title, text, outside = random.choice(options)
    return dict(title=title, text=text, outside=outside, population=random.randint(8, 900) * 1_000_000 + random.randint(0, 999_999))


def start(room, rounds=None):
    roster = players(room)
    if not MIN_PLAYERS <= len(roster) <= MAX_PLAYERS:
        raise ValueError(f'Для «Бункера» нужно от {MIN_PLAYERS} до {MAX_PLAYERS} игроков')
    decks = {}
    places = len(roster) // 2
    game = {
        'id': 'bunker', 'title': 'Бункер', 'instance': secrets.token_urlsafe(12), 'round': 1, 'total_rounds': ROUNDS,
        'scores': {}, 'eligible': roster, 'order': list(roster), 'alive': list(roster), 'decks': decks,
        'ids': {token: secrets.token_urlsafe(8) for token in roster}, 'catastrophe': catastrophe(),
        'bunker': dict(size=random.randrange(40, 320, 4), time=random.choice(cards.BUNKER_TIMES), food=random.choice(cards.BUNKER_FOOD),
                       about=f"Построен {years(random.choice(cards.BUNKER_AGES))} назад. {random.choice(cards.BUNKER_STATES)} "
                             f"{random.choice(cards.BUNKER_PLACES)} {random.choice(cards.BUNKER_ROOMS)}",
                       features=random.sample(cards.BUNKER_FEATURES, FEATURES)),
        'features_open': 1, 'places': places, 'schedule': schedule(len(roster), places), 'kicked': [],
        'cards': {}, 'revealed': {}, 'special': {}, 'votes': {}, 'candidates': None, 'immune': [], 'double': [],
        'log': [], 'chat': [], 'early': [], 'reveal_done': {}, 'winners': [],
    }
    for token in roster:
        game['cards'][token] = {key: new_trait(decks, key) for key in TRAIT_KEYS}
        game['revealed'][token] = []
        game['special'][token] = [dict(id=kind, used=False) for kind in random.sample(list(cards.SPECIALS), SPECIALS_EACH)]
        game['scores'][token] = dict(name=roster[token], score=0)
    room['party'] = game
    note(game, f"Катастрофа: {game['catastrophe']['title']}. В бункере {places} {places_word(places)} на {len(roster)} человек.", 'alarm')
    begin_reveal(game)


def note(game, text, tone=None):
    game['log'].append(dict(id=secrets.token_hex(6), text=text, tone=tone))
    del game['log'][:-80]


def required(game):
    return PER_ROUND


def begin_reveal(game):
    game.update(phase='reveal', reveal_done={}, early=[], immune=[], double=[], votes={}, candidates=None,
                deadline=time.time() + REVEAL_SECONDS.get(game['round'], REVEAL_DEFAULT))
    game['features_open'] = max(game['features_open'], min(FEATURES, game['round']))


def hidden_of(game, token):
    return [trait for trait in TRAIT_KEYS if trait not in game['revealed'][token]]


def reveal(game, token, key):
    hidden = hidden_of(game, token)
    if key not in hidden:
        raise ValueError('Эта характеристика уже открыта')
    if 'profession' in hidden and key != 'profession':
        raise ValueError('Сначала открой профессию')
    game['revealed'][token].append(key)
    game['reveal_done'][token] = game['reveal_done'].get(token, 0) + 1
    note(game, f"{game['eligible'][token]} открывает «{LABELS[key]}»: {game['cards'][token][key]['text']}.", 'reveal')


def auto_reveal(game):
    for token in game['alive']:
        while game['reveal_done'].get(token, 0) < required(game) and (hidden := hidden_of(game, token)):
            reveal(game, token, 'profession' if 'profession' in hidden else random.choice(hidden))


def kicks_left(game):
    return game['schedule'][game['round'] - 1]


def begin_vote(game, candidates=None):
    game.update(phase='revote' if candidates else 'vote', votes={}, candidates=candidates, early=[],
                deadline=time.time() + VOTE_SECONDS)


def start_discussion(game):
    game.update(phase='discuss', early=[], deadline=time.time() + DISCUSS_SECONDS)


def after_discussion(game):
    if kicks_left(game) > 0 and len(game['alive']) > game['places']:
        begin_vote(game)
    else:
        next_round(game)


def next_round(game):
    if game['round'] >= ROUNDS or len(game['alive']) <= game['places'] and game['round'] > 1:
        finish(game)
        return
    game['round'] += 1
    begin_reveal(game)


def tally(game):
    counts = {}
    for voter, target in game['votes'].items():
        if voter in game['alive'] and target in game['alive'] and target not in game['immune']:
            counts[target] = counts.get(target, 0) + (2 if voter in game['double'] else 1)
    return counts


def close_vote(game):
    counts = tally(game)
    pool = game['candidates'] or [token for token in game['alive'] if token not in game['immune']] or list(game['alive'])
    if counts:
        best = max(counts.values())
        leaders = [token for token, value in counts.items() if value == best]
    else:
        leaders = list(pool)
    if len(leaders) == 1:
        exile(game, leaders[0], counts)
    elif game['phase'] == 'vote':
        names = ', '.join(game['eligible'][token] for token in leaders)
        note(game, f'Ничья: {names}. Каждый получает слово в свою защиту, потом переголосование.', 'tie')
        game.update(phase='defense', candidates=leaders, votes={}, deadline=time.time() + DEFENSE_SECONDS * len(leaders))
    else:
        note(game, 'Снова ничья — решает жребий.', 'tie')
        exile(game, random.choice(leaders), counts)


def exile(game, token, counts):
    game['alive'].remove(token)
    game['schedule'][game['round'] - 1] = max(0, kicks_left(game) - 1)
    votes = counts.get(token, 0)
    game['kicked'].append(dict(token=token, round=game['round'], votes=votes))
    note(game, f"{game['eligible'][token]} остаётся за дверью бункера ({votes} {'голос' if votes == 1 else 'голоса' if 1 < votes < 5 else 'голосов'}).", 'out')
    game.update(phase='exile', exiled=token, candidates=None, votes={}, deadline=time.time() + EXILE_SECONDS)


def after_exile(game):
    if len(game['alive']) <= game['places']:
        finish(game)
    elif kicks_left(game) > 0:
        begin_vote(game)
    else:
        next_round(game)


def verdict(game):
    """Will the group make it? Children, a medic, food and someone who keeps the bunker running."""
    alive = [game['cards'][token] for token in game['alive']]
    fertile = [card for card in alive if 18 <= card['biology']['age'] <= 50 and card['health'].get('tag') != 'infertile']
    genders = {card['biology']['gender'] for card in fertile}
    tags = {card['profession'].get('tag') for card in alive}
    checks = [
        ('Продолжение рода', len(genders) == 2, 'Есть мужчина и женщина, способные завести детей.' if len(genders) == 2
         else 'Некому продолжить род — через поколение бункер опустеет.'),
        ('Медицина', 'med' in tags, 'Есть кому лечить.' if 'med' in tags else 'Ни одного медика: любая болезнь опасна.'),
        ('Еда', 'food' in tags, 'Есть кому добывать и выращивать еду.' if 'food' in tags else 'Никто не умеет добывать еду.'),
        ('Хозяйство бункера', 'tech' in tags or 'safe' in tags, 'Есть кому чинить и защищать бункер.'
         if 'tech' in tags or 'safe' in tags else 'Никто не умеет чинить и защищать бункер.'),
    ]
    passed = sum(ok for _, ok, _ in checks)
    summary = ('Человечество возродится!' if passed == 4 else 'Шансы есть, но будет трудно.' if passed >= 2
               else 'Группа вряд ли переживёт катастрофу.')
    return dict(checks=[dict(title=title, ok=ok, text=text) for title, ok, text in checks], summary=summary, passed=passed)


def finish(game):
    game.update(phase='finished', deadline=None, candidates=None, votes={})
    game['winners'] = list(game['alive'])
    for token in game['alive']:
        game['scores'][token]['score'] += 100
    game['result'] = verdict(game)
    names = ', '.join(game['eligible'][token] for token in game['alive'])
    note(game, f'Дверь бункера закрылась. Внутри: {names}.', 'end')


def update(room):
    game = room['party']
    if game['phase'] == 'finished' or game.get('deadline') is None or time.time() < game['deadline']:
        return
    phase = game['phase']
    if phase == 'reveal':
        auto_reveal(game)
        start_discussion(game)
    elif phase == 'discuss':
        after_discussion(game)
    elif phase in ('vote', 'revote'):
        close_vote(game)
    elif phase == 'defense':
        begin_vote(game, game['candidates'])
    elif phase == 'exile':
        after_exile(game)


def reveal_finished(game):
    if all(game['reveal_done'].get(token, 0) >= required(game) or not hidden_of(game, token) for token in game['alive']):
        start_discussion(game)


def target_of(game, value, alive=True):
    target = next((token for token, pid in game['ids'].items() if pid == value), None)
    if target is None or alive and target not in game['alive']:
        raise ValueError('Выбери игрока, который ещё в игре')
    return target


def use_special(game, token, value):
    """value is «index» or «index:player id» — which of the two special cards and on whom."""
    index, _, target_id = (value or '0').partition(':')
    try:
        special = game['special'][token][int(index)]
    except (ValueError, IndexError):
        raise ValueError('Такой особой карты нет')
    if special['used']:
        raise ValueError('Эта особая карта уже сыграна')
    kind = special['id']
    name, _, needs_target = cards.SPECIALS[kind]
    target = target_of(game, target_id) if needs_target else None
    me = game['eligible'][token]
    phase = game['phase']
    if kind in ('double_vote', 'revote') and phase not in ('vote', 'revote'):
        raise ValueError('Эту карту можно сыграть только во время голосования')
    if kind in ('swap_health', 'swap_baggage', 'expose') and target == token:
        raise ValueError('Выбери другого игрока')
    if kind == 'double_vote':
        game['double'].append(token)
        text = f'{me} играет «{name}»: его голос считается за два.'
    elif kind == 'immunity':
        game['immune'].append(token)
        text = f'{me} играет «{name}»: до конца раунда против него голосовать нельзя.'
    elif kind in ('swap_health', 'swap_baggage'):
        key = 'health' if kind == 'swap_health' else 'baggage'
        mine, theirs = game['cards'][token], game['cards'][target]
        mine[key], theirs[key] = theirs[key], mine[key]
        for who in (token, target):
            if key not in game['revealed'][who]:
                game['revealed'][who].append(key)
        other = game['eligible'][target]
        text = f"{me} играет «{name}» с игроком {other}: теперь у {me} — {mine[key]['text']}, у {other} — {theirs[key]['text']}."
    elif kind == 'expose':
        hidden = hidden_of(game, target)
        if not hidden:
            raise ValueError('У этого игрока всё уже открыто')
        key = random.choice(hidden)
        game['revealed'][target].append(key)
        text = f"{me} играет «{name}»: у {game['eligible'][target]} открыто «{LABELS[key]}» — {game['cards'][target][key]['text']}."
    elif kind == 'heal':
        game['cards'][target]['health'] = dict(text='Полностью здоров', tag=None)
        if 'health' not in game['revealed'][target]:
            game['revealed'][target].append('health')
        text = f"{me} играет «{name}»: {game['eligible'][target]} теперь полностью здоров."
    elif kind == 'new_profession':
        game['cards'][token]['profession'] = new_trait(game['decks'], 'profession')
        shown = 'profession' in game['revealed'][token]
        text = f"{me} играет «{name}»" + (f": новая профессия — {game['cards'][token]['profession']['text']}." if shown else ' и меняет профессию.')
    elif kind == 'revote':
        begin_vote(game, game['candidates'] if phase == 'revote' else None)
        text = f'{me} играет «{name}»: голосование начинается заново.'
    else:  # bunker_scout
        if game['features_open'] >= FEATURES:
            raise ValueError('Все особенности бункера уже известны')
        game['features_open'] += 1
        text = f"{me} играет «{name}»: в бункере есть {game['bunker']['features'][game['features_open'] - 1].lower()}."
    special['used'] = True
    note(game, text, 'special')


def reschedule(game):
    """After the host changes the number of places, spread the remaining kicks over the rounds still to come."""
    rest = max(0, len(game['alive']) - game['places'])
    current = game['round'] - 1
    open_now = game['phase'] in ('vote', 'revote', 'defense') or game['phase'] in ('reveal', 'discuss') and game['round'] > 1
    rounds = list(range(current if open_now else current + 1, ROUNDS)) or [current]
    plan = [game['schedule'][i] if i < current else 0 for i in range(ROUNDS)]
    for index in range(rest):
        plan[rounds[len(rounds) - 1 - index % len(rounds)]] += 1
    game['schedule'] = plan


def host_action(room, game, kind, value):
    now = time.time()
    if kind == 'host_timer':
        seconds = int(value) if str(value).isdigit() else 0
        if seconds not in HOST_TIMERS or game.get('deadline') is None:
            raise ValueError('Таймер: 15, 30 или 60 секунд')
        game['deadline'] = now + seconds
        note(game, f'Ведущий ставит таймер на {seconds} секунд.', 'host')
    elif kind == 'host_vote':
        if game['phase'] not in ('reveal', 'discuss'):
            raise ValueError('Голосование начинается после раскрытия и обсуждения')
        if game['phase'] == 'reveal':
            auto_reveal(game)
        if game['schedule'][game['round'] - 1] == 0:
            game['schedule'][game['round'] - 1] = 1
            later = next((i for i in range(ROUNDS - 1, game['round'] - 1, -1) if game['schedule'][i] > 0), None)
            if later is not None:
                game['schedule'][later] -= 1
        begin_vote(game)
        note(game, 'Ведущий начинает голосование.', 'host')
    elif kind == 'host_no_exile':
        if game['phase'] not in ('vote', 'revote', 'defense', 'discuss', 'reveal'):
            raise ValueError('Сейчас нечего завершать')
        if game['phase'] == 'reveal':
            auto_reveal(game)
        game['schedule'][game['round'] - 1] = 0
        note(game, 'Ведущий завершает круг без изгнания.', 'host')
        next_round(game)
    elif kind == 'host_places':
        step = 1 if value == '+' else -1
        places = game['places'] + step
        if not 1 <= places < len(game['eligible']):
            raise ValueError('Мест должно быть от 1 до числа игроков минус один')
        game['places'] = places
        reschedule(game)
        note(game, f'Ведущий меняет число мест: теперь в бункере {places} {places_word(places)}.', 'host')
    elif kind == 'host_catastrophe':
        game['catastrophe'] = catastrophe(game['catastrophe']['title'])
        note(game, f"Ведущий меняет катастрофу: {game['catastrophe']['title']}.", 'alarm')
    elif kind == 'host_reroll':
        pid, _, key = value.partition(':')
        target = target_of(game, pid, alive=False)
        if key not in TRAIT_KEYS:
            raise ValueError('Выбери характеристику')
        game['cards'][target][key] = new_trait(game['decks'], key)
        shown = key in game['revealed'][target]
        note(game, f"Ведущий меняет «{LABELS[key]}» игроку {game['eligible'][target]}" +
             (f": теперь — {game['cards'][target][key]['text']}." if shown else '.'), 'host')
    elif kind == 'host_restart':
        start(room)
    else:
        raise ValueError('Неизвестное действие ведущего')


def action(room, token, kind, value=''):
    update(room)
    game = room['party']
    phase = game['phase']
    if token not in game['eligible']:
        raise ValueError('Ты присоединишься в следующей игре')
    if kind == 'chat':
        text = value.strip()
        if not text or len(text) > 400:
            raise ValueError('Сообщение: от 1 до 400 символов')
        game['chat'].append(dict(id=secrets.token_hex(6), name=game['eligible'][token], text=text))
        del game['chat'][:-100]
        return
    if kind.startswith('host_'):
        if token != room['host']:
            raise ValueError('Это может только ведущий')
        if phase == 'finished' and kind != 'host_restart':
            raise ValueError('Игра окончена — можно начать заново')
        host_action(room, game, kind, value)
        return
    if kind == 'skip' and token == room['host']:
        next_from_host(room)
        return
    if token not in game['alive']:
        raise ValueError('Ты уже за дверью бункера — можно смотреть и общаться в чате')
    if kind == 'reveal' and phase == 'reveal':
        if game['reveal_done'].get(token, 0) >= required(game):
            raise ValueError('В этом раунде ты уже открыл всё, что нужно')
        reveal(game, token, value)
        reveal_finished(game)
        return
    if kind == 'special' and phase in SPECIAL_PHASES:
        use_special(game, token, value)
        return
    if kind == 'early' and phase == 'discuss':
        # The vote starts early once more than half of those inside agree.
        if token in game['early']:
            game['early'].remove(token)
        else:
            game['early'].append(token)
        if len(game['early']) > len(game['alive']) // 2:
            after_discussion(game)
        return
    if kind == 'vote' and phase in ('vote', 'revote'):
        target = target_of(game, value)
        if target == token:
            raise ValueError('За себя голосовать нельзя')
        if target in game['immune']:
            raise ValueError('У этого игрока иммунитет')
        if game['candidates'] and target not in game['candidates']:
            raise ValueError('Переголосование идёт только между лидерами')
        # The vote can change until everyone has voted.
        game['votes'][token] = target
        if set(game['alive']) <= set(game['votes']):
            close_vote(game)
        return
    raise ValueError('Сейчас это действие недоступно')


def next_from_host(room):
    """The host's «Дальше» button: end the current timer now."""
    game = room['party']
    if game['phase'] == 'finished':
        raise ValueError('Игра окончена')
    game['deadline'] = time.time() - 1
    update(room)


def specials_view(game, who, full):
    return [dict(name=cards.SPECIALS[item['id']][0], text=cards.SPECIALS[item['id']][1]) if item['used'] or full else None
            for item in game['special'][who]]


def view(room, token):
    update(room)
    game = room['party']
    phase = game['phase']
    over = phase == 'finished'
    counts = tally(game) if phase in ('vote', 'revote') else {}
    bunker = game['bunker']
    result = {
        'game_id': 'bunker', 'title': 'Бункер', 'instance': game['instance'], 'round': game['round'], 'total': ROUNDS,
        'phase': phase, 'eligible': token in game['eligible'], 'alive': token in game['alive'],
        'remaining': None if game.get('deadline') is None else max(0, int(game['deadline'] - time.time() + .999)),
        'catastrophe': game['catastrophe'],
        'bunker': {**{key: bunker.get(key, '') for key in ('size', 'time', 'food', 'about')},
                   'features': bunker['features'][:FEATURES if over else game['features_open']], 'hidden': 0 if over else FEATURES - game['features_open']},
        'places': game['places'], 'inside': len(game['alive']), 'total_players': len(game['eligible']), 'kicks_round': max(0, kicks_left(game)),
        'traits': [dict(key=key, label=label) for key, label in TRAITS],
        'required': required(game), 'done': game['reveal_done'].get(token, 0),
        'early': len(game['early']), 'early_needed': len(game['alive']) // 2 + 1, 'my_early': token in game['early'],
        'votes_count': len([voter for voter in game['votes'] if voter in game['alive']]),
        'my_vote': game['ids'].get(game['votes'].get(token)), 'candidates': [game['ids'][t] for t in game['candidates'] or []],
        'log': game['log'], 'chat': game['chat'], 'host': token == room['host'], 'host_timers': list(HOST_TIMERS),
        'exiled': game['eligible'].get(game.get('exiled')) if phase == 'exile' else None,
        'scores': sorted(game['scores'].values(), key=lambda value: -value['score']),
    }
    result['players'] = [dict(
        id=game['ids'][who], number=index + 1, name=game['eligible'][who], me=who == token, alive=who in game['alive'],
        card={key: game['cards'][who][key]['text'] for key in (TRAIT_KEYS if over else game['revealed'][who])},
        revealed=len(game['revealed'][who]),
        done=game['reveal_done'].get(who, 0) >= required(game) if phase == 'reveal' else None,
        voted=who in game['votes'] if phase in ('vote', 'revote') else None,
        votes=counts.get(who, 0), immune=who in game['immune'], double=who in game['double'],
        specials=specials_view(game, who, over),
        kicked_round=next((item['round'] for item in game['kicked'] if item['token'] == who), None),
    ) for index, who in enumerate(game['order'])]
    if token in game['eligible']:
        result['me'] = dict(
            card=[dict(key=key, label=label, text=game['cards'][token][key]['text'], open=key in game['revealed'][token]) for key, label in TRAITS],
            specials=[dict(index=i, name=cards.SPECIALS[item['id']][0], text=cards.SPECIALS[item['id']][1], target=cards.SPECIALS[item['id']][2],
                           used=item['used'], timing='vote' if item['id'] in ('double_vote', 'revote') else 'any', heal=item['id'] == 'heal')
                      for i, item in enumerate(game['special'][token])])
    if over:
        result['result'] = game['result']
        result['survivors'] = [game['eligible'][who] for who in game['alive']]
    return result
