// A parameter's probability distribution as Ecolego writes it, read into the dictionary a model
// file stores: the Julia package's importers/eco_pdf.jl (`parse_pdf` of the Python package's
// stats/pdf.py, `parsePdf` in the application), as far as the importer needs it.

#pragma once

#include <optional>
#include <string>
#include <string_view>

#include "util/json.hpp"

namespace kompartment::eco {

/// `Number(s)` as pdf.py reads a number: a decimal literal (with `Infinity`), or `0x`, `0o`, `0b`
/// digits of that base only; anything else NaN; blank 0.
double pdf_number(std::string_view s);

/// Reads Ecolego's expression into a distribution, or none if it is not one. `expr` is the
/// `<pdf-value>` text, `logt(min=1,max=9,mode=3)`; `function_name` the `function=` attribute,
/// which names the kind (and tells the three log-normals apart). A list's values are separated
/// by `;`: `pg(values=1;2;3,inorder=true,pos=0)`, and what stands empty between two is no value.
std::optional<Json> parse_pdf(std::string_view expr, std::string_view function_name);

/// `spec` with the numbers that Ecolego writes in percent and a model here keeps as probabilities
/// turned into those: the shares below the two points of a `logn5` (`fromPercent` in
/// src/domain/pdf.js). To the digits that are there: 0.9 percent is 0.009, and not
/// 0.009000000000000001.
Json from_percent(const Json& spec);

/// A distribution as Ecolego 4 and 5 wrote it, its numbers in order and none named --
/// `Logn4(1.2,2.4,0.39,9.2)` -- written out as Ecolego 6 writes the same one:
/// `logn(gm=1.2,gsd=2.4,trmin=0.39,trmax=9.2)`, of the class `Logn4`. `classicPDF` in
/// src/io/eco.js, which says why and how.
struct ClassicPdf {
    enum class Form {
        other,    // not written this way
        refused,  // more numbers than the class and its truncation take, which Ecolego refuses too
        read,     // read: `expr` as Ecolego 6 writes it, `kind` the class it names
    };
    Form form = Form::other;
    std::string expr;
    std::string kind;
};
ClassicPdf classic_pdf(std::string_view text);

}  // namespace kompartment::eco
