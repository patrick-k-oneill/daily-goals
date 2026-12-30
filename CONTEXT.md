# Daily Goals

A digital legal pad: each morning's page of goals and the gratitude entry written about the day before.

## Language

### The page

**Page**:
Everything written for one day — its three goal sections and the gratitude entry. Today's page is the one being written; it turns at 3 a.m., not at midnight, so a goal ticked late at night lands on the day still being lived. A past page reads exactly as it was left.
_Avoid_: screen, view

**Spread**:
A page laid out on a wide window as two facing sides under one header, each with its own margin line: the goal sections on the left, the gratitude entry on the right. It opens from 1080 points of width at 100% text size, the width divided by the text size, so larger text keeps one column; narrower, the page is one column with the gratitude entry below the goals. The spread scrolls as one sheet.
_Avoid_: two-column layout, split view

**Section**:
One cadence's block of goal lines on a page: Daily Goals, Weekly Goals, or Annual Goals. Its lines read in their stored order (`sortOrder`); a new line is written at the bottom. A section keeps one layout rhythm.
_Avoid_: list, category, block

**Period**:
The span a section covers — a day, an ISO week (Monday–Sunday), or a calendar year — identified by a period key (`2026-08-21`, `2026-W34`, `2026`). A day runs from 3 a.m. to 3 a.m. the next morning, and the week and year a day falls in follow it: at 1 a.m. on a Monday the pad is still in the week before.
_Avoid_: date range, bucket

**Cadence**:
How often a goal recurs: daily, weekly, or annual. A goal's cadence decides which section it is written in.
_Avoid_: frequency, type

### Goals

**Template**:
A recurring goal. It is not itself on any page; it materializes into an entry on each new period's section. A daily template may name the weekdays it repeats on (Monday first); it is written only on those days, and one that names none is written every day. A daily template added on a day it skips is waiting: until its first line is written, today's Daily section shows a quiet line naming it and the day it starts ("Gym · starts Mon 12/28"), and tapping that line edits the template or stops it. Weekly and annual templates have no weekday schedule. A retired template writes no more lines: removing the line that stands for the goal retires it, and so does stopping it. Retirement is permanent (ADR 0008). A paused template writes no lines until it is unpaused. The line on the current period stands for its goal, or its latest line on a day the goal skips: editing that line writes the template, and editing any other line, a past page's, changes that line alone (ADR 0012). A goal added on a past page is a one-off: only the current period's add form offers Repeats.
_Avoid_: habit, default, recurring goal (as a noun)

**Entry**:
A goal line on a specific period's section, either materialized from a template or written one-off. Its place is its stored `sortOrder`; nothing ranks a line ahead of it.
_Avoid_: goal instance, task, item, starred or key goal (the margin star is retired)

**Stop repeating**:
Retiring a template from one of its lines without crossing that line off, by turning Repeats off in the line's edit form. The line stays where it was written, with its checks and its `templateId`; lines already written on other periods stay too, and no later period gets one. A stopped template never starts again; turning Repeats back on starts a new one.
_Avoid_: disable, archive

**Start repeating**:
Making a template from an entry that has none, or whose template was stopped, by turning Repeats on in the line's edit form. The template takes the entry's title, check count, labels and place, and the entry becomes its line on that period. Every device gives the template the same id (the entry and how many templates were started from it), so starting it on two devices makes one template (ADR 0008).
_Avoid_: resume, revive, restart

**Pause**:
Setting a recurring goal aside with Pause in the edit form of the line that stands for it, with whatever was edited. The line on the current period is kept but is on no page, and no period writes one while the goal is paused. It is not retired (ADR 0016): it is offered as a suggestion on its section every period it repeats on, marked "paused". Add unpauses it and writes this period's line, the kept one as it was left or a fresh one with the template's title, checks, labels and place; Later puts it off to the next period; × retires it for good, once confirmed. Past pages keep their lines, and a paused period neither breaks nor extends a streak.
_Avoid_: snooze, suspend, hold

