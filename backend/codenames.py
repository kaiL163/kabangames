"""Server-owned Codenames state, private keys and individual team clocks."""
import math
import json
import random
import re
import secrets
import time
from pathlib import Path

ROOT=Path(__file__).parent
normalize=lambda text:re.sub(r'\s+',' ',text.strip()).casefold().replace('ё','е')
WORDS=sorted({normalize(word).upper() for filename in ('codenames_words.txt','codenames_extra.txt') for word in (ROOT/filename).read_text(encoding='utf-8-sig').split()})
THEMES={'normal':{'title':'Обычная','words':WORDS},**json.loads((ROOT/'codenames_themes.json').read_text(encoding='utf-8-sig'))}
for theme in THEMES.values():theme['words']=sorted({normalize(word).upper() for word in theme['words']})
TEAMS=('red','blue','green')
NAMES={'red':'Красные','blue':'Синие','green':'Зелёные'}
COLOR_NAMES={**NAMES,'neutral':'мирный житель','assassin':'убийца'}
VOTE_DELAY=2  # seconds between the team agreeing on a word and the word opening
def other(team):return 'blue' if team=='red' else 'red'
def teams(game):return TEAMS[:game.get('team_count',2)]
def people(room):return {room['host']:room['host_name'],**{token:p['name'] for token,p in room['players'].items()}}
def seats(game,team):return [(token,seat) for token,seat in game['seats'].items() if seat['team']==team]
def log(game,text):
    game['history'].append({'id':secrets.token_hex(6),'text':text})
    game['history']=game['history'][-150:]
def remaining(game,team):return sum(c['color']==team and not c['revealed'] for c in game['cards'])
def alive(game):return [team for team in teams(game) if team not in game['eliminated']]

def migrate(game):
    game.setdefault('team_count',2);game.setdefault('theme','normal');game.setdefault('bonus',0)
    game.setdefault('time_limits',{team:game.get('seconds',0) for team in TEAMS})
    game.setdefault('eliminated',[]);game.setdefault('clues',[]);game.setdefault('votes',{});game.setdefault('vote_lock',None);game.setdefault('expel_used',{})
    if game.get('timer_mode')!='turn':
        game.update(timer_mode='turn',bonus=0,time_limits={team:60 for team in TEAMS},clocks={team:60 for team in teams(game)},running_since=time.time() if game['phase'] in ('clue','guess') else None)
    if 'clocks' not in game:
        game['clocks']={team:(max(0,game['deadline']-time.time()) if team==game.get('turn') and game.get('deadline') else game.get('seconds') or None) for team in teams(game)}
        game['running_since']=time.time() if game['phase'] in ('clue','guess') else None

def setup(room):
    room['codenames']={'instance':secrets.token_hex(12),'phase':'setup','seats':{},'traitor':False,'seconds':0,'team_count':2,'theme':'normal','bonus':0,'timer_mode':'turn','time_limits':{team:60 for team in TEAMS},'clocks':{},'running_since':None,'eliminated':[],'cards':[],'turn_number':0,'history':[],'clue':None,'winner':None,'reason':'','deadline':None,'clues':[],'votes':{},'vote_lock':None,'expel_used':{}}

def clocks(game,now=None):
    now=time.time() if now is None else now
    result=dict(game['clocks'])
    team=game.get('turn');started=game.get('running_since')
    if started is not None and result.get(team) is not None:result[team]=max(0,result[team]-(now-started))
    return result

def settle(game):
    game['clocks']=clocks(game)
    game['running_since']=None

def clear_votes(game):
    game.update(votes={},vote_lock=None)

def finish(game,winner,reason):
    settle(game);clear_votes(game);game.update(phase='finished',winner=winner,reason=reason,deadline=None)
    log(game,reason)

def following(game):
    order=teams(game);index=order.index(game['turn'])
    return next(order[(index+step)%len(order)] for step in range(1,len(order)+1) if order[(index+step)%len(order)] not in game['eliminated'])

def next_turn(game,penalty=False):
    previous=game['turn'];settle(game);clear_votes(game)
    if previous not in game['eliminated']:game['clocks'][previous]=game['time_limits'][previous] or None
    game['turn']=following(game);game['turn_number']+=1
    game['clocks'][game['turn']]=game['time_limits'][game['turn']] or None
    game.update(phase='penalty' if penalty else 'clue',clue=None,running_since=None if penalty else time.time(),deadline=None)

