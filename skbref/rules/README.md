# Rule packs for the SKB Reference Checker

The three official SKB guides are built into `skbref.html`:

* 1215757 — Angivande av referenser i publika rapporter
* 1469987 — Fördjupade skrivregler för publika rapporter
* 1715629 — Skrivhandboken

Everything beyond them is project-specific and lives in a rule pack: a JSON
file opened with **Open a rule pack…** under **What is checked**, or dropped on
the page. Packs are remembered in the browser, several can be in use at once,
and the open document is checked again whenever one is added, switched off or
removed.

Any rule, of a guide or of a pack, can be switched off by itself on the
**Rules** tab, and **New rule…** there writes one without a file. Rules written
on the page are a pack too, by the name *Rules of your own*.

## Format

A pack is either a bare array of rules or an object with a name:

```json
{
  "name": "PSAR PSU",
  "description": "Terminology agreed for the PSAR PSU radionuclide transport report.",
  "rules": [
    { "pattern": "\\bflux(?:es)?\\b", "description": "Use release when activity release is meant." }
  ]
}
```

### Rule fields

| Field | Required | Meaning |
|---|---|---|
| `pattern` | yes | JavaScript regular expression source, as a JSON string. Backslashes are doubled. `\\b` is the edge of a word of any letters, å, ä and ö too. |
| `description` | yes in practice | What the writer should do. This is the text they will read, so write it as advice, not as a note to yourself. |
| `enabled` | no | `false` keeps a rule in the file without applying it. Default `true`. |
| `flags` | no | Regular-expression flags. Default `gu`. Add `i` for case-insensitive matching. |
| `language` | no | `"en"` or `"sv"` — only apply the rule to text Word marks as that language. |
| `severity` | no | How it weighs: `"review"` (to judge, the default), `"warning"` (to correct) or `"info"` (minor). |

Rules never run on the reference list, because the titles of cited works must
be reproduced as published.

## Export

**The rules in use (JSON)** in the **Export** menu writes the built-in
terminology plus every pack in use to a single JSON file, which is a convenient
way to start a new pack from what is already in use. Where rules of the page
were switched on or off by hand the file has them too, under `switches` by
their ids, and whoever opens it gets the same switches.