**Suggestion**:
A goal the pad offers to write on the current period's section: a faded row at the foot of the section with Add, Later and Decline. It is on no page until it is accepted, and a past page shows none. Every section offers carryovers, then its paused goals; the Daily section offers due reminders after them. When two or more are offered, "+ Add all" above them accepts each one not being declined, in the order offered; a paused goal is not one of them. A decline can be undone for eight seconds, until the page turns, Settings opens or the app leaves the front; only then is it written to the pad.
_Avoid_: recommendation, prompt, reminder

**Carry over**:
The first kind of suggestion: an unfinished one-off entry (some check not done) from the most recent earlier period with any entries written in the app, or one put off or saved for later on any earlier period. Accepting it writes a fresh one-off entry with empty checks that records the entry it was carried from; declining it records the entry so it is never offered again. Either way the earlier entry stays as written. Every device gives the carried entry the same id (the first entry of its chain and the period), so accepting on two devices writes one line, and once a carried entry is crossed off its source is not offered again. Nothing carries over by itself, and a recurring entry is never offered. A carried entry keeps its source's linked reminder.
_Avoid_: roll over, auto-carry, migrate

**Put off**:
Answering a suggestion with Later: it goes from this period and is offered again on the next one, every period until it is accepted or declined, or its entry is finished or crossed off. The pad keeps the period it was put off on; the source entry or reminder is untouched (ADR 0015).
_Avoid_: snooze, dismiss, postpone

**Save for later**:
Taking a one-off entry off the current period's page with Save For Later in its edit form, with whatever was edited. The entry is kept but is on no page, so it counts toward no section and no streak, and it is offered as a carryover from the next period on. A repeating entry and one on a past page cannot be saved for later.
_Avoid_: archive, backlog, defer

**Due reminders**:
The unfinished reminders in the device's Reminders app that are due today or were due earlier, in any list: what Reminders shows under Today. While the "Suggest iOS Reminders due Today" switch in Settings is on, they are the second kind of suggestion: offered on today's Daily section, the longest due first, marked "from Reminders". A reminder due at a time before 3 a.m. belongs to the page still being written the night before; one due on a date with no time belongs to that date. A reminder with no due date, or one due later, is not offered. A goal both sources hold under one title is offered once, as the carryover, and accepting or declining it answers the reminder too. They are read at launch, on each return to the foreground and every minute in front, and are never saved; only iOS has them.
_Avoid_: Today list, Reminders sync, inbox, import

**Linked reminder**:
The reminder an entry was written from, kept on the entry as `reminderId`. A reminder with a linked entry on any page is never offered again, whether or not that entry was finished. Reminder ids belong to one device: a link that arrived by merge or pad file points at nothing on another. The pad is the source of truth and Reminders a mirror (ADR 0011): nothing done on the pad changes a reminder.
_Avoid_: synced reminder, attached reminder

**Place**:
An entry's position in its section, stored as `sortOrder`: a section reads in ascending order, and the numbers need be neither whole nor consecutive. A template has a place too: the one its entry is materialized at.
_Avoid_: rank, priority, position

**Move**:
Giving an entry a new place in its section: long-press its title and drag, or use the title's Move up and Move down actions. Only the moved entry is written: its place becomes a number between its new neighbors'. A lifted entry held near the top or bottom of the window scrolls the page under it.
_Avoid_: reorder (as a noun), sort, rearrange

**Carry forward**:
What a move on the current period does beyond its own page: the moved entry's template takes a place between the templates of the recurring entries now around it, so the next period materializes in the same order. A move on a past page stays on that page.
_Avoid_: propagate, sync (for this)

**Materialize**:
Writing a template's entry onto the current period's section. Only the current period is ever materialized into; past pages are never backfilled, save one written by a widget tap (see Widget). Today's page is always written: the goals core materializes it when the pad rehydrates, when the day turns, when a pad is imported and after a merge. Every device writes the same line: a materialized entry's id is its template and period.
_Avoid_: instantiate, generate