def eliminate(game,reason,team=None):
    team=team or game['turn'];playing=team==game['turn'];settle(game)
    game['eliminated'].append(team)
    # Eliminated agents are neutralised and publicly opened, keeping remaining keys fair.
    for card in game['cards']:
        if card['color']==team:card['revealed']=True
    log(game,f'{NAMES[team]} выбыли: {reason}')
    if len(alive(game))==1:finish(game,alive(game)[0],f'{NAMES[alive(game)[0]]} — последняя команда в игре. {reason}')
    elif playing:next_turn(game)
    else:game['running_since']=time.time() if game['phase'] in ('clue','guess') else None

def guessers(game,team,roster):
    """Agents (and a hidden traitor) of the team who are still in the room: they open words together."""
    return [token for token,seat in seats(game,team) if seat['role'] in ('operative','traitor') and token in roster]

def expel(room,token,game,seat,target_id):
    """Traitor mode: the captain names the traitor once. A right call removes them, a wrong one loses the game."""
    team=seat['team']
    if not game['traitor'] or seat['role']!='captain':raise ValueError('Разоблачить предателя может капитан в режиме с предателями')
    if game['expel_used'].get(team):raise ValueError('Капитан уже использовал разоблачение')
    members=seats(game,team)
    target=next((key for index,(key,other) in enumerate(members) if str(index)==target_id),None)
    if target is None or game['seats'][target]['role'] not in ('operative','traitor'):raise ValueError('Выберите агента своей команды')
    game['expel_used'][team]=True;name=game['seats'][target]['name']
    if game['seats'][target]['role']=='traitor':
        game['seats'][target]['role']='expelled';game['votes'].pop(target,None)
        log(game,f'Капитан команды «{NAMES[team]}» разоблачил предателя: {name} выбывает из команды.')
        if game['vote_lock']:game['vote_lock']=None
        return
    log(game,f'Капитан команды «{NAMES[team]}» обвинил {name}, но это не предатель.')
    eliminate(game,'капитан ошибся с предателем.',team)

def reveal(game,card):
    """Open a card and apply its consequences."""
    clear_votes(game);penalty=game['phase']=='penalty'
    card['revealed']=True
    log(game,f'Открыто «{card["word"]}» — {COLOR_NAMES[card["color"]]}.')
    clue=game['clue']
    if clue and not penalty and game['clues'] and game['clues'][-1]['id']==clue.get('id'):
        game['clues'][-1]['results'].append({'word':card['word'],'color':card['color']})
    if card['color']=='assassin':eliminate(game,'открыт убийца.');return
    for team in alive(game):
        if remaining(game,team)==0:finish(game,team,f'{NAMES[team]} нашли всех своих агентов.');return
    if penalty:game.update(phase='clue',running_since=time.time())
    elif card['color']!=game['turn']:next_turn(game)
    elif clue:clue['found']=clue.get('found',0)+1

def vote(game,token,card,roster):
    """Toggle the agent's vote. When every agent of the team picks the same word, it opens after VOTE_DELAY."""
    votes=game['votes']
    if votes.get(token)==card['id']:votes.pop(token)
    else:votes[token]=card['id']
    team=guessers(game,game['turn'],roster)
    choices={votes.get(member) for member in team}
    if len(choices)==1 and None not in choices:
        if not game['vote_lock'] or game['vote_lock']['card']!=card['id']:game['vote_lock']={'card':card['id'],'at':time.time()+VOTE_DELAY}
    else:game['vote_lock']=None

def tick(game):
    migrate(game)
    lock=game.get('vote_lock')
    if lock and game['phase']=='guess' and time.time()>=lock['at']:
        card=next((card for card in game['cards'] if card['id']==lock['card'] and not card['revealed']),None)
        if card:reveal(game,card)
        else:clear_votes(game)
    if game['phase'] in ('clue','guess') and clocks(game).get(game['turn']) is not None and clocks(game)[game['turn']]<=0:
        log(game,f'Время команды «{NAMES[game["turn"]]}» истекло. Ход переходит дальше.')
        next_turn(game)

