"""Multiplayer party rounds. Private prompts and votes never leave the server early."""
import random
import secrets
import time
try:
    from . import spy_game, reaction, bunker_game, sigame
except ImportError:
    import spy_game, reaction, bunker_game, sigame

WORDS=['Космонавт','Зубная щётка','Пингвин','Самолёт','Пицца','Детектив','Будильник','Мороженое','Рыбалка','Балерина','Пылесос','Дракон','Фотограф','Караоке','Осьминог','Черепаха','Парашют']
TRUTHS=['Какой у тебя самый странный талант?','Какой момент из детства ты вспоминаешь чаще всего?','Какую песню ты знаешь наизусть, но редко признаёшься?','Что ты давно хочешь попробовать?','Какая твоя самая смешная привычка?','Куда бы ты отправился прямо сейчас?','Что тебя всегда смешит?']
DARES=['Изобрази животное, пока остальные не угадают.','Придумай рекламный слоган для соседа справа.','Станцуй 15 секунд без музыки.','Изобрази ведущего прогноза погоды.','Скажи каждому игроку по приятной вещи.','Спой строчку любой песни шёпотом.','Покажи свою самую смешную походку.']
WHO=['Кто скорее сорвётся в спонтанное путешествие?','Кто скорее забудет, зачем вошёл в комнату?','Кто скорее станет знаменитым?','Кто скорее уснёт во время фильма?','Кто скорее заведёт необычного питомца?','Кто скорее подружится с незнакомцем?','Кто скорее начнёт танцевать первым?']
STORY=[('Кто наш герой?',['Кот-детектив','Уставший космонавт','Повар-волшебник','Пенсионерка-шпион']),('Где происходит история?',['В космическом лифте','В заброшенном кинотеатре','В круглосуточном супермаркете','На летающем острове']),('Что пошло не так?',['Исчезли все носки','Время пошло назад','Пропал завтрак','Луна упала в пруд']),('Кто злодей?',['Говорящий холодильник','Злобный будильник','Армия пылесосов','Таинственный сосед']),('Какой у героя план?',['Устроить конкурс талантов','Найти волшебную ложку','Притвориться мебелью','Попросить помощи у голубей']),('Неожиданный поворот',['Злодей оказался другом','Всё случилось во сне кота','План придумала бабушка','Появился второй холодильник']),('Кто поможет герою?',['Храбрый хомяк','Говорящая маршрутка','Почтальон из будущего','Команда уток']),('Чем всё закончилось?',['Все открыли кафе','Герой выиграл танцевальный батл','Мир спасла пицца','Все помирились за чаем'])]
WORDS += ['Ананас','Арбуз','Барабан','Батут','Бегемот','Бинокль','Блин','Бобёр','Ботинок','Букет','Велосипед','Вертолёт','Водопад','Воздушный шар','Волшебник','Воробей','Гамак','Гитара','Глобус','Гном','Голубь','Градусник','Гриб','Гусеница','Дельфин','Дирижёр','Дождевик','Дракула','Единорог','Ёжик','Жираф','Жонглёр','Заяц','Зебра','Зонтик','Кабан','Кактус','Кальмар','Кенгуру','Клавиатура','Клоун','Комар','Корабль','Корова','Краб','Кузнечик','Лабиринт','Лампа','Лев','Ледокол','Лягушка','Маяк','Медведь','Мельница','Микрофон','Муравей','Носорог','Обезьяна','Облако','Одуванчик','Официант','Панда','Паровоз','Пельмень','Пианино','Пират','Пожарный','Попкорн','Почтальон','Привидение','Пчела','Радуга','Ракета','Робот','Русалка','Самокат','Светофор','Скрипка','Слон','Снеговик','Собака','Сова','Солдат','Страус','Сыр','Танцор','Телескоп','Тигр','Трактор','Трамвай','Тюлень','Улитка','Утюг','Факел','Фейерверк','Фламинго','Фонтан','Хомяк','Художник','Цирк','Чайник','Часы','Чемодан','Шарф','Шахматы','Шоколад','Щенок','Электрик','Якорь','Ящерица','Аквалангист','Библиотекарь','Вампир','Гладиатор','Дворник','Журналист','Капитан','Маляр','Пекарь','Садовник','Таксист','Фермер','Шахтёр','Астронавт','Будильник','Вулкан','Молния','Подводная лодка','Микроскоп','Сковорода','Карусель','Футболист','Фокусник','Космодром','Медуза','Попугай','Пианино','Скейтборд','Кофемолка','Косилка','Термометр','Самовар','Бутерброд']
WORDS = list(dict.fromkeys(WORDS))
TITLES={'croc':'Крокодил','truth':'Правда или действие','twotruths':'Две правды и одна ложь','screenwriter':'Безумный сценарист','who':'Кто скорее?'}

