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
