import json
import unittest
from unittest.mock import patch
from backend import party


class SiGameTests(unittest.TestCase):
    def begin(self, kind='simple', think=0):
        self.room = dict(host='host', host_name='Host', players={'a':dict(name='Анна'), 'b':dict(name='Борис')})
        q = dict(think=think, topic='Тема', question='Задание', answer='Ответ', price=100, media=[],
                 theme='Секрет', kind=kind, exclude=True, prices=[100, 300])
        party.start(self.room, 'sigame', pack=dict(name='Пак', boards=[[q]], finals=[q,q]))
        self.g = self.room['party']
        self.g['chooser'] = 'a'
        self.do('a','pick','0')

    def do(self, token, action, value=''):
        party.action(self.room, token, action, value)
        json.dumps(self.room)

    @patch('backend.sigame.time.time')
    def test_reading_and_independent_false_starts(self, clock):
        clock.return_value=100
        self.begin(think=5.5)
        view=party.view(self.room,'a')
        self.assertTrue(view['reading'])
        self.assertEqual(view['remainingMs'],0)
        self.assertFalse(view['canBuzz'])
        clock.return_value=105
        self.do('a','buzz')
        clock.return_value=106
        self.assertTrue(party.view(self.room,'b')['canBuzz'])
        self.assertFalse(party.view(self.room,'a')['canBuzz'])
        self.do('a','buzz')
        self.assertEqual(self.g['phase'],'buzz')
        self.assertEqual(self.g['tried'],[])
        self.do('host','pause')
        clock.return_value=126
        self.assertEqual(party.view(self.room,'a')['scores'][0]['stunMs'],2000)
        self.do('host','pause')
        clock.return_value=128
        self.do('a','buzz')
        self.assertEqual(self.g['actor'],'a')

    @patch('backend.sigame.time.time')
    def test_choice_timeout_and_timer_settings(self, clock):
        clock.return_value=100
        self.begin(think=18)
        party.start(self.room,'sigame',pack=self.g['pack'])
        self.g=self.room['party']
        self.assertEqual(party.view(self.room,'b')['remainingMs'],10000)
        with self.assertRaises(ValueError):
            self.do('a','timer','penalty:1')
        with self.assertRaises(ValueError):
            self.do('host','timer','penalty:999')
        self.do('host','timer','choice:5')
        self.do('host','timer','think:8')
        self.do('host','timer','respect_pack:0')
        self.do('host','timer','answer:15')
        self.do('host','timer','penalty:2')
        clock.return_value=105
        self.assertTrue(party.view(self.room,'b')['reading'])
        self.assertEqual(self.g['deadline']-self.g['duration']-clock.return_value,8)
        self.assertEqual(self.g['used'],[0])
        self.do('b','buzz')
        self.assertEqual(self.g['stuns']['b'],107)
        clock.return_value=113
        self.assertEqual(party.view(self.room,'b')['remainingMs'],15000)
        clock.return_value=128
        self.assertEqual(party.view(self.room,'b')['phase'],'result')

    @patch('backend.sigame.time.time')
    def test_defaults_and_pause_reading(self, clock):
        clock.return_value=100
        self.begin(think=None)
        self.assertTrue(party.view(self.room,'a')['reading'])
        self.assertEqual(self.g['deadline']-self.g['duration']-clock.return_value,7)
        clock.return_value=101
        self.do('host','pause')
        clock.return_value=161
        self.do('host','pause')
        self.assertTrue(party.view(self.room,'a')['reading'])
        self.assertEqual(self.g['deadline']-self.g['duration']-clock.return_value,6)
        clock.return_value=167
        self.do('a','buzz')
        self.do('host','no')
        self.assertTrue(party.view(self.room,'b')['canBuzz'])

    @patch('backend.sigame.time.time')
    def test_oral_timeout_and_verdict(self, clock):
        clock.return_value=100
        self.begin()
        self.assertEqual(party.view(self.room,'a')['remainingMs'],10000)
        self.do('a','buzz')
        clock.return_value=125
        self.assertTrue(party.view(self.room,'host')['deciding'])
        clock.return_value=155
        self.assertTrue(party.view(self.room,'b')['canBuzz'])
        self.assertEqual(self.g['scores']['a']['score'],-100)
        self.do('b','buzz')
        self.do('host','yes')
        self.assertEqual(self.g['chooser'],'b')

    @patch('backend.sigame.time.time')
    def test_written_answer_private_and_timed(self, clock):
        clock.return_value=100
        self.begin()
        self.do('host','timer','written:1')
        self.do('b','buzz')
        self.assertEqual(party.view(self.room,'b')['remainingMs'],25000)
        self.do('b','reply','Test')
        self.assertNotIn('reply',party.view(self.room,'a'))
        self.assertEqual(party.view(self.room,'host')['reply'],'Test')
        clock.return_value=131
        self.assertEqual(party.view(self.room,'a')['phase'],'buzz')
        self.assertEqual(self.g['scores']['b']['score'],-100)

    @patch('backend.sigame.time.time')
    def test_shared_buzz_clock(self,clock):
        clock.return_value=100
        self.begin(think=3)
        self.do('host','timer','interval:300')
        clock.return_value=107
        self.do('a','buzz')
        clock.return_value=107.2
        self.assertEqual(party.view(self.room,'b')['remainingMs'],6000)
        clock.return_value=108
        self.assertEqual(party.view(self.room,'a')['remainingMs'],25000)
        clock.return_value=115
        self.do('host','no')
        view=party.view(self.room,'b')
        self.assertEqual((view['remainingMs'],view['durationMs']),(6000,10000))
        clock.return_value=121
        self.assertEqual(party.view(self.room,'b')['phase'],'result')

    @patch('backend.sigame.time.time')
    def test_shared_buzz_pause_and_written(self,clock):
        clock.return_value=100
        self.begin()
        self.do('host','timer','written:1')
        clock.return_value=109
        self.do('a','buzz')
        self.do('a','reply','test')
        self.do('host','pause')
        clock.return_value=200
        self.do('host','pause')
        self.do('host','no')
        self.assertEqual(party.view(self.room,'b')['remainingMs'],1000)
        self.do('b','buzz')
        self.do('b','reply','test')
        self.do('host','yes')
        self.assertEqual(self.g['phase'],'result')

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


