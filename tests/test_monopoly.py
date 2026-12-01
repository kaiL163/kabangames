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
        with patch.object(city.random, 'shuffle', lambda items: None):
            city.start(self.room, 100)

    def act(self, seat, action, **fields):
        city.move(self.game, seat, dict(action=action, **fields), 105)

    def land(self):
        # From tile 1 a double 1+1 lands on tile 3, the 110 market property; the double keeps the turn.
        self.game['players'][0]['position'] = 1
        with patch.object(city.random, 'randint', return_value=1):
            self.act(0, 'roll')

    def test_purchase_and_trade_after_restore(self):
        self.land()
        self.assertEqual(self.game['phase'], 'buy')
        self.act(0, 'buy')
        self.act(0, 'offer', tile='3', target=1, price=400)
        self.game = self.room['monopoly'] = json.loads(json.dumps(self.game))
        self.assertTrue(city.view(self.room, 'guest')['legal']['accept'])
        self.act(1, 'accept')
        self.assertEqual(self.game['assets']['3']['owner'], 1)
        self.assertEqual([player['cash'] for player in self.game['players']], [14800, 14600])
        self.assertNotIn('token', city.view(self.room, 'guest')['players'][0])
        self.assertNotIn('account', city.view(self.room, 'guest')['players'][0])

    def test_player_who_declines_does_not_bid_in_auction(self):
        self.land()
        self.act(0, 'auction')
        self.assertNotIn(0, self.game['auction']['seats'])
        self.assertFalse(city.view(self.room, 'owner')['legal'].get('bid'))
        with self.assertRaises(ValueError):
            self.act(0, 'bid', price=600)
        self.act(1, 'bid', price=600)
        # The only other bidder leads, so the auction closes at once.
        self.assertIsNone(self.game['auction'])
        self.assertEqual(self.game['assets']['3']['owner'], 1)
        self.assertEqual([player['cash'] for player in self.game['players']], [15000, 14400])

    def test_auction_without_bids_expires(self):
        self.land()
        self.act(0, 'auction')
        self.assertTrue(city.tick(self.game, 140))
        self.assertNotIn('3', self.game['assets'])
        self.assertIsNone(self.game['auction'])

    def test_bots_wait_for_the_token_walk(self):
        with patch.object(city.random, 'randint', side_effect=[2, 3]):
            self.act(0, 'roll')
        self.assertAlmostEqual(self.game['moving_until'], 105 + city.DICE_SECONDS + 5 * city.STEP_SECONDS)

    def test_liquidation_then_bankruptcy_transfers_remaining_property(self):
        self.game['assets'] = {'3': {'owner': 0, 'level': 0}, '6': {'owner': 0, 'level': 0}}
        self.game['players'][0]['cash'] = 20
        city.charge(self.game, 3000, 1, 103)
        self.act(0, 'mortgage', tile='3')
        self.assertEqual(self.game['players'][0]['cash'], 320)
        self.act(0, 'bankrupt')
        self.assertEqual(self.game['winners'], [1])
        self.assertEqual(self.game['assets']['6']['owner'], 1)
        self.assertEqual(self.game['players'][1]['cash'], 15320)

    def test_group_improvements_and_tied_capital(self):
        self.game['assets'] = {'1': {'owner': 0, 'level': 0}, '3': {'owner': 0, 'level': 0}}
        self.act(0, 'upgrade', tile='1')
        self.assertEqual(self.game['assets']['1']['level'], 1)
        self.game['players'][1]['cash'] = city.net_worth(self.game, 0)
        city.finish(self.game)
        self.assertEqual(self.game['winners'], [0, 1])

    def test_bots_trade_to_complete_a_group(self):
        for player in self.game['players']:
            player['bot'] = True
        self.game['assets'] = {'1': {'owner': 0, 'level': 0}, '3': {'owner': 1, 'level': 0}}
        self.game['players'][0]['cash'] = 16000  # equal holdings: the richer bot buys
        city.phase(self.game, 'roll', 103)
        self.game['active'] = 0
        self.assertTrue(city.bot_step(self.game))
        self.assertEqual(city.deals(self.game)[0]['take_tiles'], ['3'])
        self.assertTrue(city.bot_step(self.game))
        self.assertEqual(self.game['assets']['3']['owner'], 0)
        self.assertEqual(self.game['players'][1]['cash'], 15000 + 1200)

    def test_bills_wait_for_payment_and_offers_need_your_turn(self):
        self.game['assets'] = {'3': {'owner': 1, 'level': 0}}
        self.game['players'][0]['position'] = 1
        with patch.object(city.random, 'randint', side_effect=[1, 1]):
            self.act(0, 'roll')
        legal = city.allowed(self.game, 0)
        self.assertTrue(legal['pay'] and legal['surrender'])
        self.assertEqual(self.game['players'][0]['cash'], 15000)
        self.assertFalse(city.allowed(self.game, 1)['offer'])
        self.act(0, 'pay')
        self.assertEqual(self.game['players'][0]['cash'], 15000 - city.rent_for(self.game, '3', 2))
        self.assertIn('платит', self.game['feed'][-1]['text'])

    def test_events_show_up_when_the_token_gets_there(self):
        self.game['players'][0]['position'] = 38
        with patch.object(city.time, 'time', return_value=105), patch.object(city.random, 'randint', side_effect=[2, 3]):
            self.act(0, 'roll')
        start = next(item for item in self.game['feed'] if 'Старт' in item['text'])
        self.assertAlmostEqual(start['at'], 105 + city.DICE_SECONDS + 2 * city.STEP_SECONDS)
        self.assertEqual(self.game['cash_events'][0]['amount'], city.START_BONUS)
        self.assertAlmostEqual(self.game['bonus_notice']['at'], start['at'])

    def test_no_turn_limit_until_one_player_is_left(self):
        self.game['turn'] = 5000
        city.next_turn(self.game, 103)
        self.assertNotEqual(self.game['phase'], 'finished')
        self.assertNotIn('max_turns', city.view(self.room, 'guest'))

    def test_board_corners_and_property_exchange(self):
        self.assertEqual(len(city.BOARD), 40)
        self.assertEqual([city.BOARD[i]['kind'] for i in (0, 10, 20, 30)],
                         ['start', 'detention', 'rest', 'inspection'])
        self.game['assets'] = {'3': {'owner': 0, 'level': 0}, '6': {'owner': 1, 'level': 1}}
        city.phase(self.game, 'manage', 103)
        self.act(0, 'offer', tile='3', take_tile='6', target=1, price=0)
        self.act(1, 'accept')
        self.assertEqual(self.game['assets']['3']['owner'], 1)
        self.assertEqual(self.game['assets']['6'], {'owner': 0, 'level': 1})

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
        self.assertEqual((player['position'], player['cash']), (0, 17000))
        self.game['active'] = 0
        city.advance(self.game, 10, 105)
        self.assertEqual((player['position'], player['detained'], self.game['active']), (10, 0, 1))
        self.game['active'] = 0
        city.advance(self.game, 10, 105)
        self.assertEqual((player['position'], player['cash']), (20, 17000))
        self.game['active'] = 0
        city.advance(self.game, 10, 105)
        self.assertEqual((player['position'], player['cash'], player['detained'], self.game['active']), (10, 17000, 3, 1))

    def test_chance_release_card_is_recycled(self):
        self.game['chance_deck'] = ['release', 'refund']
        city.advance(self.game, 2, 105)
        player = self.game['players'][0]
        self.assertTrue(player['release_card'])
        self.assertEqual(self.game['chance_deck'], ['refund'])
        player.update(position=10, detained=3)
        self.game['active'] = 0
        city.phase(self.game, 'roll', 105)
        self.act(0, 'release')
        self.assertEqual((player['cash'], player['detained']), (15000, 0))
        self.assertEqual(self.game['chance_deck'], ['refund', 'release'])

    def test_last_failed_jail_roll_resumes_movement_after_debt(self):
        player = self.game['players'][0]
        player.update(position=10, detained=1, cash=0)
        self.game['assets']['9'] = {'owner': 0, 'level': 0}
        with patch.object(city.random, 'randint', side_effect=[1, 2]):
            self.act(0, 'roll')
        self.assertEqual(self.game['phase'], 'debt')
        self.assertEqual(player['position'], 10)
        self.act(0, 'mortgage', tile='9')
        self.act(0, 'pay')
        self.assertEqual((player['position'], player['cash'], self.game['phase']), (13, 100, 'buy'))

    def test_multi_property_offer_and_cash_on_both_sides(self):
        self.game['assets'] = {tile: {'owner': owner, 'level': level}
                               for tile, owner, level in [('1', 0, 0), ('3', 0, 1), ('6', 1, 0)]}
        self.act(0, 'offer', give_tiles=['1', '3'], take_tiles=['6'], give_cash=100, take_cash=40, target=1)
        self.game['players'][0]['cash'] = 99
        self.assertFalse(city.view(self.room, 'guest')['legal']['accept'])
        with self.assertRaises(ValueError):
            self.act(1, 'accept')
        self.game['players'][0]['cash'] = 15000
        self.act(1, 'accept')
        self.assertEqual([self.game['assets'][tile]['owner'] for tile in ('1', '3', '6')], [1, 1, 0])
        self.assertEqual([player['cash'] for player in self.game['players']], [14940, 15060])

    def test_surrender_outside_my_turn_ends_two_player_game(self):
        self.game['assets'] = {'3': {'owner': 1, 'level': 2}}
        self.act(1, 'surrender')
        self.assertEqual(self.game['phase'], 'finished')
        self.assertEqual(self.game['winners'], [0])
        self.assertTrue(self.game['players'][1]['resigned'])
        self.assertNotIn('3', self.game['assets'])

    def test_surrender_cancels_outstanding_offer(self):
        self.game['assets'] = {'3': {'owner': 0, 'level': 0}}
        self.act(0, 'offer', give_tiles=['3'], take_cash=400, target=1)
        self.act(0, 'surrender')
        self.assertEqual(self.game['deals'], [])
        self.assertEqual(self.game['winners'], [1])

    def test_several_private_deals_at_once(self):
        self.room['players']['third'] = {'name': 'Third'}
        self.room['ready']['third'] = True
        city.setup(self.room, {'seats': 3})
        self.game = self.room['monopoly']
        with patch.object(city.random, 'shuffle', lambda items: None):
            city.start(self.room, 100)
        self.game['assets'] = {'1': {'owner': 0, 'level': 0}, '3': {'owner': 1, 'level': 0}, '6': {'owner': 2, 'level': 0}}
        self.act(0, 'offer', give_tiles=['1'], take_cash=400, target=1)
        self.game['active'] = 2  # offers are made on your own turn
        self.act(2, 'offer', give_tiles=['6'], take_tiles=['3'], target=1)
        self.game['active'] = 0
        self.act(0, 'offer', give_tiles=['1'], take_cash=500, target=1)
        self.assertEqual(len(self.game['deals']), 2)
        self.assertEqual(len(city.view(self.room, 'guest')['deals']), 2)
        self.assertEqual(len(city.view(self.room, 'owner')['deals']), 1)
        second = next(d for d in self.game['deals'] if d['seller'] == 2)
        self.act(1, 'accept', deal_id=second['id'])
        self.assertEqual((self.game['assets']['3']['owner'], self.game['assets']['6']['owner']), (2, 1))
        first = self.game['deals'][0]
        self.act(1, 'decline', deal_id=first['id'])
        self.assertEqual(self.game['deals'], [])

    def test_order_is_drawn_and_idle_player_gets_covered_by_bot(self):
        orders = set()
        for _ in range(20):
            city.setup(self.room, {'seats': 2})
            city.start(self.room, 100)
            orders.add(self.room['monopoly']['players'][0]['name'])
        self.assertEqual(orders, {'Owner', 'Guest'})
        game = self.game = self.room['monopoly']
        seat = game['active']
        for turn in range(2):
            game['deadline'] = 0
            city.tick(game, 200 + turn)
            game['active'], game['phase'], game['deadline'] = seat, 'roll', 0
            game['turn'] += 1
        self.assertTrue(game['players'][seat]['away'])
        self.assertTrue(city.view(self.room, game['players'][seat]['token'])['players'][seat]['away'])
        game['deadline'] = 10**12
        game['next_bot'] = 0
        game['moving_until'] = 0
        self.assertTrue(city.bot_step(game))
        game['active'], game['phase'] = seat, 'roll'
        game['players'][seat]['detained'] = 0
        city.move(game, seat, {'action': 'roll'}, 300)
        self.assertFalse(game['players'][seat]['away'])

    def test_stations_and_utilities_follow_their_own_rent(self):
        stations = [t for t, spec in city.PROPERTIES.items() if spec.get('special') == 'station']
        utilities = [t for t, spec in city.PROPERTIES.items() if spec.get('special') == 'utility']
        self.assertEqual((len(stations), len(utilities)), (4, 2))
        self.game['dice'] = [3, 4]
        for count, rent in zip(range(1, 5), city.STATION_RENT):
            self.game['assets'] = {t: {'owner': 1, 'level': 0} for t in stations[:count]}
            self.assertEqual(city.rent_for(self.game, stations[0], 7), rent)
        self.game['assets'] = {utilities[0]: {'owner': 1, 'level': 0}}
        self.assertEqual(city.rent_for(self.game, utilities[0], 7), 280)
        self.game['assets'][utilities[1]] = {'owner': 1, 'level': 0}
        self.assertEqual(city.rent_for(self.game, utilities[0], 7), 700)
        self.game['assets'] = {t: {'owner': 0, 'level': 0} for t in stations + utilities}
        self.assertEqual(city.allowed(self.game, 0)['upgrade'], [])
        # Landing on a rival utility charges by the roll that brought the player there.
        self.game['assets'] = {utilities[0]: {'owner': 1, 'level': 0}}
        target = int(utilities[0])
        self.game['players'][0]['position'] = (target - 5) % 40
        with patch.object(city.random, 'randint', side_effect=[2, 3]):
            self.act(0, 'roll')
        self.assertEqual(self.game['phase'], 'debt')  # the bill waits for «Оплатить»
        self.act(0, 'pay')
        self.assertEqual(self.game['players'][1]['cash'], 15000 + 200)

    def test_prices_match_the_classic_layout_and_old_saves_scale_up(self):
        self.assertEqual([city.BOARD[i]['price'] for i in (1, 3, 5, 12, 39)], [600, 600, 2000, 1500, 4000])
        self.assertEqual(self.game['players'][0]['cash'], 15000)
        old = json.loads(json.dumps(self.game))
        old.pop('economy')
        old['players'][0]['cash'] = 1234
        city.restore(old)
        city.restore(old)
        self.assertEqual(old['players'][0]['cash'], 12340)

    def test_street_rent_follows_the_branch_table(self):
        self.assertEqual(city.BOARD[16]['rents'], [140, 700, 2000, 5500, 7500, 9500])
        self.assertEqual((city.BOARD[16]['upgrade'], city.BOARD[39]['upgrade']), (1000, 2000))
        group = [t for t, spec in city.PROPERTIES.items() if spec['group'] == city.BOARD[16]['group']]
        self.game['assets'] = {'16': {'owner': 1, 'level': 0}}
        self.assertEqual(city.rent_for(self.game, '16', 7), 140)
        self.game['assets'] = {t: {'owner': 1, 'level': 0} for t in group}
        self.assertEqual(city.rent_for(self.game, '16', 7), 280)
        for level, rent in enumerate([700, 2000, 5500, 7500, 9500], 1):
            self.game['assets']['16']['level'] = level
            self.assertEqual(city.rent_for(self.game, '16', 7), rent)
        self.game['active'] = 1
        city.phase(self.game, 'roll', 105)
        self.assertNotIn('16', city.allowed(self.game, 1)['upgrade'])

    def test_one_branch_per_group_each_turn_and_branch_sale(self):
        group = [t for t, spec in city.PROPERTIES.items() if spec['group'] == city.BOARD[16]['group']]
        self.game['assets'] = {t: {'owner': 0, 'level': 0} for t in group}
        city.phase(self.game, 'roll', 105)
        self.act(0, 'upgrade', tile='16')
        self.assertEqual(city.allowed(self.game, 0)['upgrade'], [])
        self.game['turn'] += 1
        self.act(0, 'upgrade', tile='18')
        self.assertEqual(self.game['assets']['18']['level'], 1)
        cash = self.game['players'][0]['cash']
        self.act(0, 'sell', tile='18')
        self.assertEqual((self.game['assets']['18']['level'], self.game['players'][0]['cash']), (0, cash + 500))
        self.assertNotIn('16', city.allowed(self.game, 0)['mortgage'])

    def test_classic_builds_and_sells_evenly_fast_does_not(self):
        group = [t for t, spec in city.PROPERTIES.items() if spec['group'] == city.BOARD[16]['group']]
        self.game['assets'] = {t: {'owner': 0, 'level': 0} for t in group}
        self.game['assets'][group[0]]['level'] = 1
        city.phase(self.game, 'roll', 105)
        legal = city.allowed(self.game, 0)
        self.assertEqual(sorted(legal['upgrade']), sorted(group[1:]))
        self.assertEqual(legal['sell'], [group[0]])
        self.game['settings']['rules'] = 'fast'
        self.assertEqual(sorted(city.allowed(self.game, 0)['upgrade']), sorted(group))

    def test_mortgage_pays_half_blocks_rent_and_expires(self):
        self.game['assets'] = {'3': {'owner': 1, 'level': 0}}
        self.game['active'] = 1
        city.phase(self.game, 'roll', 105)
        city.move(self.game, 1, {'action': 'mortgage', 'tile': '3'}, 105)
        self.assertEqual((self.game['players'][1]['cash'], self.game['assets']['3']['mortgage']), (15300, 14))
        self.game['active'] = 0
        self.game['players'][0]['position'] = 1
        with patch.object(city.random, 'randint', side_effect=[1, 1]):
            self.act(0, 'roll')
        self.assertEqual(self.game['players'][1]['cash'], 15300)
        self.assertIn('в залоге', self.game['log'][-1] + self.game['log'][-2])
        self.game['active'] = 1
        city.phase(self.game, 'roll', 105)
        city.move(self.game, 1, {'action': 'redeem', 'tile': '3'}, 105)
        self.assertNotIn('mortgage', self.game['assets']['3'])
        self.assertEqual(self.game['players'][1]['cash'], 15300 - 360)
        self.game['assets']['3']['mortgage'] = 1
        self.game['active'], self.game['doubles'] = 0, 0
        city.next_turn(self.game, 106)
        self.assertNotIn('3', self.game['assets'])

    def test_street_costs_at_most_double_in_a_deal(self):
        self.game['assets'] = {'3': {'owner': 0, 'level': 0}, '39': {'owner': 1, 'level': 0}}
        for terms in (dict(give_tiles=['3'], take_cash=1300), dict(give_cash=1300, take_tiles=[]),
                      dict(give_tiles=['3'], take_tiles=['39']), dict(give_tiles=['3'], take_cash=200)):
            with self.assertRaises(ValueError):
                self.act(0, 'offer', target=1, **terms)
        self.act(0, 'offer', give_tiles=['3'], take_cash=1200, target=1)
        self.act(0, 'offer', give_tiles=['3'], give_cash=1400, take_tiles=['39'], target=1)
        self.assertEqual(len(self.game['deals']), 1)

    def test_deal_results_are_announced(self):
        self.game['assets'] = {'3': {'owner': 0, 'level': 0}}
        self.act(0, 'offer', give_tiles=['3'], take_cash=500, target=1)
        city.move(self.game, 1, {'action': 'decline'}, 105)
        self.assertIn('отклоняет обмен', self.game['feed'][-1]['text'])
        self.act(0, 'offer', give_tiles=['3'], take_cash=500, target=1)
        city.move(self.game, 1, {'action': 'accept'}, 105)
        self.assertIn('Обмен состоялся', self.game['feed'][-1]['text'])
        self.assertIn('500k', self.game['feed'][-1]['text'])
        self.assertEqual(self.game['feed'][-1]['tone'], 'deal')

    def test_bot_party_reaches_end(self):
        self.assertTrue(monopoly_check())

    def test_non_double_passes_after_purchase_and_preserves_dice(self):
        self.game['players'][0]['position'] = 39
        with patch.object(city.random, 'randint', side_effect=[1, 3]):
            self.act(0, 'roll')
        self.assertEqual((self.game['active'], self.game['phase']), (0, 'buy'))
        self.act(0, 'buy')
        self.assertEqual((self.game['active'], self.game['phase']), (1, 'roll'))
        self.assertEqual(self.game['dice'], [1, 3])

    def test_restoring_old_board_moves_ownership_position_and_offer(self):
        self.game.pop('board_version')
        self.game['players'][0]['position'] = 4
        self.game['assets'] = {'4': {'owner': 0, 'level': 2}}
        self.game.pop('deals')
        self.game['deal'] = dict(seller=0, buyer=1, tile='4', price=80)
        city.restore(self.game)
        city.restore(self.game)
        # Unversioned saves use the original tile order: tile 4 is the 130 workshop, now at 6.
        self.assertEqual(self.game['players'][0]['position'], 6)
        self.assertEqual(self.game['assets'], {'6': {'owner': 0, 'level': 2}})
        self.assertEqual(self.game['deals'][0]['give_tiles'], ['6'])
        self.assertNotIn('deal', self.game)

    def test_restoring_version_2_board(self):
        self.game['board_version'] = 2
        self.game['players'][0]['position'] = 35
        self.game['assets'] = {'35': {'owner': 0, 'level': 1}}
        city.restore(self.game)
        self.assertEqual(self.game['board_version'], 4)
        self.assertEqual(self.game['players'][0]['position'], 9)
        self.assertEqual(self.game['assets'], {'9': {'owner': 0, 'level': 1}})