from pathlib import Path
import json
WHO=list(dict.fromkeys(WHO+json.loads((Path(__file__).parent/'party_prompts.json').read_text(encoding='utf-8'))['who']))

def draw(g,key,values):
    if not g.setdefault('decks',{}).get(key):
        g['decks'][key]=random.sample(values,len(values))
    return g['decks'][key].pop()

FACTS_SECONDS=300
FACTS_VOTE_SECONDS=60

def people(room): return {room['host']:room['host_name'],**{k:p['name'] for k,p in room['players'].items()}}
def start(room,mode,rounds=10,pack=None):
    if mode=='spy':return spy_game.start(room,rounds)
    if mode=='bunker':return bunker_game.start(room)
    if mode=='sigame':return sigame.start(room,pack)
    if mode=='reaction':return reaction.start(room,rounds)
    if mode not in TITLES: raise ValueError('Игра не найдена')
    minimum=3 if mode in ('twotruths','who') else 2
    if len(people(room))<minimum: raise ValueError(f'Нужно минимум {minimum} игрока, включая ведущего')
    game={'id':mode,'title':TITLES[mode],'instance':secrets.token_urlsafe(12),'round':0,'phase':'result','scores':{},'story':[],'total_rounds':rounds}
    room['party']=game
    if mode=='twotruths':return start_facts(room)
    next_round(room)
def start_facts(room):
    """Everyone writes their three statements at the same time, then the sets are guessed one by one."""
    g=room['party'];players=people(room)
    for token,name in players.items():g['scores'].setdefault(token,{'name':name,'score':0})
    g.update(phase='write',eligible=players,sets={},queue=[],votes={},choices=[],actor=None,lie=None,total_rounds=len(players),deadline=time.time()+FACTS_SECONDS)
def facts_author(g):
    g['round']+=1;g['actor']=g['queue'][g['round']-1];own=g['sets'][g['actor']]
    choices=[{'id':secrets.token_urlsafe(8),'text':fact,'is_lie':i==own['lie']} for i,fact in enumerate(own['facts'])];random.shuffle(choices)
    g.update(phase='vote',votes={},choices=choices,lie=next(c['id'] for c in choices if c['is_lie']),deadline=time.time()+FACTS_VOTE_SECONDS)
def facts_voting(g):
    g['queue']=[token for token in g['eligible'] if token in g['sets']];g['total_rounds']=len(g['queue']);g['round']=0
    if g['queue']:facts_author(g)
    else:g.update(phase='finished',deadline=None)
def next_round(room):
    g=room['party']; mode=g['id']
    if mode=='spy':return spy_game.next_round(room)
    if mode=='bunker':return bunker_game.next_from_host(room)
    if mode=='sigame':return sigame.next_round(room)
    if mode=='reaction':return reaction.next_round(room)
    if g['phase']!='result': raise ValueError('Дождитесь окончания раунда')
    if mode=='twotruths':
        if g['round']>=len(g['queue']):g['phase']='finished'
        else:facts_author(g)
        return
    if g['round']>=g['total_rounds']: g['phase']='finished'; return
    players=people(room)
    minimum=3 if mode in ('twotruths','who') else 2
    if len(players)<minimum: raise ValueError(f'Нужно минимум {minimum} игрока, включая ведущего')
    g['round']+=1;g['eligible']=players;g['votes']={};g['choices']=[];g['deadline']=time.time()+60
    for token,name in players.items():g['scores'].setdefault(token,{'name':name,'score':0})
    roster=list(players);g['actor']=roster[(g['round']-1)%len(roster)]
    if mode=='croc': g.update({'phase':'guess','word':draw(g,'words',WORDS),'guesser':None})
    elif mode=='truth':g.update({'phase':'choose','prompt':None,'deadline':None})
    elif mode=='twotruths':g.update({'phase':'write','facts':[],'lie':None,'deadline':time.time()+120})
    elif mode=='screenwriter':
        prompt,_=STORY[(g['round']-1)%len(STORY)];g.update({'phase':'write','prompt':prompt,'answers':{},'deadline':time.time()+120})
    else:
        g.update({'phase':'vote','prompt':draw(g,'who',WHO),'choices':[{'id':secrets.token_urlsafe(12),'text':name,'owner':token} for token,name in players.items()],'deadline':time.time()+30})
