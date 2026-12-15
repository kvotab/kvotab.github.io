#include "util/memory.hpp"

#if defined(_WIN32)
#ifndef NOMINMAX
#define NOMINMAX
#endif
#ifndef WIN32_LEAN_AND_MEAN
#define WIN32_LEAN_AND_MEAN
#endif
#include <windows.h>
#include <psapi.h>
#else
#include <unistd.h>
#if defined(__APPLE__)
#include <mach/mach.h>
#include <sys/sysctl.h>
#elif defined(__linux__)
#include <cstdio>
#endif
#endif

#include <cstdint>

namespace kompartment {

std::optional<double> machine_memory() {
#if defined(_WIN32)
    MEMORYSTATUSEX status;
    status.dwLength = sizeof status;
    if (GlobalMemoryStatusEx(&status) && status.ullTotalPhys > 0) return static_cast<double>(status.ullTotalPhys);
    return std::nullopt;
#elif defined(__APPLE__)
    std::uint64_t bytes = 0;
    std::size_t size = sizeof bytes;
    if (sysctlbyname("hw.memsize", &bytes, &size, nullptr, 0) == 0 && bytes > 0) return static_cast<double>(bytes);
    return std::nullopt;
#elif defined(_SC_PHYS_PAGES) && defined(_SC_PAGESIZE)
    const long pages = sysconf(_SC_PHYS_PAGES), page = sysconf(_SC_PAGESIZE);
    if (pages > 0 && page > 0) return static_cast<double>(pages) * static_cast<double>(page);
    return std::nullopt;
#else
    return std::nullopt;
#endif
}

std::optional<double> process_memory() {
#if defined(_WIN32)
    PROCESS_MEMORY_COUNTERS counters;
    if (K32GetProcessMemoryInfo(GetCurrentProcess(), &counters, static_cast<DWORD>(sizeof counters))) return static_cast<double>(counters.WorkingSetSize);
    return std::nullopt;
#elif defined(__APPLE__)
    task_vm_info_data_t info;
    mach_msg_type_number_t count = TASK_VM_INFO_COUNT;
    if (task_info(mach_task_self(), TASK_VM_INFO, reinterpret_cast<task_info_t>(&info), &count) == KERN_SUCCESS && count >= TASK_VM_INFO_REV1_COUNT)
        return static_cast<double>(info.phys_footprint);
    return std::nullopt;
#elif defined(__linux__)
    // /proc/self/statm: the program's size, then its resident set, in pages.
    std::FILE* f = std::fopen("/proc/self/statm", "r");
    if (!f) return std::nullopt;
    unsigned long long size = 0, resident = 0;
    const int read = std::fscanf(f, "%llu %llu", &size, &resident);
    std::fclose(f);
    const long page = sysconf(_SC_PAGESIZE);
    if (read == 2 && page > 0) return static_cast<double>(resident) * static_cast<double>(page);
    return std::nullopt;
#else
    return std::nullopt;
#endif
}

}  // namespace kompartment