def begin(room):
    game=room['codenames'];roster=people(room)
    for team in teams(game):
        members=seats(game,team);minimum=3 if game['traitor'] else 2
        if len(members)<minimum:raise ValueError(f'{NAMES[team]}: нужно минимум {minimum} игрока')
        if sum(seat['role']=='captain' for _,seat in members)!=1:raise ValueError('У каждой команды должен быть один капитан')
        if any(token not in roster or not seat['ready'] for token,seat in members):raise ValueError('Все участники команд должны быть в комнате и готовы')
    first=secrets.choice(teams(game));three=game['team_count']==3
    colors=[team for team in teams(game) for _ in range((10 if team==first else 9) if three else (9 if team==first else 8))]+['neutral']*7+['assassin']
    random.SystemRandom().shuffle(colors)
    words=random.SystemRandom().sample(THEMES[game['theme']]['words'],len(colors))
    game['cards']=[{'id':str(index),'word':word,'color':colors[index],'revealed':False} for index,word in enumerate(words)]
    if game['traitor']:
        for team in teams(game):
            candidates=[token for token,seat in seats(game,team) if seat['role']=='operative']
            game['seats'][secrets.choice(candidates)]['role']='traitor'
    game.update(phase='clue',turn=first,turn_number=1,clue=None,running_since=time.time(),clocks={team:game['time_limits'][team] or None for team in teams(game)})
    log(game,f'Партия началась. Первыми ходят {NAMES[first].lower()}. Тема: {THEMES[game["theme"]]["title"]}.')

def action(room,token,body):
    game=room['codenames'];migrate(game)
    if body.instance!=game['instance']:raise ValueError('Партия уже сменилась. Обновите страницу.')
    tick(game);host=token==room['host'];kind=body.action
    if kind=='reset':
        if not host:raise ValueError('Новую партию создаёт ведущий')
        setup(room);return
    if game['phase']=='setup':
        if kind=='configure':
            if not host:raise ValueError('Настройки меняет ведущий')
            theme=getattr(body,'theme',game['theme']);count=getattr(body,'team_count',game['team_count'])
            if theme not in THEMES or count not in (2,3):raise ValueError('Проверьте тему и число команд')
            game.update(traitor=body.traitor,theme=theme,team_count=count,bonus=0,time_limits={team:getattr(body,'time_'+team,60) for team in TEAMS})
            game['seats']={key:seat for key,seat in game['seats'].items() if seat['team'] in teams(game)}
            for seat in game['seats'].values():seat['ready']=False
            return
        if kind=='seat':
            if body.team not in teams(game) and body.team!='spectator':raise ValueError('Выберите команду')
            if body.team=='spectator':game['seats'].pop(token,None);return
            if body.role not in ('captain','operative'):raise ValueError('Выберите роль')
            if body.role=='captain' and any(key!=token and seat['role']=='captain' for key,seat in seats(game,body.team)):raise ValueError('В этой команде уже есть капитан')
            game['seats'][token]={'team':body.team,'role':body.role,'ready':False,'name':people(room)[token]};return
        if kind=='ready':
            seat=game['seats'].get(token)
            if not seat:raise ValueError('Сначала выберите команду и роль')
            seat['ready']=not seat['ready'];return
        if kind=='start':
            if not host:raise ValueError('Партию запускает ведущий')
            begin(room);return
        raise ValueError('Дождитесь начала партии')
    if game['phase']=='finished':raise ValueError('Партия завершена')
    if body.turn!=game['turn_number']:raise ValueError('Ход сменился. Действие не принято.')
    seat=game['seats'].get(token)
    if not seat and not(host and kind=='invalid_clue'):raise ValueError('Вы наблюдатель до следующей партии')
    if seat and seat['team'] in game['eliminated']:raise ValueError('Ваша команда выбыла. Дождитесь следующей партии.')
    current=bool(seat and seat['team']==game['turn'])
    if kind=='clue':
        # After the team finds one of its words, the captain may give another clue within the same turn.
        again=game['phase']=='guess' and bool(game['clue']) and game['clue'].get('found',0)>0
        if not current or seat['role']!='captain' or not(game['phase']=='clue' or again):raise ValueError('Новый шифр можно дать в начале хода или после угаданного слова')
        clue=(getattr(body,'text','') or body.word).strip()
        if not clue or len(clue)>200 or any(ord(char)<32 for char in clue):raise ValueError('Введите шифр длиной до 200 символов')
        entry={'id':secrets.token_hex(6),'team':game['turn'],'turn':game['turn_number'],'text':clue,'results':[]}
        game['clues'].append(entry);game['clues']=game['clues'][-120:]
        clear_votes(game);game.update(clue={'id':entry['id'],'text':clue,'found':0},phase='guess')
        log(game,f'{"Ещё один шифр" if again else "Шифр"} команды «{NAMES[game["turn"]]}»: {clue}');return
    if kind=='invalid_clue':
        if game['phase']!='guess' or not(host or current and seat['role']=='captain'):raise ValueError('Нарушение подтверждает ведущий или капитан, давший шифр')
        log(game,'Шифр признан неверным. Следующая команда бесплатно открывает своё слово.')
        next_turn(game,penalty=True);return
    if kind=='expel':
        expel(room,token,game,seat,getattr(body,'target','') or '');return
    if seat and seat['role']=='expelled':raise ValueError('Тебя разоблачили: ты больше не играешь за команду')
    if kind=='end_turn':
        if not current or seat['role']=='captain' or game['phase']!='guess':raise ValueError('Ход завершают угадывающие игроки текущей команды')
        log(game,'Команда завершила ход.');next_turn(game);return
    if kind=='guess':
        penalty=game['phase']=='penalty'
        if not current or penalty and seat['role']!='captain' or not penalty and (seat['role']=='captain' or game['phase']!='guess'):raise ValueError('Сейчас вы не можете открывать карты')
        card=next((card for card in game['cards'] if card['id']==body.card_id),None)
        if not card or card['revealed']:raise ValueError('Карточка недоступна')
        if penalty and card['color']!=game['turn']:raise ValueError('При штрафе капитан выбирает только своё слово')
        roster=people(room)
        if penalty or len(guessers(game,game['turn'],roster))<=1:reveal(game,card)
        else:vote(game,token,card,roster)
        return
    raise ValueError('Действие недоступно')

