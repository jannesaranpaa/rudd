# Description

Rudd (named after [Mrs. Rudd's clever dressing table](https://wrharvey.com/the-story-of-mrs-rudds-dressing-table/)) is a platform for managing your makeup products. Think Goodreads or Letterboxd for your cosmetics. Can't remember which lip-tint went well with that one shirt? Not sure how long you've had this primer? Let Rudd answer for you! 

## Architecture

The application is stored in a git monorepo (published on github) containing
both a backend server and a webapp frontend.

### Database

Database is a psql db. A development database is placed in a docker container.
The production environment has a hosted psql database.

### Backend

Backend is built with rust, using axum as the web-server library. Sqlx handles
database connection, with compile-time checked queries. 

The backend is split by domains: each domain has a folder, which has the db
queries, models, routes, etc. Each domain is responsive for one piece of the
app, usually consisting of one or two database models. Each domain has to offer
basic CRUD endpoints, but specific more complex routes can be added if needed.

The API is documented via openapi, utilizing utoipa to generate the api spec from
the code. Each route should be nicely documented. A swagger frontend must be
visible, and provide clear documentation about the routes.

The different domains must work in unison, and this must be tested with
integration tests and end-to-end tests. We aim for a high coverage, but every
error path etc. doesn't have to be tested, only the actual logic.

### Frontend

The frontend is a mobile-first React app, built with Vite and the
tanstack-stack: router, query, forms, table and db.

The application is styled using tailwind, and the component library is built
with radix-ui, using these two radix-palettes:
https://www.radix-ui.com/colors/custom?accent-light=603D29&bg-light=F9EDE6&gray-light=271D16
(light) and
https://www.radix-ui.com/colors/custom?accent-light=603D29&bg-light=F9EDE6&gray-light=271D16&accent-dark=603D29&bg-dark=181716&gray-dark=271D16
(dark). All components have to be built from radix-primitives, and styled
according to the style-guide, retaining a harmony between the different
components. All components should be re-usable if possible, and used throughout
the app. Accessibility is of high importance.

There must be a storybook story for each component, and storybook has to be
utilized in general for reviewing and testing components and pages.

Tests (unit, integration and e2e) must be used for all components.

All communication with the server must go through tanstack-query and
tanstack-db, providing a local-first experience. The application should use
tanstack-db heavily to serve as much data as possible from the clients own
storage, synchronizing that with the server when needed.

The application should feel very snappy to use: every interactive element has to
react immediately, every insert etc. must be applied optimistically and the user
must be notified about successes and failures immediately via toasts and texts,
clearly specifying what went wrong and what should they do, if there is anything
to do.

Support multiple languages: at first english and finnish. Use paraglide for
translations. Default to english if finnish is not available, but for every text
in the codebase, there has to be both versions. Never hardcode a literal that
will be seen by a user, always use a translation key.

The application should feel easy and intuitive to use. The UI must be simple but
effective: no extra detail or unnecessary texts, just what the user actually needs.

All parts should be searchable via one unified searchbar, with easy filtration
of what the user wants to find.

There should be minimal amount of clicking through sub-pages and such. Each
interaction should feel easy and not overwhelming. You should easily be able to
find products, add them to your collection, update either the products info or
info about your usage, etc. Never should the user feel like they are lost behind
multiple layers of links, submenus and forms.

## Features

- Manage products. You can add a product you own from a public gallery, or if it
  has not been added to the db, you can add one yourself. Supported info will be
  the name of the product, a description, an INCI-list (these are like tags: you
can find products based on these / see which your gallery has / search for
something without an ingredient), a photo, an EAN code (you can scan with your
phones camera). It should be easy to add a product, and others could edit the
info later adding something you have missed etc.
- Curate your own collection: which products do I have? When did I get this
product? How much did it cost? How do I like it? When did I use it? You should
be able to easily browse and search your own cabinet, find your products and
mark info about them
- Groupings: which products go well together? Which belong in your evening
skincare-routine? You can combine a group of product into a look or a routine
(looks are ad-hoc groupings of a combination of products, routines are a
combination of products that is meant to be used again) and mark one used today
as a whole.
- Users should be able to mark each use of a product, and mark when they run
out. That way they can see which of their staples are about to run out. They
should also be able to mark the expiry of a product, to see when something is
about to go bad. The amounts of usages from a product until it's empty should be
collected for the product, so that an average usage count can be calculated.
Then for each user there can be a usage-rating, seeing how they average on their
usage out of their products, and that can give an estimate for how manu usages
they might get from other products.
- Users can add photos, and mark products / looks into them. Behind the scenes
each photo could have a look, and users can either copy an existing look to
be linked with that photo, or use the products linked to a photo as a look. This
way users can see when they used a product, what other products they used, and
how did they look that time. With the photos (and usage-entries) they can add comments
- Each day should have an auto-look if the user marks product(s) as being used
that day. Then you don't have to create a look for every day, you can just
search which products you used on monday.
- Usage-entries: users can click that they used a product today. Either from
their own collections item page, or from the collection listing. They are asked
if they want to add a comment.
- Public comments: users can review products and add public comments, which are
  shown on the products page.
- Public collection: users can decide if they want their personal info, product
  collection, usage-entries, etc. be public or friends-only or private. A user
can have a default setting, but they can override that for each entry.
- Friends: users can add each others as friends, see what the others have (if
they have it visible for friends) and see each others comments etc.

## Development

- Use literate programming: documentation via comments right in the code
- Every feature must have a feature branch. Use atomic commits with clear commit
  messages explaining what was done and why. PR messages outline what the
feature is, commits how it was reached. PR's are merged (not squashed) to main
- Releases are used to push code to production. Versioning uses semver.
- Milestones should be used heavily for structuring the development
- Github issues should be used to identify what needs to be done, and what is
left to the future.

## Style-guide

The application should not look like a SAAS dahsboard. It should utilize rounded
1-pixel borders, large fonts and paddings when reasonable. Rather feeling
playful and whimsical than cold and business-oriented.

The application should however be designed on a clear grid, with even spacing
and clear hierarchy.

No cards within cards: if an element on the screen can just be text on the
background, it should be. If it needs a visual box, it can have it, but that is
a way to give the item priority, not a default. 

Every page should have a clear priority action: at every point it should be
clear to the user what they are supposed to do next.
