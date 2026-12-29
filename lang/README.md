# Languages

The explorer is written in English. A language pack gives the same wording in another language, and the page
puts it in place as it is drawn (`../js/lang.js`). This is how the wording is kept whole.

## What is translated, and by what

| Kind of text | Where its wording comes from |
|---|---|
| The page's own wording: menus, headings, buttons, help, messages | `words` in the pack |
| Wording with a name or a number in it ("12 of 40, both sides") | `rules` in the pack |
| Relationships ("second cousin of one of your great-grandparents") | a rule that reads the English pattern and words it in the language |
| Dates the page writes out ("10 November 1868"), counts, "c." | rules, so each language has its own form |
| The format's own words: fact names, grades, kinds of source, states of a lead | `words` in the pack |
| A family's own vocabulary: a fact name or kind of source of its own making | `family/translations/<code>.json` in the family's repository, looked at before the pack |
| What a family wrote: stories, notes, the wording of facts, titles | never translated by the page; shown as written, or in a translation the record carries |

## The check

`node tests/coverage.test.js` opens every view of an invented family (`tests/fixture.js`) in each pack's
language, in a browser without a window, brings up the cards and lists a visitor would bring up, and lists
every piece of the page's own wording that the pack did not put into its language. The fixture marks a
family's own words with `¤`, so the two cannot be confused. One piece left in English fails the check, and
`tools/release.py` will not make a version while a check fails.

So a new piece of wording in the explorer cannot be released until every pack has it. When a view or a
state is added to the explorer, it is added to the fixture or to the list of views in the check.

## Adding a language

1. Copy `no.js` to `<code>.js` and put its `name` and wording into the language. The relationship rule is
   the part that needs most thought: kinship terms, and how the language says whose.
2. Run the check: `node tests/coverage.test.js <code>`. It lists what is still in English.
3. Have someone who speaks the language read the pack. The check shows that nothing is missing. It cannot
   show that the wording is good.
4. A family offers it with `languages:` in its `kin.yaml`.

## What the check does not see

Wording that appears only with a recording playing, a document open or a photograph enlarged, and the
passphrase screen. These are in the pack, from reading the code, and are not exercised by the check.
