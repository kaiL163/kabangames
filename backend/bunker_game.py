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

TRAITS = [('profession', 'Профессия'), ('biology', 'Биология'), ('health', 'Здоровье'), ('hobby', 'Хобби'),
          ('phobia', 'Фобия'), ('character', 'Характер'), ('fact', 'Факт'), ('baggage', 'Багаж')]
TRAIT_KEYS = [key for key, _ in TRAITS]
ROUNDS = 5
MIN_PLAYERS, MAX_PLAYERS = 4, 16
REVEAL_SECONDS = {1: 90}
REVEAL_DEFAULT = 60
DISCUSS_SECONDS = 180
VOTE_SECONDS = 60
DEFENSE_SECONDS = 30  # per player in a tie
EXILE_SECONDS = 12
FEATURES = 5
SPECIAL_PHASES = ('reveal', 'discuss', 'vote', 'defense', 'revote')


def players(room):
    return {room['host']: room['host_name'], **{key: player['name'] for key, player in room['players'].items()}}


def years(age):
    if age % 10 == 1 and age % 100 != 11:
        return f'{age} год'
    if age % 10 in (2, 3, 4) and age % 100 not in (12, 13, 14):
        return f'{age} года'
    return f'{age} лет'


def deal_card(decks, key, values):
    if not decks.get(key):
        decks[key] = random.sample(range(len(values)), len(values))
    return values[decks[key].pop()]


def biology():
    gender = random.choice(['Мужчина', 'Женщина'])
    age = random.choice([random.randint(18, 35), random.randint(18, 50), random.randint(25, 70), random.randint(60, 90)])
    return dict(text=f'{gender}, {years(age)}', gender=gender, age=age)


def schedule(count, places):
    """Kicks per round: zero in the first rounds, the rest spread so the last rounds are the hardest."""
    kicks = count - places
    rounds = [0] * ROUNDS
    voting = list(range(1, ROUNDS))  # round 1 is for getting to know each other
    for index in range(kicks):
        rounds[voting[len(voting) - 1 - index % len(voting)]] += 1
    return rounds


def start(room, rounds=None):
    roster = players(room)
    if not MIN_PLAYERS <= len(roster) <= MAX_PLAYERS:
        raise ValueError(f'Для «Бункера» нужно от {MIN_PLAYERS} до {MAX_PLAYERS} игроков')
    decks = {}
    title, text, outside = random.choice(cards.CATASTROPHES)
    places = len(roster) // 2
    game = {
        'id': 'bunker', 'title': 'Бункер', 'instance': secrets.token_urlsafe(12), 'round': 1, 'total_rounds': ROUNDS,
        'scores': {}, 'eligible': roster, 'order': list(roster), 'alive': list(roster), 'decks': decks,
        'ids': {token: secrets.token_urlsafe(8) for token in roster},
        'catastrophe': dict(title=title, text=text, outside=outside),
        'bunker': dict(size=random.randrange(40, 320, 10), time=random.choice(cards.BUNKER_TIMES),
                       food=random.choice(cards.BUNKER_FOOD), features=random.sample(cards.BUNKER_FEATURES, FEATURES)),
        'features_open': 1, 'places': places, 'schedule': schedule(len(roster), places), 'kicked': [],
        'cards': {}, 'revealed': {}, 'special': {}, 'votes': {}, 'candidates': None, 'immune': [], 'double': [],
        'log': [], 'chat': [], 'early': [], 'reveal_done': {}, 'winners': [],
    }
    specials = random.sample(list(cards.SPECIALS), len(cards.SPECIALS))
    for index, token in enumerate(roster):
        profession, tag = deal_card(decks, 'profession', cards.PROFESSIONS)
        health, health_tag = deal_card(decks, 'health', cards.HEALTH)
        game['cards'][token] = dict(
            profession=dict(text=profession, tag=tag),
            biology=biology(), health=dict(text=health, tag=health_tag),
            hobby=dict(text=deal_card(decks, 'hobby', cards.HOBBIES)), phobia=dict(text=deal_card(decks, 'phobia', cards.PHOBIAS)),
            character=dict(text=deal_card(decks, 'character', cards.CHARACTERS)), fact=dict(text=deal_card(decks, 'fact', cards.FACTS)),
            baggage=dict(text=deal_card(decks, 'baggage', cards.BAGGAGE)))
        game['revealed'][token] = []
        game['special'][token] = dict(id=specials[index % len(specials)], used=False)
        game['scores'][token] = dict(name=roster[token], score=0)
    room['party'] = game
    note(game, f"Катастрофа: {title}. В бункере {places} {'место' if places == 1 else 'места' if places < 5 else 'мест'} на {len(roster)} человек.", 'alarm')
    begin_reveal(game)


