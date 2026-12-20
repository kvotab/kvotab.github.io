#!/usr/bin/env python3
"""The rules of premiar/scripts/build-music.py on songs made up for them: which
video is taken for a song, who a card names, and what is left out. Nothing is
fetched.

    python3 premiar/tests/test-build-music.py
"""
import importlib.util
import os
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
spec = importlib.util.spec_from_file_location('bm', os.path.join(HERE, '..', 'scripts', 'build-music.py'))
bm = importlib.util.module_from_spec(spec)
spec.loader.exec_module(bm)

passed = failed = 0


def check(name, got, want=True):
    global passed, failed
    if got == want:
        passed += 1
    else:
        failed += 1
        print(f'FAIL {name}: {got!r}, not {want!r}')


def song(title, year, *by):
    return {'t': title, 'y': year, 'by': [[a, ''] for a in by], 'l': 20, 'kinds': ['Q134556'], 'yt': []}


def video(title, channel='SomeVEVO', status=200):
    return {'s': status, 't': title, 'a': channel}


# Which video is taken
s = song('Night Train', 1984, 'The Lanterns')
check('taken: the title names the song and the performer', bm.refusal(s, video('The Lanterns - Night Train (Official Video)')), None)
check('taken: the performer is the channel', bm.refusal(s, video('Night Train', 'TheLanternsVEVO')), None)
check('not there', bm.refusal(s, None), 'not there, or not to be embedded')
check('not to be embedded', bm.refusal(s, video('The Lanterns - Night Train', status=401)), 'not there, or not to be embedded')
check('sound only', bm.refusal(s, video('Night Train', 'The Lanterns - Topic')), 'sound only')
check('a year in its title', bm.refusal(s, video('The Lanterns - Night Train (1984)')), 'a year in its title')
check('another song', bm.refusal(s, video('The Lanterns - Day Bus')), 'the title does not name the song')
check('nobody named', bm.refusal(s, video('Night Train (Official Video)')), 'no performer named')
for word in ('Live', 'Lyrics', 'Lyric Video', 'Official Audio', 'Cover', 'Remix', 'Karaoke', 'avec paroles', 'Legendado'):
    check(f'another version: {word}', bm.refusal(s, video(f'The Lanterns - Night Train ({word})')), 'another version')
check('a word of the song is no version', bm.refusal(song('Live and Learn', 1990, 'The Lanterns'),
                                                     video('The Lanterns - Live and Learn')), None)

# Who a card names: those the video names, in its order, not everybody who has recorded the song
s = song('Night Train', 1984, 'Later Band', 'The Lanterns', 'Old Crooner', 'Guest Star')
o = video('The Lanterns - Night Train ft. Guest Star (Official Video)')
check('named: in the video\'s order', bm.named(s, o), ['The Lanterns', 'Guest Star'])
check('by-line: two', bm.by_line(s, o), 'The Lanterns & Guest Star')
check('by-line: one', bm.by_line(s, video('The Lanterns - Night Train')), 'The Lanterns')
check('by-line: the channel counts', bm.by_line(s, video('Night Train', 'Later Band')), 'Later Band')
four = song('Night Train', 1984, 'A One', 'B Two', 'C Three', 'D Four')
check('by-line: three at most', bm.by_line(four, video('B Two, A One, D Four, C Three - Night Train')), 'B Two, A One & D Four')
check('named: a name run together, as channels write theirs', bm.named(s, video('Night Train', 'TheLanternsVEVO')), ['The Lanterns'])
check('named: not a part of another word', bm.named(song('Go', 1990, 'Ann'), video('Annabel - Go')), [])

# Somebody who was not there yet in the song's year: a later recording
check('started: a person', bm.started([1961, None]), 1961 + bm.EARLIEST)
check('started: a group', bm.started([None, 1984]), 1984 - bm.GRACE)
check('started: neither known', [bm.started([None, None]), bm.started(None)], [None, None])
who = {'The Lanterns': [None, 1980], 'Later Band': [None, 1999], 'Old Crooner': [1930, None], 'Guest Star': [1990, None]}
check('there that year', bm.refusal(s, video('The Lanterns - Night Train'), who), None)
check('formed later', bm.refusal(s, video('Later Band - Night Train'), who), 'performed by somebody who came later')
check('born later, beside one who was there', bm.refusal(s, o, who), 'performed by somebody who came later')
check('others who came later are not in the video', bm.refusal(s, video('Old Crooner - Night Train'), who), None)
check('a group given as formed up to two years late', bm.refusal(s, video('The Lanterns - Night Train'), {'The Lanterns': [None, 1986]}), None)
check('a group formed three years on', bm.refusal(s, video('The Lanterns - Night Train'), {'The Lanterns': [None, 1987]}),
      'performed by somebody who came later')
check('a child of two', bm.refusal(s, video('Guest Star - Night Train'), {'Guest Star': [1982, None]}), 'performed by somebody who came later')
check('a child of three', bm.refusal(s, video('Guest Star - Night Train'), {'Guest Star': [1981, None]}), None)
check('nothing known of the performer', bm.refusal(s, video('The Lanterns - Night Train'), {}), None)

# The videos a song offers: no trailers, sound-only or lyric videos; the preferred and the official first
s = song('Night Train', 1984, 'The Lanterns')
s['yt'] = [['aaaaaaaaaaa', 'NormalRank', ''], ['bbbbbbbbbbb', 'DeprecatedRank', ''], ['ccccccccccc', 'NormalRank', 'Q65972034'],
           ['ddddddddddd', 'NormalRank', 'Q193977'], ['eeeeeeeeeee', 'PreferredRank', '']]
check('candidates', bm.candidates(s), ['eeeeeeeeeee', 'ddddddddddd', 'aaaaaaaaaaa'])

# The hand-kept list: ids of videos, each with why
check('LATER: video ids with a reason', all(bm.re.fullmatch(r'[A-Za-z0-9_-]{11}', v) and why for v, why in bm.LATER.items()))

print(f'{passed} of {passed + failed} checks passed')
sys.exit(1 if failed else 0)
