#!/usr/bin/env python3
"""Makes the small films test-film.js and test-ui.py open, with ffmpeg:

    python3 svensk_text/tests/fixtures/make-films.py

A test pattern, silence, and subtitles of our own text, so that the reader of
films (svensk_text-film.js) is tried on files another program has written:

- film.mkv, 90 seconds: English subtitles with sound descriptions (SRT),
  Swedish (SRT), the forced lines alone (SRT), and English in ASS;
- film.mp4, the same English and Swedish as timed text (tx3g);
- film.webm, the same two as WebVTT;
- ac3.mkv, two seconds with its sound in Dolby Digital, which Chrome does not
  play.

They were made with ffmpeg 8 and are kept in the repository, so that the
tests need no ffmpeg.
"""
import os
import subprocess
import tempfile

HERE = os.path.dirname(os.path.abspath(__file__))
EN = [(1000, 3200, 'Where were you last night?'), (3400, 5600, "I don't know\nwhat you mean."), (6000, 8000, '<i>Leave a message after the tone.</i>'),
      (8100, 10400, '- Will?\n- Yeah?'), (12000, 14500, '[door slams]'), (15000, 17250, 'HOPE: You know exactly what I mean.'),
      (40000, 43000, 'It cost 25,000 dollars, Dr. Patel.'), (80250, 83999, 'Åsa & Olof <3 café')]
SV = [(1000, 3200, 'Var var du i går kväll?'), (3400, 5600, 'Jag vet inte vad du menar.'), (6000, 8000, '<i>Lämna ett meddelande efter tonen.</i>'),
      (8100, 10400, '-Will?\n-Ja?'), (40000, 43000, 'Den kostade 25 000 dollar, dr Patel.')]
FORCED = [(20000, 22000, 'Stockholm, 1957')]


def clock(ms, mark=','):
    return f'{ms // 3600000:02d}:{ms // 60000 % 60:02d}:{ms // 1000 % 60:02d}{mark}{ms % 1000:03d}'


def srt(cues):
    return '\n\n'.join(f'{i + 1}\n{clock(a)} --> {clock(b)}\n{t}' for i, (a, b, t) in enumerate(cues)) + '\n'


def ass(cues):
    def line(a, b, t):
        t = t.replace('\n', '\\N').replace('<i>', '{\\i1}').replace('</i>', '{\\i0}')
        return f'Dialogue: 0,{clock(a, ".")[1:-1]},{clock(b, ".")[1:-1]},Default,,0,0,0,,{t}\n'
    return ('[Script Info]\nScriptType: v4.00+\n\n[V4+ Styles]\nFormat: Name, Fontname, Fontsize\nStyle: Default,Arial,20\n\n[Events]\n'
            'Format: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text\n' + ''.join(line(*c) for c in cues))


def main():
    with tempfile.TemporaryDirectory() as tmp:
        for name, text in (('en.srt', srt(EN)), ('sv.srt', srt(SV)), ('forced.srt', srt(FORCED)), ('en.ass', ass(EN)), ('short.srt', srt([(200, 1800, 'Hello there.')]))):
            with open(os.path.join(tmp, name), 'w', encoding='utf-8') as f:
                f.write(text)

        def make(out, seconds, subs, *codecs):
            cmd = ['ffmpeg', '-hide_banner', '-loglevel', 'error', '-y', '-f', 'lavfi', '-i', f'testsrc=size=128x72:rate=2:duration={seconds}',
                   '-f', 'lavfi', '-i', f'anullsrc=channel_layout=mono:sample_rate=48000:duration={seconds}']
            for s in subs:
                cmd += ['-i', os.path.join(tmp, s)]
            for i in range(2 + len(subs)):
                cmd += ['-map', str(i)]
            subprocess.run([*cmd, *codecs, '-t', str(seconds), '-fflags', '+bitexact', '-flags', '+bitexact', os.path.join(HERE, out)], check=True)
        picture = ['-c:v', 'libvpx', '-b:v', '20k', '-crf', '40', '-g', '20']
        sound = ['-c:a', 'libopus', '-b:a', '6k', '-frame_duration', '60']
        make('film.mkv', 90, ['en.srt', 'sv.srt', 'forced.srt', 'en.ass'], *picture, *sound, '-c:s:0', 'srt', '-c:s:1', 'srt', '-c:s:2', 'srt', '-c:s:3', 'ass',
             '-metadata:s:s:0', 'language=eng', '-metadata:s:s:0', 'title=SDH', '-disposition:s:0', 'hearing_impaired', '-metadata:s:s:1', 'language=swe',
             '-metadata:s:s:2', 'language=eng', '-disposition:s:2', 'forced', '-metadata:s:s:3', 'language=eng')
        make('film.webm', 90, ['en.srt', 'sv.srt'], *picture, *sound, '-c:s', 'webvtt', '-metadata:s:s:0', 'language=eng', '-metadata:s:s:1', 'language=swe')
        make('film.mp4', 90, ['en.srt', 'sv.srt'], '-c:v', 'libvpx-vp9', '-b:v', '20k', '-crf', '50', '-g', '20', *sound, '-strict', '-2', '-c:s', 'mov_text',
             '-metadata:s:s:0', 'language=eng', '-metadata:s:s:1', 'language=swe')
        make('ac3.mkv', 2, ['short.srt'], *picture, '-c:a', 'ac3', '-b:a', '32k', '-ar', '32000', '-c:s', 'srt', '-metadata:s:s:0', 'language=eng')


if __name__ == '__main__':
    main()
