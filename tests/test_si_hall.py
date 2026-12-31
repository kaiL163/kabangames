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

    def test_timing(self):
        a,b = self.player('A'),self.player('B')
        q = dict(topic='T',price=100,question='Q',answer='A',think=0)
        self.post('party/start',**self.host,game_id='sigame',pack=dict(name='P',boards=[[q]]))
        g = self.room['party']
        self.assertEqual(g['duration'],30)
        sigame.select(g,0)
        self.assertEqual(g['duration'],5)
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

