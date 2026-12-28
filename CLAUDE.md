# PROJECT RULES

Follow these rules in every later task.

## Technology

- One repository with three folders: web (Next.js 16, App Router, TypeScript strict), db (PostgreSQL schema and migrations with Drizzle ORM), engine (Python with OR-Tools, built last).
- Tailwind CSS for styles, Better Auth for login, Vitest for logic tests, Playwright for browser tests.
- Use current stable versions and read their current official documentation before using them.
- Docker Compose runs PostgreSQL on a developer's computer. Secrets live in .env, which is never committed. Keep an .env.example.

## Many schools, one app

- All schools share one app and one database. Every table with school data has a school_id.
- A school must never see or change another school's data. The server takes the school from the logged-in person's membership, never from what the browser sends, and PostgreSQL row-level security enforces it a second time.
- Every task that adds a table, page or save action also adds a test that a second school cannot reach it.
- Rules that differ between schools are settings of the school, never fixed in code.

## Words used in the app

- School: one customer of the app, with its own people, data and settings.
- Course: a subject, such as Portfolio.
- Batch: one group taking a course, with a start date, a weekly pattern and a number of sessions.
- Session: one class of one batch on one date.
- Slot: a class time with a start and an end. Each school sets its own. Slots in one school do not overlap.
- Timetable version: a draft or the published timetable. Each school has at most one published version at a time.

## Rules for every school, using that school's own settings

- No sessions on the school's closed weekdays. A school may have none, one or several.
- A teacher or a room can have only one session per date and slot.
- A teacher teaches only on their available days, at most the school's limit of teaching days a week, within their weekly hour limit. Hours come from the length of the slot. A week runs Monday to Sunday.
- Only teachers marked "can teach evenings" take slots the school marks as evening.
- No session on a confirmed school holiday. A session that would fall on one moves to the end of the batch.
- The number of students never exceeds the seats in the room.
- New Vision's settings, used only as sample data: closed on Wednesday, 6 rooms, at most 4 teaching days a week, slots 09:00-10:30, 11:00-12:30, 13:00-14:30, 15:00-16:30 and 17:00-18:30 (evening).

## Dates

- Store session dates as plain calendar dates with no time zone. "Today" means today in the school's own time zone. New Vision uses Asia/Yangon.

## Look: simple, calm and easy for school staff

- Font: Lexend, with Noto Sans Myanmar only as a fallback for names typed in Burmese. Weights 400, 500, 600. Body text 17px, line height 1.5. Page title 38px, section title 22px.
- Working pages have a plain #F8F7FD background. The front, login and school request pages have #F3F0FE with a large curved gradient shape in each corner, in soft purple, blue, pink and peach. The shapes never sit behind text.
- Cards white, 20px corners, soft shadow 0 8px 24px rgba(67,56,202,0.08). Text #1F1A3D, quiet text #5B567A.
- Each area has one main colour, used with white text for main buttons, selected choices and the current menu item: Manage blue #4338CA, Teach purple #7C3AED, Learn light blue #0B6FB8. Below, "main colour" means the colour of the area.
- The three area cards and the welcome band on Today have a gradient at 125 degrees that ends in a light corner at the bottom right. Manage: #3A2FC4, #4F48E0 at 55%, #7C8CF8 at 85%, #A9C8FF. Teach: #6423CC, #8238E4 at 55%, #C46BE0 at 82%, #F7B0A0. Learn: #0A62A8, #0F74BE at 55%, #3FA9E0 at 82%, #7FE0E6. White text stays on the darker left part, before 55%, at every screen size.
- The greeting bands on phones have a gradient at 135 degrees with white text: Teach #7C3AED to #B8439F, Learn #0E7490 to #2F6FDB.
- Never use gradients on buttons, tables or class cards.
- The header is white with a thin #DAD7EC line under it and #1F1A3D menu text.
- Soft yellow #FFE08A with #1F1A3D text for the one thing that needs attention on a page, and for school holidays.
- Class lists look like an exercise book: thin lines #DAD7EC between rows and an orange margin line #F47B20, 2px, to the right of the times. Never use this orange for text.
- Each course has one soft colour, as background / text: Architecture Drawing #DCEBFF / #123F78, Portfolio #D8F0E2 / #14503A, Model Making #FFE1D6 / #7A2D12, Software #E9E3FB / #432F80, Children's Art #FBE0EC / #7A1F4B, Junior Drawing #D5F1F5 / #0D4A55. These six pairs are the ready-made choices. Store the chosen pair with the course, because each school has its own courses.
- Choice buttons: white with a 2px #8A86A6 border; when selected, the main colour with white text.
- Buttons and links are at least 44px high with 12px corners. Keyboard focus shows a 3px #241272 outline with a 2px gap.
- Content is at most 1200px wide, centred. Every page also works on a phone.
- Use short, plain sentences. Say "Daw Hnin is teaching in Room 1.", never "Conflict error".

