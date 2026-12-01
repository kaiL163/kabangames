"""Private-role spy game; public state contains no hidden role before results."""
import random
import re
import secrets
import time

try:
    from .spy_locations import LOCATIONS,HEADS,GENERIC
except ImportError:
    from spy_locations import LOCATIONS,HEADS,GENERIC
QUESTIONS=['Здесь обычно тихо или шумно?','Что здесь можно увидеть?','В какой одежде сюда приходят?','Ты бы хотел здесь работать?']
TALK=('ask','answer','discuss')  # phases where people talk and may call an early vote
JUDGE_SECONDS=45

def players(room):return {room['host']:room['host_name'],**{k:p['name'] for k,p in room['players'].items()}}
def start(room,rounds=10):
    if len(players(room))<4:raise ValueError('Для «Шпиона» нужны минимум четыре игрока')
    room['party']={'id':'spy','title':'Шпион','instance':secrets.token_urlsafe(12),'round':0,'phase':'result','scores':{},'total_rounds':rounds}
    next_round(room)
def next_round(room):
    g=room['party']
    if g['phase']!='result':raise ValueError('Сначала закончите раунд')
    if g['round']>=g['total_rounds']:g['phase']='finished';return
    roster=players(room)
    if len(roster)<4:raise ValueError('Нужны минимум четыре игрока')
    g['round']+=1;g['eligible']=roster;g['order']=list(roster);g['spy']=random.choice(g['order']);g['location']=random.choice(LOCATIONS)
    g.update({'turn':0,'phase':'ask','question':None,'history':[],'votes':{},'deadline':time.time()+60,'winner':None,'early':False,'chat':[],'voice_done':[],
              'early_votes':[],'early_vote':False,'guess':None,'judge':None,'ids':{k:secrets.token_urlsafe(8) for k in roster}})
    for k,name in roster.items():g['scores'].setdefault(k,{'name':name,'score':0})
def pair(g):return g['order'][g['turn']%len(g['order'])],g['order'][(g['turn']+1)%len(g['order'])]
def early_needed(g):return len(g['eligible'])//2+1
def next_turn(g):
    g['turn']+=1;g['question']=None
    g['phase']='discuss' if g['turn']>=len(g['order']) else 'ask'
    g['deadline']=time.time()+(120 if g['phase']=='discuss' else 60)
def start_vote(g):g.update(phase='vote',deadline=time.time()+30)
def finish(g,winner):
    g['phase']='result';g['winner']=winner;g['judge']=None
    for k in g['eligible']:
        if (winner=='spy')==(k==g['spy']):g['scores'][k]['score']+=300 if winner=='spy' and g['early'] else 200

def normalize(text):
    text=text.casefold().replace('ё','е')
    return ' '.join(re.sub(r'[^0-9a-zа-я]+',' ',text).split())

def distance(a,b):
    previous=list(range(len(b)+1))
    for i,x in enumerate(a,1):
        current=[i]
        for j,y in enumerate(b,1):current.append(min(previous[j]+1,current[j-1]+1,previous[j-1]+(x!=y)))
        previous=current
    return previous[-1]

def matches(guess,location):
    """A written guess counts with small typos, without «ё», or by the key word («корабль»)."""
    guess,place,head=normalize(guess),normalize(location),normalize(HEADS.get(location,location))
    if not guess:return False
    if any(guess==text or distance(guess,text)<=(1 if len(text)<=6 else 2) for text in (place,head)):return True
    words=[word for word in head.split() if len(word)>=5 and word not in GENERIC]
    return any(word==part or len(part)>=5 and distance(word,part)<=1 for word in words for part in guess.split())

def update(room):
    g=room['party'];phase=g['phase']
    if phase in ('ask','answer') and time.time()>=g['deadline']:
        asker,target=pair(g);g['history'].append({'asker':g['eligible'][asker],'target':g['eligible'][target],'question':g['question'] or 'Вопрос не выбран','answer':'Время вышло'});next_turn(g)
    elif phase=='discuss' and time.time()>=g['deadline']:start_vote(g)
    elif phase=='vote' and (time.time()>=g['deadline'] or set(g['eligible'])<=set(g['votes'])):
        counts={k:list(g['votes'].values()).count(k) for k in g['eligible']};best=max(counts.values());leaders=[k for k,v in counts.items() if v==best]
        if best>0 and len(leaders)==1 and leaders[0]==g['spy']:finish(g,'citizens')
        else:g['phase']='locate';g['deadline']=time.time()+30
    elif phase=='locate' and time.time()>=g['deadline']:finish(g,'citizens')
    elif phase=='judge' and time.time()>=g['deadline']:
        g['guess']['verdict']='Никто не подтвердил ответ';finish(g,'citizens')

