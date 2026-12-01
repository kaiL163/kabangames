"""Rules and public projections for the island game."""
from collections import Counter
from math import atan2, cos, pi, sin, sqrt
import random
import secrets
import time

RESOURCES = ('wood', 'brick', 'wool', 'grain', 'ore')
NAMES = dict(zip(RESOURCES, ('дерево', 'кирпич', 'шерсть', 'зерно', 'руда')))
COST = {
    'road': {'wood': 1, 'brick': 1},
    'home': {'wood': 1, 'brick': 1, 'wool': 1, 'grain': 1},
    'city': {'grain': 2, 'ore': 3},
    'card': {'wool': 1, 'grain': 1, 'ore': 1},
}
LIMIT = {'road': 15, 'home': 5, 'city': 4}
WIN_POINTS = 10
DECK = ['knight'] * 14 + ['roads', 'plenty', 'monopoly'] * 2 + ['point'] * 5
EMOJI = dict(zip(RESOURCES, ('🌲', '🧱', '🐑', '🌾', '🪨')))
CARD_NAMES = {'knight': 'рыцаря', 'roads': '«Две дороги»', 'plenty': '«Два ресурса»', 'monopoly': 'монополию'}
TURN_CHOICES = (0, 60, 90, 120, 180, 300)
DISCARD_SECONDS = 45
MAX_OFFERS = 6


def items_text(items):
    return ' '.join(f'{EMOJI[r]}×{n}' for r, n in items.items() if n) or '—'


def geometry():
    vertices, edges, tiles = [], [], []
    by_point, by_edge = {}, {}
    for r in range(-2, 3):
        for q in range(-2, 3):
            if abs(q+r) > 2:
                continue
            x, y = sqrt(3)*48*(q+r/2), 72*r
            corners = []
            for side in range(6):
                angle = pi*(side/3-1/6)
                point = (round(x+48*cos(angle), 3), round(y+48*sin(angle), 3))
                if point not in by_point:
                    by_point[point] = len(vertices)
                    vertices.append(point)
                corners.append(by_point[point])
            tiles.append({'x': round(x, 3), 'y': y, 'v': corners})
            for i, a in enumerate(corners):
                edge = tuple(sorted((a, corners[(i+1) % 6])))
                if edge not in by_edge:
                    by_edge[edge] = len(edges)
                    edges.append(edge)
    return vertices, edges, tiles


VERTICES, EDGES, TILES = geometry()
NEIGHBORS = [[b if a == i else a for a, b in EDGES if i in (a, b)] for i in range(len(VERTICES))]
INCIDENT = [[e for e, edge in enumerate(EDGES) if i in edge] for i in range(len(VERTICES))]
ADJACENT_TILES = [[i for i, tile in enumerate(TILES) if v in tile['v']] for v in range(len(VERTICES))]
COAST = sorted(
    (e for e, (a, b) in enumerate(EDGES) if len(set(ADJACENT_TILES[a]) & set(ADJACENT_TILES[b])) == 1),
    key=lambda e: atan2(sum(VERTICES[v][1] for v in EDGES[e]), sum(VERTICES[v][0] for v in EDGES[e])),
)


def require(condition, message):
    if not condition:
        raise ValueError(message)


def setup(room, turn_seconds=120):
    room['colonist'] = {'phase': 'lobby', 'instance': secrets.token_hex(12), 'rev': 0, 'bots': 0, 'turn_seconds': turn_seconds}


def configure(game, seconds):
    require(game['phase'] == 'lobby', 'Партия уже идёт.')
    require(seconds in TURN_CHOICES, 'Выбери время хода из списка.')
    game['turn_seconds'] = seconds


def set_deadline(game, seconds=None):
    """A fresh clock for the step that is starting now; 0 turns the clock off."""
    limit = game.get('turn_seconds', 0)
    game['deadline'] = time.time() + (seconds or limit) if limit else None


