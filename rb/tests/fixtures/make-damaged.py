#!/usr/bin/env python3
"""Write the fixtures test-damaged.py reads: whole.h5, a sound file, and
damage.json, which bytes of it to put others in place of for each kind of
damage that a result file can have. driver.py's damaged() does that. The
values are made up.

    damaged     a group and a dataset whose own records are spoiled; a group
                that cannot list anything, and one that can list eight of its
                twenty members; two datasets with a spoiled block of packed
                values; a list of attributes; every text and list of varying
                length; the times of one group
    timeless    the file's own times
    strange     nothing is damaged, but one of four datasets is packed in a
                way that no reader knows
    unfinished  what was written last lies beyond the end that the file gives
                for itself, as a program leaves it that is stopped before it
                has closed the file

    python3 make-damaged.py        # needs h5py
"""
import json
import struct

import h5py
import numpy as np

T = np.arange(50.0)
NUCLIDES = ('C-14', 'Cs-137', 'I-129', 'Ni-59')
TWENTY = ('Ac-227', 'Am-241', 'C-14', 'Ca-41', 'Cl-36', 'Cm-244', 'Co-60', 'Cs-135', 'Cs-137', 'Eu-152', 'H-3', 'I-129', 'Mo-93',
          'Nb-94', 'Ni-59', 'Ni-63', 'Np-237', 'Pa-231', 'Pu-239', 'Ra-226')


def fixed(node, **attrs):
    for name, text in attrs.items():
        node.attrs[name] = np.bytes_(text)


def series(f, name, members, **more):
    """A group that is drawn as one chart: the peak of its first member is 1, of its second 2, and so on."""
    g = f.create_group(name)
    fixed(g, IndexLists='Radionuclides', time_dependent='TRUE', unit='Bq/year')
    for k, member in enumerate(members):
        fixed(g.create_dataset(member, data=(k + 1) * np.exp(-((T - 20) / 8) ** 2), **more), unit='Bq/year')
    return g


def make():
    with h5py.File('whole.h5', 'w') as f:
        fixed(f.create_dataset('time', data=T), unit='years')
        fixed(f.create_dataset('time_far', data=10 * T), unit='years')
        packed = {'chunks': (25,), 'compression': 'gzip'}
        series(f, 'Release', NUCLIDES, **packed)
        series(f, 'Sound', NUCLIDES)
        series(f, 'far', NUCLIDES)
        series(f, 'Cut', TWENTY)
        series(f, 'Header', NUCLIDES[:3])
        series(f, 'Below/Names', NUCLIDES[:3])
        said = series(f, 'Unsaid', NUCLIDES[:1])
        del said.attrs['unit']
        said['C-14'].attrs['unit'] = 'Bq/year'                      # (a text of varying length)
        fixed(f.create_dataset('packed', data=np.arange(4000.0), chunks=(1000,), compression='gzip'), unit='m')
        fixed(f.create_dataset('about', data=np.array([1.0, 2, 3])), note='made up', unit='m')
        f.create_dataset('texts', data=[f'made up {i}' for i in range(5)], dtype=h5py.string_dtype()).attrs['note'] = 'made up too'
        lists = f.create_dataset('lists', (2,), dtype=h5py.vlen_dtype('f8'))
        lists[0], lists[1] = [1.0, 2], [3.0]
        f['to Header'] = h5py.SoftLink('/Header')
        f['to nowhere'] = h5py.SoftLink('/not/there')
        f.create_dataset('filled later', shape=(4,), dtype='f8')    # (its place in the file is given when it is filled)
    with open('whole.h5', 'rb') as f:
        end = len(f.read())
    with h5py.File('whole.h5', 'a') as f:
        series(f, 'Last', NUCLIDES[:2])
        f['filled later'][:] = [1, 2, 3, 4]
    return end


def messages(b, at):
    """The messages of an object's record: {type: where the last of it begins}"""
    count, size = struct.unpack_from('<H', b, at + 2)[0], struct.unpack_from('<I', b, at + 8)[0]
    at += 16
    end, more, found = at + size, [], {}
    for _ in range(count):
        if at + 8 > end:
            at, size = more.pop(0)
            end = at + size
        kind, size = struct.unpack_from('<HH', b, at)
        found[kind] = at + 8
        if kind == 0x10:
            more.append(struct.unpack_from('<QQ', b, at + 8))
        at += 8 + size
    return found


def damage(end):
    with open('whole.h5', 'rb') as f:
        b = f.read()
    assert b[8] == 0, 'a file of the first kind, whose end is not under a checksum'
    with h5py.File('whole.h5', 'r') as f:
        record = {name: h5py.h5o.get_info(f[name].id).addr for name in ('Header', 'Below/Names', 'Cut', 'Release/Cs-137', 'Release/Ni-59', 'about', 'time', 'time_far')}
        blocks = [f['Release/I-129'].id.get_chunk_info(1), f['packed'].id.get_chunk_info(2)]
    tree = {name: struct.unpack_from('<Q', b, messages(b, record[name])[0x11])[0] for name in ('Below/Names', 'Cut')}
    assert all(b[at:at + 4] == b'TREE' for at in tree.values())
    used = struct.unpack_from('<H', b, tree['Cut'] + 6)[0]
    names = struct.unpack_from('<Q', b, tree['Cut'] + 32 + 16 * (used // 2))[0]      # half way through its names
    assert b[names:names + 4] == b'SNOD'
    heaps = [at for at in range(len(b)) if b[at:at + 4] == b'GCOL']
    packer = messages(b, record['Release/Cs-137'])[0x0b] + 8                           # its number, and eight bytes on its name
    assert b[packer:packer + 2] == b'\1\0' and b[packer + 8:packer + 16] == b'deflate\0'
    no_version = b'\x77'
    return {
        'damaged': [
            *[(record[name], no_version) for name in ('Header', 'Release/Ni-59', 'time_far')],
            (tree['Below/Names'], b'EERT'), (names, b'DONS'),
            *[(block.byte_offset + 4, bytes(26)) for block in blocks],
            (messages(b, record['about'])[0x0c], no_version),
            *[(at, b'LOCG') for at in heaps],
        ],
        'timeless': [(record['time'], no_version)],
        'strange': [(packer, struct.pack('<H', 32099)), (packer + 8, b'special\0')],
        'unfinished': [(40, struct.pack('<Q', end))],
    }


if __name__ == '__main__':
    kinds = damage(make())
    with open('damage.json', 'w') as f:
        f.write('{\n' + ',\n'.join(f'  "{kind}": {json.dumps([[at, there.hex()] for at, there in spoiled])}' for kind, spoiled in kinds.items()) + '\n}\n')
