// Reading HDF5 by path: the application's src/io/hdf5read.js (and the Python package's
// io/hdf5read.py), for the datasets a model's lists of values are kept in (io/datalinks.hpp).
//
// The same dialects as those two read -- superblocks 0 to 3; version 1 object headers, whose groups
// are symbol tables (a version 1 B-tree of names beside a local heap), as h5py and libhdf5 write
// them; version 2 headers with compact links, as Kompartment's own writers do; contiguous, compact
// and chunked layouts (a version 1 B-tree of chunks), each chunk deflated, shuffled or checksummed
// -- and the same refusals, in the same words: a dataset of more than two dimensions, a datatype or
// a layout they do not open (HDF5 1.10's version 4 chunked layout among them), a group that keeps
// its links in a fractal heap. Where those readers walk the whole file, this one goes down the
// path asked for, so a file of thousands of datasets costs the ones a model links.
//
// Numbers of any width and byte order are read as doubles (a big-endian unsigned integer by its
// own order, where the page's reader takes it as little-endian; a 64-bit integer whole, where the
// page's refuses one past 2^53). Every read is checked against the end of the file.

#pragma once

#include <cstdint>
#include <map>
#include <memory>
#include <stdexcept>
#include <string>
#include <string_view>
#include <vector>

namespace kompartment::hdf5read {

/// A file that is not HDF5, or whose superblock cannot be followed: the reader's words.
struct HDF5ReadError : std::runtime_error {
    using std::runtime_error::runtime_error;
};

/// What a chunked layout of HDF5 1.10 is called where it is refused.
extern const char* const VERSION_4_CHUNKS;
/// What a group that keeps its links in a fractal heap is said to do.
extern const char* const DENSE_LINKS;

struct Dataset {
    std::vector<double> values;           // numbers, as doubles (none for text)
    std::vector<std::uint64_t> dims;      // [] a scalar, [n], [rows, cols]
    bool text = false;                    // strings, which are not numbers
};

/// What a path names: a dataset read, why it could not be read (the words the application's
/// reader gives after the path), or nothing at all.
struct Found {
    enum class Kind { Dataset, Problem, Missing };
    Kind kind = Kind::Missing;
    Dataset dataset;
    std::string problem;
};

class File {
public:
    /// The file's bytes; throws HDF5ReadError for a file that is not HDF5.
    explicit File(std::string bytes);
    ~File();
    File(const File&) = delete;
    File& operator=(const File&) = delete;

    /// The dataset at `path` (`/a/b`, `a/b`).
    Found find(std::string_view path) const;

private:
    struct Impl;
    std::unique_ptr<Impl> impl_;
};

/// Shuffle undone (`unshuffle`): every element's first byte, then every second... put back.
std::string unshuffle(std::string_view bytes, std::uint64_t size);

}  // namespace kompartment::hdf5read