def start(room):
    game = room['colonist']
    humans = [(room['host'], room['host_name']), *((token, player['name']) for token, player in room['players'].items())]
    require(2 <= len(humans) + game['bots'] <= 4, 'Для партии нужно 2–4 участника вместе с ботами.')
    players = [{'name': name, 'token': token, 'bot': False} for token, name in humans]
    used = {player['name'].casefold() for player in players}
    for seat in range(game['bots']):
        name = f'Бот {seat+1}'
        while name.casefold() in used:
            name += ' ·'
        used.add(name.casefold())
        players.append({'name': name, 'token': None, 'bot': True})
    random.shuffle(players)  # who starts is decided by lot, not by who created the room
    for player in players:
        player.update(hand=dict.fromkeys(RESOURCES, 0), cards=[], knights=0)
    land = ['wood']*4 + ['wool']*4 + ['grain']*4 + ['brick']*3 + ['ore']*3 + ['desert']
    random.shuffle(land)
    numbers = [2, 3, 3, 4, 4, 5, 5, 6, 6, 8, 8, 9, 9, 10, 10, 11, 11, 12]
    numbered = [i for i, resource in enumerate(land) if resource != 'desert']
    for _ in range(120):
        random.shuffle(numbers)
        hot = [i for i, n in zip(numbered, numbers) if n in (6, 8)]
        if all(len(set(TILES[i]['v']) & set(TILES[j]['v'])) < 2 for i in hot for j in hot if i != j):
            break
    values = dict(zip(numbered, numbers))
    port_types = [*RESOURCES, 'any', 'any', 'any', 'any']
    random.shuffle(port_types)
    offset = random.randrange(len(COAST))
    ports = {str(COAST[(offset + (i * len(COAST))//9) % len(COAST)]): item for i, item in enumerate(port_types)}
    order = list(range(len(players)))
    deck = list(DECK)
    random.shuffle(deck)
    game.update(
        phase='setup_home', players=players, tiles=list(zip(land, [values.get(i) for i in range(len(land))])),
        robber=land.index('desert'), ports=ports, bank=dict.fromkeys(RESOURCES, 19), homes={}, roads={},
        order=order + order[::-1], cursor=0, active=0, anchor=None, turn=1, dice=None, deck=deck,
        longest=None, army=None, offers=[], pending={}, winner=None, card_used=False, free=0,
        resume='action', log=[], next_bot=time.time() + .45, auto_turn=None,
    )
    set_deadline(game)
    log(game, f"Жребий: первым ходит {players[0]['name']}.")


def log(game, text, only=None):
    """Public line, or a private one shown only to the listed seats."""
    game['log'] = [*game['log'][-59:], text if only is None else {'text': text, 'only': list(only)}]


def log_for(game, seat):
    return [line if isinstance(line, str) else line['text'] for line in game['log']
            if isinstance(line, str) or seat in line['only'] or game['phase'] == 'finished']


def phase_home(game, vertex, seat):
    homes = game['homes']
    return (str(vertex) not in homes and not any(str(v) in homes for v in NEIGHBORS[vertex])
            and (any(str(e) not in game['roads'] for e in INCIDENT[vertex]) if game['phase'] == 'setup_home'
                 else any(game['roads'].get(str(e)) == seat for e in INCIDENT[vertex])))


def phase_road(game, edge, seat):
    if str(edge) in game['roads']:
        return False
    ends = EDGES[edge]
    if game['phase'] == 'setup_road':
        return game['anchor'] in ends
    for vertex in ends:
        building = game['homes'].get(str(vertex))
        if building:
            if building[0] == seat:
                return True
        elif any(game['roads'].get(str(adjacent)) == seat for adjacent in INCIDENT[vertex]):
            return True
    return False


def can_pay(hand, cost):
    return all(hand[r] >= n for r, n in cost.items())


def transfer(give, receive, amount):
    for r, n in amount.items():
        give[r] -= n
        receive[r] += n


def available(game, seat):
    empty = {'home': [], 'road': [], 'city': [], 'robber': [], 'steal': [], 'card': False}
    if seat is None or game['phase'] == 'lobby' or seat != game['active']:
        return empty
    phase = game['phase']
    own = game['players'][seat]
    homes = game['homes']
    counts = Counter(kind for owner, kind in homes.values() if owner == seat)
    if phase == 'setup_home' or (phase == 'action' and counts['home'] < LIMIT['home'] and can_pay(own['hand'], COST['home'])):
        empty['home'] = [v for v in range(len(VERTICES)) if phase_home(game, v, seat)]
    can_build = phase in ('free_road', 'setup_road') or (phase == 'action' and can_pay(own['hand'], COST['road']))
    if can_build and list(game['roads'].values()).count(seat) < LIMIT['road']:
        empty['road'] = [e for e in range(len(EDGES)) if phase_road(game, e, seat)]
    if phase == 'action' and counts['city'] < LIMIT['city'] and can_pay(own['hand'], COST['city']):
        empty['city'] = [int(v) for v, (owner, kind) in homes.items() if owner == seat and kind == 'home']
    if phase == 'robber':
        empty['robber'] = [i for i in range(len(TILES)) if i != game['robber']]
    if phase == 'steal':
        empty['steal'] = victims(game, seat)
    empty['card'] = phase == 'action' and bool(game['deck']) and can_pay(own['hand'], COST['card'])
    return empty


def victims(game, seat):
    owners = {game['homes'][str(v)][0] for v in TILES[game['robber']]['v'] if str(v) in game['homes']}
    return sorted(i for i in owners if i != seat and sum(game['players'][i]['hand'].values()))


def road_length(game, seat):
    own = {int(e) for e, owner in game['roads'].items() if owner == seat}
    if not own:
        return 0

    def walk(vertex, used):
        building = game['homes'].get(str(vertex))
        if used and building and building[0] != seat:
            return 0
        lengths = []
        for edge in INCIDENT[vertex]:
            if edge in own and edge not in used:
                a, b = EDGES[edge]
                lengths.append(1 + walk(b if a == vertex else a, used | {edge}))
        return max(lengths, default=0)

    return max(walk(vertex, set()) for edge in own for vertex in EDGES[edge])


def bonus(values, minimum, incumbent):
    high = max(values)
    if high < minimum:
        return None
    leaders = [i for i, n in enumerate(values) if n == high]
    return leaders[0] if len(leaders) == 1 else (incumbent if incumbent in leaders else None)


def points(game, seat, hidden=False):
    buildings = sum(2 if kind == 'city' else 1 for owner, kind in game['homes'].values() if owner == seat)
    awards = 2 * ((game['longest'] == seat) + (game['army'] == seat))
    cards = sum(card['kind'] == 'point' for card in game['players'][seat]['cards']) if hidden else 0
    return buildings + awards + cards


def produce(game, number):
    demand = {r: Counter() for r in RESOURCES}
    for i, (r, n) in enumerate(game['tiles']):
        if n != number or i == game['robber']:
            continue
        for vertex in TILES[i]['v']:
            if str(vertex) in game['homes']:
                seat, kind = game['homes'][str(vertex)]
                demand[r][seat] += 2 if kind == 'city' else 1
    gains = {}
    short = []
    for r, seats in demand.items():
        if len(seats) > 1 and sum(seats.values()) > game['bank'][r]:
            short.append(r)
            continue
        for seat, amount in seats.items():
            n = min(amount, game['bank'][r])
            transfer(game['bank'], game['players'][seat]['hand'], {r: n})
            if n:
                gains.setdefault(seat, {})[r] = n
    parts = [f"{game['players'][seat]['name']} {items_text(items)}" for seat, items in sorted(gains.items())]
    log(game, f'Выпало {number}: ' + (' · '.join(parts) if parts else 'никто ничего не получил') + '.')
    if short:
        log(game, 'В банке не хватило: ' + ' '.join(EMOJI[r] for r in short) + ' — этот ресурс никому не выдан.')


def rate(game, seat, resource):
    owned = {int(v) for v, (owner, _) in game['homes'].items() if owner == seat}
    ports = [value for edge, value in game['ports'].items() if owned.intersection(EDGES[int(edge)])]
    return 2 if resource in ports else 3 if 'any' in ports else 4


def clean_items(raw):
    items = {r: int(n) for r, n in (raw or {}).items() if r in RESOURCES and int(n) > 0}
    require(all(n <= 19 for n in items.values()), 'Слишком много карт.')
    return items


def prune_offers(game):
    """Offers disappear when the turn moves on or someone can no longer pay for them."""
    alive = []
    for offer in game.get('offers', []):
        if not can_pay(game['players'][offer['from']]['hand'], offer['give']):
            continue
        offer['accepted'] = [i for i in offer['accepted'] if can_pay(game['players'][i]['hand'], offer['take'])]
        alive.append(offer)
    game['offers'] = alive


def recipients(game, offer):
    return [i for i in range(len(game['players'])) if i != offer['from'] and offer['to'] in (None, i)]


def swap(game, offer, partner):
    seller, buyer = game['players'][offer['from']], game['players'][partner]
    require(can_pay(seller['hand'], offer['give']) and can_pay(buyer['hand'], offer['take']), 'Для обмена уже не хватает ресурсов.')
    transfer(seller['hand'], buyer['hand'], offer['give'])
    transfer(buyer['hand'], seller['hand'], offer['take'])
    log(game, f"Обмен: {seller['name']} {items_text(offer['give'])} ⇄ {buyer['name']} {items_text(offer['take'])}.")
    game['offers'] = [o for o in game['offers'] if o['id'] != offer['id']]
    prune_offers(game)


def trade(game, seat, kind, body):
    hand = game['players'][seat]['hand']
    active = game['active']
    if kind == 'bank':
        give, take = body.get('give'), body.get('take')
        require(give in RESOURCES and take in RESOURCES and give != take, 'Выбери разные ресурсы.')
        require(seat == active, 'С банком меняется только активный игрок.')
        price = rate(game, seat, give)
        require(hand[give] >= price and game['bank'][take] > 0, 'Обмен с банком недоступен.')
        transfer(hand, game['bank'], {give: price})
        transfer(game['bank'], hand, {take: 1})
        log(game, f"{game['players'][seat]['name']} меняет в банке {EMOJI[give]}×{price} на {EMOJI[take]}×1.")
        return
    if kind == 'offer':
        give, take = clean_items(body.get('give_items')), clean_items(body.get('take_items'))
        require(give and take, 'Укажи, что отдаёшь и что хочешь получить.')
        require(not set(give) & set(take), 'Один и тот же ресурс не может быть в обеих частях.')
        require(can_pay(hand, give), 'Не хватает ресурсов для предложения.')
        to = body.get('to')
        if seat != active:
            to = active  # other players may only propose to whoever is moving now
        require(to is None or (0 <= to < len(game['players']) and to != seat), 'Выбери, кому предложить.')
        game['offers'] = [o for o in game['offers'] if o['from'] != seat or o['to'] != to]
        require(len(game['offers']) < MAX_OFFERS, 'Слишком много открытых предложений.')
        game['offers'].append({'id': secrets.token_hex(6), 'from': seat, 'to': to, 'give': give, 'take': take,
                               'accepted': [], 'declined': []})
        return
    offer = next((o for o in game['offers'] if o['id'] == body.get('offer_id')), None)
    require(offer is not None, 'Это предложение уже недоступно.')
    if kind == 'cancel':
        require(seat == offer['from'], 'Снять предложение может только его автор.')
        game['offers'].remove(offer)
        return
    if kind == 'confirm':
        partner = body.get('partner')
        require(seat == offer['from'] == active and partner in offer['accepted'], 'Этот игрок не принимал предложение.')
        swap(game, offer, partner)
        return
    require(seat in recipients(game, offer) and seat not in offer['declined'], 'Это предложение адресовано не тебе.')
    if kind == 'decline':
        offer['declined'].append(seat)
        if seat in offer['accepted']:
            offer['accepted'].remove(seat)
        if set(recipients(game, offer)) <= set(offer['declined']):
            game['offers'].remove(offer)
        return
    require(can_pay(hand, offer['take']), 'Не хватает ресурсов для этого обмена.')
    if seat == active:
        swap(game, offer, seat)  # the moving player agrees to a proposal made to them: done at once
    elif seat not in offer['accepted']:
        offer['accepted'].append(seat)  # the moving player then picks one of those who agreed


def play_card(game, seat, body):
    player = game['players'][seat]
    kind = body.get('card')
    card = next((card for card in player['cards'] if card['kind'] == kind and card['turn'] < game['turn']), None)
    require(card is not None and kind != 'point' and not game['card_used'], 'Эту карту пока нельзя сыграть.')
    detail = ''
    if kind == 'plenty':
        resources = body.get('resources', [])
        require(len(resources) == 2 and all(r in RESOURCES for r in resources), 'Выбери два ресурса.')
        amount = Counter(resources)
        require(can_pay(game['bank'], amount), 'В банке недостаточно этих ресурсов.')
        transfer(game['bank'], player['hand'], amount)
        detail = f" и берёт из банка {items_text(amount)}"
    elif kind == 'monopoly':
        resource = body.get('take')
        require(resource in RESOURCES, 'Выбери ресурс.')
        taken = 0
        for i, other in enumerate(game['players']):
            if i != seat:
                taken += other['hand'][resource]
                transfer(other['hand'], player['hand'], {resource: other['hand'][resource]})
        detail = f" на {EMOJI[resource]} и забирает {taken} шт."
    elif kind == 'roads':
        previous = game['phase']
        game['phase'] = 'free_road'
        if not available(game, seat)['road']:
            game['phase'] = previous
            raise ValueError('Нет доступной дороги.')
        game.update(resume=previous, free=2)
    elif kind == 'knight':
        player['knights'] += 1
        game['army'] = bonus([p['knights'] for p in game['players']], 3, game['army'])
        game.update(resume=game['phase'], phase='robber')
    player['cards'].remove(card)
    game['card_used'] = True
    log(game, f"{player['name']} играет {CARD_NAMES[kind]}{detail}.")


def build(game, seat, kind, target):
    require(target in available(game, seat)[kind], 'Здесь сейчас нельзя строить.')
    phase = game['phase']
    if phase == 'action':
        transfer(game['players'][seat]['hand'], game['bank'], COST[kind])
    if kind == 'road':
        game['roads'][str(target)] = seat
    else:
        game['homes'][str(target)] = [seat, kind]
    label = {'road': 'дорогу', 'home': 'поселение', 'city': 'город'}[kind]
    log(game, f"{game['players'][seat]['name']} строит {label}.")
    if phase == 'setup_home':
        if game['cursor'] >= len(game['players']):
            for i in ADJACENT_TILES[target]:
                resource = game['tiles'][i][0]
                if game['bank'].get(resource, 0):
                    transfer(game['bank'], game['players'][seat]['hand'], {resource: 1})
        game.update(phase='setup_road', anchor=target)
    elif phase == 'setup_road':
        cursor = game['cursor'] + 1
        if cursor == len(game['order']):
            game.update(cursor=cursor, active=0, phase='roll')
        else:
            game.update(cursor=cursor, active=game['order'][cursor], phase='setup_home')
        set_deadline(game)
    elif phase == 'free_road':
        game['free'] -= 1
        if not game['free'] or not available(game, seat)['road']:
            game['phase'] = game['resume']
    game['longest'] = bonus([road_length(game, i) for i in range(len(game['players']))], 5, game['longest'])


def move(game, seat, body, auto=False):
    kind, phase = body['action'], game['phase']
    require(seat is not None and phase != 'finished', 'Партия уже закончена.')
    turn_before, active_before = game['turn'], game['active']
    game.setdefault('offers', [])
    game.pop('offer', None)
    player = game['players'][seat]
    hand = player['hand']
    if kind == 'discard':
        pending = game['pending'].get(str(seat))
        counts = body.get('counts') or {}
        require(phase == 'discard' and pending and set(counts) <= set(RESOURCES)
                and sum(counts.values()) == pending and can_pay(hand, counts), 'Выбери нужное количество карт для сброса.')
        transfer(hand, game['bank'], counts)
        del game['pending'][str(seat)]
        log(game, f"{player['name']} сбрасывает {sum(counts.values())} карт.")
        if not game['pending']:
            game['phase'] = 'robber'
            set_deadline(game, 1 if game.get('auto_turn') == game['turn'] else 30)
    elif kind in ('accept', 'decline', 'offer', 'cancel') and seat != game['active']:
        require(phase == 'action', 'Обмен открыт, когда активный игрок бросил кубики.')
        trade(game, seat, kind, body)
    else:
        require(seat == game['active'], 'Сейчас ход другого игрока.')
        if kind in ('home', 'road', 'city'):
            build(game, seat, kind, body.get('target'))
        elif kind == 'roll' and phase == 'roll':
            dice = [random.randint(1, 6), random.randint(1, 6)]
            number = sum(dice)
            game['dice'] = dice
            log(game, f"{player['name']} бросает кубики: {dice[0]} + {dice[1]}.")
            if number == 7:
                totals = [sum(p['hand'].values()) for p in game['players']]
                game['pending'] = {str(i): n//2 for i, n in enumerate(totals) if n > 7}
                game.update(phase='discard' if game['pending'] else 'robber', resume='action')
                log(game, 'Семёрка! ' + ('Игроки с 8+ картами сбрасывают половину.' if game['pending'] else 'Разбойник выходит на охоту.'))
                if game['pending']:
                    set_deadline(game, DISCARD_SECONDS)
            else:
                produce(game, number)
                game['phase'] = 'action'
        elif kind == 'robber' and phase == 'robber':
            require(body.get('target') in available(game, seat)['robber'], 'Выбери другой участок.')
            game['robber'] = body['target']
            game['phase'] = 'steal' if victims(game, seat) else game['resume']
            log(game, f"{player['name']} перемещает разбойника.")
        elif kind == 'steal' and phase == 'steal':
            target = body.get('target')
            require(target in victims(game, seat), 'Здесь нет доступной цели.')
            other = game['players'][target]
            resource = random.choice(list(Counter(other['hand']).elements()))
            transfer(other['hand'], hand, {resource: 1})
            log(game, f"{player['name']} забирает одну карту у {other['name']}.")
            log(game, f"Украдено: {EMOJI[resource]} {NAMES[resource]} ({player['name']} ← {other['name']}).", only=(seat, target))
            game['phase'] = game['resume']
        elif kind in ('bank', 'offer', 'cancel', 'confirm', 'accept', 'decline') and phase == 'action':
            trade(game, seat, kind, body)
        elif kind == 'buy' and available(game, seat)['card']:
            transfer(hand, game['bank'], COST['card'])
            player['cards'].append({'kind': game['deck'].pop(), 'turn': game['turn']})
            log(game, f"{player['name']} покупает карту развития.")
        elif kind == 'play' and phase in ('roll', 'action'):
            play_card(game, seat, body)
        elif kind == 'finish_roads' and phase == 'free_road':
            game.update(phase=game['resume'], free=0)
        elif kind == 'end' and phase == 'action':
            game.update(active=(seat+1) % len(game['players']), turn=game['turn']+1,
                        phase='roll', dice=None, offers=[], card_used=False)
            set_deadline(game)
        else:
            raise ValueError('Это действие сейчас недоступно.')
    if not game['phase'].startswith('setup') and points(game, game['active'], True) >= WIN_POINTS:
        game.update(phase='finished', winner=game['active'], offers=[], deadline=None)
        log(game, f"{game['players'][game['active']]['name']} набирает {WIN_POINTS} очков и побеждает.")
    prune_offers(game)
    # A player who is busy with their turn is never cut off in the middle of it.
    if (not auto and game.get('deadline') and seat == active_before == game['active'] and game['turn'] == turn_before
            and game['phase'] not in ('discard', 'finished')):
        game['deadline'] = max(game['deadline'], time.time() + 15)
    game['rev'] += 1
    game['next_bot'] = time.time() + .45


def seat_for(game, token):
    return next((i for i, p in enumerate(game.get('players', [])) if token is not None and p['token'] == token), None)


def replace_player(game, token):
    if not game or game['phase'] in ('lobby', 'finished'):
        return
    seat = seat_for(game, token)
    if seat is not None:
        game['players'][seat].update(token=None, bot=True)
        game['bots'] += 1
        game['rev'] += 1


def view(room, token):
    game = room.get('colonist')
    if not game:
        return None
    public = {key: game[key] for key in ('phase', 'instance', 'rev', 'bots')}
    public['turn_seconds'] = game.get('turn_seconds', 0)
    public['turn_choices'] = TURN_CHOICES
    public['chat'] = [{k: item[k] for k in ('id', 'name', 'text')} for item in game.get('chat', [])]
    if game['phase'] == 'lobby':
        return public
    seat = seat_for(game, token)
    own = game['players'][seat] if seat is not None else None
    public.update({key: game[key] for key in ('active', 'turn', 'dice', 'bank', 'homes', 'roads', 'robber',
                                              'ports', 'winner', 'longest', 'army', 'cursor')})
    public['log'] = log_for(game, seat)
    public['offers'] = [{k: o[k] for k in ('id', 'from', 'to', 'give', 'take', 'accepted', 'declined')}
                        for o in game.get('offers', []) if seat is not None and (o['from'] == seat or o['to'] in (None, seat))
                        or game['phase'] == 'finished']
    deadline = game.get('deadline')
    public['remaining'] = max(0, int(deadline - time.time() + .999)) if deadline and game['phase'] != 'finished' else None
    public.update(
        players=[{'name': p['name'], 'bot': p['bot'], 'cards': len(p['cards']), 'size': sum(p['hand'].values()), 'knights': p['knights'],
                  'road': road_length(game, i), 'discarding': str(i) in game['pending'],
                  'points': points(game, i, seat == i or game['phase'] == 'finished')}
                 for i, p in enumerate(game['players'])],
        vertices=VERTICES, edges=EDGES,
        tiles=[{**tile, 'resource': r, 'number': n} for tile, (r, n) in zip(TILES, game['tiles'])],
        me=seat, hand=own['hand'] if own else None, deck=len(game['deck']),
        cards=[{'kind': c['kind'], 'ready': c['turn'] < game['turn'] and not game['card_used']} for c in own['cards']] if own else [],
        discard=game['pending'].get(str(seat), 0), pending=len(game['pending']),
        legal=available(game, seat),
        rates={r: rate(game, seat, r) for r in RESOURCES} if own else {},
        cost={**COST, 'buy': COST['card']},
        pieces={kind: cap-(sum(owner == seat for owner in game['roads'].values()) if kind == 'road'
                            else sum(owner == seat and piece == kind for owner, piece in game['homes'].values()))
                for kind, cap in LIMIT.items()} if own else {},
        target=WIN_POINTS,
    )
    return public


def send_chat(game, token, name, text):
    text = text.strip()
    require(bool(text), 'Напиши сообщение.')
    now = time.time()
    previous = game.setdefault('chat_at', {}).get(token, 0)
    require(now-previous >= 1, 'Подожди секунду перед следующим сообщением.')
    game['chat_at'][token] = now
    chat = game.setdefault('chat', [])
    chat.append({'id': secrets.token_hex(8), 'name': name, 'text': text})
    del chat[:-60]


def site_value(game, vertex):
    tiles = [game['tiles'][i] for i in ADJACENT_TILES[vertex]]
    return sum(6-abs(7-n) for _, n in tiles if n) + 2*len({r for r, n in tiles if n})


def bot_turn(game, seat):
    phase = game['phase']
    legal = available(game, seat)
    player = game['players'][seat]
    if phase == 'setup_home':
        target = max(legal['home'], key=lambda v: site_value(game, v))
        return {'action': 'home', 'target': target}
    if phase in ('setup_road', 'free_road', 'action') and legal['road']:
        def route_score(edge):
            a, b = EDGES[edge]
            sites = [v for v in (a, b) if str(v) not in game['homes']
                     and not any(str(n) in game['homes'] for n in NEIGHBORS[v])]
            return max((site_value(game, v) for v in sites), default=0)
        road = max(legal['road'], key=route_score)
        if phase != 'action':
            return {'action': 'road', 'target': road}
    if phase == 'free_road':
        return {'action': 'finish_roads'}
    if phase == 'roll':
        return {'action': 'roll'}
    if phase == 'robber':
        def pressure(index):
            return sum(2 if owner != seat else -4 for v in TILES[index]['v']
                       if (owner := game['homes'].get(str(v), [None])[0]) is not None)
        return {'action': 'robber', 'target': max(legal['robber'], key=pressure)}
    if phase == 'steal':
        return {'action': 'steal', 'target': random.choice(legal['steal'])}
    if phase != 'action':
        return None
    for kind in ('city', 'home'):
        if legal[kind]:
            return {'action': kind, 'target': max(legal[kind], key=lambda v: site_value(game, v))}
    hand = player['hand']
    for card in player['cards']:
        kind = card['kind']
        if card['turn'] >= game['turn'] or game['card_used'] or kind == 'point':
            continue
        if kind == 'roads' and not any(phase_road(game, e, seat) for e in range(len(EDGES))):
            continue
        if kind == 'roads' and list(game['roads'].values()).count(seat) >= LIMIT['road']:
            continue
        if kind == 'plenty':
            stock = [r for r in sorted(RESOURCES, key=hand.get) for _ in range(min(game['bank'][r], 2))]
            if len(stock) >= 2:
                return {'action': 'play', 'card': kind, 'resources': stock[:2]}
        elif kind == 'monopoly':
            return {'action': 'play', 'card': kind, 'take': min(RESOURCES, key=hand.get)}
        else:
            return {'action': 'play', 'card': kind}
    city_count = sum(owner == seat and kind == 'city' for owner, kind in game['homes'].values())
    home_count = sum(owner == seat and kind == 'home' for owner, kind in game['homes'].values())
    goals = ['home', 'city', 'road', 'card']
    goals = [goal for goal in goals if (
        goal == 'city' and home_count and city_count < LIMIT['city']
        or goal == 'home' and home_count < LIMIT['home'] and any(phase_home(game, v, seat) for v in range(len(VERTICES)))
        or goal == 'road' and list(game['roads'].values()).count(seat) < LIMIT['road'] and any(phase_road(game, e, seat) for e in range(len(EDGES)))
        or goal == 'card' and game['deck']
    )]
    goals.sort(key=lambda goal: sum(max(0, n-hand[r]) for r, n in COST[goal].items()))
    for goal in goals:
        if can_pay(hand, COST[goal]):
            if goal == 'road':
                return {'action': 'road', 'target': road}
            if goal == 'card':
                return {'action': 'buy'}
        for wanted, count in COST[goal].items():
            if hand[wanted] >= count or not game['bank'][wanted]:
                continue
            for surplus in RESOURCES:
                if surplus != wanted and hand[surplus]-COST[goal].get(surplus, 0) >= rate(game, seat, surplus):
                    return {'action': 'bank', 'give': surplus, 'take': wanted}
    return {'action': 'end'}


def bot_likes(game, seat, offer):
    """A bot agrees when it gets at least as many cards as it gives and the cards it gives are its spares."""
    hand = game['players'][seat]['hand']
    if not can_pay(hand, offer['take']):
        return False
    gets, gives = sum(offer['give'].values()), sum(offer['take'].values())
    spare = all(hand[r] - n >= 1 for r, n in offer['take'].items())
    wanted = any(hand[r] <= 1 for r in offer['give'])
    return gets >= gives and spare and wanted


def auto_body(game, seat):
    """What happens for a player whose clock ran out: forced steps are made for them, then the turn ends."""
    phase = game['phase']
    if phase == 'action':
        return {'action': 'end'}
    if phase == 'free_road':
        return {'action': 'finish_roads'}
    return bot_turn(game, seat)


def timeout_step(game, bots):
    if game.get('deadline') is None or time.time() < game['deadline'] or game['phase'] in ('lobby', 'finished'):
        return False
    if game['phase'] == 'discard':
        seat = next(int(s) for s in game['pending'])
        hand = game['players'][seat]['hand']
        counts = Counter(random.sample(list(Counter(hand).elements()), game['pending'][str(seat)]))
        log(game, f"{game['players'][seat]['name']} не успел — карты сброшены случайно.")
        move(game, seat, {'action': 'discard', 'counts': dict(counts)}, auto=True)
        return True
    seat = game['active']
    if seat in bots:
        return False
    if game.get('auto_turn') != game['turn']:
        game['auto_turn'] = game['turn']
        log(game, f"У {game['players'][seat]['name']} вышло время — ход доигран автоматически.")
    body = auto_body(game, seat)
    if body is None:
        return False
    move(game, seat, body, auto=True)
    if game['active'] == seat and game['phase'] not in ('finished', 'discard'):
        game['deadline'] = time.time()  # keep finishing the same turn on the next step
    return True


def bot_step(game, eligible=None, *, paced=False):
    if not game or game['phase'] in ('lobby', 'finished'):
        return False
    if paced and time.time() < game['next_bot']:
        return False
    if paced and timeout_step(game, {i for i, p in enumerate(game['players']) if p['bot']}):
        return True
    bots = {i for i, p in enumerate(game['players']) if p['bot']} if eligible is None else eligible
    if game['phase'] == 'discard':
        for seat in sorted(bots):
            if str(seat) in game['pending']:
                hand = game['players'][seat]['hand']
                pool = list(Counter(hand).elements())
                counts = Counter(random.sample(pool, game['pending'][str(seat)]))
                move(game, seat, {'action': 'discard', 'counts': counts})
                return True
    if game['phase'] == 'action':
        for offer in game.get('offers', []):
            for seat in sorted(bots):
                if seat in recipients(game, offer) and seat not in offer['declined'] and seat not in offer['accepted']:
                    move(game, seat, {'action': 'accept' if bot_likes(game, seat, offer) else 'decline', 'offer_id': offer['id']})
                    return True
    if game['active'] in bots:
        body = bot_turn(game, game['active'])
        if body:
            move(game, game['active'], body)
            return True
    return False


def check():
    room = {'host': 'host', 'host_name': 'Ведущий', 'players': {}}
    setup(room)
    game = room['colonist']
    game['bots'] = 3
    start(room)
    for _ in range(2400):
        if game['phase'] == 'finished':
            return f"Полная партия из 4 участников, победа на ходу {game['turn']}."
        require(bot_step(game, {0, 1, 2, 3}), 'Партия остановилась без доступного действия.')
    raise ValueError('Партия не завершилась за лимит действий.')
