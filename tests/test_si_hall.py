import time
import unittest
from unittest.mock import patch
from fastapi.testclient import TestClient
from backend import main, sigame


class HallTests(unittest.TestCase):
    def setUp(self):
        rooms = patch.object(main, 'rooms', {})
        rooms.start()
        self.addCleanup(rooms.stop)
        self.client = TestClient(main.app)
        self.addCleanup(self.client.close)
        self.host = self.post('create', name='H', game_id='sigame',
                              si=dict(title='Weekend',password='private',capacity=2,timers=dict(oral=25)))
        self.code = self.host['code']
        self.room = main.rooms[self.code]

    def post(self, path, **body):
        response = self.client.post('/api/'+path,json=body)
        self.assertEqual(response.status_code,200,response.text)
        return response.json()

    def player(self,name):
        p = self.post('join',code=self.code,name=name,password='private')
        self.post('ready',**p)
        return p

    @unittest.skipUnless((main.static / 'index.html').is_file(), 'Requires built frontend')
    def test_hall_direct_navigation(self):
        for path in ('/sigame', '/sigame?code=ABCD', '/sigame/'):
            response = self.client.get(path)
            self.assertEqual(response.status_code, 200)
            self.assertIn('text/html', response.headers['content-type'])
            self.assertEqual(response.content, (main.static / 'index.html').read_bytes())

    def test_rtc_room_members_only(self):
        with patch.object(main, 'rtc_sessions', {}):
            guest = self.player('Guest')
            a, b = 'host-session-123', 'guest-session-123'
            self.post('rtc', **self.host, session=a, mic=True)
            data = self.post('rtc', **guest, session=b, events=[
                dict(to=a, kind='offer', data='test offer')])
            self.assertEqual([x['id'] for x in data['peers']], [a])
            self.assertNotIn(self.host['token'], str(data))
            result = self.post('rtc', **self.host, session=a, mic=True)
            self.assertEqual(result['messages'], [dict(sender=b, kind='offer', data='test offer')])
            self.assertFalse(self.post('rtc', **self.host, session=a)['messages'])
            self.assertFalse(self.post('rtc', **guest, session=b)['peers'])
            for payload in [dict(**guest,session=a),dict(code=self.code,token='wrong',session=b)]:
                self.assertEqual(self.client.post('/api/rtc',json=payload).status_code,403)
            self.assertNotIn('test offer', str(self.room))

    def test_friends_require_account_and_origin(self):
        self.assertEqual(self.client.post('/api/si/friends',json={}).status_code,401)
        self.assertEqual(self.client.post('/api/si/friends',json={},
            headers={'origin':'https://elsewhere.invalid'}).status_code,403)


    def test_return_and_privacy(self):
        a,b = self.player('A'),self.player('B')
        hall = self.client.get('/api/si/rooms').json()
        self.assertTrue(hall['rooms'][0]['locked'])
        for secret in ('private',self.host['token'],a['token'],self.room['si']['key']):
            self.assertNotIn(secret,str(hall))
        self.assertEqual(self.client.post('/api/join',json=dict(code=self.code,name='H')).status_code,403)
        self.post('party/start',**self.host,game_id='sigame')
        g = self.room['party']
        g['scores'][a['token']]['score'] = 550
        self.post('leave',**self.host)
        self.assertTrue(self.post('state',**a)['is_host'])
        self.assertTrue(g['paused'])
        self.post('leave',**a)
        self.assertTrue(self.post('state',**b)['is_host'])
        g['paused'] -= 12
        deadline = g['deadline']
        self.post('join',code=self.code,name='H',resume=self.host['token'])
        self.assertGreaterEqual(g['deadline'],deadline+12)
        self.assertFalse(g['paused'])
        self.assertTrue(self.post('state',**self.host)['is_host'])
        self.assertFalse(self.post('join',code=self.code,name='A',resume=a['token'])['host'])
        self.assertEqual(g['scores'][a['token']]['score'],550)

    def test_separate_presenter(self):
        a = self.player('A')
        presenter = self.post('state',**self.host)['players'][0]['id']
        self.post('party/start',**self.host,game_id='sigame',presenter=presenter)
        self.post('leave',**a)
        self.assertTrue(self.post('state',**self.host)['party']['paused'])
        self.post('join',code=self.code,name='A',resume=a['token'])
        self.assertTrue(self.post('state',**a)['party']['isPresenter'])
        self.room['si']['seen'][self.host['token']] -= 40
        self.assertTrue(self.post('state',**a)['is_host'])
        self.assertTrue(self.post('state',**self.host)['is_host'])

    def test_slots_before_and_during_play(self):
        a = self.player('A')
        def change(action, capacity, **opts):
            return self.post('si/slots',**self.host,action=action,capacity=capacity,**opts)['capacity']
        self.assertEqual(self.client.post('/api/si/slots',json=dict(**a,action='add',capacity=2)).status_code,403)
        self.assertEqual(change('remove',2),1)
        self.assertEqual(change('add',1),2)
        b = self.player('B')
        self.post('party/start',**self.host,game_id='sigame')
        g = self.room['party']
        g['scores'][b['token']]['score']=350
        self.assertEqual(change('add',2),3)
        c = self.post('join',code=self.code,name='C',password='private')
        self.assertEqual(len(self.post('state',**c)['party']['scores']),3)
        target=self.room['players'][a['token']]['public_id']
        self.assertEqual(change('remove',3,player_id=target),2)
        rows=self.post('state',**b)['party']['scores']
        self.assertEqual({p['name']:(p['position'],p['score']) for p in rows},{'B':(0,350),'C':(1,0)})
        self.assertEqual(self.client.post('/api/si/slots',json=dict(**self.host,action='remove',capacity=2)).status_code,409)

    def test_add_slot_mid_question(self):
        a,b=self.player('A'),self.player('B')
        self.post('party/start',**self.host,game_id='sigame')
        g=self.room['party']
        sigame.action(self.room,self.host['token'],'pick','0')
        g['deadline']=time.time()-.1
        sigame.update(self.room)
        before=(g['phase'],sigame.cell_id(g),g['deadline'])
        self.post('si/slots',**self.host,action='add',capacity=2)
        c=self.post('join',code=self.code,name='C',password='private')
        state=self.post('state',**c)['party']
        self.assertEqual(state['reserved'],{'2':'C'})
        self.assertNotIn(c['token'],g['eligible'])
        self.assertEqual(before,(g['phase'],sigame.cell_id(g),g['deadline']))
        sigame.advance(g,'board')
        self.assertEqual(len(self.post('state',**c)['party']['scores']),3)

    def test_fixed_seats_across_disconnect_kick_join_and_start(self):
        a,b = self.player('A'),self.player('B')
        def seats():
            return self.post('state',**self.host)['si']['seats']
        self.post('leave',**a)
        slots = seats()
        self.assertEqual([p['name'] for p in slots],['H','A','B'])
        self.assertFalse(slots[1]['connected'])
        self.post('manage-player',**self.host,player_id=slots[1]['id'],action='kick')
        self.assertIsNone(seats()[1])
        self.assertEqual(seats()[2]['name'],'B')
        c = self.player('C')
        self.assertEqual([p['name'] for p in seats()],['H','C','B'])
        self.post('leave',**c)
        self.post('party/start',**self.host,game_id='sigame')
        game = self.post('state',**b)['party']
        self.assertEqual(game['reserved'],{'0':'C'})
        self.assertEqual(game['scores'][0]['position'],1)
        self.post('join',name='C',code=self.code,resume=c['token'])
        game = self.post('state',**c)['party']
        self.assertEqual({p['name']:p['position'] for p in game['scores']},{'C':0,'B':1})

    def test_handoff_does_not_move_presenter_or_players(self):
        a,b = self.player('A'),self.player('B')
        self.post('si/waiting',**self.host,seat=2)
        self.post('si/waiting',**b,message='Hello')
        self.post('leave',**self.host)
        state = self.post('state',**a)
        self.assertTrue(state['is_host'])
        self.assertEqual([p['name'] for p in state['si']['seats']],['B','A','H'])
        self.post('join',code=self.code,name='H',resume=self.host['token'])
        game = self.post('party/start',**self.host,game_id='sigame')
        self.assertEqual(game['hostName'],'B')
        self.assertEqual(game['chat'][0]['text'],'Hello')
        self.assertEqual({p['name']:p['position'] for p in game['scores']},{'A':0,'H':1})

    def test_professor_and_spectator(self):
        self.post('si/waiting',**self.host,add_bot=True,present=True,skill='expert',style='bold')
        q=dict(topic='T',price=100,question='Q',answer='Ёж / Hedgehog',think=0)
        data=self.post('party/start',**self.host,game_id='sigame',pack=dict(name='P',boards=[[q]]))
        self.assertTrue(data['autoHost'])
        self.assertTrue(data['scores'][0]['me'])
        g=self.room['party']
        self.assertEqual(self.room['players'][g['presenter']]['skill'],'expert')
        sigame.select(g,0)
        self.assertEqual(self.client.post('/api/si/watch',json=dict(code=self.code)).status_code,403)
        watched=self.post('si/watch',code=self.code,password='private')
        self.assertNotIn('answer',watched['game'])
        self.assertNotIn(self.host['token'],str(watched))
        self.assertFalse(watched['game']['canBuzz'])
        self.assertEqual(self.client.post('/api/state',json=dict(code=self.code,token=watched['token'])).status_code,403)
        g['timers']['interval']=0
        sigame.action(self.room,self.host['token'],'buzz','')
        self.assertTrue(g['written'])
        sigame.action(self.room,self.host['token'],'reply','еж!')
        sigame.update(self.room)
        self.assertEqual(g['phase'],'result')
        self.assertEqual(g['scores'][self.host['token']]['score'],100)

    def test_vote_corrects_once(self):
        a,b=self.player('A'),self.player('B')
        q=dict(topic='T',price=100,question='Q',answer='A',think=0)
        self.post('party/start',**self.host,game_id='sigame',pack=dict(name='P',boards=[[q,q]]))
        g=self.room['party']
        sigame.select(g,0)
        g['timers']['interval']=0
        t=a['token']
        sigame.action(self.room,t,'buzz','')
        sigame.action(self.room,self.host['token'],'no','')
        sigame.action(self.room,b['token'],'pass','')
        sigame.next_round(self.room)
        sigame.action(self.room,t,'appeal',str(list(g['scores']).index(t)))
        with self.assertRaises(ValueError):
            sigame.action(self.room,t,'vote','yes')
        sigame.action(self.room,b['token'],'vote','yes')
        with self.assertRaises(ValueError):
            sigame.action(self.room,b['token'],'vote','yes')
        sigame.action(self.room,self.host['token'],'vote','yes')
        self.assertEqual(g['scores'][t]['score'],100)
        self.assertEqual(g['chooser'],t)
        self.assertFalse(sigame.view(self.room,t)['appeals'])



    def test_bot_and_turn_controls(self):
        a = self.player('A')
        self.assertEqual(self.client.post('/api/si/waiting',json=dict(**a,add_bot=True)).status_code,403)
        self.post('si/waiting',**self.host,add_bot=True)
        bot = self.room['si']['bots'][0]
        self.assertEqual(self.client.post('/api/si/waiting',json=dict(**self.host,seat=2)).status_code,403)
        q = dict(topic='T',price=100,question='Q',answer='A',think=0)
        self.post('party/start',**self.host,game_id='sigame',pack=dict(name='P',boards=[[q]]))
        g = self.room['party']
        host = self.host['token']
        index = str(list(g['scores']).index(bot))
        with self.assertRaises(ValueError):
            sigame.action(self.room,a['token'],'turn',index)
        sigame.action(self.room,host,'turn',index)
        self.assertEqual(g['chooser'],bot)
        sigame.update(self.room)
        g['bot_at'] = 0
        sigame.update(self.room)
        self.assertEqual(g['phase'],'picking')
        for person in (host,a['token']):
            view = sigame.view(self.room,person)
            self.assertEqual(view['highlight'],0)
            self.assertFalse(view['canPick'])
            self.assertNotIn('question',view)
        g['deadline'] = time.time()-.1
        sigame.update(self.room)
        self.assertEqual(g['phase'],'buzz')
        self.assertNotIn('answer',sigame.view(self.room,a['token']))
        self.assertEqual(sigame.view(self.room,host)['answer'],'A')
        with patch.object(sigame.random,'random',return_value=.1):
            g['bot_at'] = 0
            sigame.update(self.room)
            g['draw_at'] = time.time()-.1
            sigame.update(self.room)
            self.assertEqual(g['actor'],bot)
            sigame.update(self.room)
            g['bot_at'] = 0
            sigame.update(self.room)
            self.assertEqual(g['reply'],'A')
        sigame.action(self.room,host,'yes','')
        self.assertEqual(g['scores'][bot]['score'],100)
        self.assertEqual(sigame.view(self.room,a['token'])['answer'],'A')

    def test_bot_only_opponent_and_special_round(self):
        self.post('si/waiting',**self.host,add_bot=True)
        bot = self.room['si']['bots'][0]
        q = dict(topic='T',price=100,question='Q',answer='A',kind='stakeAll')
        self.post('party/start',**self.host,game_id='sigame',pack=dict(name='P',boards=[[q]]))
        g = self.room['party']
        sigame.select(g,0)
        for phase in ('bet','write'):
            sigame.update(self.room)
            g['bot_at'] = 0
            sigame.update(self.room)
            if phase=='bet':
                self.assertIn(bot,g['bets'])
                sigame.action(self.room,self.host['token'],'open','')
        self.assertIn(bot,g['answers'])
        self.assertEqual(g['phase'],'review')
        self.post('leave',**self.host)
        self.assertNotEqual(self.room['host'],bot)

    def test_waiting_controls_and_reserved_kick(self):
        a,b = self.player('A'),self.player('B')
        for control,value in [('score','1:300'),('turn','1'),('timer','choice:45')]:
            self.post('si/waiting',**self.host,control=control,value=value)
        self.post('leave',**a)
        game = self.post('party/start',**self.host,game_id='sigame')
        self.assertEqual(game['scores'][0]['score'],300)
        self.assertEqual(game['timers']['choice'],45)
        self.post('manage-player',**self.host,player_id=game['reserves'][0]['publicId'],action='kick')
        state = self.post('state',**b)['party']
        self.assertFalse(state['reserved'])
        self.assertEqual(state['scores'][0]['position'],1)

    def test_kick_active_chooser_and_presenter(self):
        a,b = self.player('A'),self.player('B')
        self.post('party/start',**self.host,game_id='sigame')
        g = self.room['party']
        g['chooser'] = a['token']
        self.post('manage-player',**self.host,player_id=self.room['players'][a['token']]['public_id'],action='kick')
        self.assertEqual(self.post('state',**b)['party']['chooser'],'B')
        self.assertEqual(self.client.post('/api/state',json=a).status_code,403)
        self.post('leave',**self.host)
        state = self.post('state',**b)
        self.post('manage-player',**b,player_id=state['party']['presenterId'],action='kick')
        self.assertIsNone(self.room['party'])
        self.assertTrue(self.post('state',**b)['si']['seats'][0]['me'])

    def test_page_close_and_reload(self):
        a = self.player('A')
        self.post('si/disconnect',**a)
        seat = self.post('state',**self.host)['si']['seats'][1]
        self.assertFalse(seat['connected'])
        self.assertIn(seat['reservedSeconds'],(299,300))
        self.assertTrue(self.post('state',**a)['si']['seats'][1]['connected'])
        self.post('si/disconnect',**a)
        self.room['si']['left_at'][a['token']] -= 301
        self.assertIsNone(self.post('state',**self.host)['si']['seats'][1])

    def test_five_minute_reservation(self):
        a,b = self.player('A'),self.player('B')
        now = time.time()
        si = self.room['si']
        si['seen'][a['token']] = now-298
        slots = self.post('state',**b)['si']['seats']
        self.assertFalse(slots[1]['connected'])
        self.assertIn(slots[1]['reservedSeconds'],(1,2))
        si['seen'][a['token']] = now-300
        slots = self.post('state',**b)['si']['seats']
        self.assertIsNone(slots[1])
        self.assertEqual(slots[2]['name'],'B')
        self.assertEqual(self.client.post('/api/state',json=a).status_code,403)
        self.player('A')

    def test_empty_with_bots_and_password(self):
        self.post('si/waiting',**self.host,add_bot=True)
        self.post('leave',**self.host)
        si = self.room['si']
        si['left_at'][self.host['token']] = time.time()-301
        self.client.get('/api/si/rooms')
        self.assertEqual(si['accounts'],{})
        self.assertEqual(self.client.post('/api/state',json=self.host).status_code,403)
        self.assertEqual(self.client.post('/api/join',json=dict(code=self.code,name='N')).status_code,403)
        new = self.post('join',code=self.code,name='N',password='private')
        self.assertTrue(new['host'])
        self.assertEqual(self.post('state',**new)['si']['seats'][0]['name'],'N')
        self.post('leave',**new)
        si['left_at'][new['token']] = time.time()-899
        self.assertTrue(self.client.get('/api/si/rooms').json()['rooms'])
        si['vacant_since'] -= 2
        self.assertFalse(self.client.get('/api/si/rooms').json()['rooms'])

    def test_expired_host_cannot_reclaim_seat(self):
        a = self.player('A')
        self.post('leave',**self.host)
        self.room['si']['left_at'][self.host['token']] -= 301
        self.assertTrue(self.post('state',**a)['is_host'])
        self.assertEqual(self.room['si']['owner'],a['token'])
        self.assertFalse(self.post('join',code=self.code,name='H',password='private',resume=self.host['token'])['host'])

    def test_timing(self):
        a,b = self.player('A'),self.player('B')
        q = dict(topic='T',price=100,question='Q',answer='A',think=0)
        self.post('party/start',**self.host,game_id='sigame',pack=dict(name='P',boards=[[q]]))
        g = self.room['party']
        self.assertEqual(g['duration'],30)
        sigame.select(g,0)
        self.assertEqual(g['duration'],10)
        for p in (a,b):
            sigame.action(self.room,p['token'],'buzz','')
        self.assertEqual(len(g['buzzers']),2)
        g['draw_at'] = time.time()-1
        sigame.update(self.room)
        self.assertEqual(g['duration'],25)
        sigame.judge(self.room,'yes')
        self.assertEqual(g['duration'],2)
        g['deadline'] = time.time()-1
        sigame.update(self.room)
        self.assertEqual(g['phase'],'finished')
        self.assertEqual(g['scores'][g['chooser']]['right'],1)
        self.assertEqual(g['scores'][g['chooser']]['attempts'],1)
