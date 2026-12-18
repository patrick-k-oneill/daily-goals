# A goal put off keeps its entry and waits for the next period

A suggestion can be answered with Later, and a one-off line can be taken off its page with Save For Later (#112). Both put the goal back among the suggestions from the next period of its section on: tomorrow, next week or next year. There is no separate list of waiting goals; the entries already written are the pool.

- **Later writes down a period, not a goal.** `putOffSuggestions` holds, by the source's id, the last period it was put off on. The suggestion is hidden on that period and offered on every later one until it is accepted or declined, or its entry is finished or crossed off. Carryovers otherwise come from the latest page alone, so this record is also what keeps an older line on offer.
- **Save For Later marks the entry, `isSavedForLater`, and leaves it in the pad.** It is on no page: no section, streak or widget reads it, and it never makes its period the latest page. Keeping the entry keeps its chain and its linked reminder, so the goal is offered once, as a carryover, and its reminder is not offered beside it.
- **A carried line that is crossed off ends its source's offer** on every later period, where it used to end it on that period alone. Once a line can be offered long after its page, the old rule would bring a crossed-off goal back the next day.
- **Merging** takes the later period where two devices put off the same suggestion, and the saved mark travels with the entry's own last write. The store needs no migration, both fields being optional; the pad file is at schema 8 and the cloud layout at 5 (ADR 0006).

Rejected: a pool of goals apart from the entries, a third kind of item with its own ids, tombstones and merge for what the entries already say; removing the entry and remembering its title, which loses the checks, the labels and the reminder link; and a date picker on Later, which makes a schedule out of a nudge.
