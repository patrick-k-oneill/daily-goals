Rank a ticket queue for an unattended build loop on a small daily-goals app. Your only output is the structured result.

`order`: every ticket number that should be built, best first. Tickets that serve the focus come first, then bugs, then whatever other tickets build on, then the rest.

`hold`: numbers the focus or the off-limits list rules out for now. Leave it empty when neither says anything about a ticket: a ticket outside the focus goes last, it is not held.
