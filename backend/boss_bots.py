"""Simple bots for «Босс и Подрывник».

A bot only uses what a real player in its seat could know: its own card, colours shown in its room,
the commissar check (for the commissar) and team claims written in the room chat.
"""
import random
import re
import time

try:
    from . import tabletop as tt
except ImportError:
    import tabletop as tt

PACE = (1.2, 2.6)
STAGES = ('show', 'check', 'chat', 'vote')
BLUE_CLAIM = re.compile(r'(я|мы)\s+(за\s+)?син', re.I)
RED_CLAIM = re.compile(r'(я|мы)\s+(за\s+)?красн', re.I)
CLAIM = {'blue': 'синих', 'red': 'красных'}
OTHER = {'blue': 'red', 'red': 'blue'}


def notes(g, member):
    return g.setdefault('bot_notes', {}).setdefault(member['id'], {'round': 0, 'done': [], 'show': None})


def refresh(g, member):
    note = notes(g, member)
    if note['round'] != g['round']:
        note.update(round=g['round'], done=[])
    return note


def claims(g, room):
    """Team claims from the room chat: the latest message that names a team wins."""
    found = {}
    names = {m['name']: m['id'] for m in tt.members(g) if m.get('room') == room}
    for message in g['messages']:
        if message['room'] != room or message['name'] not in names:
            continue
        if BLUE_CLAIM.search(message['text']):
            found[names[message['name']]] = 'blue'
        elif RED_CLAIM.search(message['text']):
            found[names[message['name']]] = 'red'
    return found


def belief(g, me, other, chat_claims):
    """Best guess of the other player's real team and role, from this bot's point of view."""
    if other['id'] == me['id']:
        return me['allegiance'], me['role']
    checked = me.get('checked')
    if checked and checked['name'] == other['name']:
        team = OTHER[checked['color']] if checked['role'] == 'spy' else checked['color']
        return team, checked['role']
    if other.get('shown'):
        return other['color'], None
    return chat_claims.get(other['id']), None


def room_view(g, me):
    roster = [p for p in tt.members(g) if p['room'] == me['room']]
    chat_claims = claims(g, me['room'])
    return roster, {p['id']: belief(g, me, p, chat_claims) for p in roster}


def choose_check(g, me, rng):
    roster, beliefs = room_view(g, me)
    options = [p for p in roster if p['id'] != me['id']]
    # Unknown players and the current leader are the most useful to check.
    return max(options, key=lambda p: (beliefs[p['id']][0] is None) * 2 + (g['hats'][me['room']] == p['id']) + rng.random())


def choose_vote(g, me, rng):
    roster, beliefs = room_view(g, me)
    team = me['allegiance']
    ids = {p['id'] for p in roster}
    support = {}
    for voter, choice in g.get('votes', {}).items():
        if voter in ids and voter != me['id'] and beliefs[voter][0] == team:
            support[choice] = support.get(choice, 0) + 1

    def score(p):
        guess, role = beliefs[p['id']]
        value = rng.random() * .8 + .6 * support.get(p['id'], 0)
        if p['id'] == me['id']:
            value += 1.8 if me['role'] in ('boss', 'saboteur', 'commissar') else .9
        elif guess == team:
            value += 2
        elif guess == OTHER[team]:
            value -= 3
        if g['hats'][me['room']] == p['id'] and guess != OTHER[team]:
            value += .7
        return value

    return max(roster, key=score)


def choose_send(g, me, rng):
    """The leader picks who leaves the room. Blue keeps Boss and Bomber apart, red brings them together."""
    roster, beliefs = room_view(g, me)
    role_of = {p['id']: beliefs[p['id']][1] for p in roster}
    boss_here = any(role == 'boss' for role in role_of.values())
    bomber_here = any(role == 'saboteur' for role in role_of.values())
    blue = me['allegiance'] == 'blue'

    def score(p):
        guess, role = beliefs[p['id']]
        value = rng.random()
        if blue:
            if role == 'boss':
                value -= 10
            if role == 'saboteur':
                value += 8 if boss_here else -8
            if boss_here and guess == 'red':
                value += 3
            if not boss_here and not bomber_here and guess == 'blue':
                value += 1
        else:
            if role == 'boss':
                value += -10 if bomber_here else 2
            if role == 'saboteur':
                value += -10 if boss_here else 6
            if boss_here and guess == 'blue':
                value += 2
        # Bots rarely send themselves unless it serves their own team's goal.
        if p['id'] == me['id'] and role not in ('saboteur',):
            value -= 1.5
        return value

    return max(roster, key=score)


