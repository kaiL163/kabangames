import json
import unittest
from backend import party


class SiGameTests(unittest.TestCase):
    def begin(self, kind='simple'):
        self.room = dict(host='host', host_name='Host', players={'a':dict(name='Анна'), 'b':dict(name='Борис')})
        q = dict(topic='Тема', question='Задание', answer='Ответ', price=100, media=[],
                 theme='Секрет', kind=kind, exclude=True, prices=[100, 300])
        party.start(self.room, 'sigame', pack=dict(name='Пак', boards=[[q]], finals=[q,q]))
        self.g = self.room['party']
        self.g['chooser'] = 'a'
        self.do('a','pick','0')

    def do(self, token, action, value=''):
        party.action(self.room, token, action, value)
        json.dumps(self.room)

    def test_buzzer(self):
        self.begin()
        self.assertNotIn('answer',party.view(self.room,'a'))
        self.do('b','buzz')
        with self.assertRaises(ValueError):
            self.do('a','buzz')
        self.do('host','no')
        with self.assertRaises(ValueError):
            self.do('b','buzz')
        self.do('a','buzz')
        self.do('host','yes')
        self.assertEqual([s['score'] for s in self.g['scores'].values()],[100,-100])

    def test_secret(self):
        self.begin('secret')
        self.assertNotIn('topic',party.view(self.room,'b'))
        with self.assertRaises(ValueError):
            self.do('a','give','0')
        self.do('a','give','1')
        self.assertNotIn('question',party.view(self.room,'b'))
        self.do('b','cost','300')
        self.do('host','yes')
        self.assertEqual(self.g['scores']['b']['score'],300)
        self.begin('secretPublicPrice')
        self.assertEqual(party.view(self.room,'b')['prices'],[100,300])
        self.begin('secretNoQuestion')
        self.do('a','give','1')
        self.assertEqual(self.g['scores']['b']['score'],300)

    def test_stake(self):
        self.begin('stake')
        self.g['scores']['a']['score']=500
        self.g['scores']['b']['score']=600
        self.do('a','bid','500')
        self.assertNotIn('question',party.view(self.room,'b'))
        with self.assertRaises(ValueError):
            self.do('b','bid','550')
        self.do('b','bid','600')
        self.assertEqual(self.g['actor'],'b')
        self.do('host','no')
        self.assertEqual(self.g['scores']['b']['score'],0)

    def test_no_risk(self):
        self.begin('noRisk')
        self.do('host','no')
        self.assertEqual(self.g['scores']['a']['score'],0)
        self.begin('noRisk')
        self.do('host','yes')
        self.assertEqual(self.g['scores']['a']['score'],200)

    def test_stake_all_and_final(self):
        self.begin('stakeAll')
        self.g['scores']['a']['score']=500
        for phase in ('result','finished'):
            self.do('a','bet','250')
            self.assertNotIn('question',party.view(self.room,'a'))
            self.assertIsNone(party.view(self.room,'b')['myBet'])
            self.do('host','open')
            self.do('a','write','Скрытый текст')
            self.assertNotIn('Скрытый текст',str(party.view(self.room,'b')))
            self.do('b','write','Другой')
            self.do('host','yes','0')
            self.do('host','no','1')
            self.assertEqual(self.g['phase'],phase)
            if phase=='result':
                party.next_round(self.room)
                self.do('b','remove','0')
        self.assertEqual(self.g['scores']['a']['score'],1000)

    def test_pass_pause_chat(self):
        self.begin()
        self.do('a','pass')
        self.assertFalse(party.view(self.room,'a')['canBuzz'])
        self.do('host','pause')
        with self.assertRaises(ValueError):
            self.do('b','buzz')
        self.do('a','chat','Стоп')
        self.assertEqual(party.view(self.room,'b')['chat'][0]['text'],'Стоп')
        self.do('host','pause')
        self.do('b','pass')
        self.assertEqual(self.g['phase'],'result')


    def test_change_presenter_during_question_preserves_scores_and_portraits(self):
        self.begin()
        self.g['portraits']={'host':'si-0','0':'si-4'}
        self.do('host','score','0:850')
        self.do('host','presenter','0')
        self.assertNotIn('answer',party.view(self.room,'a'))
        self.assertEqual(party.view(self.room,'b')['pendingName'],'Анна')
        self.do('host','skip')
        party.next_round(self.room)
        self.assertEqual(self.g['presenter'],'a')
        self.assertEqual(self.g['portraits']['host'],'si-4')
        self.assertEqual(self.g['scores']['host']['score'],0)
        self.assertTrue(party.view(self.room,'host')['isOwner'])
        self.assertFalse(party.view(self.room,'host')['isPresenter'])
        self.do('a','score','0:-250')
        self.do('a','presenter','0')
        self.assertEqual(self.g['scores']['a']['score'],850)
        self.assertEqual(self.g['presenter_row']['score'],-250)
        self.assertEqual(self.g['portraits']['host'],'si-0')

    def test_only_authorized_people_manage(self):
        self.begin()
        for kind,value in [('presenter','0'),('score','1:1000'),('presenter','now')]:
            with self.assertRaises(ValueError):
                self.do('a',kind,value)
        self.do('host','presenter','1')
        self.do('host','presenter','now')
        self.assertEqual(self.g['phase'],'result')
        self.assertEqual(self.g['presenter'],'b')
        self.do('b','score','0:-100')
        self.assertEqual(self.g['scores']['a']['score'],-100)
        with self.assertRaises(ValueError):
            self.do('b','score','0:NaN')


class PortraitTests(unittest.IsolatedAsyncioTestCase):
    async def test_account_portrait_survives_new_room_without_changing_site_avatar(self):
        from unittest.mock import AsyncMock, patch
        from httpx import ASGITransport, AsyncClient
        from backend import main, accounts

        db = AsyncMock()
        async def profile(request):
            request.state.account_id = 42
            return {'avatar':'boss'}
        async with AsyncClient(transport=ASGITransport(app=main.app),base_url='http://test') as client:
            with patch.object(accounts,'current_profile',profile), patch.object(accounts,'database',return_value=db), patch.object(main,'rooms',{}):
                for mode in ('save','join'):
                    host=(await client.post('/api/create',json={'name':'H','game_id':'sigame'})).json()
                    room=main.rooms[host['code']]
                    room['players']['test']={'name':'P'}
                    party.start(room,'sigame')
                    body=dict(**host,instance=room['party']['instance'],mode=mode,avatar='hat' if mode=='save' else 'brand')
                    response=await client.post('/api/party/portraits',json=body)
                    self.assertEqual(response.status_code,200)
                    self.assertEqual(response.json()['images']['host'],'hat')
                    self.assertEqual(room['host_avatar'],'boss')
                    self.assertNotIn('portraits',party.view(room,'test'))
                    db.fetchval.return_value='hat'
        db.execute.assert_awaited_once_with('UPDATE accounts SET sigame_avatar = $1 WHERE id = $2','hat',42)
        db.fetchval.assert_awaited_once_with('SELECT sigame_avatar FROM accounts WHERE id = $1',42)