def end_vote(g):
    if g['id']=='twotruths':
        for voter,choice in g['votes'].items():
            if choice==g['lie']:g['scores'][voter]['score']+=100
            else:g['scores'][g['actor']]['score']+=100
    elif g['id']=='screenwriter':
        counts={choice['id']:list(g['votes'].values()).count(choice['id']) for choice in g['choices']}
        winning=max(g['choices'],key=lambda v:counts[v['id']]) if g['votes'] else None
        g['story'].append({'prompt':g['prompt'],'answer':winning['text'] if winning else 'Продолжение не выбрано'})
        for selected in g['votes'].values():
            owner=next(c['owner'] for c in g['choices'] if c['id']==selected)
            g['scores'][owner]['score']+=100
    elif g['id']=='who':
        for selected in g['votes'].values():
            target=next((c['owner'] for c in g['choices'] if c['id']==selected),None)
            if target:g['scores'][target]['score']+=100
    g['phase']='result'
def update(room):
    g=room.get('party')
    if not g:return
    if g['id']=='spy':return spy_game.update(room)
    if g['id']=='bunker':return bunker_game.update(room)
    if g['id']=='sigame':return sigame.update(room)
    if g['id']=='reaction':return reaction.update(room)
    if g['phase']=='guess' and time.time()>=g['deadline']:g['phase']='result'
    if g['phase']=='write' and g['id']=='screenwriter' and (time.time()>=g['deadline'] or set(g['eligible'])<=set(g['answers'])):
        g['choices']=[{'id':secrets.token_urlsafe(12),'text':text,'owner':owner} for owner,text in g['answers'].items()]
        random.shuffle(g['choices'])
        if len(g['choices'])<2:
            g['story'].append({'prompt':g['prompt'],'answer':g['choices'][0]['text'] if g['choices'] else 'Никто не написал продолжение'})
            g['phase']='result'
        else:g.update(phase='vote',deadline=time.time()+45)
    elif g['phase']=='write' and g['id']=='twotruths':
        if time.time()>=g['deadline'] or set(g['eligible'])<=set(g['sets']):facts_voting(g)
    elif g['phase']=='write' and time.time()>=g['deadline']:g['phase']='result'
    if g['phase']=='vote':
        voters=set(g['eligible'])-({g['actor']} if g['id']=='twotruths' else set())
        if time.time()>=g['deadline'] or voters<=set(g['votes']):end_vote(g)