**Seed**:
The recurring goals a brand-new pad starts with, before anything has been saved.

**Check**:
One box on an entry: empty, done (✓), or missed (✕). A tap cycles empty → done → missed → empty. An entry has between one and ten checks; a template's target count says how many.
_Avoid_: checkbox, tick, completion

**Check label**:
A short word over one check of a multi-check entry, like Fitness's Legs/Push/Pull: positional, at most six characters, written from the goal form and inherited from the template. A one-check entry has none.
_Avoid_: sublabel, tag, caption

**Achieved**:
A section with every check on every entry done, once it has settled; its header then reads "Daily Goals Achieved!" (or Weekly, Annual). A section with no entries is never achieved. A section a check tap has just completed is settling: for a moment it keeps its plain header, so a check cycled past done to missed never shows as achieved.
_Avoid_: complete, finished, all done

**Reward moment**:
The reinforcement played when a check tap achieves a section: the header's red-pen flourish drawn in, with a haptic. It plays once per period per section, only on the current period, and only ever from a tap — a rehydrated, imported or merged pad plays none. Which periods have played is remembered per device, outside the pad.
_Avoid_: celebration, confetti

**Yesterday line**:
A quiet line on today's page, between the page header and the Daily section, that says how many checks are still empty yesterday ("‹ 2 checks still empty yesterday") and turns to yesterday's page when tapped. It counts the empty checks of each section that keeps a streak and whose period is over: Daily every morning, and Weekly on the first day of a new week; a missed mark is an answer, and a line saved for later is on no page. It shows only in the morning, from the page's turn at 3 a.m. until noon, and only until yesterday's page has been opened that day, by the line or any other way; the day it was answered is remembered on this device, never in the pad. When the gratitude line is due too, the two sit together, this one first.
_Avoid_: nudge, banner, reminder, notification

**Week at a glance**:
The seven small dots under the Weekly Goals title, Monday first, one for each day of the page's week: filled for a day whose Daily section is achieved, hollow for a past day whose section was not, faint for today until it is achieved and for the days after it. Every page of a week shows the same dots, read as one sentence ("4 of 6 days kept"), and a tap on any dot up to today's turns to that day's page.
_Avoid_: week strip, calendar, progress bar

### Journal

**Reflection date**:
The day a gratitude entry is about — the day before it is written. Entries are keyed by reflection date, never by writing date.
_Avoid_: entry date, journal date

**Gratitude entry**:
The morning's text about one reflection date, stored as plain text. Lines may be bullets: a medium filled circle and a space at the top tier, or a medium hollow circle indented two spaces for the one tier below (U+26AB and U+26AA, each followed by U+FE0E so it draws as text). Only text beyond bullets and whitespace counts as written; emptying the text removes the entry.
_Avoid_: journal post, note

**Missed morning line**:
The quiet line under today's "Reflecting on …" line ("‹ Nothing written about Wed 8/19 yet") that turns to the page of the one morning before it left unwritten, where that morning can be caught up. It shows only on today's page, only when the morning before the missed one was written (a longer gap is not offered), and goes as soon as the missed morning is written.
_Avoid_: nudge, reminder, overdue

**Gratitude line**:
A quiet line on today's page, between the page header and the Daily section and after the yesterday line, "Write about yesterday ⌄", that brings the gratitude entry into view and puts the caret in it when tapped. It shows only in the morning, from 3 a.m. until noon, while the morning's entry is blank, and goes with its first written character; while the entry has the caret it keeps its room, unseen, so the page never moves under the caret.
_Avoid_: prompt, nudge, shortcut

**Streak**:
Periods in a row that were kept, counted back from the last finished one; the period still being written never breaks it. The gratitude streak counts reflection dates with a gratitude entry. The Daily and Weekly sections each keep their own (ADR 0014): a day is kept when every check on every daily entry is done, a week by its weekly entries alone; a missed mark breaks it, and a period with no entries neither breaks nor extends it. Today adds to it once its section is achieved. Each shows above its section's title from two up; the Annual section keeps none.
_Avoid_: chain, run, longest streak (not kept)

