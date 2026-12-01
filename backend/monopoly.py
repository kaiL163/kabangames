"""Server rules for Kaban Games' city economy game."""
import copy
import random
import secrets
import time

GROUPS = {
    'market': ('Рынки', '#9b593b'), 'tech': ('Технологии', '#81c5e7'),
    'food': ('Рестораны', '#d970ab'), 'culture': ('Культура', '#ee923d'),
    'travel': ('Путешествия', '#d54b57'), 'tower': ('Деловой квартал', '#ebc64a'),
    'transport': ('Транспорт', '#65758a'), 'service': ('Городские службы', '#789495'),
    'residential': ('Жилые кварталы', '#5aaf76'), 'garden': ('Сады и парки', '#477bc9'),
}
START_BONUS = 2000
BAIL = 500
START_CASH = {'classic': 15000, 'fast': 10000}
TAX = 1000
BONUS = 650
ECONOMY_VERSION = 2  # version 1 used ten times smaller amounts
# Prices by board position, the same as the classic layout (corners and special cells stay free).
POSITION_PRICES = {1: 600, 3: 600, 5: 2000, 6: 1000, 8: 1000, 9: 1200, 11: 1400, 12: 1500, 13: 1400, 14: 1600,
                   15: 2000, 16: 1800, 18: 1800, 19: 2000, 21: 2200, 23: 2200, 24: 2400, 25: 2000, 26: 2600,
                   27: 2600, 28: 1500, 29: 2800, 31: 3000, 32: 3000, 34: 3200, 35: 2000, 37: 3500, 39: 4000}
# Street rent by position: base, then 1-4 branches and the top level (★), plus the price of one branch.
POSITION_RENTS = {
    1: ((20, 100, 300, 900, 1600, 2500), 500), 3: ((40, 200, 600, 1800, 3200, 4500), 500),
    6: ((60, 300, 900, 2700, 4000, 5500), 500), 8: ((60, 300, 900, 2700, 4000, 5500), 500),
    9: ((80, 400, 1000, 3000, 4500, 6000), 500),
    11: ((100, 500, 1500, 4500, 6250, 7500), 750), 13: ((100, 500, 1500, 4500, 6250, 7500), 750),
    14: ((120, 600, 1800, 5000, 7000, 9000), 750),
    16: ((140, 700, 2000, 5500, 7500, 9500), 1000), 18: ((140, 700, 2000, 5500, 7500, 9500), 1000),
    19: ((160, 800, 2200, 6000, 8000, 10000), 1000),
    21: ((180, 900, 2500, 7000, 8750, 10500), 1250), 23: ((180, 900, 2500, 7000, 8750, 10500), 1250),
    24: ((200, 1000, 3000, 7500, 9250, 11000), 1250),
    26: ((220, 1100, 3300, 8000, 9750, 11500), 1500), 27: ((220, 1100, 3300, 8000, 9750, 11500), 1500),
    29: ((240, 1200, 3600, 8500, 10250, 12000), 1500),
    31: ((260, 1300, 3900, 9000, 11000, 12750), 1750), 32: ((260, 1300, 3900, 9000, 11000, 12750), 1750),
    34: ((280, 1500, 4500, 10000, 12000, 14000), 1750),
    37: ((350, 1750, 5000, 11000, 13000, 15000), 2000), 39: ((500, 2000, 6000, 14000, 17000, 20000), 2000),
}
MAX_LEVEL = 5
MORTGAGE_TURNS = {'classic': 14, 'fast': 7}  # own turns to buy a pledged field back before the bank keeps it
# Like railroads and utilities in the classic game: no upgrades, rent depends on how many the owner holds.
SPECIAL = {'transport': 'station', 'service': 'utility'}
STATION_RENT = (250, 500, 1000, 2000)
UTILITY_FACTOR = (40, 100)


def money(value):
    """One money format everywhere, like the board tags: 15,000k."""
    return f'{value:,}k'