def action(room,token,kind,value):
    update(room);g=room['party'];phase=g['phase']
    if token not in g['eligible']:raise ValueError('Вы присоединитесь в следующем раунде')
    asker,target=pair(g);spy=token==g['spy']
    if kind=='chat' and phase in TALK:
        text=value.strip()
        if not text or len(text)>500:raise ValueError('Сообщение: от 1 до 500 символов')
        g.setdefault('chat',[]).append({'id':secrets.token_hex(8),'name':g['eligible'][token],'text':text});g['chat']=g['chat'][-100:];return
    if kind=='ask' and phase=='ask' and token==asker:
        text=value.strip()
        if not text or len(text)>300:raise ValueError('Напишите вопрос до 300 символов')
        g['question']=text;g['phase']='answer';g['deadline']=time.time()+60;return
    if kind=='voice_answer' and phase=='answer' and token==target:
        g['history'].append({'asker':g['eligible'][asker],'target':g['eligible'][target],'question':g['question'],'answer':'Ответ дан голосом / в Discord'});next_turn(g);return
    if kind=='ready_vote' and phase=='discuss':
        done=g.setdefault('voice_done',[])
        if token not in done:done.append(token)
        if set(g['eligible'])<=set(done):start_vote(g)
        return
    if kind=='early_vote' and phase in TALK:
        # Anyone may call the vote early; it starts once more than half of the players agree.
        votes=g['early_votes']
        if token in votes:votes.remove(token)
        else:votes.append(token)
        if len(votes)>=early_needed(g):g['early_vote']=True;start_vote(g)
        return
    if kind=='answer' and phase=='answer' and token==target:
        if not value.strip():raise ValueError('Напишите ответ')
        g['history'].append({'asker':g['eligible'][asker],'target':g['eligible'][target],'question':g['question'],'answer':value.strip()});next_turn(g);return
    if kind=='spy_guess' and spy and phase in TALK+('locate',):
        text=value.strip()
        if not text or len(text)>60:raise ValueError('Напиши локацию, до 60 символов')
        right=matches(text,g['location'])
        g['early']=phase!='locate';g['guess']={'text':text,'how':'text','verdict':'Верно' if right else 'Неверно'}
        finish(g,'spy' if right else 'citizens');return
    if kind=='spy_said' and spy and phase in TALK+('locate',):
        # The spy named the place aloud; the other players confirm whether it was right.
        g['early']=phase!='locate';g['guess']={'text':'названа вслух','how':'voice','verdict':None}
        g.update(phase='judge',deadline=time.time()+JUDGE_SECONDS);return
    if kind=='judge' and phase=='judge' and not spy:
        if value not in ('yes','no'):raise ValueError('Выберите ответ')
        g['guess']['verdict']=f'{"Верно" if value=="yes" else "Неверно"} — подтвердил {g["eligible"][token]}'
        finish(g,'spy' if value=='yes' else 'citizens');return
    if kind=='vote' and phase=='vote':
        if token in g['votes']:raise ValueError('Голос уже принят')
        who=next((k for k,v in g['ids'].items() if v==value),None)
        if who is None or who==token:raise ValueError('Выберите другого игрока')
        g['votes'][token]=who;update(room);return
    raise ValueError('Сейчас это действие недоступно')

def view(room,token):
    update(room);g=room['party'];asker,target=pair(g);phase=g['phase']
    g.setdefault('early_votes',[]);g.setdefault('guess',None)
    result={'game_id':'spy','title':'Шпион','instance':g['instance'],'round':g['round'],'total':g['total_rounds'],'phase':phase,'eligible':token in g['eligible'],'remaining':max(0,int(g['deadline']-time.time()+.999)),'is_spy':token==g['spy'],'is_asker':token==asker,'is_target':token==target,'asker':g['eligible'][asker],'target':g['eligible'][target],'chat':g.get('chat',[]),'ready_vote':token in g.get('voice_done',[]),'question':g['question'],'questions':QUESTIONS,'history':g['history'],'voted':token in g['votes'],'votes_count':len(g['votes']),'players_count':len(g['eligible']),'scores':sorted(g['scores'].values(),key=lambda v:-v['score'])}
    result.update(early_votes=len(g['early_votes']),early_needed=early_needed(g),my_early=token in g['early_votes'],early_vote=g.get('early_vote',False),
                  spy_name_judge=g['eligible'][g['spy']] if phase=='judge' else None)
    if token in g['eligible'] and token!=g['spy']:result['location']=g['location']
    if phase=='vote':result['choices']=[{'id':g['ids'][k],'text':name,'own':token==k} for k,name in g['eligible'].items()]
    if phase in ('result','finished'):
        counts={}
        for who in g['votes'].values():counts[who]=counts.get(who,0)+1
        result.update({'location':g['location'],'spy_name':g['eligible'][g['spy']],'winner':g['winner'],'guess':g['guess'],
                       'tally':sorted(({'name':g['eligible'][k],'votes':v,'spy':k==g['spy']} for k,v in counts.items()),key=lambda x:-x['votes'])})
    return result
