Background Work
===============

.. _features-background-idle:

Waiting until nobody uses the computer
--------------------------------------

Imports and the analysis of new photos start right away. The background
critic (:ref:`features-ai-critique-background`) is heavier, and nobody
waits for it, so by default it works only when nobody uses the computer. It
starts when all of this is true:

- Nobody has touched keyboard, mouse or trackpad for 15 minutes, in any
  app.
- The computer is plugged in.
- No app keeps the screen on, as films, calls and presentations do.
- Other programs use less than half of the processor.
- No photos are being imported or analyzed.
- Enough memory is free: what the built-in model takes (4.5 GB) and 2 GB
  for other programs. This holds also when the critic does not wait for an
  idle computer.

When you come back, it finishes the critique it is on, which takes a few
seconds, and stops. Its model leaves memory at once. It goes on where it
was the next time.

**Settings → Background work** sets what waits, and for how long
(:ref:`reference-settings-idle`):

- **The background critic waits until nobody uses the computer**: on by
  default. When off, the critic works while you do, as hard as its own
  setting says.
- **The analysis of new photos waits until nobody uses the computer**: off
  by default, because series, scores and suggestions need it. While both
  wait, the analysis goes first.
- **Start after**: 1 to 240 minutes without use.
- **Keep the computer awake until this work is done**: on by default. A Mac
  that is plugged in then does not go to sleep on its own while such work
  waits or runs; its screen may turn off. Closing the lid still puts it to
  sleep. Not available on Linux and Windows.

The pills in the top right corner and the **Activity** tab say what waits
and why.

**Run now**, in the **Activity** tab and beside the critic's progress in
**Settings → AI critic**, starts it all the same, also on battery, and lets
it run until everything is done. **Wait until the computer is idle** takes
that back.

Only macOS tells the time since the last input in any app and whether an
app keeps the screen on. On Linux and Windows the time since you last used
Picturesque counts instead.