def property_tile(name, icon, group, price):
    tile = dict(name=name, icon=icon, group=group, kind='property',
                price=price, rent=price // 5, upgrade=price // 2)
    if group in SPECIAL:
        tile.update(special=SPECIAL[group], upgrade=0)
    return tile


BOARD = [
    dict(name='Старт', icon='➜', kind='start',
         description=f'При проходе или попадании на эту клетку банк начисляет {money(START_BONUS)}.'),
    property_tile('Лавка «Жёлудь»', '🌰', 'market', 90),
    property_tile('Рынок у реки', '🧺', 'market', 110),
    dict(name='Шанс', icon='?', kind='event', description='Возьми верхнюю карту колоды и выполни её указание.'),
    property_tile('Мастерская «Искра»', '💡', 'tech', 130),
    property_tile('Студия «Пиксель»', '🎮', 'tech', 150),
    dict(name='Городской сбор', icon='₽', kind='tax'),
    property_tile('Трамвайное депо', '🚋', 'transport', 180),
    property_tile('Кафе «Пятачок»', '☕', 'food', 160),
    property_tile('Пекарня «Крендель»', '🥨', 'food', 170),
    dict(name='Тюрьма', icon='▥', kind='detention',
         description=f'Если попал сюда обычным ходом, ты в гостях. После ареста можно выйти за {money(BAIL)}, с картой освобождения или после дубля. Если за три броска дубль не выпал, оплати выход и передвинься на сумму последнего броска.'),
    property_tile('Бистро «Каштан»', '🍲', 'food', 180),
    property_tile('Книжная «Полка»', '📚', 'culture', 190),
    property_tile('Театр «Фонарь»', '🎭', 'culture', 200),
    property_tile('Водонапорная башня', '🚰', 'service', 150),
    property_tile('Музей «Арка»', '🏛', 'culture', 210),
    dict(name='Городская премия', icon='★', kind='bonus'),
    property_tile('Причал «Волна»', '⛵', 'travel', 220),
    property_tile('Речной вокзал', '⚓', 'transport', 180),
    property_tile('Турбаза «Сосны»', '🏕', 'travel', 240),
    dict(name='Парк', icon='♧', kind='rest', description='Свободная остановка. Платежей и наград здесь нет.'),
    property_tile('Отель «Маяк»', '🏨', 'travel', 260),
    property_tile('Банк «Кедр»', '🏦', 'tower', 270),
    dict(name='Городской сбор', icon='₽', kind='tax'),
    property_tile('Бизнес-центр «Гранит»', '🏙', 'tower', 290),
    dict(name='Шанс', icon='?', kind='event', description='Возьми верхнюю карту колоды и выполни её указание.'),
    property_tile('Башня «Зенит»', '🗼', 'tower', 320),
    dict(name='Городская премия', icon='★', kind='bonus'),
    property_tile('Городская электросеть', '⚡', 'service', 160),
    property_tile('Автовокзал', '🚌', 'transport', 190),
    dict(name='Арест', icon='↪', kind='inspection',
         description='Отправляйся в тюрьму. Ход заканчивается сразу. Выплата за «Старт» при этом перемещении не начисляется.'),
    property_tile('Дворы «Рябина»', '🏘', 'residential', 280),
    dict(name='Шанс', icon='?', kind='event', description='Возьми верхнюю карту колоды и выполни её указание.'),
    property_tile('Квартал «Клён»', '🏢', 'residential', 295),
    property_tile('Северный терминал', '🚉', 'transport', 205),
    property_tile('Оранжерея «Мята»', '🌿', 'tech', 310),
    dict(name='Ночной сбор', icon='₽', kind='tax'),
    property_tile('Ботанический сад', '🌷', 'garden', 320),
    property_tile('Террасы «Берег»', '🏘', 'residential', 325),
    property_tile('Парк «Рассвет»', '🌅', 'garden', 350),
]
# Keep each street group together. The original tile IDs also identify the artwork.
BOARD_ORDER = (0, 1, 2, 3, 6, 7, 14, 32, 4, 5, 10, 8, 9, 11, 18, 16, 12, 13, 15, 25,
               20, 17, 19, 21, 23, 22, 24, 26, 28, 29, 30, 31, 33, 38, 34, 35, 37, 39, 36, 27)
PREVIOUS_ORDER = BOARD_ORDER
BOARD_ORDER = (0, 1, 3, 2, 6, 7, 4, 32, 5, 35, 10, 8, 14, 9, 11, 18, 12, 16, 13, 15, 20, 17, 25, 19, 21, 29, 22, 24, 28, 26, 30, 31, 33, 38, 34, 27, 37, 36, 23, 39)
VERSION_3_ORDER = BOARD_ORDER
# The left edge is read from the top of the board down to the arrest corner.
BOARD_ORDER = list(BOARD_ORDER)
for position, art in zip(range(39, 30, -1), (39, 23, 37, 32, 34, 38, 25, 33, 31)):
    previous_position = BOARD_ORDER.index(art)
    BOARD_ORDER[position], BOARD_ORDER[previous_position] = BOARD_ORDER[previous_position], BOARD_ORDER[position]
BOARD_ORDER = tuple(BOARD_ORDER)
BOARD = [dict(BOARD[old], art=old) for old in BOARD_ORDER]
for _position, _price in POSITION_PRICES.items():
    assert BOARD[_position]['kind'] == 'property'
    BOARD[_position].update(price=_price, rent=_price // 5, upgrade=0 if BOARD[_position].get('special') else _price // 2)
for _position, (_rents, _branch) in POSITION_RENTS.items():
    assert BOARD[_position]['kind'] == 'property' and not BOARD[_position].get('special')
    BOARD[_position].update(rent=_rents[0], rents=list(_rents), upgrade=_branch)
DETENTION = 10
PROPERTIES = {str(i): tile for i, tile in enumerate(BOARD) if tile['kind'] == 'property'}
CHANCE = {
    'refund': ('Город вернул переплату по налогам. Получи 750k.', 750),
    'festival': ('Фестиваль принёс прибыль. Получи 1,000k.', 1000),
    'repairs': ('Пришёл счёт за ремонт. Заплати 600k.', -600),
    'fund': ('Взнос на озеленение. Заплати 450k.', -450),
    'start': (f'Вернись на «Старт» и получи {money(START_BONUS)}.', 0),
    'jail': ('Отправляйся в тюрьму. Твой ход окончен.', 0),
    'release': ('Сохрани эту карту. Она пригодится для выхода из тюрьмы.', 0),
}
TURN_TIMES = (30, 60, 90)
AWAY_AFTER = 2  # missed turns in a row before a bot covers for the player
MAX_DEALS = 8
# Must match the frontend board animation: dice tumble, then one hop per tile.
DICE_SECONDS = 1.4
STEP_SECONDS = 0.24
JUMP_SECONDS = 1.3  # the token rests on Chance or Arrest, then flies to jail or Start


def require(condition, message):
    if not condition:
        raise ValueError(message)


def setup(room, settings=None):
    room['monopoly'] = {
        'id': secrets.token_hex(16), 'rev': 0, 'phase': 'lobby', 'bots': 0,
        'settings': dict(title='Городская партия', seats=4, public=False, seconds=60, rules='classic') | (settings or {}),
        'log': [], 'chat': [], 'feed': [], 'board_version': 4, 'economy': ECONOMY_VERSION,
    }


def humans(room):
    return [
        (room['host'], room['host_name'], room.get('host_avatar'), room.get('host_account_id')),
        *((token, guest['name'], guest.get('avatar'), guest.get('account_id')) for token, guest in room['players'].items()),
    ]


def deals(game):
    """Open trade offers; several pairs of players may negotiate at once."""
    if 'deals' not in game:
        legacy = game.pop('deal', None)
        game['deals'] = [dict(deal_terms(legacy), id=secrets.token_hex(6))] if legacy else []
    return game['deals']


def prune_deals(game):
    game['deals'] = [deal for deal in deals(game) if valid_deal(game, deal)]


def restore_economy(game):
    """Games saved before the bigger economy keep their balance of power: every amount grows tenfold."""
    if game.get('economy') == ECONOMY_VERSION:
        return
    if 'players' in game and game.get('phase') != 'lobby':
        for player in game['players']:
            player['cash'] *= 10
        if game.get('auction'):
            game['auction']['price'] *= 10
        if game.get('debt'):
            game['debt']['amount'] *= 10
        for deal in deals(game):
            deal['give_cash'] *= 10
            deal['take_cash'] *= 10
    game['economy'] = ECONOMY_VERSION


def restore(game):
    restore_economy(game)
    if game.get('board_version') == 4:
        if 'players' in game:
            deals(game)
        return
    new_index = {old: new for new, old in enumerate(BOARD_ORDER)}
    prior = {2: PREVIOUS_ORDER, 3: VERSION_3_ORDER}.get(game.get('board_version'), range(len(BOARD_ORDER)))
    index = {old: new_index[art] for old, art in enumerate(prior)}
    for player in game.get('players', []):
        player['position'] = index[player['position']]
    if 'assets' in game:
        game['assets'] = {str(index[int(tile)]): asset for tile, asset in game['assets'].items()}
    if game.get('auction'):
        game['auction']['tile'] = str(index[int(game['auction']['tile'])])
    for deal in deals(game) if 'players' in game else []:
        for key in ('give_tiles', 'take_tiles'):
            deal[key] = [str(index[int(tile)]) for tile in deal[key]]
    game['board_version'] = 4
    settle_turn(game, time.time())


def reveal_at(game):
    """Server time when the event being logged happens on screen (the token gets there), or None for right now."""
    at = game.get('reveal_at')
    return at if at and at > time.time() else None


def gain(game, seat, amount):
    """Money in: the card on screen grows when the token reaches the place that pays."""
    game['players'][seat]['cash'] += amount
    if (at := reveal_at(game)) is not None:
        game.setdefault('cash_events', []).append(dict(seat=seat, amount=amount, at=at))


def feed(game, text, name=None, tone=None):
    items = game.setdefault('feed', game.get('chat', [])[:])
    item = dict(id=secrets.token_hex(6), name=name, text=text, tone=tone)
    if name is None and (at := reveal_at(game)) is not None:
        item['at'] = at
    items.append(item)
    del items[:-80]


def log(game, message, *, important=False, tone=None):
    """tone colours the line in the chat: gain, loss, buy, deal, jail or info."""
    game['log'] = [*game['log'][-79:], message]
    if important:
        feed(game, message, tone=tone)


def items_text(game, tiles, cash):
    parts = [f"«{PROPERTIES[tile]['name']}»" for tile in tiles] + ([money(cash)] if cash else [])
    return ', '.join(parts) or 'ничего'


def phase(game, name, now, duration=None):
    game['phase'] = name
    # The clock starts when the token has finished walking.
    game['deadline'] = max(now, game.get('moving_until', 0)) + (duration or game['settings']['seconds'])


def start(room, now):
    game = room['monopoly']
    roster = humans(room)
    require(len(roster) + game['bots'] == game['settings']['seats'], 'Заполни все места людьми или ботами.')
    require(all(room['ready'].get(token) for token in room['players']), 'Дождись готовности участников.')
    accounts = [account for _, _, _, account in roster if account is not None]
    require(len(accounts) == len(set(accounts)), 'Один аккаунт может занять только одно место.')
    fast = game['settings']['rules'] == 'fast'
    players = [
        dict(token=token, name=name, avatar=avatar, account=account, bot=False)
        for token, name, avatar, account in roster
    ]
    players.extend(dict(token=None, name=f'Бот {index + 1}', avatar='monopoly', account=None, bot=True)
                   for index in range(game['bots']))
    random.shuffle(players)  # the order of moves is drawn by lot
    for player in players:
        player.update(cash=START_CASH['fast' if fast else 'classic'], position=0, detained=0, eliminated=False, resigned=False, away=False, misses=0)
    game.update(players=players, assets={}, active=0, turn=1, dice=None, auction=None,
                debt=None, deals=[], winners=[], doubles=0, next_bot=now + .8)
    game.pop('deal', None)
    game['chance_deck'] = random.sample(list(CHANCE), len(CHANCE))
    phase(game, 'roll', now)
    log(game, f"Жребий решил порядок ходов. Первым ходит {players[0]['name']}.", important=True)


def seat_for(game, token):
    return next((i for i, player in enumerate(game.get('players', [])) if token is not None and player['token'] == token), None)


def net_worth(game, seat):
    return game['players'][seat]['cash'] + sum(
        (PROPERTIES[tile]['price'] // 2 if asset.get('mortgage') else PROPERTIES[tile]['price'])
        + asset['level'] * PROPERTIES[tile]['upgrade']
        for tile, asset in game['assets'].items() if asset['owner'] == seat
    )


def redeem_price(tile):
    return PROPERTIES[tile]['price'] * 6 // 10


def group_tiles(group):
    return [tile for tile, spec in PROPERTIES.items() if spec['group'] == group]


def mortgage_clock(game, seat):
    """At the start of each own turn the pledges count down; an unredeemed field goes back to the bank."""
    for tile, asset in list(game['assets'].items()):
        if asset['owner'] != seat or not asset.get('mortgage'):
            continue
        asset['mortgage'] -= 1
        if asset['mortgage'] <= 0:
            del game['assets'][tile]
            game['deals'] = [deal for deal in deals(game) if tile not in deal['give_tiles'] + deal['take_tiles']]
            log(game, f"«{PROPERTIES[tile]['name']}» не выкуплено вовремя и уходит банку — {game['players'][seat]['name']} теряет поле.",
                important=True, tone='loss')


def active_seats(game):
    return [i for i, player in enumerate(game['players']) if not player['eliminated']]


def owned_in_group(game, seat, group):
    return sum(asset['owner'] == seat and PROPERTIES[tile]['group'] == group for tile, asset in game['assets'].items())


def rent_for(game, tile, dice_total):
    spec, asset = PROPERTIES[tile], game['assets'][tile]
    owned = owned_in_group(game, asset['owner'], spec['group'])
    if spec.get('special') == 'station':
        return STATION_RENT[min(owned, len(STATION_RENT)) - 1]
    if spec.get('special') == 'utility':
        return UTILITY_FACTOR[min(owned, len(UTILITY_FACTOR)) - 1] * dice_total
    if asset['level']:
        return spec['rents'][min(asset['level'], MAX_LEVEL)]
    return spec['rent'] * (2 if owns_group(game, asset['owner'], spec['group']) else 1)


def owns_group(game, seat, group):
    return all(game['assets'].get(tile, {}).get('owner') == seat
               for tile, spec in PROPERTIES.items() if spec['group'] == group)


def finish(game):
    seats = active_seats(game)
    richest = max((net_worth(game, seat) for seat in seats), default=None)
    game.update(phase='finished', deadline=None, finished_at=time.time(),
                winners=[seat for seat in seats if net_worth(game, seat) == richest],
                auction=None, debt=None, deals=[])
    winners = ', '.join(game['players'][i]['name'] for i in game['winners'])
    log(game, f'Партия закончена. Победители: {winners}.' if winners else 'Партия закончена без победителя.', important=True)


def next_turn(game, now, *, allow_repeat=False):
    seats = active_seats(game)
    if len(seats) <= 1:
        finish(game)
        return
    current = game['active']
    repeat = allow_repeat and game.get('doubles', 0) > 0
    following = current if repeat else next((seat for seat in seats if seat > current), seats[0])
    game.update(active=following, turn=game['turn'] + 1,
                doubles=game.get('doubles', 0) if repeat else 0)
    mortgage_clock(game, following)
    phase(game, 'roll', now)


def transfer_cash(game, seat, amount, creditor):
    game['players'][seat]['cash'] -= amount
    if creditor is not None:
        game['players'][creditor]['cash'] += amount


def charge(game, amount, creditor, now, *, reason='', steps_after_payment=None):
    """A bill waits for the player: «Оплатить» or «Сдаться». Short of money, sell branches or mortgage first."""
    game['debt'] = dict(amount=amount, creditor=creditor, steps_after_payment=steps_after_payment, reason=reason)
    phase(game, 'debt', now)


def pay_debt(game, now):
    seat, debt = game['active'], game['debt']
    game['debt'] = None
    transfer_cash(game, seat, debt['amount'], debt['creditor'])
    reason = f" {debt['reason']}" if debt.get('reason') else ''
    log(game, f"{game['players'][seat]['name']} платит {money(debt['amount'])}{reason}.", important=True, tone='loss')
    if debt.get('steps_after_payment'):
        advance(game, debt['steps_after_payment'], now)
    else:
        phase(game, 'manage', now)
        settle_turn(game, now)


def relocating(game, player):
    """The token is still on the tile it walked to this roll, so a jump to jail or Start comes after a pause."""
    landing = game.get('landing') or {}
    return landing.get('roll') == game.get('last_roll') and landing.get('tile') == player['position'] \
        and landing.get('seat') == game['active']


def send_to_jail(game, player, now):
    if relocating(game, player):
        game['moving_until'] = game.get('moving_until', now) + JUMP_SECONDS
    player.update(position=DETENTION, detained=3)
    next_turn(game, now)


def chance_deck(game):
    if 'chance_deck' not in game:
        game['chance_deck'] = random.sample(list(CHANCE), len(CHANCE))
    return game['chance_deck']


def draw_chance(game, player, now):
    deck = chance_deck(game)
    card = deck.pop(0)
    message, amount = CHANCE[card]
    game['chance_notice'] = dict(player=player['name'], text=message, at=reveal_at(game))
    log(game, f"Шанс · {player['name']}: {message}", important=True)
    if card == 'release':
        player['release_card'] = True
        return
    deck.append(card)
    if amount < 0:
        charge(game, -amount, None, now, reason='по карточке «Шанс»')
    elif card == 'start':
        if relocating(game, player):
            game['moving_until'] = game.get('moving_until', now) + JUMP_SECONDS
        player['position'] = 0
        gain(game, game['active'], START_BONUS)
    elif card == 'jail':
        send_to_jail(game, player, now)
    else:
        gain(game, game['active'], amount)


def eliminate(game, seat, creditor):
    player = game['players'][seat]
    transfer_cash(game, seat, player['cash'], creditor)
    for tile, asset in list(game['assets'].items()):
        if asset['owner'] == seat:
            if creditor is None:
                del game['assets'][tile]
            else:
                asset['owner'] = creditor
    player['eliminated'] = True
    game['deals'] = [deal for deal in deals(game) if seat not in (deal['seller'], deal['buyer'])]
    if player.pop('release_card', False):
        chance_deck(game).append('release')


def bankrupt(game, now):
    seat, creditor = game['active'], game['debt']['creditor']
    eliminate(game, seat, creditor)
    game['debt'] = None
    player = game['players'][seat]
    log(game, f"{player['name']} объявляет банкротство.", important=True)
    next_turn(game, now)


def roll(game, now):
    player = game['players'][game['active']]
    dice = [random.randint(1, 6), random.randint(1, 6)]
    game['dice'] = dice
    game['last_roll'] = game['turn']
    game['last_roller'] = game['active']
    game.pop('chance_notice', None)
    # Everything this roll causes shows up after the dice stop, or later when the token gets there.
    game.update(cash_events=[], reveal_at=now + DICE_SECONDS, landing=None)
    double = dice[0] == dice[1]
    if player['detained']:
        player['detained'] = max(0, int(player['detained']) - 1)
        if not double:
            if player['detained']:
                log(game, f"{player['name']} остаётся в тюрьме. Выпало {dice[0]} + {dice[1]}.")
                next_turn(game, now)
            else:
                log(game, f"{player['name']} должен заплатить {money(BAIL)} за выход из тюрьмы.")
                charge(game, BAIL, None, now, reason='за выход из тюрьмы', steps_after_payment=sum(dice))
            return
        player['detained'] = 0
        double = False
    game['doubles'] = game.get('doubles', 0) + 1 if double else 0
    if game['doubles'] >= 3:
        log(game, f"{player['name']} отправляется в тюрьму после трёх дублей.", important=True, tone='jail')
        send_to_jail(game, player, now)
        return
    advance(game, sum(dice), now)


def settle_turn(game, now):
    if game['phase'] == 'manage':
        next_turn(game, now, allow_repeat=True)


def advance(game, steps, now):
    # Bots wait until the dice and the step-by-step token walk have finished on screen.
    game['moving_until'] = now + DICE_SECONDS + STEP_SECONDS * steps
    player = game['players'][game['active']]
    position = player['position'] + steps
    if position >= len(BOARD):
        game['reveal_at'] = now + DICE_SECONDS + STEP_SECONDS * (len(BOARD) - player['position'])  # the hop onto Start
        gain(game, game['active'], START_BONUS)
        log(game, f"{player['name']} проходит «Старт» и получает {money(START_BONUS)}.", important=True, tone='gain')
        game['bonus_notice'] = dict(id=secrets.token_hex(6), seat=game['active'], amount=START_BONUS, text='за проход «Старта»',
                                    roll=game.get('last_roll'), at=reveal_at(game))
    game['reveal_at'] = game['moving_until']
    player['position'] = position % len(BOARD)
    game['landing'] = dict(seat=game['active'], tile=player['position'], roll=game.get('last_roll'))
    key = str(player['position'])
    tile = BOARD[player['position']]
    kind = tile['kind']
    log(game, f"{player['name']}: {steps} клеток → {tile['name']}.")
    phase(game, 'manage', now)
    if kind == 'property':
        asset = game['assets'].get(key)
        if asset is None:
            phase(game, 'buy', now)
        elif asset['owner'] != game['active'] and asset.get('mortgage'):
            log(game, f"«{tile['name']}» в залоге — аренда не платится.", important=True, tone='info')
        elif asset['owner'] != game['active']:
            rent = rent_for(game, key, sum(game.get('dice') or (0, 0)) or steps)
            owner = game['players'][asset['owner']]['name']
            log(game, f"{player['name']} попадает на «{tile['name']}» игрока {owner}: аренда {money(rent)}.", important=True, tone='info')
            charge(game, rent, asset['owner'], now, reason=f"аренды игроку {owner} за «{tile['name']}»")
    elif kind == 'tax':
        log(game, f"{player['name']} попадает на «{tile['name']}»: сбор {money(TAX)}.", important=True, tone='info')
        charge(game, TAX, None, now, reason='городского сбора')
    elif kind == 'bonus':
        gain(game, game['active'], BONUS)
        log(game, f"{player['name']} получает премию {money(BONUS)}.", important=True, tone='gain')
        game['bonus_notice'] = dict(id=secrets.token_hex(6), seat=game['active'], amount=BONUS, text='городская премия',
                                    roll=game.get('last_roll'), at=reveal_at(game))
    elif kind == 'inspection':
        log(game, f"{player['name']} отправляется в тюрьму.", important=True, tone='jail')
        send_to_jail(game, player, now)
    elif kind == 'event':
        draw_chance(game, player, now)
    settle_turn(game, now)


def buy(game, seat, tile, price):
    require(tile not in game['assets'] and game['players'][seat]['cash'] >= price, 'Недостаточно денег для покупки.')
    game['players'][seat]['cash'] -= price
    game['assets'][tile] = dict(owner=seat, level=0)
    log(game, f"{game['players'][seat]['name']} покупает «{PROPERTIES[tile]['name']}» за {money(price)}.", important=True, tone='buy')


def open_auction(game, tile, now):
    # The active player declined to buy this tile, so only the other players bid on it.
    start_price = PROPERTIES[tile]['price']
    seats = [i for i in active_seats(game) if i != game['active'] and game['players'][i]['cash'] >= start_price]
    phase(game, 'auction', now, 20)
    game['auction'] = dict(tile=tile, price=start_price, leader=None, seats=seats)
    log(game, f"Аукцион: «{PROPERTIES[tile]['name']}», начальная цена {money(start_price)}. "
              f"{game['players'][game['active']]['name']} не участвует.")
    resolve_auction(game, now)


def minimum_bid(auction):
    return auction['price'] + (100 if auction['leader'] is not None else 0)


def challengers(game):
    auction = game['auction']
    return [i for i in auction['seats'] if i != auction['leader']
            and game['players'][i]['cash'] >= minimum_bid(auction)]


def resolve_auction(game, now, *, expired=False):
    if not expired and challengers(game):
        return
    auction = game['auction']
    if auction['leader'] is not None:
        log(game, f"{game['players'][auction['leader']]['name']} выигрывает аукцион.")
        buy(game, auction['leader'], auction['tile'], auction['price'])
    else:
        log(game, 'Аукцион завершился без ставок.')
    game['auction'] = None
    phase(game, 'manage', now)
    settle_turn(game, now)


def allowed(game, seat):
    if seat is None or game['phase'] in ('lobby', 'finished') or game['players'][seat]['eliminated']:
        return {}
    player = game['players'][seat]
    stage = game['phase']
    # Offers are made on your own turn only; answering one is possible any time.
    choices = {'surrender': True, 'offer': stage in ('roll', 'manage') and seat == game['active']}
    incoming = [deal for deal in deals(game) if deal['buyer'] == seat]
    choices.update(
        accept=[deal['id'] for deal in incoming if stage in ('roll', 'manage') and valid_deal(game, deal)],
        decline=[deal['id'] for deal in incoming],
        cancel=[deal['id'] for deal in deals(game) if deal['seller'] == seat],
    )
    if stage == 'auction':
        if seat in challengers(game):
            choices.update(bid=minimum_bid(game['auction']), **{'pass': True})
        return choices
    if seat != game['active']:
        return choices
    tile = str(player['position'])
    assets = game['assets']
    owned = [tile for tile, asset in assets.items() if asset['owner'] == seat]
    built = game.get('built', {})
    def buildable(tile):
        spec = PROPERTIES[tile]
        group = group_tiles(spec['group'])
        return (assets[tile]['level'] < MAX_LEVEL and not spec.get('special') and player['cash'] >= spec['upgrade']
                and owns_group(game, seat, spec['group']) and not any(assets[t].get('mortgage') for t in group)
                and built.get(spec['group']) != game['turn']  # one branch per group in a turn
                and (not even or assets[tile]['level'] == min(levels(spec['group']))))
    # Classic rules build and sell evenly: no street of a group gets ahead of the others by more than one branch.
    even = game['settings'].get('rules') != 'fast'
    def levels(group):
        return [assets[t]['level'] for t in group_tiles(group) if t in assets]
    upgrade = [tile for tile in owned if buildable(tile)]
    sell = [tile for tile in owned if assets[tile]['level'] > 0  # branches go back to the bank one by one
            and (not even or assets[tile]['level'] == max(levels(PROPERTIES[tile]['group'])))]
    mortgage = [tile for tile in owned if not assets[tile].get('mortgage')
                and not any(assets[t]['level'] for t in group_tiles(PROPERTIES[tile]['group']) if t in assets)]
    redeem = [tile for tile in owned if assets[tile].get('mortgage') and player['cash'] >= redeem_price(tile)]
    manage = dict(sell=sell, mortgage=mortgage, redeem=redeem)
    if stage == 'roll':
        return dict(choices, roll=True, bail=bool(player['detained']) and player['cash'] >= BAIL,
                    release=bool(player['detained'] and player.get('release_card')), upgrade=upgrade, **manage)
    if stage == 'buy':
        return dict(choices, buy=player['cash'] >= PROPERTIES[tile]['price'], auction=True)
    if stage == 'debt':
        can_pay = player['cash'] >= game['debt']['amount']
        return dict(choices, sell=sell, mortgage=mortgage, pay=can_pay, bankrupt=not can_pay)
    return dict(choices, end=True, upgrade=upgrade, **manage)


def deal_terms(deal):
    if 'give_tiles' in deal:
        return deal
    return dict(seller=deal['seller'], buyer=deal['buyer'], give_tiles=[deal['tile']],
                take_tiles=[deal['take_tile']] if deal.get('take_tile') else [],
                give_cash=0, take_cash=deal['price'])


def deal_value(tiles, cash):
    return cash + sum(PROPERTIES[tile]['price'] for tile in tiles)


def fair_deal(deal):
    """Nobody gives more than twice what they get: a street costs at most double its price, in cash, streets or both."""
    give = deal_value(deal['give_tiles'], deal['give_cash'])
    take = deal_value(deal['take_tiles'], deal['take_cash'])
    return give <= 2 * take and take <= 2 * give


def valid_deal(game, deal):
    terms = deal_terms(deal)
    seller, buyer = terms['seller'], terms['buyer']
    return (
        seller != buyer and seller in active_seats(game) and buyer in active_seats(game)
        and all(game['assets'].get(tile, {}).get('owner') == seller for tile in terms['give_tiles'])
        and all(game['assets'].get(tile, {}).get('owner') == buyer for tile in terms['take_tiles'])
        and game['players'][seller]['cash'] >= terms['give_cash']
        and game['players'][buyer]['cash'] >= terms['take_cash']
    )


def sell(game, tile, seat):
    """Sell one branch back to the bank for half its price."""
    asset, spec = game['assets'][tile], PROPERTIES[tile]
    asset['level'] -= 1
    price = spec['upgrade'] // 2
    game['players'][seat]['cash'] += price
    log(game, f"{game['players'][seat]['name']} продаёт филиал на «{spec['name']}» за {money(price)}.", important=True, tone='loss')


def pledge(game, tile, seat):
    spec = PROPERTIES[tile]
    turns = MORTGAGE_TURNS.get(game['settings'].get('rules'), MORTGAGE_TURNS['classic'])
    game['assets'][tile]['mortgage'] = turns
    game['players'][seat]['cash'] += spec['price'] // 2
    log(game, f"{game['players'][seat]['name']} закладывает «{spec['name']}» за {money(spec['price'] // 2)}. "
              f"Выкупить нужно за {turns} ходов.", important=True, tone='loss')


def redeem(game, tile, seat):
    price = redeem_price(tile)
    game['players'][seat]['cash'] -= price
    game['assets'][tile].pop('mortgage', None)
    log(game, f"{game['players'][seat]['name']} выкупает «{PROPERTIES[tile]['name']}» за {money(price)}.", important=True, tone='buy')


def surrender(game, seat, now):
    current = seat == game['active']
    debt = game['debt']
    creditor = debt['creditor'] if current and debt else None
    eliminate(game, seat, creditor)
    game['players'][seat]['resigned'] = True
    log(game, f"{game['players'][seat]['name']} сдаётся.", important=True)
    if current:
        game.update(auction=None, debt=None)
        next_turn(game, now)
    elif len(active_seats(game)) <= 1:
        finish(game)
    elif game['auction']:
        auction = game['auction']
        auction['seats'] = [bidder for bidder in auction['seats'] if bidder != seat]
        if auction['leader'] == seat:
            auction.update(leader=None, price=PROPERTIES[auction['tile']]['price'])
        resolve_auction(game, now)
    elif debt and debt['creditor'] == seat:
        game['debt'] = None
        phase(game, 'manage', now)
        settle_turn(game, now)


def move(game, seat, body, now, *, auto=False):
    action = body['action']
    legal = allowed(game, seat)
    require(legal.get(action), 'Действие сейчас недоступно.')
    player = game['players'][seat]
    if not auto and not player['bot']:
        player['misses'] = 0
        if player.get('away'):
            player['away'] = False
            log(game, f"{player['name']} вернулся к столу.", important=True)
    tile = body.get('tile')
    deal = None
    if action in ('accept', 'decline', 'cancel'):
        wanted = body.get('deal_id') or legal[action][0]
        require(wanted in legal[action], 'Это предложение уже недоступно.')
        deal = next(item for item in deals(game) if item['id'] == wanted)
    if action in ('upgrade', 'sell', 'mortgage', 'redeem'):
        require(tile in legal[action], 'Выбери доступный объект.')
    if action == 'roll':
        roll(game, now)
    elif action in ('bail', 'release'):
        if action == 'bail':
            player['cash'] -= BAIL
        else:
            player['release_card'] = False
            chance_deck(game).append('release')
        player['detained'] = 0
        log(game, f"{player['name']} выходит из тюрьмы.")
    elif action == 'buy':
        tile = str(player['position'])
        buy(game, seat, tile, PROPERTIES[tile]['price'])
        phase(game, 'manage', now)
        settle_turn(game, now)
    elif action == 'auction':
        open_auction(game, str(player['position']), now)
    elif action == 'bid':
        price = body.get('price') or 0
        require(legal['bid'] <= price <= player['cash'], 'Ставка изменилась или превышает баланс.')
        game['auction'].update(price=price, leader=seat)
        phase(game, 'auction', now, 20)
        log(game, f"{player['name']} ставит {money(price)}.")
        resolve_auction(game, now)
    elif action == 'pass':
        game['auction']['seats'].remove(seat)
        log(game, f"{player['name']} выходит из аукциона.")
        resolve_auction(game, now)
    elif action == 'end':
        next_turn(game, now, allow_repeat=True)
    elif action == 'upgrade':
        player['cash'] -= PROPERTIES[tile]['upgrade']
        game['assets'][tile]['level'] += 1
        game.setdefault('built', {})[PROPERTIES[tile]['group']] = game['turn']
        log(game, f"{player['name']} строит филиал на «{PROPERTIES[tile]['name']}».", important=True, tone='buy')
    elif action == 'sell':
        sell(game, tile, seat)
    elif action == 'mortgage':
        pledge(game, tile, seat)
    elif action == 'redeem':
        redeem(game, tile, seat)
    elif action == 'pay':
        pay_debt(game, now)
    elif action == 'bankrupt':
        bankrupt(game, now)
    elif action == 'surrender':
        surrender(game, seat, now)
    elif action == 'offer':
        legacy = 'give_tiles' not in body or body['give_tiles'] is None
        give_tiles = [tile] if legacy and tile else body.get('give_tiles') or []
        take_tiles = ([body['take_tile']] if body.get('take_tile') else []) if legacy else body.get('take_tiles') or []
        give_cash = body.get('give_cash', 0)
        take_cash = (body.get('price') or 0) if legacy else body.get('take_cash', 0)
        require(bool(give_tiles or take_tiles or give_cash or take_cash), 'Добавь деньги или улицы.')
        require(len(set(give_tiles)) == len(give_tiles) and len(set(take_tiles)) == len(take_tiles), 'Улица может участвовать в обмене только один раз.')
        target = body.get('target')
        require(target is not None and 0 <= target < len(game['players']), 'Выбери игрока.')
        require(target != seat and not game['players'][target]['eliminated'], 'Выбери другого игрока.')
        deal = dict(id=secrets.token_hex(6), seller=seat, buyer=target, give_tiles=give_tiles, take_tiles=take_tiles,
                    give_cash=give_cash, take_cash=take_cash, turn=game['turn'])
        require(valid_deal(game, deal), 'Проверь владельцев улиц и балансы участников.')
        require(fair_deal(deal), 'Нельзя отдать больше, чем вдвое против полученного: поле стоит максимум двойную цену.')
        # One open offer per pair: a new one replaces the previous proposal to the same player.
        game['deals'] = [item for item in deals(game) if not (item['seller'] == seat and item['buyer'] == target)]
        require(len(game['deals']) < MAX_DEALS, 'Слишком много открытых предложений.')
        game['deals'].append(deal)
        log(game, f"{player['name']} предлагает обмен игроку {game['players'][target]['name']}.", important=True, tone='deal')
    elif action in ('accept', 'decline', 'cancel'):
        game['deals'].remove(deal)
        if action == 'accept':
            transfer_cash(game, deal['seller'], deal['give_cash'] - deal['take_cash'], seat)
            for tile in deal['give_tiles']:
                game['assets'][tile]['owner'] = seat
            for tile in deal['take_tiles']:
                game['assets'][tile]['owner'] = deal['seller']
            seller = game['players'][deal['seller']]['name']
            log(game, f"Обмен состоялся: {seller} отдаёт {items_text(game, deal['give_tiles'], deal['give_cash'])}, "
                      f"{player['name']} отдаёт {items_text(game, deal['take_tiles'], deal['take_cash'])}.", important=True, tone='deal')
        elif action == 'decline':
            log(game, f"{player['name']} отклоняет обмен с игроком {game['players'][deal['seller']]['name']}.", important=True, tone='deal')
        else:
            log(game, f"{player['name']} отменяет предложение обмена игроку {game['players'][deal['buyer']]['name']}.", important=True, tone='deal')
    if game['phase'] != 'finished':
        prune_deals(game)


def tick(game, now):
    stage = game['phase']
    if stage in ('lobby', 'finished') or now < game['deadline']:
        return False
    if stage != 'auction':
        player = game['players'][game['active']]
        if not player['bot'] and not player.get('away') and player.get('missed_turn') != game['turn']:
            player['missed_turn'] = game['turn']
            player['misses'] = player.get('misses', 0) + 1
            if player['misses'] >= AWAY_AFTER:
                player['away'] = True
                log(game, f"{player['name']} не отвечает — пока за него ходит бот. Любое действие вернёт управление.", important=True)
    if stage == 'auction':
        resolve_auction(game, now, expired=True)
    elif stage == 'buy':
        open_auction(game, str(game['players'][game['active']]['position']), now)
    elif stage == 'debt':
        seat = game['active']
        player, debt = game['players'][seat], game['debt']
        while player['cash'] < debt['amount'] and (legal := allowed(game, seat))['sell'] + legal['mortgage']:
            if legal['sell']:
                sell(game, legal['sell'][0], seat)
            else:
                pledge(game, min(legal['mortgage'], key=lambda tile: PROPERTIES[tile]['price']), seat)
        if player['cash'] < debt['amount']:
            bankrupt(game, now)
        else:
            move(game, seat, {'action': 'pay'}, now, auto=True)
    elif stage == 'roll':
        roll(game, now)
    else:
        next_turn(game, now, allow_repeat=True)
    return True


def bot_offer(game, seat):
    """A bot that misses one street of a colour group asks its owner to sell it, like players do at a real table."""
    mine = [deal for deal in deals(game) if deal['seller'] == seat]
    stale = next((deal for deal in mine if game['turn'] - deal.get('turn', game['turn']) >= len(game['players'])), None)
    if stale:  # an unanswered offer is withdrawn after a full round
        return dict(action='cancel', deal_id=stale['id'])
    if mine or game.get('bot_offers', {}).get(str(seat)) == game['turn']:
        return None
    cash = game['players'][seat]['cash']
    assets = game['assets']
    for group in {spec['group'] for spec in PROPERTIES.values() if not spec.get('special')}:
        tiles = group_tiles(group)
        mine = [tile for tile in tiles if assets.get(tile, {}).get('owner') == seat]
        if not mine or len(mine) == len(tiles):
            continue
        for tile in tiles:
            owner = assets.get(tile, {}).get('owner')
            if owner is None or owner == seat or assets[tile]['level'] or game['players'][owner]['eliminated']:
                continue
            # Buy from someone who holds fewer streets of this colour; a tie goes to the richer player.
            theirs = sum(assets.get(t, {}).get('owner') == owner for t in tiles)
            if theirs > len(mine) or theirs == len(mine) and game['players'][owner]['cash'] >= cash:
                continue
            price = PROPERTIES[tile]['price'] * 2
            if cash - price >= 1500:
                game.setdefault('bot_offers', {})[str(seat)] = game['turn']
                return dict(action='offer', target=owner, give_tiles=[], take_tiles=[tile], give_cash=price, take_cash=0)
    return None


def completes_group(game, seat, tiles):
    """Would these streets give the seat a whole colour group?"""
    for tile in tiles:
        group = PROPERTIES[tile]['group']
        if PROPERTIES[tile].get('special'):
            continue
        if all(t in tiles or game['assets'].get(t, {}).get('owner') == seat for t in group_tiles(group)):
            return True
    return False


def bot_step(game, seats=None, *, paced=False):
    now = time.time()
    if game['phase'] in ('lobby', 'finished') or paced and now < max(game['next_bot'], game.get('moving_until', 0)):
        return False
    if seats is None:
        seats = {i for i, player in enumerate(game['players']) if player['bot'] or player.get('away') and not player['eliminated']}
    active = game['active']
    waiting = {deal['buyer'] for deal in deals(game) if game['players'][deal['buyer']]['bot']}
    # Bots answer offers first, otherwise the active player always moves before they get a word in.
    for seat in sorted(seats, key=lambda seat: (seat not in waiting, seat != active)):
        legal = allowed(game, seat)
        player = game['players'][seat]
        cash = player['cash']
        body = None
        if legal.get('bid'):
            spec = PROPERTIES[game['auction']['tile']]
            price = legal['bid']
            completes = sum(asset['owner'] == seat and PROPERTIES[tile]['group'] == spec['group']
                            for tile, asset in game['assets'].items())
            body = dict(action='bid', price=price) if cash - price >= 900 and price <= spec['price'] + completes * 350 else dict(action='pass')
        elif legal.get('release'):
            body = dict(action='release')
        elif legal.get('roll'):
            upgrade = next((tile for tile in legal['upgrade'] if cash - PROPERTIES[tile]['upgrade'] >= 2400), None)
            pledged = next((tile for tile in legal['redeem'] if cash - redeem_price(tile) >= 3000), None)
            offer = None if pledged or upgrade or not player['bot'] else bot_offer(game, seat)
            body = (dict(action='redeem', tile=pledged) if pledged else dict(action='upgrade', tile=upgrade) if upgrade
                    else offer or dict(action='roll'))
        elif legal.get('auction'):
            price = BOARD[player['position']]['price']
            body = dict(action='buy' if legal['buy'] and cash - price >= 900 else 'auction')
        elif legal.get('pay'):
            body = dict(action='pay')
        elif game['phase'] == 'debt' and seat == active and legal:
            body = (dict(action='sell', tile=legal['sell'][0]) if legal['sell']
                    else dict(action='mortgage', tile=min(legal['mortgage'], key=lambda tile: PROPERTIES[tile]['price'])) if legal['mortgage']
                    else dict(action='bankrupt'))
        elif legal.get('decline') and player['bot']:
            deal = next(item for item in deals(game) if item['id'] == legal['decline'][0])
            incoming = deal['give_cash'] + sum(PROPERTIES[tile]['price'] for tile in deal['give_tiles'])
            outgoing = deal['take_cash'] + sum(PROPERTIES[tile]['price'] for tile in deal['take_tiles'])
            # Handing over the last street of a group costs double: the partner will build there.
            if completes_group(game, deal['seller'], deal['take_tiles']):
                outgoing *= 2
            good = outgoing <= incoming and cash + deal['give_cash'] - deal['take_cash'] >= 1300
            body = dict(action='accept' if deal['id'] in legal['accept'] and good else 'decline', deal_id=deal['id'])
        elif legal.get('end'):
            upgrade = next((tile for tile in legal['upgrade'] if cash - PROPERTIES[tile]['upgrade'] >= 2400), None)
            body = dict(action='upgrade', tile=upgrade) if upgrade else dict(action='end')
        if body:
            move(game, seat, body, now, auto=True)
            game['rev'] += 1
            game['next_bot'] = now + .8
            return True
    return False


def leave(game, token):
    seat = seat_for(game, token)
    if seat is None or game['phase'] == 'finished':
        return
    player = game['players'][seat]
    player.update(token=None, bot=True, resigned=True)
    log(game, f"{player['name']} вышел. Его место занял бот.")
    game['rev'] += 1


def view(room, token):
    game = room['monopoly']
    result = {key: game[key] for key in ('id', 'rev', 'phase', 'settings', 'bots', 'log', 'chat')}
    result['feed'] = game.get('feed', game['chat'])
    if game['phase'] == 'lobby':
        return copy.deepcopy(result)
    result.update({key: game[key] for key in ('turn', 'active', 'dice', 'auction', 'debt', 'winners', 'assets', 'deadline')})
    result.update(board=BOARD, groups=GROUPS, me=seat_for(game, token))
    me = result['me']
    # A proposal is private to the two players who negotiate it.
    result['deals'] = [deal for deal in deals(game) if me is not None and me in (deal['seller'], deal['buyer'])]
    result.update(chance_notice=game.get('chance_notice'), bail=BAIL, last_roll=game.get('last_roll', game['turn']),
                  last_roller=game.get('last_roller'), bonus_notice=game.get('bonus_notice'),
                  mortgage_turns=MORTGAGE_TURNS.get(game['settings'].get('rules'), MORTGAGE_TURNS['classic']),
                  server_now=time.time(), cash_events=game.get('cash_events', []), landing=game.get('landing'), debt_reason=(game.get('debt') or {}).get('reason'))
    result['players'] = [
        {key: player[key] for key in ('name', 'avatar', 'position', 'cash', 'eliminated', 'bot', 'resigned', 'detained')}
        | {'worth': net_worth(game, seat), 'away': bool(player.get('away'))} for seat, player in enumerate(game['players'])
    ]
    result['legal'] = allowed(game, result['me'])
    return copy.deepcopy(result)