def view(room,token):
    game=room.get('codenames')
    if not game:return None
    tick(game);roster=people(room);me=game['seats'].get(token);phase=game['phase']
    values=clocks(game)
    result={key:game[key] for key in ('instance','phase','traitor','seconds','turn_number','history','clue','winner','reason','team_count','theme','bonus','time_limits','eliminated')}
    result.update(turn=game.get('turn'),team_order=list(teams(game)),columns=6 if game['team_count']==3 else 5,
        team_clocks={team:None if value is None else max(0,math.ceil(value)) for team,value in values.items()},
        remaining=None if values.get(game.get('turn')) is None else max(0,math.ceil(values[game['turn']])),
        themes=[{'id':key,'title':theme['title'],'count':len(theme['words'])} for key,theme in THEMES.items()],
        me={'team':me['team'],'role':me['role'],'ready':me['ready']} if me else None,
        teams={team:[{'id':str(index),'name':roster.get(key,seat['name']),'role':seat['role'] if phase=='finished' or seat['role'] in ('captain','expelled') else 'operative','ready':seat['ready'],'present':key in roster} for index,(key,seat) in enumerate(seats(game,team))] for team in teams(game)},
        spectators=[name for key,name in roster.items() if key not in game['seats']],counts={team:remaining(game,team) for team in teams(game)},
        clues=game['clues'],guessers=len(guessers(game,game['turn'],roster)) if game.get('turn') else 0)
    ballots={}
    for key,card_id in game['votes'].items():
        seat=game['seats'].get(key)
        if seat:ballots.setdefault(card_id,[]).append({'name':roster.get(key,seat['name']),'me':key==token})
    lock=game['vote_lock']
    result['can_expel']=bool(me and game['traitor'] and me['role']=='captain' and phase in ('clue','guess','penalty') and me['team'] not in game['eliminated'] and not game['expel_used'].get(me['team']))
    result.update(votes=ballots,my_vote=game['votes'].get(token),
        vote_lock={'card':lock['card'],'ms':max(0,round((lock['at']-time.time())*1000))} if lock else None)
    result['cards']=[]
    for card in game['cards']:
        see=phase=='finished' or card['revealed'] or me and (me['role']=='captain' or me['role']=='traitor' and (card['color'] in teams(game) and card['color']!=me['team'] or card['color']=='assassin'))
        result['cards'].append({'id':card['id'],'word':card['word'],'revealed':card['revealed'],'color':card['color'] if see else None})
    return result