class OptionTests(unittest.TestCase):
    def begin(self, kind='simple', options=3, **extra):
        self.room = dict(host='host', host_name='Host', players={t:dict(name=t.upper()) for t in 'abc'})
        labels = 'ABCD'[:options]
        q = dict(think=0, topic='Тема', question='Задание', answer='B · Два' if options else 'Ответ', price=100, media=[], theme='',
                 kind=kind, exclude=True, prices=[], right='B' if options else '',
                 options=[dict(label=l,text=x,media=None) for l,x in zip(labels,['Один','Два','Три','Четыре'])]) | extra
        party.start(self.room, 'sigame', pack=dict(name='Пак', boards=[[q]], finals=[q]))
        self.g = self.room['party']
        self.g['chooser'] = 'a'
        self.do('a','pick','0')

    def do(self, token, action, value=''):
        party.action(self.room, token, action, value)
        json.dumps(self.room)

    def points(self):
        return [row['score'] for row in self.g['scores'].values()]

    def test_buzz_then_option_without_presenter(self):
        self.begin()
        view = party.view(self.room,'b')
        self.assertEqual([o['label'] for o in view['options']],['A','B','C'])
        self.assertNotIn('right',view)
        self.assertNotIn('answer',view)
        self.do('b','buzz')
        with self.assertRaises(ValueError):
            self.do('a','reply','B')
        with self.assertRaises(ValueError):
            self.do('b','reply','Z')
        self.do('b','reply','A')
        self.assertEqual(self.g['phase'],'buzz')
        self.do('c','buzz')
        self.assertEqual(party.view(self.room,'c')['missed'],['A'])
        with self.assertRaises(ValueError):
            self.do('c','reply','A')
        self.do('c','reply','B')
        self.assertEqual(self.g['phase'],'result')
        self.assertEqual(self.points(),[0,-100,100])
        self.assertEqual(self.g['chooser'],'c')

    def test_last_option_is_not_given_away(self):
        self.begin(options=2)
        self.do('a','buzz')
        self.do('a','reply','A')
        self.assertEqual(self.g['phase'],'result')
        self.assertEqual(self.points(),[-100,0,0])

    def test_no_risk_option(self):
        self.begin('noRisk')
        self.do('a','reply','C')
        self.assertEqual(self.points(),[0,0,0])
        self.assertEqual(self.g['phase'],'result')

    @patch('backend.sigame.time.time')
    def test_option_deadline(self, clock):
        clock.return_value=100
        self.begin()
        self.do('a','buzz')
        clock.return_value=125
        self.assertEqual(party.view(self.room,'b')['phase'],'buzz')
        self.assertEqual(self.points(),[-100,0,0])

    @patch('backend.sigame.time.time')
    def test_for_all_options(self, clock):
        clock.return_value=100
        self.begin('forAll')
        self.assertEqual(self.g['phase'],'write')
        self.assertEqual(party.view(self.room,'a')['price'],100)
        self.do('a','write','B')
        self.do('b','write','A')
        self.assertNotIn('Один',str([r for r in party.view(self.room,'a')['scores']]))
        clock.return_value=130
        view = party.view(self.room,'c')
        self.assertEqual(view['phase'],'result')
        self.assertEqual(self.points(),[100,-100,-100])
        self.assertEqual({r['name']:r['bet'] for r in view['scores']},{'A':100,'B':100,'C':100})

    def test_for_all_without_penalty(self):
        self.begin('forAll')
        self.g['timers']['deduct']=0
        for t,v in zip('ab','BA'):
            self.do(t,'write',v)
        self.do('host','close')
        self.assertEqual(self.points(),[100,0,0])

    def test_for_all_text_is_judged_by_presenter(self):
        self.begin('forAll',options=0)
        for t in 'abc':
            self.do(t,'write','Мой ответ')
        self.assertEqual(self.g['phase'],'review')
        for i,kind in enumerate(('yes','no','yes')):
            self.do('host',kind,str(i))
        self.assertEqual(self.points(),[100,-100,100])
        self.assertEqual(self.g['phase'],'result')
        party.next_round(self.room)
        self.assertEqual(self.g['phase'],'bet')

    def test_final_with_options(self):
        self.begin()
        self.do('a','buzz')
        self.do('a','reply','B')
        party.next_round(self.room)
        self.do('a','bet','70')
        self.do('host','open')
        for t,v in zip('abc','ABB'):
            self.do(t,'write',v)
        self.assertEqual(self.g['phase'],'finished')
        self.assertEqual(self.points(),[30,0,0])
        party.view(self.room,'a')

    def test_appeal_restores_for_all_price(self):
        self.begin('forAll')
        for t in 'ab':
            self.do(t,'write','A')
        self.do('host','close')
        self.do('a','appeal','0')
        for t in ('b','c','host'):
            self.do(t,'vote','yes')
        self.assertEqual(self.points(),[100,-100,-100])

    @patch('backend.sigame.time.time')
    def test_pack_answer_time(self, clock):
        clock.return_value=100
        for kind in ('simple','noRisk','forAll'):
            self.begin(kind,limit=42)
            self.assertEqual(party.view(self.room,'a')['durationMs'],42000)

    def test_number_with_deviation(self):
        number = dict(mode='number',right='1945',deviation=2)
        self.begin(options=0,**number)
        self.do('a','buzz')
        with self.assertRaises(ValueError):
            self.do('a','reply','много')
        self.do('a','reply','1948')
        self.do('b','buzz')
        self.do('b','reply','1943')
        self.assertEqual(self.points(),[-100,100,0])
        self.begin('forAll',options=0,**number)
        for t,v in zip('abc',('1945','1947','1947,5')):
            self.do(t,'write',v)
        self.assertEqual(self.points(),[100,100,-100])

    def test_point_uses_aspect_ratio_and_hides_answers(self):
        point = dict(mode='point',right='0.5,0.5,2',deviation=.1,media=['image'])
        self.begin(options=0,**point)
        self.do('a','buzz')
        self.assertNotIn('target',party.view(self.room,'a'))
        self.assertIn('target',party.view(self.room,'host'))
        for bad in ('1.5,0','nan,0','0.5','',):
            with self.assertRaises(ValueError):
                self.do('a','reply',bad)
        self.do('a','reply','0.58,0.5')
        self.assertEqual(party.view(self.room,'b')['points'][0]['good'],False)
        self.do('b','buzz')
        self.do('b','reply','0.5,0.59')
        self.assertEqual(self.points(),[-100,100,0])
        self.assertEqual(party.view(self.room,'c')['target'],dict(x=.5,y=.5,aspect=2,radius=.1))
        self.begin('forAll',options=0,**point)
        self.do('a','write','0.5,0.5')
        self.assertEqual(party.view(self.room,'b')['points'],[])

    def test_point_has_minimum_deviation(self):
        from backend import sigame
        q = dict(mode='point',right='0.5,0.5',deviation=0)
        self.assertTrue(sigame.correct(q,'0.51,0.51'))
        self.assertFalse(sigame.correct(q,'0.53,0.5'))

    def test_answer_media_is_hidden_until_reveal(self):
        self.begin(options=0,media=['image','audio'],reveal=1,showtime=12,comment='Пояснение')
        view = party.view(self.room,'host')
        self.assertEqual((view['media'],view['comment']),(['image'],''))
        self.g['timers'].update(reveal=2,managed=0,round=3600,special=25)
        self.do('a','buzz')
        self.do('host','yes')
        view = party.view(self.room,'b')
        self.assertEqual((view['media'],view['reveal'],view['comment']),(['image','audio'],1,'Пояснение'))
        self.assertEqual(view['durationMs'],13200)

    def test_html_game_reports_result(self):
        self.begin(options=0)
        self.do('a','buzz')
        with self.assertRaises(ValueError):
            self.do('a','auto','yes')
        self.begin(options=0,media=['html'])
        with self.assertRaises(ValueError):
            self.do('a','auto','yes')
        self.do('a','buzz')
        with self.assertRaises(ValueError):
            self.do('b','auto','no')
        self.do('a','auto','yes')
        self.assertEqual(self.points(),[100,0,0])
        self.begin('forAll',options=0,media=['html'])
        self.do('a','auto','yes')
        self.do('b','auto','no')
        self.do('c','write','Текст')
        self.assertEqual(self.g['phase'],'review')
        self.do('host','yes','2')
        self.assertEqual(self.points(),[100,-100,100])

    def test_bots_answer_every_mode(self):
        from backend import sigame
        for extra in (dict(mode='number',right='5',deviation=1),dict(mode='point',right='0.5,0.5,1.5',media=['image'])):
            self.begin(options=0,**extra)
            q = self.g['pack']['boards'][0][0]
            self.assertTrue(sigame.correct(q,sigame.accept(q,sigame.bot_answer(self.g,1))))
            sigame.accept(q,sigame.bot_answer(self.g,-1))

    def test_pack_validation(self):
        from backend.main import SIQuestion
        good = dict(topic='Т',question='В',answer='A',price=1,right='A',options=[dict(label='A'),dict(label='B')])
        SIQuestion(**good)
        for bad in (dict(right='C'),dict(options=[dict(label='A')]),dict(options=[dict(label='A'),dict(label='A')]),
                    dict(options=[dict(label='A',media=0),dict(label='B')])):
            with self.assertRaises(ValueError):
                SIQuestion(**(good|bad))
        plain = dict(topic='Т',question='В',answer='A',price=1)
        SIQuestion(**plain,mode='point',right='0.5,0.5,1.78',media=['image'])
        for bad in (dict(mode='number',right='x'),dict(mode='point',right='0.5,0.5'),dict(mode='point',right='5,5',media=['image']),
                    dict(mode='point',right='0.5,0.5',media=['image'],reveal=0),dict(mode='number',right='5',deviation=float('nan'))):
            with self.assertRaises(ValueError):
                SIQuestion(**(plain|bad))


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
