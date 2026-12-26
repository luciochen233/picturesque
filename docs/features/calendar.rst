.. _features-calendar:

Calendar
========

The **Calendar** view of the Library shows your photos on the days they were
taken, a month at a time, and takes you to any day of any year.

Finding a day
-------------

The calendar opens at the newest month with photos, or at the day you looked
at last. A day with photos shows one of them (the best one that is not
rejected), its date and how many photos it has. Click it to open it. Days
without photos show only their date.

- **‹** and **›** go to the month before and after. When that month has no
  photos, a button beside them names the nearest one that has, and goes
  there.
- Below them are the **years**, from the first to the last with photos, and
  the twelve **months** of the year with the number of photos in each.
- **Go to date** opens the day you type or pick. If it has no photos, the
  calendar says so, shows its month, and offers the nearest days with photos
  before and after it.
- **Latest** goes back to the newest day with photos.

With the keyboard, the arrow keys move from day to day, also into other
months, **Home** and **End** to the ends of the week, **Page Up** and **Page
Down** by a month, and **Enter** opens the day. The week starts as it does in
the language of the interface.

The filters of the Library apply here too: the calendar then shows and counts
only the photos that match.

An opened day
-------------

A day opens as a timeline of its photos, where everything works as in the
other views: preview, compare, picks and ratings, merging and splitting
series. The bar above it leads back to the **Calendar**, says which day it is
and how many photos and series it has, and has buttons for the previous and
next day with photos. **Series in sections** shows each series on a card of
its own (:ref:`features-library-cards`), or, when it is off, all photos in
one grid. The choice is remembered.

.. _features-calendar-days:

Which day a photo belongs to
----------------------------

The day is the picture's own: the date on the camera's clock where the photo
was taken. The time zone of this computer plays no part, so photos from a
trip stay on the days you remember.

**A night that runs past midnight is shown under the day it began.** A series
is never divided: one that starts at 23:00 and ends at 03:00 belongs to the
first day. Photos taken before 06:00 also stay with the day before when they
follow its last photo within three hours. The rule is described in
:doc:`ADR-0024 </architecture/decisions/0024-days>`.

Photos without a capture date are not in the calendar. They come last in the
timeline of all photos (:doc:`/features/library`).
