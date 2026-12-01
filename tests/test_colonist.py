import json
import random
from tempfile import TemporaryDirectory
import unittest
from unittest.mock import patch

from httpx import ASGITransport, AsyncClient

from backend import colonist as island, main


class IslandRulesTests(unittest.TestCase):
    def started(self):
        room = {'host': 'creator', 'host_name': 'Ведущий', 'players': {'guest': {'name': 'Друг'}}}
        island.setup(room)
        room['colonist']['bots'] = 1
        with patch.object(island.random, 'shuffle', lambda items: None):
            island.start(room)
        return room

    def test_initial_placements_and_json_round_trip(self):
        room = self.started()
        game = room['colonist']
        self.assertEqual((len(island.TILES), len(island.VERTICES), len(island.EDGES)), (19, 54, 72))
        self.assertEqual(game['order'], [0, 1, 2, 2, 1, 0])
        island.move(game, 0, {'action': 'home', 'target': 0})
        with self.assertRaisesRegex(ValueError, 'нельзя строить'):
            edge = next(e for e, vertices in enumerate(island.EDGES) if 0 not in vertices)
            island.move(game, 0, {'action': 'road', 'target': edge})
        island.move(game, 0, {'action': 'road', 'target': island.INCIDENT[0][0]})
        self.assertTrue(set(island.NEIGHBORS[0]).isdisjoint(island.available(game, 1)['home']))
        while game['phase'].startswith('setup'):
            self.assertTrue(island.bot_step(game, {0, 1, 2}))
        restored = json.loads(json.dumps(room))
        self.assertEqual(island.view(room, 'creator'), island.view(restored, 'creator'))
        self.assertEqual(len(game['homes']), 6)
        self.assertEqual(len(game['roads']), 6)
        self.assertEqual(game['phase'], 'roll')

    def test_private_hand_and_development_cards(self):
        room = self.started()
        game = room['colonist']
        game['players'][0]['cards'] = [{'kind': 'point', 'turn': 0}]
        game['players'][0]['hand']['ore'] = 4
        host, guest = island.view(room, 'creator'), island.view(room, 'guest')
        self.assertEqual(host['hand']['ore'], 4)
        self.assertEqual(host['players'][0]['points'], 1)
        self.assertEqual(guest['players'][0]['points'], 0)
        self.assertEqual(guest['players'][0]['size'], 4)
        self.assertEqual(guest['cards'], [])
        self.assertNotIn('creator', json.dumps(guest))

    def test_seven_discard_and_trade(self):
        room = self.started()
        game = room['colonist']
        game['phase'] = 'roll'
        hand = game['players'][0]['hand']
        island.transfer(game['bank'], hand, {'wood': 8})
        with patch.object(island.random, 'randint', side_effect=[3, 4]):
            island.move(game, 0, {'action': 'roll'})
        self.assertEqual(game['phase'], 'discard')
        self.assertEqual(game['pending'], {'0': 4})
        island.move(game, 0, {'action': 'discard', 'counts': {'wood': 4}})
        island.move(game, 0, {'action': 'robber', 'target': (game['robber']+1) % 19})
        island.move(game, 0, {'action': 'bank', 'give': 'wood', 'take': 'ore'})
        self.assertEqual(hand['ore'], 1)
        self.assertEqual(game['bank']['wood'], 19)
        other = game['players'][1]['hand']
        island.transfer(game['bank'], other, {'brick': 2})
        island.move(game, 0, {'action': 'offer', 'give_items': {'ore': 1}, 'take_items': {'brick': 2}})
        offer = game['offers'][0]
        island.move(game, 1, {'action': 'accept', 'offer_id': offer['id']})
        self.assertEqual(offer['accepted'], [1])
        self.assertEqual(hand['brick'], 0)
        island.move(game, 0, {'action': 'confirm', 'offer_id': offer['id'], 'partner': 1})
        self.assertEqual(hand['brick'], 2)
        self.assertEqual(other['ore'], 1)
        self.assertEqual(game['offers'], [])
        self.assertIn('Обмен', game['log'][-1])

    def test_counter_offer_to_active_player_and_privacy(self):
        room = self.started()
        game = room['colonist']
        game['phase'] = 'action'
        island.transfer(game['bank'], game['players'][1]['hand'], {'wool': 2})
        island.transfer(game['bank'], game['players'][0]['hand'], {'grain': 1})
        island.move(game, 1, {'action': 'offer', 'give_items': {'wool': 2}, 'take_items': {'grain': 1}, 'to': 2})
        offer = game['offers'][0]
        self.assertEqual(offer['to'], 0)
        self.assertEqual(island.view(room, 'creator')['offers'][0]['id'], offer['id'])
        with self.assertRaises(ValueError):
            island.move(game, 2, {'action': 'accept', 'offer_id': offer['id']})
        island.move(game, 0, {'action': 'accept', 'offer_id': offer['id']})
        self.assertEqual(game['players'][0]['hand']['wool'], 2)
        self.assertEqual(game['offers'], [])

    def test_production_log_and_private_steal(self):
        room = self.started()
        game = room['colonist']
        while game['phase'].startswith('setup'):
            island.bot_step(game, {0, 1, 2})
        game['players'][1]['hand'] = dict.fromkeys(island.RESOURCES, 0) | {'ore': 1}
        tile = next(i for i in range(19) if any(game['homes'].get(str(v), [None])[0] == 1 for v in island.TILES[i]['v']) and i != game['robber'])
        game.update(phase='robber', resume='action')
        island.move(game, 0, {'action': 'robber', 'target': tile})
        if game['phase'] == 'steal':
            island.move(game, 0, {'action': 'steal', 'target': 1})
            self.assertIn('Украдено', island.view(room, 'creator')['log'][-1])
            self.assertIn('Украдено', island.view(room, 'guest')['log'][-1])
            self.assertNotIn('Украдено', ' '.join(island.view(room, 'someone')['log']))
        with patch.object(island.random, 'randint', side_effect=[4, 4]):
            game['phase'] = 'roll'
            island.move(game, 0, {'action': 'roll'})
        self.assertTrue(any(line.startswith('Выпало 8') for line in island.log_for(game, 0)))

    def test_turn_clock_finishes_an_idle_turn(self):
        room = self.started()
        game = room['colonist']
        game['turn_seconds'] = 60
        while game['phase'].startswith('setup'):
            island.bot_step(game, {0, 1, 2})
        game['deadline'] = 0
        for _ in range(6):
            game['next_bot'] = 0
            island.bot_step(game, {2}, paced=True)
            if game['active'] != 0:
                break
        self.assertEqual(game['active'], 1)
        self.assertIn('вышло время', ' '.join(island.log_for(game, 0)))
        self.assertGreater(game['deadline'], island.time.time() + 50)

    def test_full_bot_game_reaches_victory(self):
        rng_state = random.getstate()
        self.addCleanup(random.setstate, rng_state)
        random.seed(2026)
        self.assertIn('победа', island.check())