def chat_line(g, me, rng):
    note = notes(g, me)
    team = me['allegiance']
    card = me['color']
    roster, beliefs = room_view(g, me)
    checked = me.get('checked')
    if me['role'] == 'commissar' and checked and not note.get('reported'):
        note['reported'] = True
        target = next((p for p in roster if p['name'] == checked['name']), None)
        color = checked['color']
        if team == 'red' and color == 'red' and rng.random() < .7:
            color = 'blue'
        if target:
            return f'Я проверил {checked["name"]}: карта {"синяя" if color == "blue" else "красная"}.'
    if me['role'] == 'quiet':
        return rng.choice([f'Карту не покажу, но я за {CLAIM[team]}.', f'Молчу. Скажу только: мы за {CLAIM[team]}.'])
    claim = card if me['role'] == 'spy' else team
    enemies = [p for p in roster if beliefs[p['id']][0] == OTHER[team] and p['id'] != me['id']]
    friends = [p for p in roster if beliefs[p['id']][0] == team and p['id'] != me['id']]
    lines = [f'Я за {CLAIM[claim]}.', f'Я за {CLAIM[claim]}, покажите карты.']
    if friends:
        lines.append(f'Я за {CLAIM[claim]}. Шапку предлагаю отдать — {rng.choice(friends)["name"]}.')
    if enemies:
        lines.append(f'Я за {CLAIM[claim]}. А вот {rng.choice(enemies)["name"]} мне не нравится.')
    if g['round'] == 3:
        lines.append(f'Последний раунд. Я за {CLAIM[claim]}, решаем внимательно.')
    return rng.choice(lines)


def wants_show(g, me, rng):
    note = notes(g, me)
    if note['show'] is None:
        chance = {'boss': .55, 'saboteur': .55, 'spy': .9}.get(me['role'], .8)
        note['show'] = rng.random() < chance
    return note['show'] or g['round'] == 3


def pending(g, me, rng):
    """The next play-phase action this bot still wants to take this round."""
    note = refresh(g, me)
    for stage in STAGES:
        if stage in note['done']:
            continue
        if stage == 'show' and (me['shown'] or me['role'] == 'quiet' or not wants_show(g, me, rng)):
            continue
        if stage == 'check' and (me['role'] != 'commissar' or me['used']):
            continue
        return stage
    return None


def step(room, bots, *, paced=False, rng=None):
    """Make bots act. Paced mode takes one action at a time so people can follow the game."""
    g = room.get('tabletop')
    if not g or g['kind'] != 'boss':
        return 0
    tt.tick(g)
    rng = rng or random.Random()
    now = time.time()
    if paced and now < g.get('bot_next', 0):
        return 0
    bots = [token for token in bots if token in room['players']]

    def act(token, action, **fields):
        tt.action(room, token, {'action': action, 'instance': g['instance'], 'revision': g['revision'], **fields})

    def rest(count):
        if paced and count:
            g['bot_next'] = time.time() + rng.uniform(*PACE)
        return count

    if g['phase'] == 'setup':
        count = 0
        for token in bots:
            if token not in g['members']:
                act(token, 'seat', team='join')
            if not g['members'][token]['ready']:
                act(token, 'ready')
                count += 1
            if paced and count:
                break
        return rest(count)

    if g['phase'] == 'exchange':
        count = 0
        for token in bots:
            me = g['members'].get(token)
            if me and g['hats'].get(me['room']) == me['id'] and me['room'] not in g['sent']:
                act(token, 'send', target=choose_send(g, me, rng)['id'])
                count += 1
                if paced or g['phase'] != 'exchange':
                    break
        return rest(count)

    if g['phase'] != 'play':
        return 0
    queue = []
    for token in bots:
        me = g['members'].get(token)
        if me and (stage := pending(g, me, rng)):
            queue.append((STAGES.index(stage), rng.random(), token, me, stage))
    queue.sort()
    count = 0
    for _, _, token, me, stage in queue[:1] if paced else queue:
        if stage == 'show':
            act(token, 'show')
        elif stage == 'check':
            act(token, 'check', target=choose_check(g, me, rng)['id'])
        elif stage == 'chat':
            act(token, 'chat', text=chat_line(g, me, rng))
        elif stage == 'vote':
            act(token, 'vote', target=choose_vote(g, me, rng)['id'])
        notes(g, me)['done'].append(stage)
        count += 1
    return rest(count)
