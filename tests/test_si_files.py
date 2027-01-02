import tempfile
import time
import unittest
from pathlib import Path
from unittest.mock import patch

from fastapi.testclient import TestClient

from backend import main, si_files, sigame

KEY = 'ab' * 32


def question(media=(), **extra):
    return dict(topic='T', question='Q', answer='A', price=100, media=list(media), **extra)


class MediaCase(unittest.TestCase):
    def setUp(self):
        folder = tempfile.TemporaryDirectory()
        self.addCleanup(folder.cleanup)
        self.folder = Path(folder.name)
        for target, name, value in ((main, 'rooms', {}), (si_files, 'FOLDER', self.folder), (si_files, 'uploads', {}),
                                    (si_files, 'wanted', {}), (main, 'si_media', {}), (main, 'watchers', {})):
            patcher = patch.object(target, name, value)
            patcher.start()
            self.addCleanup(patcher.stop)
        self.client = TestClient(main.app)
        self.addCleanup(self.client.close)
        pack = dict(name='P', boards=[[question(['image', 'audio'], reveal=1), question(['video'])], [question(['image'])]],
                    finals=[question(['image'])])
        self.host = self.post('create', name='H', game_id='sigame', si=dict(title='R', capacity=3), pack=pack)
        self.room = main.rooms[self.host['code']]
        self.guest = self.join('A')

    def request(self, path, who, **body):
        return self.client.post('/api/' + path, json={'code': who['code'], 'token': who['token'], **body})

    def post(self, path, who=None, **body):
        response = self.request(path, who, **body) if who else self.client.post('/api/' + path, json=body)
        self.assertEqual(response.status_code, 200, response.text)
        return response.json()

    def join(self, name):
        player = self.post('join', code=self.host['code'], name=name)
        self.post('ready', player)
        return player

    def state(self, who):
        return self.post('state', who)

    def chunk(self, slot, data, who=None, size=None, offset=0, section=None, key=KEY):
        who = who or self.host
        return self.client.post('/api/si/media/upload', content=data, headers={
            'x-si-room': who['code'], 'x-si-token': who['token'], 'x-si-slot': slot, 'x-si-key': key,
            'x-si-size': str(len(data) if size is None else size), 'x-si-offset': str(offset),
            'x-si-section': section or self.state(self.host)['media']['section']})

    def names(self):
        return {p.name for p in self.folder.iterdir()}

    def start(self):
        self.post('party/start', self.host, game_id='sigame')
        return self.room['party']


class FileTests(MediaCase):
    def test_keys_appear_with_the_question_and_the_answer(self):
        media = self.state(self.host)['media']
        self.assertEqual((media['ready'], media['total'], media['owner']), (0, 3, True))
        self.assertEqual(self.post('si/media/list', self.host, section=media['section'])['need'], ['0-0-0', '0-0-1', '0-1-0'])
        self.assertEqual(self.chunk('0-0-0', b'one', size=6).json(), {'ready': False})
        self.assertEqual(self.chunk('0-0-0', b'two', size=6, offset=3).json(), {'ready': True})
        self.assertTrue(self.chunk('0-0-1', b'sound').json()['ready'])
        listing = self.post('si/media/list', self.guest, section=media['section'], loaded=40)
        self.assertEqual(sorted(f['size'] for f in listing['files']), [5, 6])
        self.assertNotIn('need', listing)
        self.assertNotIn(KEY, str(listing))
        lobby = self.state(self.guest)
        self.assertEqual([s and s['loaded'] for s in lobby['si']['seats']], [None, 40, None, None])
        self.assertNotIn(KEY, str(lobby))
        g = self.start()
        g['timers']['interval'] = 0
        self.assertNotIn(KEY, str(self.state(self.guest)))
        sigame.select(g, 0)
        first, = self.state(self.guest)['party']['files']
        response = self.client.get('/api/si/media/' + first['id'])
        self.assertEqual((first['key'], response.content), (KEY, b'onetwo'))
        self.assertIn('immutable', response.headers['cache-control'])
        sigame.advance(g, 'result')
        self.assertEqual(len([f for f in self.state(self.guest)['party']['files'] if f]), 2)

    def test_only_current_round_is_stored(self):
        section = self.state(self.host)['media']['section']
        self.chunk('0-1-0', b'first')
        g = self.start()
        self.assertEqual(self.state(self.host)['media']['ready'], 1)
        sigame.next_board(g)
        media = self.state(self.host)['media']
        self.assertEqual((media['ready'], media['total'], self.names()), (0, 1, set()))
        self.assertEqual(self.chunk('1-0-0', b'x', section=section).status_code, 409)
        self.assertEqual(self.request('si/media/list', self.guest, section=section).status_code, 409)
        self.assertTrue(self.chunk('1-0-0', b'second').json()['ready'])
        sigame.next_board(g)
        self.assertTrue(self.state(self.host)['media']['section'].endswith(':final'))
        self.assertEqual(self.names(), set())
        self.assertTrue(self.chunk('final0-0', b'last').json()['ready'])

    def test_access_and_validation(self):
        self.assertEqual(self.chunk('0-0-0', b'x', who=self.guest).status_code, 403)
        self.assertEqual(self.chunk('0-0-0', b'x', who={**self.guest, 'token': 'wrong'}).status_code, 403)
        self.assertEqual(self.chunk('1-0-0', b'x').status_code, 409)
        self.assertEqual(self.chunk('0-0-0', b'x', key='zz').status_code, 400)
        self.assertEqual(self.chunk('0-0-0', b'x' * (si_files.CHUNK_BYTES + 1)).status_code, 413)
        self.assertEqual(self.chunk('0-0-0', b'x', size=4, offset=2).status_code, 409)
        for name in ('rooms.json', '..%2Frooms.json', 'a' * 32):
            self.assertEqual(self.client.get('/api/si/media/' + name).status_code, 404)
        self.assertEqual(self.names(), set())

    def test_limits_fall_back_to_direct_transfer(self):
        with patch.object(si_files, 'ROUND_BYTES', 10):
            self.assertTrue(self.chunk('0-0-0', b'12345678').json()['ready'])
            self.assertEqual(self.chunk('0-0-1', b'12345').json(), {'skip': True})
        self.assertEqual(self.chunk('0-1-0', b'').json(), {'skip': True})
        media = self.state(self.host)['media']
        self.assertEqual((media['ready'], media['total'], media['skipped']), (1, 1, 2))
        self.post('si/media/list', self.host, section=media['section'])
        g = self.start()
        sigame.select(g, 1)
        view = self.state(self.guest)['party']
        self.assertEqual(view['files'], [False])
        place = dict(instance=g['instance'], board=0, cell=1, item=0, part=0)
        self.assertEqual(self.state(self.host)['party']['wanted'], [])
        self.post('party/media', self.guest, **place)
        self.assertEqual(self.state(self.host)['party']['wanted'], [0])
        self.assertNotIn('wanted', self.state(self.guest)['party'])
        self.post('party/media', self.host, **place, data='eA==', last=True)
        self.assertEqual(self.post('party/media', self.guest, **place), ['eA==', True])

    def test_total_limit_counts_other_rooms(self):
        self.chunk('0-0-0', b'12345678')
        other = self.post('create', name='X', game_id='sigame', si=dict(title='2'),
                          pack=dict(name='P', boards=[[question(['image'])]], finals=[]))
        section = self.state(other)['media']['section']
        with patch.object(si_files, 'TOTAL_BYTES', 10):
            self.assertEqual(self.chunk('0-0-0', b'123', who=other, section=section).json(), {'skip': True})

    def test_closed_rooms_and_abandoned_uploads_are_cleaned(self):
        self.chunk('0-0-0', b'ready')
        self.chunk('0-0-1', b'half', size=9)
        (self.folder / 'note.txt').write_text('keep')
        self.assertEqual(si_files.orphans(main.rooms, si_files.stored_names()), [])
        with patch.object(time, 'time', return_value=time.time() + 300):
            self.assertEqual(len(si_files.orphans(main.rooms, si_files.stored_names())), 1)
        self.assertEqual(len(si_files.orphans({}, si_files.stored_names())), 2)

    def test_missing_files_are_requested_again(self):
        self.chunk('0-0-0', b'ready')
        for name in self.names():
            (self.folder / name).unlink()
        si_files.restore(self.room)
        self.assertEqual(self.state(self.host)['media']['ready'], 0)

    def test_spectator_downloads_without_progress(self):
        self.chunk('0-1-0', b'video')
        self.post('si/media/list', self.host, section=self.state(self.host)['media']['section'])
        g = self.start()
        sigame.select(g, 1)
        seen = self.post('si/watch', code=self.host['code'])
        self.assertEqual(seen['game']['files'][0]['key'], KEY)
        viewer = dict(code=self.host['code'], token=seen['token'])
        self.assertEqual(len(self.post('si/media/list', viewer, section=seen['media']['section'])['files']), 1)
        self.assertEqual(self.room['si_files']['progress'], {})