class IslandRoomTests(unittest.IsolatedAsyncioTestCase):
    async def test_room_actions_and_bot_turn_through_normal_endpoints(self):
        with TemporaryDirectory() as data, patch.object(main, 'rooms', {}), patch.object(main, 'ROOMS_FILE', main.Path(data) / 'rooms.json'):
            async with AsyncClient(transport=ASGITransport(app=main.app), base_url='http://test') as client:
                created = await client.post('/api/create', json={'name': 'Тестер', 'game_id': 'colonist'})
                self.assertEqual(created.status_code, 200, created.text)
                credentials = {k: created.json()[k] for k in ('code', 'token')}

                async def view():
                    response = await client.post('/api/state', json=credentials)
                    self.assertEqual(response.status_code, 200, response.text)
                    return response.json()['colonist']

                async def action(kind, **fields):
                    game = await view()
                    response = await client.post('/api/colonist/action', json={
                        **credentials, 'instance': game['instance'], 'rev': game['rev'], 'action': kind, **fields,
                    })
                    self.assertEqual(response.status_code, 200, response.text)

                for _ in range(3):
                    await action('add_bot')
                rejected = await client.post('/api/join', json={'code': credentials['code'], 'name': 'Гость'})
                self.assertEqual(rejected.status_code, 409)
                with patch.object(island.random, 'shuffle', lambda items: None):
                    await action('start')
                await action('home', target=(await view())['legal']['home'][0])
                await action('road', target=(await view())['legal']['road'][0])
                with patch.object(island.time, 'time', return_value=10**12):
                    public = await view()
                self.assertEqual(len(public['players']), 4)
                self.assertEqual(public['active'], 1)
                self.assertEqual(len(public['homes']), 2)
                self.assertEqual(public['pieces'], {'road': 14, 'home': 4, 'city': 4})
                self.assertEqual(public['cost']['city'], {'grain': 2, 'ore': 3})
                chat = await client.post('/api/colonist/action', json={
                    **credentials, 'instance': public['instance'], 'rev': 0, 'action': 'chat',
                    'text': '  Обменяемся деревом?  ',
                })
                self.assertEqual(chat.status_code, 200, chat.text)
                after_chat = await view()
                self.assertEqual(after_chat['rev'], public['rev'])
                message = after_chat['chat'][0]
                self.assertEqual((message['name'], message['text']), ('Тестер', 'Обменяемся деревом?'))
                self.assertNotIn('token', message)
