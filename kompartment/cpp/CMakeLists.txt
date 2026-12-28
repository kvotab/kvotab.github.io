# Kompartment's engine in C++.
#
#   cmake -S . -B build -DCMAKE_BUILD_TYPE=Release && cmake --build build -j
#   ctest --test-dir build --output-on-failure
#
# The arithmetic is the other engines' operation for operation: nothing is
# contracted into fused multiply-adds unless the code asks for one
# (-ffp-contract=off), and no flag lets the compiler reorder a sum.

cmake_minimum_required(VERSION 3.20)
project(kompartment_cpp LANGUAGES CXX)

set(CMAKE_CXX_STANDARD 20)
set(CMAKE_CXX_STANDARD_REQUIRED ON)
set(CMAKE_CXX_EXTENSIONS OFF)
if(NOT CMAKE_BUILD_TYPE AND NOT CMAKE_CONFIGURATION_TYPES)
  set(CMAKE_BUILD_TYPE Release)
endif()

option(KOMPARTMENT_NATIVE "Compile for this machine's processor (-march=native / -mcpu=native)" ON)
option(KOMPARTMENT_SANITIZE "Build with the address and undefined-behaviour sanitizers" OFF)

file(GLOB_RECURSE KOMPARTMENT_SOURCES CONFIGURE_DEPENDS ${CMAKE_CURRENT_SOURCE_DIR}/src/*.cpp)
list(FILTER KOMPARTMENT_SOURCES EXCLUDE REGEX "/src/main\\.cpp$")
set(KOMPARTMENT_EXCLUDE "" CACHE STRING "A regular expression: the sources and tests whose paths match are left out")
if(KOMPARTMENT_EXCLUDE)
  list(FILTER KOMPARTMENT_SOURCES EXCLUDE REGEX "${KOMPARTMENT_EXCLUDE}")
endif()

add_library(kompartment_core STATIC ${KOMPARTMENT_SOURCES})
target_include_directories(kompartment_core PUBLIC ${CMAKE_CURRENT_SOURCE_DIR}/src)

# The engine's build stamp: a hash of its sources and of how they are compiled, which what
# auto learns about splitting a model is kept by (src/engine/split.cpp).
file(GLOB_RECURSE KOMPARTMENT_STAMPED CONFIGURE_DEPENDS ${CMAKE_CURRENT_SOURCE_DIR}/src/*.cpp ${CMAKE_CURRENT_SOURCE_DIR}/src/*.hpp)
set(KOMPARTMENT_STAMP_DIR ${CMAKE_CURRENT_BINARY_DIR}/generated)
set(KOMPARTMENT_HOW "${CMAKE_CXX_COMPILER_ID} ${CMAKE_CXX_COMPILER_VERSION} ${CMAKE_BUILD_TYPE} native=${KOMPARTMENT_NATIVE} sanitize=${KOMPARTMENT_SANITIZE} ${CMAKE_CXX_FLAGS}")
add_custom_command(OUTPUT ${KOMPARTMENT_STAMP_DIR}/build_stamp.hpp
  COMMAND ${CMAKE_COMMAND} -DSOURCE_DIR=${CMAKE_CURRENT_SOURCE_DIR} -DOUT=${KOMPARTMENT_STAMP_DIR}/build_stamp.hpp
          -DHOW=${KOMPARTMENT_HOW} -P ${CMAKE_CURRENT_SOURCE_DIR}/tools/build_stamp.cmake
  DEPENDS ${KOMPARTMENT_STAMPED} ${CMAKE_CURRENT_SOURCE_DIR}/tools/build_stamp.cmake
  COMMENT "The engine's build stamp"
  VERBATIM)
target_sources(kompartment_core PRIVATE ${KOMPARTMENT_STAMP_DIR}/build_stamp.hpp)
target_include_directories(kompartment_core PRIVATE ${KOMPARTMENT_STAMP_DIR})

if(MSVC)
  target_compile_options(kompartment_core PUBLIC /fp:precise /W3 /utf-8)
else()
  target_compile_options(kompartment_core PUBLIC -ffp-contract=off -fno-fast-math -Wall -Wextra -Wno-unused-parameter)
  if(KOMPARTMENT_NATIVE)
    include(CheckCXXCompilerFlag)
    check_cxx_compiler_flag(-mcpu=native KOMPARTMENT_HAS_MCPU_NATIVE)
    check_cxx_compiler_flag(-march=native KOMPARTMENT_HAS_MARCH_NATIVE)
    if(CMAKE_SYSTEM_PROCESSOR MATCHES "arm64|aarch64" AND KOMPARTMENT_HAS_MCPU_NATIVE)
      target_compile_options(kompartment_core PUBLIC -mcpu=native)
    elseif(KOMPARTMENT_HAS_MARCH_NATIVE)
      target_compile_options(kompartment_core PUBLIC -march=native)
    endif()
  endif()
  if(KOMPARTMENT_SANITIZE)
    target_compile_options(kompartment_core PUBLIC -fsanitize=address,undefined -fno-omit-frame-pointer)
    target_link_options(kompartment_core PUBLIC -fsanitize=address,undefined)
  endif()
endif()

find_package(Threads REQUIRED)
target_link_libraries(kompartment_core PUBLIC Threads::Threads)
find_package(ZLIB)
if(ZLIB_FOUND)
  target_link_libraries(kompartment_core PUBLIC ZLIB::ZLIB)
  target_compile_definitions(kompartment_core PUBLIC KOMPARTMENT_HAVE_ZLIB=1)
endif()

if(EXISTS ${CMAKE_CURRENT_SOURCE_DIR}/src/main.cpp)
  add_executable(kompartment-cpp src/main.cpp)
  target_link_libraries(kompartment-cpp PRIVATE kompartment_core)
endif()

enable_testing()
file(GLOB KOMPARTMENT_TESTS CONFIGURE_DEPENDS ${CMAKE_CURRENT_SOURCE_DIR}/tests/test_*.cpp)
if(KOMPARTMENT_EXCLUDE)
  list(FILTER KOMPARTMENT_TESTS EXCLUDE REGEX "${KOMPARTMENT_EXCLUDE}")
endif()
foreach(test_source ${KOMPARTMENT_TESTS})
  get_filename_component(test_name ${test_source} NAME_WE)
  add_executable(${test_name} ${test_source})
  target_link_libraries(${test_name} PRIVATE kompartment_core)
  target_include_directories(${test_name} PRIVATE ${CMAKE_CURRENT_SOURCE_DIR}/tests)
  target_compile_definitions(${test_name} PRIVATE
    KOMPARTMENT_REPO="${CMAKE_CURRENT_SOURCE_DIR}/.."
    KOMPARTMENT_CPP_DIR="${CMAKE_CURRENT_SOURCE_DIR}")
  add_test(NAME ${test_name} COMMAND ${test_name})
  # What auto learns about splitting a model is not kept from the tests' runs: they are not
  # this machine's runs of a model (test_split points it elsewhere where it tests it).
  set_tests_properties(${test_name} PROPERTIES ENVIRONMENT "KOMPARTMENT_SPLIT_MEMORY=0")
endforeach()

# The program itself, given a file without the form of a model: refused by the file's name.
if(TARGET kompartment-cpp)
  file(WRITE ${CMAKE_CURRENT_BINARY_DIR}/no_model.json "{\"transfers\": [{\"name\": \"Runoff\", \"entries\": {}}]}\n")
  add_test(NAME program_refuses_no_model COMMAND kompartment-cpp ${CMAKE_CURRENT_BINARY_DIR}/no_model.json)
  set_tests_properties(program_refuses_no_model PROPERTIES PASS_REGULAR_EXPRESSION
    "no_model\\.json does not have the form of a model: .*entries.* of the transfer Runoff is an object in braces, and should be a list\\.")
endif()
