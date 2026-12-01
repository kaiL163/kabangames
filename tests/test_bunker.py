import sys
import time
import unittest
from pathlib import Path
from unittest.mock import patch

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / 'backend'))
import bunker_game as bunker  # noqa: E402
import party  # noqa: E402


def room_of(count):
    return {'host': 'host', 'host_name': 'Аня', 'players': {f'p{i}': {'name': f'Игрок {i}'} for i in range(1, count)}}


class BunkerTests(unittest.TestCase):
    def setUp(self):
        self.room = room_of(6)
        party.start(self.room, 'bunker', 5)
        self.game = self.room['party']

    def reveal_all(self):
        for token in list(self.game['alive']):
            while self.game['phase'] == 'reveal' and self.game['reveal_done'].get(token, 0) < bunker.required(self.game):
                hidden = [k for k in bunker.TRAIT_KEYS if k not in self.game['revealed'][token]]
                party.action(self.room, token, 'reveal', 'profession' if 'profession' in hidden else hidden[-1])

    def test_places_and_kicks_add_up(self):
        self.assertEqual(self.game['places'], 3)
        self.assertEqual(sum(self.game['schedule']), 3)
        self.assertEqual(self.game['schedule'][0], 0)
        self.assertEqual(bunker.schedule(16, 8), [0, 2, 2, 2, 2])
        self.assertEqual(bunker.schedule(4, 2), [0, 0, 0, 1, 1])

    def test_hidden_traits_stay_private_until_revealed(self):
        view = party.view(self.room, 'p1')
        host = next(p for p in view['players'] if p['name'] == 'Аня')
        self.assertEqual(host['card'], {})
        with self.assertRaises(ValueError):
            party.action(self.room, 'host', 'reveal', 'health')  # profession comes first
        party.action(self.room, 'host', 'reveal', 'profession')
        host = next(p for p in party.view(self.room, 'p1')['players'] if p['name'] == 'Аня')
        self.assertEqual(list(host['card']), ['profession'])
        self.assertEqual(len(party.view(self.room, 'host')['me']['card']), 10)

    def test_round_flow_with_tie_defense_and_revote(self):
        self.reveal_all()
        self.assertEqual(self.game['phase'], 'discuss')
        self.game['round'] = 3  # a round with a kick
        self.game['schedule'][2] = 1
        for token in list(self.game['alive'])[:4]:
            party.action(self.room, token, 'early')
        self.assertEqual(self.game['phase'], 'vote')
        ids = self.game['ids']
        votes = {'host': 'p1', 'p1': 'host', 'p2': 'p1', 'p3': 'host', 'p4': 'p2', 'p5': 'p2'}
        party.action(self.room, 'host', 'vote', ids['p2'])
        party.action(self.room, 'host', 'vote', ids['p1'])  # changed before everyone voted
        for voter, target in votes.items():
            if voter != 'host':
                party.action(self.room, voter, 'vote', ids[target])
        self.assertEqual(self.game['phase'], 'defense')
        self.assertEqual(set(self.game['candidates']), {'host', 'p1', 'p2'})
        party.action(self.room, 'host', 'skip')
        self.assertEqual(self.game['phase'], 'revote')
        with self.assertRaises(ValueError):
            party.action(self.room, 'p3', 'vote', ids['p4'])
        for voter in self.game['alive']:
            target = 'p1' if voter != 'p1' else 'host'
            if self.game['phase'] == 'revote':
                party.action(self.room, voter, 'vote', ids[target])
        self.assertNotIn('p1', self.game['alive'])
        self.assertEqual(self.game['phase'], 'exile')

    def test_specials_swap_and_immunity(self):
        self.game['special']['host'] = [dict(id='swap_health', used=False), dict(id='heal', used=False)]
        mine, theirs = self.game['cards']['host']['health'], self.game['cards']['p1']['health']
        party.action(self.room, 'host', 'special', '0:' + self.game['ids']['p1'])
        self.assertEqual((self.game['cards']['host']['health'], self.game['cards']['p1']['health']), (theirs, mine))
        self.assertIn('health', self.game['revealed']['p1'])
        with self.assertRaises(ValueError):
            party.action(self.room, 'host', 'special', '0:' + self.game['ids']['p1'])
        self.game['special']['p2'] = [dict(id='immunity', used=False), dict(id='heal', used=False)]
        party.action(self.room, 'p2', 'special', '0')
        self.game['phase'] = 'vote'
        with self.assertRaises(ValueError):
            party.action(self.room, 'host', 'vote', self.game['ids']['p2'])

    def test_game_ends_with_full_reveal_and_verdict(self):
        for _ in range(300):
            if self.game['phase'] == 'finished':
                break
            if self.game['phase'] == 'reveal':
                self.reveal_all()
            else:
                bunker.next_from_host(self.room)
        self.assertEqual(self.game['phase'], 'finished')
        self.assertEqual(len(self.game['alive']), 3)
        view = party.view(self.room, 'p1')
        self.assertTrue(all(len(p['card']) == 10 for p in view['players']))
        self.assertEqual(len(view['result']['checks']), 4)

    def test_timer_reveals_for_slow_players(self):
        with patch.object(bunker.time, 'time', return_value=time.time() + 500):
            party.update(self.room)
        self.assertEqual(self.game['phase'], 'discuss')
        self.assertTrue(all('profession' in self.game['revealed'][t] for t in self.game['alive']))

    def test_host_panel(self):
        party.action(self.room, 'host', 'host_places', '+')
        self.assertEqual((self.game['places'], sum(self.game['schedule'])), (4, 2))
        with self.assertRaises(ValueError):
            party.action(self.room, 'p1', 'host_places', '-')
        party.action(self.room, 'host', 'host_timer', '15')
        self.assertLessEqual(self.game['deadline'] - time.time(), 15)
        old = self.game['catastrophe']['title']
        party.action(self.room, 'host', 'host_catastrophe')
        self.assertNotEqual(self.game['catastrophe']['title'], old)
        party.action(self.room, 'host', 'host_reroll', self.game['ids']['p2'] + ':hobby')
        party.action(self.room, 'host', 'host_vote')
        self.assertEqual(self.game['phase'], 'vote')
        party.action(self.room, 'host', 'host_no_exile')
        self.assertEqual((self.game['phase'], self.game['round'], len(self.game['alive'])), ('reveal', 2, 6))
        party.action(self.room, 'host', 'host_restart')
        self.assertEqual(self.room['party']['round'], 1)

    def test_too_few_players(self):
        with self.assertRaises(ValueError):
            party.start(room_of(3), 'bunker', 5)


if __name__ == '__main__':
    unittest.main()