### Backup

**Pad file**:
The whole pad — templates, entries, declined and put-off suggestions, gratitude entries and their tombstones — written to one JSON file under a schema version. Importing one replaces the pad wholesale; merging belongs to sync.
_Avoid_: backup file, snapshot, dump

**Footprint**:
The pad's size on this device — the bytes of each store's persisted JSON, and their total — projected for future years in ADR 0004.
_Avoid_: storage usage, disk size, quota

### Feedback

**Feedback note**:
An unshaped note to self written from Settings and filed as a GitHub issue labelled `needs-triage`: a one-line title and a description that becomes the body, closed by a footer saying where it was written. It is never part of the pad.
_Avoid_: bug report, ticket, comment

### Device

**Settings**:
The view behind the gear in the page's fixed header: the Reminders switch, where sync stands, the pad file's export and import, and the feedback note. Nothing in it sets the text size.
_Avoid_: pad footer, preferences, options

**Text size**:
The multiplier every text style, and every length that holds text, is drawn at: 100% to 200%. It is derived, never set in the app: the system's text size (Dynamic Type on iOS, the font scale on Android, the browser's default font size on web) times the Mac's zoom.
_Avoid_: font scale, accessibility size

**Zoom**:
The Mac's part of the text size: a step from 100% to 200%, moved by Zoom In (⌘+) and Zoom Out (⌘−) in the View menu. It is kept on the Mac across launches, never written to the pad file or synced, and no other device has one.
_Avoid_: text size (for the Mac's step alone), magnification

**Widget**:
The iPhone's small Home Screen widget: the shown day's date and its Daily section, up to four lines. A tap on a one-check line cycles its check there and then; the widget keeps the tap until the app next opens or returns to the foreground, which writes it onto that day's page, unless the line was written to since. A tap on a day whose page the app never wrote writes that page whole, as the pad would have that morning (ADR 0001), and its lines are not a carryover's source. Any other tap opens the app on today's page.
_Avoid_: complication, extension

### Sync

**Stamp**:
The moment an item was last written, kept on the item (`updatedAt`, or a gratitude entry's `writtenAt`). The epoch is the stamp of a line nobody has written on yet; legacy, a millisecond after it, the stamp of an item from before stamps.
_Avoid_: timestamp, version, revision

**Tombstone**:
The record a removed item leaves behind: its key and when it was removed, kept beside the items so no other device's copy brings it back.
_Avoid_: soft delete, deleted flag

**Merge**:
Reconciling two copies of the pad item by item, the later stamp winning and tombstones removing what was crossed off (ADR 0005). A merge never overwrites and never drops data that isn't tombstoned. A check count merges by its own stamp, so a later write that never touched the count keeps its marks and loses only an old count. A template retired on either copy stays retired, from its first retirement and the day it was made on (ADR 0008). A pause and an unpause each merge by their own stamp, the later deciding, and an untouched line a stale device wrote while the goal was paused is dropped (ADR 0016). Declined suggestions merge as a union: declined on one device is declined on all. A suggestion put off on two devices keeps the later period.
_Avoid_: sync (for the rule itself), overwrite, replace

**Cloud pad**:
The pad as iCloud Drive holds it: files under `pad/` in the hidden root of the app's container — each feature's index, and one file of entries per year — that every device pulls from and pushes to (ADR 0006).
_Avoid_: backup, remote copy, server

**Pull**:
Reading the cloud pad and merging it into this device's pad. Happens when the pad opens, returns to the foreground, hears another device write, or iCloud comes back.
_Avoid_: download, fetch, refresh

**Push**:
Writing the cloud files this device's pad differs from, a moment after the last write. Never before a pull, never over a file that couldn't be read.
_Avoid_: upload, save to cloud, backup
