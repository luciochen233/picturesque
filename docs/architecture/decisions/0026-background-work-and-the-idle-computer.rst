ADR-0026: Background Work and the Idle Computer
===============================================

:Status: Accepted
:Date: 2026-12-26
:Amends: :doc:`ADR-0016 <0016-local-vision-language-critic>` (the
   ``when_idle`` intensity)

Context
-------

The background critic keeps the GPU busy for hours. Its ``when_idle``
intensity started after three minutes without using *the app*, so it ran
while the user worked in another one. The app should take little while
nobody asks anything of it.

Decision
--------

**Waiting is its own setting** (``idle``), apart from how hard the critic
works: which work waits, and how long the computer must rest. The critic
waits by default, the analysis of photos does not. ``when_idle`` in stored
settings reads as ``full``; the critic still waits, because that is the
default.

**The computer is a port** (``ports::computer::Computer``): time since the
last input in any app, power, whether an app keeps the screen on, processor
use, free memory. On macOS the adapter asks the system's own tools
(``ioreg``, ``pmset``, ``sysctl``, a few milliseconds each, and ``iostat``,
which watches the processor for a second), at most every 5 seconds and only
while work waits or runs. The load average will not do: on a Mac it also
counts short waits of system services, and was seen at 6 to 10 on ten cores
that were 72% idle. This needs neither
``unsafe`` code nor a new dependency. Linux gives power, load and memory,
Windows power; the time since the last input falls back to the app's own.

**One gate** (``app::background::IdleGate``) answers for all waiting work.
It lets work start when the computer has rested long enough, is plugged in,
no app keeps the screen on and less than half of the processor is in use.
That counts only before the start: afterwards it is the work's own. Workers ask again before
each photo and every 30 seconds while they wait, so work stops with the
photo at hand when the user comes back.

**The computer stays awake for it**, on mains power, from the moment work
waits: most Macs would otherwise sleep before the 15 minutes are over. The
adapter runs ``caffeinate -s -w <pid>``, which ends with the app even if
that crashes. Work that waits for something the user must do (a full disk, a
missing model, mains power) does not keep it awake.

**One kind of model in memory at a time.** Models of the analysis and the
search leave memory a minute after their last use, and at once when the
critic starts. The critic starts only when the computer has the memory its
model takes, plus 2 GB, free (built-in model only; a server takes care of
its own). When the background critic pauses or is done, the helper process
ends, unless the user asked it something in the last five minutes.

**Without a window only while work is left.** Closing the window while work
runs, or waits for something that passes by itself, keeps the app in the tray.
The window and its web view are destroyed, not hidden (about 100 MB), and
made anew on demand from the same configuration, at the same place. Once
nothing has been left for 45 seconds, the app quits.

**Reasons are data** (``PauseReason``): a kind, worded by the interface.

Alternatives considered
-----------------------

- **Interrupting the critique at hand** when the user comes back: loses up
  to 15 seconds of work to save the same time.
- **IOKit bindings** instead of the command-line tools: ``unsafe`` code or
  another crate for a question asked twice a minute.
- **A scheduled time (at night)**: the computer may be asleep or in use
  then.

Consequences
------------

- A window that comes back starts on the library, not where the user was.
- New critiques appear only after a break; the interface says why.
- A user who wants critiques while working turns the waiting off.