## Language

- The app is in English only. Do not add a language switch or translation files.

## Name and logo

- The app is called AcadeHive, always spelled this way. Tagline: "One Hive. Connected Education." Keep both in one place in the code.
- The app has three areas: AcadeHive Manage for admins, AcadeHive Teach for teachers, AcadeHive Learn for students. They are parts of one app with one login. Use the area name in the browser tab.
- The header shows the logo, then the area name such as AcadeHive Manage, with the school's name small underneath in #5B567A.
- The public front page shows the logo larger, with the tagline, and "A product by TechHive Innovation" at the bottom.
- In the name, "Acade" and the area name are navy #241272, and "Hive" has a gradient from left to right: #5B35E0, #B840BA at 40%, #D4538F at 70%, #F58A55.
- The full-colour logo goes on white or very light backgrounds. On dark backgrounds use the same shapes in plain white, and for one-colour printing in #241272.
- Save this logo as web/public/logo.svg and also use it for the browser tab icon:

```svg
<svg xmlns="http://www.w3.org/2000/svg" viewBox="143 263 301 249" role="img" aria-label="AcadeHive"><defs><linearGradient id="a" gradientUnits="userSpaceOnUse" x1="150" y1="480" x2="335" y2="270"><stop offset="0" stop-color="#5AB0FF"/><stop offset="0.4" stop-color="#6B68FC"/><stop offset="0.72" stop-color="#A95CFA"/><stop offset="1" stop-color="#E070CC"/></linearGradient><linearGradient id="b" gradientUnits="userSpaceOnUse" x1="205" y1="415" x2="232" y2="510"><stop offset="0" stop-color="#2616CC"/><stop offset="0.45" stop-color="#4A30F2"/><stop offset="1" stop-color="#B04EFB"/></linearGradient><linearGradient id="c" gradientUnits="userSpaceOnUse" x1="292" y1="338" x2="412" y2="398"><stop offset="0" stop-color="#5516B4"/><stop offset="0.32" stop-color="#B53CC0"/><stop offset="0.62" stop-color="#F07898"/><stop offset="1" stop-color="#FFCB7C"/></linearGradient><linearGradient id="d" gradientUnits="userSpaceOnUse" x1="338" y1="385" x2="408" y2="505"><stop offset="0" stop-color="#7210AC"/><stop offset="0.4" stop-color="#D44C80"/><stop offset="0.72" stop-color="#FD8F68"/><stop offset="1" stop-color="#FFB85C"/></linearGradient><linearGradient id="h" gradientUnits="userSpaceOnUse" x1="251" y1="0" x2="342" y2="0"><stop offset="0" stop-color="#FFB22E"/><stop offset="1" stop-color="#F47B20"/></linearGradient></defs><path fill="url(#a)" d="M150 497C146 491 145 485 145 478C145 470 147 463 151 455L240 299C251 280 272 265 298 265C318 265 338 274 350 291L343 300L268 380C264 384 260 388 257 392L252 398L175 458Z"/><path fill="url(#b)" d="M150 497C151 480 160 469 175 458L252 398L257 392L226 451C221 461 222 471 228 481C232 488 239 493 239 500C239 507 235 510 228 510H174C163 510 154 505 150 497Z"/><path fill="url(#c)" d="M343 290C349 290 353 294 357 303L429 444C420 433 410 425 398 419L324 377C318 371 309 366 299 366C288 366 278 372 268 380L319 311C327 300 334 290 343 290Z"/><path fill="url(#d)" d="M324 376L398 419C411 426 422 434 429 444L437 460C441 466 442 471 442 477C442 495 430 510 411 510H363C356 510 352 507 352 501C352 494 359 489 363 483C369 473 371 463 366 452L327 381Z"/><g fill="url(#h)"><path d="M280 397H312C319 397 327 410 327 415C327 418 324 420 321 420H272C269 420 267 418 267 415C267 410 275 397 280 397Z"/><path d="M267 430H327C335 430 342 443 342 448C342 452 339 455 335 455H258C254 455 251 452 251 448C251 443 259 430 267 430Z"/><path d="M258 465H335C339 465 342 468 342 472C342 478 331 492 322 492H270C262 492 251 478 251 472C251 468 254 465 258 465Z"/></g></svg>
```

## Way of working

- Do only the task given. Keep files small and simple.
- Check permissions and school rules on the server, not only in the browser.
- Sample data uses made-up names only.
- Before finishing, run type check, lint and the tests for what you changed. Then tell me in plain words what works, what does not, and how I can check it.