def action(room,token,kind,value='',facts=None,lie=None):
    if room['party']['id']=='spy':return spy_game.action(room,token,kind,value)
    if room['party']['id']=='bunker':return bunker_game.action(room,token,kind,value)
    if room['party']['id']=='sigame':return sigame.action(room,token,kind,value)
    if room['party']['id']=='reaction':return reaction.action(room,token,kind,value)
    update(room);g=room['party'];mode=g['id'];phase=g['phase']
    if token not in g['eligible']: raise ValueError('Вы присоединитесь со следующего раунда')
    if mode=='twotruths' and kind=='skip' and token==room['host'] and phase=='write':
        # The host may stop waiting; whoever is ready gets guessed.
        facts_voting(g);return
    if kind=='skip' and (token==g['actor'] or token==room['host']) and mode=='truth' and phase in ('choose','challenge'):
        g['phase']='result';return
    if mode=='screenwriter' and kind=='write' and phase=='write':
        if token in g['answers']:raise ValueError('Продолжение уже отправлено')
        text=value.strip()
        if not text or len(text)>500:raise ValueError('Напишите продолжение до 500 символов')
        g['answers'][token]=text;update(room);return
    if mode=='croc' and kind=='guess' and phase=='guess':
        if token==g['actor']:raise ValueError('Показывающий не угадывает')
        if not value.strip():raise ValueError('Введите вариант')
        if value.strip().casefold().replace('ё','е')==g['word'].casefold().replace('ё','е'):
            g['guesser']=token;g['scores'][token]['score']+=100;g['scores'][g['actor']]['score']+=100;g['phase']='result'
        return
    if mode=='truth' and token==g['actor']:
        if kind=='choose' and phase=='choose' and value in ('truth','dare'):
            g['phase']='challenge';g['prompt']=draw(g,value,TRUTHS if value=='truth' else DARES);g['choice']=value;return
        if kind=='done' and phase=='challenge':g['phase']='result';return
    if mode=='twotruths' and kind=='facts' and phase=='write':
        facts=[x.strip() for x in (facts or [])]
        if len(facts)!=3 or any(not x or len(x)>120 for x in facts) or lie not in (0,1,2):raise ValueError('Напишите три факта и отметьте ложь')
        if len(set(x.casefold() for x in facts))<3:raise ValueError('Факты должны отличаться')
        g['sets'][token]={'facts':facts,'lie':lie};update(room);return
    if mode=='twotruths' and kind=='unready' and phase=='write':
        g['sets'].pop(token,None);return
    if kind=='vote' and phase=='vote' and mode in ('twotruths','screenwriter','who'):
        if mode=='twotruths' and token==g['actor']:raise ValueError('Автор не голосует')
        if token in g['votes'] and mode!='twotruths':raise ValueError('Вы уже проголосовали')
        selected=next((c for c in g['choices'] if c['id']==value),None)
        if not selected:raise ValueError('Вариант не найден')
        if mode in ('who','screenwriter') and selected['owner']==token:raise ValueError('За себя голосовать нельзя')
        g['votes'][token]=value;update(room);return
    raise ValueError('Сейчас это действие недоступно')
def view(room,token):
    g=room.get('party')
    if not g:return None
    if g['id']=='spy':return spy_game.view(room,token)
    if g['id']=='bunker':return bunker_game.view(room,token)
    if g['id']=='sigame':return sigame.view(room,token)
    if g['id']=='reaction':return reaction.view(room,token)
    update(room);mode=g['id'];phase=g['phase'];actor=g['actor']
    result={'game_id':mode,'title':g['title'],'instance':g['instance'],'round':g['round'],'total':g['total_rounds'],'phase':phase,'actor':g['eligible'].get(actor),'is_actor':actor==token,'eligible':token in g['eligible'],'remaining':max(0,int(g['deadline']-time.time()+.999)) if g['deadline'] else None,'scores':sorted(g['scores'].values(),key=lambda p:-p['score']),'voted':token in g['votes'],'votes_count':len(g['votes']),'players_count':len(g['eligible']),'story':g['story']}
    if mode=='screenwriter':result['submitted']=token in g.get('answers',{});result['submitted_count']=len(g.get('answers',{}))
    if mode=='twotruths':
        mine=g.get('sets',{}).get(token)
        result.update(submitted=bool(mine),my_set=mine,submitted_count=len(g.get('sets',{})),my_vote=g['votes'].get(token),
                      ready_names=[g['eligible'][t] for t in g['eligible'] if t in g.get('sets',{})],waiting_names=[g['eligible'][t] for t in g['eligible'] if t not in g.get('sets',{})])
    if mode=='croc':
        if token==actor or phase=='result':result['word']=g['word']
        if phase=='result':result['guesser']=g['eligible'].get(g['guesser'])
    if mode=='truth' and phase in ('challenge','result'):result['prompt']=g.get('prompt');result['choice']=g.get('choice')
    if mode in ('screenwriter','who'):result['prompt']=g.get('prompt')
    if phase in ('vote','result','finished') and g.get('choices'):
        result['choices']=[{'id':c['id'],'text':c['text'],'own':c.get('owner')==token,**({'votes':list(g['votes'].values()).count(c['id']),'is_lie':c.get('is_lie',False)} if phase in ('result','finished') else {})} for c in g['choices']]
    return result
