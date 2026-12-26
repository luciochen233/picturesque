.. _features-projects:

Projects
========

A **project** gathers photos that belong together beyond one series: a shoot,
an event, a trip. A photo can be in several projects, or in none. Projects
only say which photos belong together: no file is moved or copied, and
deleting a project never deletes photos.

The **Projects** view of the Library shows them as cards with a cover (the
best photo that is not rejected), a title, their days and the number of
photos. Click a card to open the project.

Suggested projects
------------------

Picturesque suggests projects by itself, from when and where photos were
taken, as they come in. It does so only when photos clearly belong together;
all others are left out. Suggestions are in a section of their own, below
your projects:

- **Keep** makes the project yours. So does naming it, or adding or removing
  photos.
- **Dismiss** removes the suggestion. It does not come back.

A suggestion can change while photos are still being imported. A project of
yours is only changed by you. How suggestions are made is described in
:doc:`ADR-0025 </architecture/decisions/0025-projects>`.

.. _features-projects-add:

Making a project
----------------

Select photos, or a series, in any view and choose **Add to project…**. The
dialog lists your projects and the suggested ones, with a search field when
there are many:

- A check mark shows the projects that have all of the photos, and a dash
  those that have some of them.
- Click a project to add the photos. Click one that has them all to take
  them out again.
- **New project** makes a project of the photos. The name is optional.

For a series, the whole series is added, also photos that are stacked or
filtered out.

Names
-----

A project without a name is called by its place and days, for example
*Lisbon, May 3 – 7, 2026*. Click the pencil to give it a name: **Enter**
saves it and **Esc** cancels. An empty name goes back to place and days.

An opened project
-----------------

A project opens as a timeline of its photos, where everything works as in the
other views. The bar above it has:

- **Projects**, the way back to all projects;
- its title, with the pencil to rename it, its days and number of photos;
- **Keep**, when it is a suggestion;
- **Remove from project**, which takes the selected photos out. They stay in
  your library, and are not suggested for this project again;
- **Delete** (**Dismiss** for a suggestion);
- **Series in sections**, which shows each series on a card of its own
  (:ref:`features-library-cards`), or all photos in one grid.

The filters of the Library apply to projects too. Cards then count only the
photos that match, and projects without any are left out.

Undo
----

Undo and redo (:doc:`/reference/keyboard-shortcuts`) cover making, renaming
and deleting projects, dismissing suggestions, and adding and removing
photos, in order with your picks, ratings and series. After a change to a
project, a message also offers **Undo**. Keeping a suggestion is not undone:
delete the project instead.