def note(game, text, tone=None):
    game['log'].append(dict(id=secrets.token_hex(6), text=text, tone=tone))
    del game['log'][:-60]


def required(game):
    """Round 1: profession and one more trait. Later rounds: one trait."""
    return 2 if game['round'] == 1 else 1


def begin_reveal(game):
    game.update(phase='reveal', reveal_done={}, early=[], immune=[], double=[], votes={}, candidates=None,
                deadline=time.time() + REVEAL_SECONDS.get(game['round'], REVEAL_DEFAULT))
    game['features_open'] = max(game['features_open'], min(FEATURES, game['round']))


def reveal(game, token, key):
    hidden = [trait for trait in TRAIT_KEYS if trait not in game['revealed'][token]]
    if key not in hidden:
        raise ValueError('Эта характеристика уже открыта')
    if 'profession' in hidden and key != 'profession':
        raise ValueError('Сначала открой профессию')
    game['revealed'][token].append(key)
    done = game['reveal_done'].get(token, 0) + 1
    game['reveal_done'][token] = done
    label = dict(TRAITS)[key]
    note(game, f"{game['eligible'][token]} открывает «{label}»: {game['cards'][token][key]['text']}.", 'reveal')


def auto_reveal(game):
    for token in game['alive']:
        while game['reveal_done'].get(token, 0) < required(game):
            hidden = [trait for trait in TRAIT_KEYS if trait not in game['revealed'][token]]
            if not hidden:
                break
            reveal(game, token, 'profession' if 'profession' in hidden else random.choice(hidden))


def kicks_left(game):
    return game['schedule'][game['round'] - 1]


def begin_vote(game, candidates=None):
    game.update(phase='revote' if candidates else 'vote', votes={}, candidates=candidates, early=[],
                deadline=time.time() + VOTE_SECONDS)


def after_discussion(game):
    if kicks_left(game) > 0 and len(game['alive']) > game['places']:
        begin_vote(game)
    else:
        next_round(game)


def next_round(game):
    if game['round'] >= ROUNDS or len(game['alive']) <= game['places']:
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
    pool = game['candidates'] or [token for token in game['alive'] if token not in game['immune']]
    if not pool:
        pool = list(game['alive'])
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
        chosen = random.choice(leaders)
        note(game, f'Снова ничья — решает жребий.', 'tie')
        exile(game, chosen, counts)


def exile(game, token, counts):
    game['alive'].remove(token)
    game['schedule'][game['round'] - 1] -= 1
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
        game.update(phase='discuss', early=[], deadline=time.time() + DISCUSS_SECONDS)
    elif phase == 'discuss':
        after_discussion(game)
    elif phase in ('vote', 'revote'):
        close_vote(game)
    elif phase == 'defense':
        begin_vote(game, game['candidates'])
    elif phase == 'exile':
        after_exile(game)


def reveal_finished(game):
    if all(game['reveal_done'].get(token, 0) >= required(game) for token in game['alive']):
        game.update(phase='discuss', early=[], deadline=time.time() + DISCUSS_SECONDS)


def target_of(game, value):
    target = next((token for token, pid in game['ids'].items() if pid == value), None)
    if target is None or target not in game['alive']:
        raise ValueError('Выбери игрока, который ещё в игре')
    return target


