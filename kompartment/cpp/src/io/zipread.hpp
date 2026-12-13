// An archive on disk, read as the application's `unzip` reads one (src/io/zip.js), for a results
// file a page hands over for this engine to open (`open` jobs, ../service.cpp): its directory read
// from the end of the file, and an entry read from where it lies only when it is asked for, a piece
// at a time -- so that a run's states go straight into the rows that hold them, and the file is
// never held whole. On an assessment the file is a gigabyte.
//
// Stored and deflated entries; deflated data inflated within the application's allowance for one
// archive, which every writer here keeps to by storing what would pass it; no ZIP64, which none of
// them writes; an encrypted entry refused. Check sums are not checked, as the application does not
// check them. What will not read is a `DatasetError`, in the application's words where it has some.

#pragma once

#include <cstddef>
#include <cstdint>
#include <fstream>
#include <functional>
#include <stdexcept>
#include <string>
#include <vector>

namespace kompartment {

/// A results file that cannot be read: damaged, from a newer version, or not a run of the model
/// it is read against (the other engines' `DatasetError`).
struct DatasetError : std::runtime_error {
    using std::runtime_error::runtime_error;
};

/// An archive on disk, and what its directory says of it.
class ZipReader {
public:
    /// What the application's reader inflates of one archive, all its deflated entries together
    /// (`MAX_ARCHIVE_INFLATED` in src/io/zip.js).
    static constexpr std::uint64_t INFLATE_ALLOWANCE = 256ull * 1024 * 1024;

    /// The archive at `path`, its directory read.
    explicit ZipReader(const std::string& path);

    bool has(const std::string& name) const;
    /// How many bytes an entry comes to, as the directory says; 0 for none.
    std::uint64_t size(const std::string& name) const;
    /// An entry refused as `each` would refuse it before a byte of it is read: what lies past the
    /// end of the file, a method other than stored and deflate, deflated data past the allowance.
    /// So that what is made to hold an entry is made only for one that will read.
    void check(const std::string& name);
    /// An entry whole: for what is small, a meta or the times.
    std::string read(const std::string& name);
    /// An entry handed to `put` a piece at a time, in order, as it is read from where it lies --
    /// inflated as it is read, where it is deflated.
    void each(const std::string& name, const std::function<void(const char* data, std::size_t size)>& put);

private:
    struct Entry {
        std::string name;
        std::uint32_t method = 0;
        std::uint64_t packed = 0, size = 0, local = 0;
    };
    /// The entry of a name, the last the directory lists under it (as the application's map keeps it).
    const Entry* find(const std::string& name) const;
    /// Where an entry's data starts, past its local header.
    std::uint64_t data_at(const Entry& e);
    void read_at(std::uint64_t at, char* into, std::size_t count);

    std::ifstream in_;
    std::uint64_t file_size_ = 0;
    std::vector<Entry> entries_;
    std::uint64_t inflated_ = 0;
};

}  // namespace kompartment
