"""Encrypted pack media. The server keeps only the files of the round being played.

The uploader's browser encrypts every file with its own key. Players download the files in advance
under random names and get a key only when the question (or its answer) is on the screen.
"""
import os
import re
import secrets
import shutil
import time
from contextlib import suppress
from pathlib import Path

try:
    from . import sigame
except ImportError:
    import sigame

FOLDER = Path(os.getenv('SI_MEDIA_DIR') or Path(os.getenv('ROOMS_FILE', '/data/rooms.json')).parent / 'media')
ROUND_BYTES = int(os.getenv('SI_MEDIA_ROUND_MB', '100')) * 1024 * 1024
TOTAL_BYTES = int(os.getenv('SI_MEDIA_TOTAL_MB', '3072')) * 1024 * 1024
FREE_BYTES = 1024 * 1024 * 1024
FILE_BYTES = 24 * 1024 * 1024 + 16
CHUNK_BYTES = 512 * 1024
STALE_SECONDS = 120
WANTED_SECONDS = 3

uploads = {}
# Files that somebody asks to pass directly because the server doesn't have them.
wanted = {}


class Busy(Exception):
    """The round or the upload has changed."""


class Full(Exception):
    """The file doesn't fit, so it goes directly from the uploader."""


def active_game(room):
    g = room.get('party')
    return g if g and g['id'] == 'sigame' else None


def uploader(room):
    g = active_game(room)
    return g.get('media_owner', room['host']) if g else (room.get('si') or {}).get('uploader')


def sync(room):
    """Return the files of the current round. Files of any other round are deleted."""
    g = active_game(room)
    pack = (g or room.get('si') or {}).get('pack')
    store = room.get('si_files')
    section = part = None
    if pack:
        part = 'final' if g and g['ending'] else str(g['board'] if g else 0)
        section = pack.setdefault('files', secrets.token_hex(8)) + ':' + part
    if store and store['section'] != section:
        for item in store['items'].values():
            remove(item['id'])
        room.pop('si_files')
        store = None
    if section and not store:
        rows = pack['finals'] if part == 'final' else pack['boards'][int(part)]
        prefix = 'final' if part == 'final' else part + '-'
        slots = [f'{prefix}{i}-{n}' for i, q in enumerate(rows) for n in range(len(q.get('media', [])))]
        store = room['si_files'] = dict(section=section, slots=slots, items={}, skip=[], progress={}, live=False)
    return store if store and store['slots'] else None


def remove(name):
    with suppress(OSError):
        (FOLDER / name).unlink(missing_ok=True)


def restore(room):
    store = room.get('si_files')
    if store:
        store['items'] = {slot: item for slot, item in store['items'].items() if (FOLDER / item['id']).is_file()}


def skip(store, slot):
    if slot not in store['skip']:
        store['skip'].append(slot)


def reserve(rooms, store, slot, size, offset, length, key):
    """Accept a chunk and return its upload. The caller writes the bytes to the disk."""
    if slot not in store['slots'] or slot in store['items'] or slot in store['skip']:
        raise Busy
    place = (store['section'], slot)
    if offset == 0:
        old = uploads.pop(place, None)
        if old:
            remove(old['id'])
        pending = sum(u['size'] for (section, _), u in uploads.items() if section == store['section'])
        used = sum(i['size'] for i in store['items'].values()) + pending
        everything = sum(u['size'] for u in uploads.values()) + sum(
            i['size'] for r in rooms.values() for i in (r.get('si_files') or {}).get('items', {}).values())
        FOLDER.mkdir(parents=True, exist_ok=True)
        if (size > FILE_BYTES or used + size > ROUND_BYTES or everything + size > TOTAL_BYTES
                or shutil.disk_usage(FOLDER).free < FREE_BYTES + size):
            skip(store, slot)
            raise Full
        uploads[place] = dict(id=secrets.token_hex(16), size=size, got=0, key=key)
    upload = uploads.get(place)
    if not upload or upload['got'] != offset or upload['size'] != size or upload['key'] != key \
            or not length or offset + length > size:
        raise Busy
    upload.update(got=offset + length, touched=time.time())
    return upload


def write(name, offset, data):
    with open(FOLDER / name, 'r+b' if offset else 'wb') as file:
        file.seek(offset)
        file.write(data)


def finish(store, slot, upload):
    """Publish a complete upload. Returns whether the file is ready."""
    place = (store['section'], slot) if store else None
    if uploads.get(place) is not upload:
        # The round changed while the chunk was being written.
        for key in [k for k, u in uploads.items() if u is upload]:
            uploads.pop(key)
        remove(upload['id'])
        raise Busy
    if upload['got'] < upload['size']:
        return False
    uploads.pop(place)
    store['items'][slot] = dict(id=upload['id'], size=upload['size'], key=upload['key'])
    return True


def stored_names():
    try:
        return [n for n in os.listdir(FOLDER) if re.fullmatch('[0-9a-f]{32}', n)]
    except OSError:
        return []


def orphans(rooms, names):
    """Files of closed rooms and abandoned uploads. List the names before calling this."""
    now = time.time()
    for place in [p for p, u in uploads.items() if now - u['touched'] > STALE_SECONDS]:
        uploads.pop(place)
    for key in [k for k, asked in wanted.items() if now - asked > WANTED_SECONDS]:
        wanted.pop(key)
    used = {u['id'] for u in uploads.values()}
    for room in rooms.values():
        used.update(i['id'] for i in (room.get('si_files') or {}).get('items', {}).values())
    return [n for n in names if n not in used]


def summary(room, token):
    store = sync(room)
    if not store:
        return None
    return dict(section=store['section'], ready=len(store['items']), total=len(store['slots']) - len(store['skip']),
                skipped=len(store['skip']), live=store['live'], owner=token == uploader(room))


def loaded(room, token):
    """Percent of the round on the player's device, or None when it is unknown."""
    store = room.get('si_files')
    return store['progress'].get(token) if store and store['live'] else None


def listing(room, token, percent, member=True):
    store = sync(room)
    owner = token == uploader(room)
    result = dict(files=[dict(id=i['id'], size=i['size'])
                         for i in sorted(store['items'].values(), key=lambda i: i['id'])],
                  ready=len(store['items']), total=len(store['slots']) - len(store['skip']))
    if owner:
        store['live'] = True
        result['need'] = [s for s in store['slots'] if s not in store['items'] and s not in store['skip']]
    elif member:
        store['progress'][token] = percent
    return result


def decorate(room, token, view):
    """Add the keys of the files that are on the screen right now."""
    g = active_game(room)
    store = sync(room)
    if 'media' not in view:
        return
    cell = view['cell']
    if store and store['live']:
        name = f'final{-1-cell}' if cell < 0 else f"{g['board']}-{cell}"
        view['files'] = []
        for i in range(len(view['media'])):
            slot = f'{name}-{i}'
            item = store['items'].get(slot)
            view['files'].append(dict(id=item['id'], key=item['key']) if item else False if slot in store['skip'] else None)
    if token == uploader(room):
        view['packFiles'] = store['section'].split(':')[0] if store else ''
        now = time.time()
        view['wanted'] = [i for i in range(len(view['media']))
                          if now - wanted.get((g['instance'], g['board'], cell, i), 0) < WANTED_SECONDS]
