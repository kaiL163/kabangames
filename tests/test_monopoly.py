import json
import unittest
from unittest.mock import patch

from backend import monopoly as city
from backend.game_checks import monopoly_check


class MonopolyRulesTests(unittest.TestCase):
    def setUp(self):
        self.room = {
            'host': 'owner', 'host_name': 'Owner', 'host_account_id': 41,
            'players': {'guest': {'name': 'Guest', 'account_id': 42}},
            'ready': {'guest': True},
        }
        city.setup(self.room, {'seats': 2})
        self.game = self.room['monopoly']
        city.start(self.room, 100)

    def act(self, seat, action, **fields):
        city.move(self.game, seat, dict(action=action, **fields), 105)

    def land(self):
        with patch.object(city.random, 'randint', return_value=1):
            self.act(0, 'roll')

    def test_purchase_and_trade_after_restore(self):
        self.land()
        self.assertEqual(self.game['phase'], 'buy')
        self.act(0, 'buy')
        self.act(0, 'offer', tile='2', target=1, price=125)
        self.game = self.room['monopoly'] = json.loads(json.dumps(self.game))
        self.assertTrue(city.view(self.room, 'guest')['legal']['accept'])
        self.act(1, 'accept')
        self.assertEqual(self.game['assets']['2']['owner'], 1)
        self.assertEqual([player['cash'] for player in self.game['players']], [1215, 1075])
        self.assertNotIn('token', city.view(self.room, 'guest')['players'][0])
        self.assertNotIn('account', city.view(self.room, 'guest')['players'][0])

    def test_simultaneous_auction_and_expiration(self):
        self.land()
        self.act(0, 'auction')
        self.act(1, 'bid', price=110)
        with self.assertRaises(ValueError):
            self.act(0, 'bid', price=110)
        self.act(0, 'bid', price=120)
        self.assertTrue(city.tick(self.game, 126))
        self.assertEqual(self.game['assets']['2']['owner'], 0)
        self.assertEqual(self.game['players'][0]['cash'], 1080)
        self.assertEqual(self.game['players'][1]['cash'], 1200)

    def test_liquidation_then_bankruptcy_transfers_remaining_property(self):
        self.game['assets'] = {'2': {'owner': 0, 'level': 0}, '8': {'owner': 0, 'level': 0}}
        self.game['players'][0]['cash'] = 20
        city.charge(self.game, 300, 1, 103)
        self.act(0, 'sell', tile='2')
        self.assertEqual(self.game['players'][0]['cash'], 75)
        self.act(0, 'bankrupt')
        self.assertEqual(self.game['winners'], [1])
        self.assertEqual(self.game['assets']['8']['owner'], 1)
        self.assertEqual(self.game['players'][1]['cash'], 1275)

    def test_group_improvements_and_tied_capital(self):
        self.game['assets'] = {'1': {'owner': 0, 'level': 0}, '2': {'owner': 0, 'level': 0}}
        self.act(0, 'upgrade', tile='1')
        self.assertEqual(self.game['assets']['1']['level'], 1)
        self.game['players'][1]['cash'] = city.net_worth(self.game, 0)
        self.game['turn'] = self.game['max_turns']
        self.game['players'][0]['position'] = 17
        with patch.object(city.random, 'randint', side_effect=[1, 2]):
            self.act(0, 'roll')
        self.assertEqual(self.game['winners'], [0, 1])

    def test_board_corners_and_property_exchange(self):
        self.assertEqual(len(city.BOARD), 40)
        self.assertEqual([city.BOARD[i]['kind'] for i in (0, 10, 20, 30)],
                         ['start', 'detention', 'rest', 'inspection'])
        self.game['assets'] = {'2': {'owner': 0, 'level': 0}, '8': {'owner': 1, 'level': 1}}
        city.phase(self.game, 'manage', 103)
        self.act(0, 'offer', tile='2', take_tile='8', target=1, price=0)
        self.act(1, 'accept')
        self.assertEqual(self.game['assets']['2']['owner'], 1)
        self.assertEqual(self.game['assets']['8'], {'owner': 0, 'level': 1})

    def test_third_double_sends_player_to_jail(self):
        self.game['players'][0]['position'] = 6
        self.game['doubles'] = 1
        with patch.object(city.random, 'randint', return_value=1):
            self.act(0, 'roll')
            self.act(0, 'buy')
            self.assertEqual(self.game['active'], 0)
            self.act(0, 'roll')
        self.assertEqual(self.game['players'][0]['position'], city.DETENTION)
        self.assertEqual(self.game['active'], 1)

    def test_start_park_and_jail_behave_differently(self):
        player = self.game['players'][0]
        player['position'] = 38
        city.advance(self.game, 2, 105)
        self.assertEqual((player['position'], player['cash']), (0, 1400))
        self.game['active'] = 0
        city.advance(self.game, 10, 105)
        self.assertEqual((player['position'], player['detained'], self.game['active']), (10, 0, 1))
        self.game['active'] = 0
        city.advance(self.game, 10, 105)
        self.assertEqual((player['position'], player['cash']), (20, 1400))
        self.game['active'] = 0
        city.advance(self.game, 10, 105)
        self.assertEqual((player['position'], player['cash'], player['detained'], self.game['active']), (10, 1400, 3, 1))

    def test_chance_release_card_is_recycled(self):
        self.game['chance_deck'] = ['release', 'refund']
        city.advance(self.game, 3, 105)
        player = self.game['players'][0]
        self.assertTrue(player['release_card'])
        self.assertEqual(self.game['chance_deck'], ['refund'])
        player.update(position=10, detained=3)
        self.game['active'] = 0
        city.phase(self.game, 'roll', 105)
        self.act(0, 'release')
        self.assertEqual((player['cash'], player['detained']), (1200, 0))
        self.assertEqual(self.game['chance_deck'], ['refund', 'release'])

    def test_last_failed_jail_roll_resumes_movement_after_debt(self):
        player = self.game['players'][0]
        player.update(position=10, detained=1, cash=0)
        self.game['assets']['2'] = {'owner': 0, 'level': 0}
        with patch.object(city.random, 'randint', side_effect=[1, 2]):
            self.act(0, 'roll')
        self.assertEqual(self.game['phase'], 'debt')
        self.assertEqual(player['position'], 10)
        self.act(0, 'sell', tile='2')
        self.act(0, 'pay')
        self.assertEqual((player['position'], player['cash'], self.game['phase']), (13, 5, 'buy'))

    def test_multi_property_offer_and_cash_on_both_sides(self):
        self.game['assets'] = {tile: {'owner': owner, 'level': level}
                               for tile, owner, level in [('1', 0, 0), ('2', 0, 1), ('8', 1, 0)]}
        self.act(0, 'offer', give_tiles=['1', '2'], take_tiles=['8'], give_cash=100, take_cash=40, target=1)
        self.game['players'][0]['cash'] = 99
        self.assertFalse(city.view(self.room, 'guest')['legal']['accept'])
        with self.assertRaises(ValueError):
            self.act(1, 'accept')
        self.game['players'][0]['cash'] = 1200
        self.act(1, 'accept')
        self.assertEqual([self.game['assets'][tile]['owner'] for tile in ('1', '2', '8')], [1, 1, 0])
        self.assertEqual([player['cash'] for player in self.game['players']], [1140, 1260])

    def test_surrender_outside_my_turn_ends_two_player_game(self):
        self.game['assets'] = {'2': {'owner': 1, 'level': 2}}
        self.act(1, 'surrender')
        self.assertEqual(self.game['phase'], 'finished')
        self.assertEqual(self.game['winners'], [0])
        self.assertTrue(self.game['players'][1]['resigned'])
        self.assertNotIn('2', self.game['assets'])

    def test_surrender_cancels_outstanding_offer(self):
        self.game['assets'] = {'2': {'owner': 0, 'level': 0}}
        self.act(0, 'offer', give_tiles=['2'], take_cash=100, target=1)
        self.act(0, 'surrender')
        self.assertIsNone(self.game['deal'])
        self.assertEqual(self.game['winners'], [1])

    def test_bot_party_reaches_end(self):
        self.assertTrue(monopoly_check())

    def test_non_double_passes_after_purchase_and_preserves_dice(self):
        self.game['players'][0]['position'] = 39
        with patch.object(city.random, 'randint', side_effect=[1, 2]):
            self.act(0, 'roll')
        self.assertEqual((self.game['active'], self.game['phase']), (0, 'buy'))
        self.act(0, 'buy')
        self.assertEqual((self.game['active'], self.game['phase']), (1, 'roll'))
        self.assertEqual(self.game['dice'], [1, 2])

    def test_restoring_old_board_moves_ownership_position_and_offer(self):
        self.game.pop('board_version')
        self.game['players'][0]['position'] = 4
        self.game['assets'] = {'4': {'owner': 0, 'level': 2}}
        self.game['deal'] = dict(seller=0, buyer=1, tile='4', price=80)
        city.restore(self.game)
        city.restore(self.game)
        self.assertEqual(self.game['players'][0]['position'], 8)
        self.assertEqual(self.game['assets'], {'8': {'owner': 0, 'level': 2}})
        self.assertEqual(self.game['deal']['give_tiles'], ['8'])