def use_special(game, token, value):
    special = game['special'][token]
    if special['used']:
        raise ValueError('Особая карта уже использована')
    kind = special['id']
    name, _, needs_target = cards.SPECIALS[kind]
    target = target_of(game, value) if needs_target else None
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
        text = (f"{me} играет «{name}» с игроком {game['eligible'][target]}: теперь у {me} — {mine[key]['text']}, "
                f"у {game['eligible'][target]} — {theirs[key]['text']}.")
    elif kind == 'expose':
        hidden = [trait for trait in TRAIT_KEYS if trait not in game['revealed'][target]]
        if not hidden:
            raise ValueError('У этого игрока всё уже открыто')
        key = random.choice(hidden)
        game['revealed'][target].append(key)
        text = f"{me} играет «{name}»: у {game['eligible'][target]} открыто «{dict(TRAITS)[key]}» — {game['cards'][target][key]['text']}."
    elif kind == 'heal':
        game['cards'][target]['health'] = dict(text='Полностью здоров', tag=None)
        if 'health' not in game['revealed'][target]:
            game['revealed'][target].append('health')
        text = f"{me} играет «{name}»: {game['eligible'][target]} теперь полностью здоров."
    elif kind == 'new_profession':
        profession, tag = deal_card(game['decks'], 'profession', cards.PROFESSIONS)
        game['cards'][token]['profession'] = dict(text=profession, tag=tag)
        shown = 'profession' in game['revealed'][token]
        text = f"{me} играет «{name}»" + (f': новая профессия — {profession}.' if shown else ' и меняет профессию.')
    elif kind == 'revote':
        begin_vote(game, game['candidates'] if phase == 'revote' else None)
        text = f'{me} играет «{name}»: голосование начинается заново.'
    elif kind == 'bunker_scout':
        if game['features_open'] >= FEATURES:
            raise ValueError('Все особенности бункера уже известны')
        game['features_open'] += 1
        text = f"{me} играет «{name}»: в бункере есть {game['bunker']['features'][game['features_open'] - 1].lower()}."
    special['used'] = True
    note(game, text, 'special')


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
    if token not in game['alive'] and kind != 'skip':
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
    if kind == 'skip' and token == room['host']:
        game['deadline'] = time.time() - 1
        update(room)
        return
    raise ValueError('Сейчас это действие недоступно')


def next_from_host(room):
    """The host's «Дальше» button: end the current timer now."""
    game = room['party']
    if game['phase'] == 'finished':
        raise ValueError('Игра окончена')
    game['deadline'] = time.time() - 1
    update(room)


def public_card(game, token, full):
    shown = TRAIT_KEYS if full else game['revealed'][token]
    return {key: game['cards'][token][key]['text'] for key in shown}


def view(room, token):
    update(room)
    game = room['party']
    phase = game['phase']
    over = phase == 'finished'
    counts = tally(game) if phase in ('vote', 'revote') else {}
    result = {
        'game_id': 'bunker', 'title': 'Бункер', 'instance': game['instance'], 'round': game['round'], 'total': ROUNDS,
        'phase': phase, 'eligible': token in game['eligible'], 'alive': token in game['alive'],
        'remaining': None if game.get('deadline') is None else max(0, int(game['deadline'] - time.time() + .999)),
        'catastrophe': game['catastrophe'],
        'bunker': {**{key: game['bunker'][key] for key in ('size', 'time', 'food')},
                   'features': game['bunker']['features'][:FEATURES if over else game['features_open']], 'hidden': 0 if over else FEATURES - game['features_open']},
        'places': game['places'], 'inside': len(game['alive']), 'kicks_round': max(0, kicks_left(game)),
        'traits': [dict(key=key, label=label) for key, label in TRAITS],
        'required': required(game), 'done': game['reveal_done'].get(token, 0),
        'early': len(game['early']), 'early_needed': len(game['alive']) // 2 + 1, 'my_early': token in game['early'],
        'votes_count': len([voter for voter in game['votes'] if voter in game['alive']]),
        'my_vote': game['ids'].get(game['votes'].get(token)), 'candidates': [game['ids'][t] for t in game['candidates'] or []],
        'log': game['log'], 'chat': game['chat'], 'host': token == room['host'],
        'exiled': game['eligible'].get(game.get('exiled')) if phase == 'exile' else None,
        'scores': sorted(game['scores'].values(), key=lambda value: -value['score']),
    }
    result['players'] = [dict(
        id=game['ids'][who], name=game['eligible'][who], me=who == token, alive=who in game['alive'],
        card=public_card(game, who, over), revealed=len(game['revealed'][who]),
        done=game['reveal_done'].get(who, 0) >= required(game) if phase == 'reveal' else None,
        voted=who in game['votes'] if phase in ('vote', 'revote') else None,
        votes=counts.get(who, 0), immune=who in game['immune'], double=who in game['double'],
        special=(cards.SPECIALS[game['special'][who]['id']][0] if game['special'][who]['used'] or over else None),
        kicked_round=next((item['round'] for item in game['kicked'] if item['token'] == who), None),
    ) for who in game['order']]
    if token in game['eligible']:
        special = game['special'][token]
        name, text, needs_target = cards.SPECIALS[special['id']]
        result['me'] = dict(
            card=[dict(key=key, label=label, text=game['cards'][token][key]['text'], open=key in game['revealed'][token]) for key, label in TRAITS],
            special=dict(name=name, text=text, target=needs_target, used=special['used'],
                         timing='vote' if special['id'] in ('double_vote', 'revote') else 'any'))
    if over:
        result['result'] = game['result']
        result['survivors'] = [game['eligible'][who] for who in game['alive']]
    return result