class ClipTests(MediaCase):
    def setUp(self):
        super().setUp()
        self.g = self.start()
        self.g['timers']['interval'] = 0
        self.g['presenter'] = self.host['token']
        self.now = time.time()
        clock = patch.object(time, 'time', side_effect=lambda: self.now)
        clock.start()
        self.addCleanup(clock.stop)

    def clip(self):
        # Keep everyone online while the test moves the clock.
        for token in self.room['si']['seen']:
            self.room['si']['seen'][token] = self.now
        return sigame.view(self.room, self.guest['token'])['clip']

    def test_clip_stops_for_an_answer_and_continues(self):
        g = self.g
        sigame.select(g, 1)
        begin = self.now + sigame.CLIP_LEAD
        self.assertEqual(self.clip(), dict(part='question', at=round(begin * 1000), pos=0))
        self.assertAlmostEqual(g['reading'], g['timers']['think'] + sigame.CLIP_LEAD)
        self.now = begin + 3
        g['actor'] = self.guest['token']
        sigame.advance(g, 'judge')
        self.now += 5
        clip = self.clip()
        self.assertIsNone(clip['at'])
        self.assertAlmostEqual(clip['pos'], 3, 3)
        sigame.advance(g, 'buzz', 5)
        clip = self.clip()
        self.assertEqual(clip['at'], round((self.now + .5) * 1000))
        self.assertAlmostEqual(clip['pos'], 3, 3)

    def test_pause_freezes_the_clip(self):
        sigame.select(self.g, 1)
        self.now += sigame.CLIP_LEAD + 2
        sigame.apply_action(self.room, self.host['token'], 'pause', '')
        self.now += 50
        clip = self.clip()
        self.assertIsNone(clip['at'])
        self.assertAlmostEqual(clip['pos'], 2, 3)
        sigame.apply_action(self.room, self.host['token'], 'pause', '')
        clip = self.clip()
        self.assertAlmostEqual(self.now - clip['at'] / 1000, 2, 2)

    def test_answer_has_its_own_clip(self):
        g = self.g
        sigame.select(g, 0)
        self.assertEqual(self.clip()['at'], round(self.now * 1000))
        sigame.advance(g, 'result')
        self.assertEqual(self.clip()['part'], 'answer')
        self.assertEqual(self.clip()['at'], round((self.now + sigame.CLIP_LEAD) * 1000))
        sigame.advance(g, 'board')
        self.assertNotIn('clip', g)


if __name__ == '__main__':
    unittest.main()
