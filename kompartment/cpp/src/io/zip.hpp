// A ZIP archive, written as the application's `zip` lays one out: local headers,
// deflate or stored data, a central directory and an end record; names flagged
// as UTF-8, version 2.0, no extra fields, comments or ZIP64.
//
// An archive is written to its file as its entries are read (`write_zip`), not made
// whole in memory first: a run's states are most of a results file, and an archive
// made whole held them three times over beside the run that holds them already.

#pragma once

#include <cstddef>
#include <cstdint>
#include <functional>
#include <string>
#include <utility>
#include <vector>

namespace kompartment {

/// The check sum a ZIP entry carries.
std::uint32_t crc32(const std::string& bytes);

/// The check sum carried on over more bytes: `crc32_more(0, a)` then over `b` is `crc32(a + b)`.
std::uint32_t crc32_more(std::uint32_t crc, const char* data, std::size_t size);

/// `raw` deflated (no header), or empty when this build has no zlib.
std::string deflate_bytes(const std::string& raw, int level = 6);

/// One entry of an archive: its name, how many bytes it has, and those bytes handed to
/// `put` a piece at a time, in order (`each`) -- as often as a writer asks, since one it
/// stores is read twice, for its check sum and to be written. What a source reads must
/// outlive the writing of the archive.
struct ZipSource {
    using Put = std::function<void(const char* data, std::size_t size)>;
    std::string name;
    std::uint64_t size = 0;
    std::function<void(const Put&)> each;
};

/// An entry of bytes the source owns.
ZipSource zip_bytes(std::string name, std::string bytes);

/// An entry of bytes held elsewhere.
ZipSource zip_view(std::string name, const char* data, std::size_t size);

/// Entries as an archive. An entry is stored when deflate does not make it smaller, and when
/// it would take the deflated total past `inflate_limit` (what the application's reader
/// inflates of one archive); an entry that is deflated is so a piece at a time, and is at
/// most that limit. `modified`: seconds since the epoch. Refused, as the application's writer
/// refuses it, where an entry or the archive would pass 4 GB, which needs ZIP64.
std::string zip_archive(const std::vector<ZipSource>& entries, bool compress = true, double modified = 0,
                        std::uint64_t inflate_limit = 256ull * 1024 * 1024);

/// The same, of entries given whole.
std::string zip_archive(const std::vector<std::pair<std::string, std::string>>& entries, bool compress = true,
                        double modified = 0, std::uint64_t inflate_limit = 256ull * 1024 * 1024);

/// The archive `zip_archive` makes of the entries, byte for byte, written to `path` as its
/// entries are read. A file that could not be written whole is removed.
void write_zip(const std::string& path, const std::vector<ZipSource>& entries, bool compress = true, double modified = 0,
               std::uint64_t inflate_limit = 256ull * 1024 * 1024);

}  // namespace kompartment
