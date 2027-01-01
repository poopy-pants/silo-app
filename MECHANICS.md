# How it behaves: the numbers

Silo is an app for collecting images, not a game, so the sheet lists what shapes how the boards feel.
Sources: **spec** = the person's written request · **person** = what they added while it was being built ·
**first version** = how it was at the start · **estimated** = tried and judged by eye.

## Opening an image
| What | Value | Source |
|---|---|---|
| Click on an image (Grid, Canvas, Wall) | opens it full screen, nothing is highlighted | person |
| Full-screen view | only the image, on the same background as the view behind | person |
| Going back | click again, on the image or beside it (or Esc) | person |
| Flying to and from full screen | 420 ms | estimated |
| Image fills | up to 92% of the window, at most twice its own size | estimated |
| Dragging an image | highlights it until something else is clicked; never in Wall | person |
| Cropping | a frame in full screen; the original file is never changed | person (crop), rest estimated |
| Reset button | asks first, then puts every image at normal size in one group | person |
| Choosing several images | Cmd/Ctrl-click or Shift-click, or drag a box on the canvas | estimated |

## Magnetic piles
| What | Value | Source |
|---|---|---|
| What a pile is | images lying within 24 px of each other: no label, border or background | person |
| A pile draws an image in from | 24 px (edge to edge, on screen) | spec 5B |
| A pile lets go at | 60 px | spec 5B |
| Quick tug that lets go sooner | 1.8 px/ms | estimated (spec says "rapidly") |
| Pile layout | centred rows, 14 px gaps, at least 570 px wide | first version |
| Held image leans towards its slot | 30% of the way, at most 36 px | estimated |
| Wait before a pile makes room | 45 ms | estimated |
| Images glide to new places | about 0.25 s on the canvas, starting and stopping gently | person (smooth, then snappier), time estimated |
| Part of a pile dragged away | becomes a neat pile of its own | first version |
| Pictures taken out of the middle | what's left closes up into one pile, never two | person |
| A pile that grows into another | nudges it 48 px clear | estimated |
| Moving a whole pile | Option/Alt-drag, or box-select and drag | estimated |
| On the canvas it's called | Clusters, a button beside the magnet (Shift+M) | person |
| The magnet while Clusters is on | its icon stays bright on a fainter ground; it still works on frames | person |
| Moving a whole cluster on the canvas | Cmd/Ctrl-drag; Option/Alt-drag makes a copy there | person |
| Clusters when Silo opens | off, or on if Settings › Canvas says so | person |
| What counts as one thing in a cluster | a card, a whole group, or a grid with all that's in it | person |
| A grid in a cluster | holds its ground; the others settle around it, and make room when it grows. Inside it nothing changes | person |
| Never moved by a cluster | frames and what lies on them, drawings, anything locked | estimated |
| A cluster of things about as wide as each other (within 8%) | columns, each filled from the top, 14 px everywhere; it keeps its number of columns unless it's become a tower or a ribbon | person |
| A cluster of different widths | a set width, each thing in the highest place it fits; sizes never change, so some openings can stay | person, estimated |
| A cluster of things about as high as each other (within 12%) | rows, centred | first version |
| How wide a cluster's rows get on the canvas | about as wide as it's high, never narrower than a row it has | estimated |
| Pulled out of a cluster | holds on for 34 px: it lags 30%, the ones around it give up to 13 px, then it tears loose | person (video) |
| Let go before that | everything goes back as it was | estimated |
| What's left when it tears | recoils, swings about 6% past its place, still in half a second | person (video, a little livelier) |
| Several torn out together | slide into a cluster of their own while still in the hand | person (video) |
| Going back into the cluster it came from | once the hand has slowed down for 130 ms, or been 60 px away | estimated |
| Tilt while a cluster moves | about 1.3 degrees; off with Wiggle off, none of it with less motion | estimated |

## Moving around
| What | Value | Source |
|---|---|---|
| Zoom range | 0.1x to 4x | spec 4 |
| Full-size image used above | 1.2x zoom (or when drawn larger than its thumbnail) | spec 4 |
| Between the thumbnail and the original | a 1280 px copy; the original only when an image shows larger than about 1470 px | estimate |
| Images kept ready on the canvases | 4000 tiny, 400 thumbnails, 100 at 1280 px, 24 originals; what is on screen is never dropped to make room, or images in view would load over and over and flicker | person (flicker) |
| Glide after letting go of a pan | 150 ms ease-out | person |
| Zoom | Cmd (Mac) or Ctrl (Windows) + mouse wheel: canvas, wall, grid and full screen; smooth, centred on the cursor | person |
| Grid thumbnail size | 40 to 480 px | estimated |
| Full-screen zoom | 1x to 8x | estimated |
| Full screen from the canvas | zooms and moves like the library's: Cmd/Ctrl + wheel, pinch, Cmd/Ctrl with + - 0, dragging, and the button at the bottom right for actual size or fit; the colours beside it make room while zoomed in | person |
| A new note | a square, 220 px, that gets taller as its words need it | person (square), size estimated |
| Silo's icon | Midnight; Daylight, Black and White can be picked in Settings, Appearance. It changes in the Dock or the taskbar while Silo is open; Finder, and the Dock once it's closed, keep Midnight | person |
| Menus over an element | the same size on screen at any zoom; the writing menu of a note is in the same place as the one for what's chosen | person |
| An open stack as a wall | the same endless wall as the library's, in place of side by side; each stack remembers which. For going through a mood board with a client on this screen | person |
| Liking in an open stack | the heart at a picture's top right, or L; the same likes as the library's; Liked at the top shows only those, on the wall, side by side and in full screen | person |
| On a picture in an open stack | only opening it and its heart; putting it on top and taking it out are on a right-click | person |
| 1 and 2 in an open stack | side by side, and the wall | person |
| Zoom easing | 80 ms time constant | estimated |
| Wall when untouched | still | person |
| Back to the start | Cmd/Ctrl+0 | spec 4 |
| Canvas edge | 160 px of the board always stays reachable | estimated |

## Views
| What | Value | Source |
|---|---|---|
| Bar at the left | 60 px wide, 16 px from the edge, the same as the canvas's; its panels are 252 px, in the middle of the bar, and grow up and down with what's in them; the bar and its panels lie over the images in Grid and on the Wall | person (floats, from the middle), sizes estimated |
| Details panel width | 280 px | person |
| Grid row height / gap | 103 px / 8 px to start (Spacing in Settings; a 14 from before becomes 8 once) | first version, gap the person |
| Canvas image height / gap | 156 / 14 px | first version |
| Canvas first layout | centred rows, at least 570 px wide | first version |
| Wall row height / gap | 198 / 8 px (the same Spacing), which is also the furthest out it zooms | person |
| Opening full screen | 300 ms; every other image on screen flies straight away from it, 40% of the window's width, and has faded to nothing half-way, and fades back in over the second half of closing | person, time estimated |
| Rounded corners, on screen | 8 px at 1x, 6.5 px at 4x; Wall 6 px at 1x, 4.9 px at 4x; full screen 10 px, 7.3 px at 8x | Wall from the first version, the rest estimated (never sharp) |
| Under the mouse | an image grows 1.2% on every side and changes in no other way | person (slight), amount estimated |
| Strip behind the top bar | dark tint (58%) and 4 px blur, gone by its bottom edge | person, amounts estimated |
| Wall order | every row starts 8/21 of the library further along and is reshuffled a little, so the same or similar images stay apart | person (never side by side), amounts estimated |
| Selection ring | the highlight colour, 3 px with a 2 px gap; thinner when zoomed out, down to 1.5 px | size from the first version, colour and thinning from the person |
| Colours | workspace #1e1e1e, sidebar #2e3137, never see-through (person) | first version |
| Highlight colour | blue #3b82f6, or teal, purple, pink or the original's orange #ff7f44; in Settings under Appearance; a teal left from before 0.16 turns blue once | person (blue to start, five choices), exact colours estimated except the orange |
| Details panel | title, dimensions, size, type and format, colours (the pipette turns the cursor into a magnifying loupe and a click adds that colour: the Mac's own sampler in the Mac app, anywhere on screen; elsewhere ours, over the images; Escape stops; right-click a colour to take it away), collections, tags, URL, note, when added and the file; for several: how many, their size, collections, tags and note | person; no author, location or context (person) |
| Library menu | as wide as the library button, plain rather than frosted | person |
| Super dark (OLED) | in Settings under Appearance › Theme: pure black workspace, nearly black panels | person, panel colours estimated |
| Empty places | Silo's mark, faint, above the words | person |
| Light mode | in Settings under Appearance; dark to start with. Workspace #f4f4f5, sidebar #e8e9ec | person, colours estimated |
| Wall | always the endless wall | person |

## Text
| What | Value | Source |
|---|---|---|
| Size range | 12 to 72 px | spec 5C |
| H1 / H2 / Body | 40 / 28 / 16 px | estimated |
| Colours | 10 swatches | spec 5C |
| Edit | double-click | person |

## Library
| What | Value | Source |
|---|---|---|
| Default folder | ~/SiloLibrary (an older library is renamed the first time Silo opens) | person |
| More libraries | each has its own images, boards, folders and tags; switched, added, imported and renamed in the library menu, also in the web page version | person |
| A board with boards inside it | shows their images too; search, filter, sort and Wall cover them all; Filter can leave them out | person, leaving out estimated |
| The same file on a board twice | shown once, also when the copies are on boards inside it; taking it off takes the copies along | person (shown once), the rest estimated |
| Dragging an image to a board (holding it over Boards opens the panel) | from a board it moves (Option/Alt keeps it on both), from the library it's added | person (moves), the rest estimated |
| Collapsing boards | arrow beside a board with boards inside; remembered; opens by itself when an image is held over it for 650 ms | person, time estimated |
| Tags | several can be chosen in the Tags panel: images with all of them, or any; Option-click or right-click one to leave its images out (crossed out); the section folds; typing a tag suggests the ones already used, up to 8 | person (several, suggestions, leaving out, folding), the rest estimated |
| Tags from the right-click menu | on or off for every chosen image at once; those on them when it opens come first | person |
| Searching | suggests tags; Tab keeps one, or the words as typed, and makes room for the next; -tag, @tag, -word or @word leaves those out | person (leaving out, @), the - estimated |
| Boards from the right-click menu | up to 5 boards: one line each, those it's on first, to take it off; more than 5: "Add to board" opens a box to find one by typing, ticked ones first; also C | person |
| A board's name as a tag | right-click a board in the Boards panel: "Tag its images"; such tags carry a board mark everywhere, and in the Tags panel have their own group, Board tags, under the others | person (asked), how estimated |
| Boards | dragged in their panel onto another to go inside, between two to sit there, or onto the top of the panel to come out; the same as little stacks and as a list; undoable | person (in and out), the rest estimated |
| Deleting a library | asks first, then its folder goes to the Bin; a folder with other files in it is left alone | person (delete), the Bin estimated |
| Images from a browser | dragged in, or the image or its address pasted; Silo keeps its own copy and where it came from | person |
| New libraries live in | ~/SiloLibraries, one folder each | estimated |
| Thumbnail size | 512 px | spec 3 |
| Palette | 5 colours | spec 5D |
| Undo steps | 100 | estimated |

## Keys
Space+drag pan · Cmd/Ctrl+scroll zoom · V select · T text · Backspace/Delete remove from board · Cmd/Ctrl+Z undo (spec 6).
Cmd/Ctrl+S makes the sidebar hide by itself (person); it comes out within 6 px of the left edge and goes 300 ms after the mouse has left it (estimated).
Added: Cmd/Ctrl+Shift+Z redo, Cmd/Ctrl+A select all, Cmd/Ctrl+F search, I details, Cmd/Ctrl+1/2/3 views, Cmd+Option+1…5 sidebar.

## The wiggle
| What | Value | Source |
|---|---|---|
| Images lean as they move and wiggle as they settle | a slight tilt, about their middle | person |
| Lean | 0.1° for every 100 px a second, at most 0.7° on the canvas and 0.5° in Grid | person (very subtle), amounts estimated |
| Large images lean less | their ends never move more than 2.5 px | estimated |
| Sways | about three a second, gone after one or two | estimated |

## Settings
| What | Value | Source |
|---|---|---|
| Right-clicking the Bin | offers to empty it, and asks first | person |
| Settings window | pages, cards and shortcut boxes | person |
| Corner radius slider | 0 to 24, starts at 7 | first version, top estimated |
| Spacing slider | 0 to 40, starts at 14 | first version, top estimated |
| Adding a file that's already there | asks | first version |
| Emptying the Bin by itself | never, until it's switched on; then after 7, 30 or 90 days | estimated |

## The welcome and the tutorial
| What | Value | Source |
|---|---|---|
| Welcome | the logo, with a tour or straight to the app; the first time Silo opens | person |
| Tutorial | from the welcome, or from Settings under About | person |
| Length | 7 short steps, with Skip on all but the last | person (short, can be skipped), steps estimated |

## PDFs, videos and assistants
| What | Value | Source |
|---|---|---|
| A PDF in a view | one page; the mouse over it brings out what changes it | person |
| A PDF in full screen | pages turn with the arrows, the wheel, or a page selector | person |
| Videos and GIFs | play under the mouse, without sound; videos have controls in full screen | person (support), behaviour estimated |
| Moving images in Grid | the others make room; the order is remembered for each place | person, behaviour estimated |
| A missing file | its small copy stays, with an orange dot at its top left; what can be done shows in full screen: found again, or taken off the board. Looked for when the window comes to the front, when an image is opened, and when the library's folder changes | person |
| Grid layout | Columns to start with, and remembered | person |
| YouTube videos | added from a link like any web image; shown as the video's picture with a play mark, and played in full screen, or where they lie on the canvas | person |
| A video on the canvas | never plays by itself; its play mark plays it there, one at a time; double-click is full screen. Stops when it's closed, in another folder or under something that fills the window | person |
| What's on a video that's playing on the canvas | while the mouse is on it or it's paused: play or pause, a bar to move along it, the time, the sound, and a button to stop. None of YouTube's own buttons or subtitles; those are in full screen | person |
| Pressing a video that's playing on the canvas | pauses it or plays on; it's dragged and zoomed over like any picture. While YouTube shows something of its own, like an advert, and it's the one that's chosen, the presses go to YouTube | estimated |
| A video at its end on the canvas | its picture again | estimated |
| How big YouTube is drawn on the canvas | at least 1280 px wide and made smaller to fit, so its own words stay small | estimated |
| Full screen button | bottom right: actual size, or fit to the screen | person |
| Managing tags | in Settings under Tags: renaming, combining or deleting one changes it on every image, undo included | person |
| Tagging automatically | up to 6 tags an image, from the Mac's own image recognition | person, amount estimated |
| Zoom | the same as when Silo was last closed, at the same place | person |
| Assistants (MCP) | off until switched on; then only looking, until changes are allowed too | person (support), limits estimated |

## Words
UK English throughout: Favourites, Uncategorised, Colours, and the Bin (as macOS calls it in the UK). | person |
| Colour tags | every image gets its main colour as a tag, worked out from its colours and never stored: red, orange, yellow, green, teal, blue, purple, pink, brown, beige, black, grey or white; and its second most used colour too; in the sidebar under Tags, between your own tags and the board tags, folding on its own; filtered and left out like tags, and found by searching the word | person (main colour, filter by green), names and bounds estimated |
| Drawing in full screen | the pencil at the bottom right; red, yellow, green, blue, white or black, 4 px, and clearing it all; stopping, Escape, another image or leaving full screen wipes it | person |
| Lots of tags | your own tags show the first 20, colour and board tags the first 10, the last row fading, then "Show all N"; opened stays opened | person |
| New versions | asks GitHub (the latest release of the repository) 5 s after opening, if allowed; offers it with Update and restart or Later (Later skips that version); the file for this computer downloads and goes in place: the Mac app swaps itself and opens again, Windows runs the installer quietly, an AppImage swaps itself, a .deb opens in the system installer | person (one click, right file for the computer), how estimated |
| Bar at the left | either in view or hiding by itself at the left edge (the button and ⌘\ switch between them); never just off | person |
| Strip behind the top bar, Canvas and Wall | the same tint, without the blur, which flickered over the canvas in a window filling the screen | person (flicker) |
| The Tags panel | one Tags heading (Clear and Match there), a Find a tag box that matches loosely (the letters in order: mdbrd finds moodboard), then Tags, Colour tags and Board tags, each folding | person |
| How assistants tag | Settings › MCP › How they tag: the person's own words, or a start from Graphic design, Photography, Interiors or Illustration; told to assistants when they connect, with the tagging tool and in the library overview | person (graphic design, photography), the words estimated |
| Emptying the Bin | also moves the original files of images from linked folders to the computer's own Bin (Trash on a Mac, Recycle Bin on Windows), on to start; Settings › Importing › Deleting turns it off; copies in the library are deleted as before | person |
| Search bar (⌘F, or the search top right) | a bar at the bottom of the window, no pictures of its own: every change filters what is showing behind it at once, in whatever is open. Tags that loosely match as you type (yours, colours, boards), Enter keeps one, @ or - leaves one out, Tab keeps one and goes on, Enter keeps it and puts the bar away; Backspace takes the last back; type, Match any/all and order; the tags in use to click. Esc, ⌘F or Done puts it away and the filter stays, as chips in the search top right (× takes one off, a click opens the bar again). Add tags is ⇧⌘T | person (⌘T, Spotlight-like), the rest estimated |
| Columns of a grid on the canvas | pulled by its side: more or fewer, up to 12, cells the same size; a note over the grid says from how many to how many, for 1.5 s after | person |
| Size of a grid on the canvas | pulled by a corner: all of it bigger or smaller | estimated |
| Rows when the columns change | stay rows: things in them share the new width, what filled the width still does, more things than columns go under | estimated |
| A row's width in a grid | shared by all that starts on it, however tall each is; a card never goes back to a height it has outgrown while the columns and its words stay the same, so nothing can go on resizing itself | person (bug), estimated |
| What's in a grid | keeps the size it's given; what it shows follows | person |
| A link card in a grid | its picture is cropped to the room; beside the words when it's low; gone when it's low and under 190 px wide | person (idea), amounts estimated |
| Notes, text, quotes and tables in a grid | shrink to fit (notes to 80%, tables to 75%, text and quotes to 12 px), then scroll; new ones, and ones being added to, take the rows they need | estimated |
| Outline while resizing in a grid | dashes of the ink on a line of the paper, so one of the two stands out over anything | person |
| Pinching over a list or words on the canvas | always zooms the canvas; two fingers scroll the list only while there's more of it | person (bug) |
| Pulling something in a grid by its top left corner | the grid gives way, or grows, to the left and upwards; what's to its right and under it stays put | person |
| Even splits in a grid's row | things can be equally wide whatever the columns: two in three columns are one and a half each. Pulled, it stops at column edges and at even; added to an even row (or beside one thing) it's even again | person |
| Moving something about in its own grid | never adds columns, unless there are more things in a row than columns | person |
| Words in a grid that don't fit | scroll with two fingers, faded where there's more | person |
| A swatch's code | HEX, RGB, CMYK, HSL, HSB or OKLCH; new ones get the one last picked. CMYK is worked out without a printer's profile | person, the list estimated |
| A thing in a grid pulled wider or narrower | by columns as they're seen; its neighbours give or take the room, and past the grid's side it adds columns, which go again when it's pulled back | person |
| Adding to a grid | adds a column when needed, until its columns have been set; then the row is shared (Columns › Add columns as needed) | estimated |
| Things into a folder on the canvas | let go on it (in a grid, on the middle 60% of it), or Move to… in the bar, or cut and paste; inside, let go on the path at the top; nothing else shows while dragging | person (in and out, nothing at the top), how estimated |
| Cut | faded to 35% where it is until it's pasted; Esc lets go of it; pasted again it's a copy | estimated |
| A document in the middle | as tall as the window with 32 px around it, whatever's in it; Esc closes it wherever the typing is | person (height), the rest estimated |
| Messages at the bottom | gone by themselves after about 3.5 seconds; one ending in … stays until it's done | person |
| Library at the side of the canvas | opened by its button or I, the search box is ready to type in; tags to filter by show only once something's typed; Esc closes it, and it's empty again the next time | person |
| The bar at the left, hidden and back | comes back as just the bar, with no panel open; a panel scrolls only once it's as tall as the window allows | person |
| Zen mode | full screen, everything hidden; the bar at the left comes out at the left edge (6 px), the menus at the top edge (16 px) and the one at the bottom right at the bottom edge or in its corner (260 x 64 px), and each goes again 0.3 s after the mouse leaves; Esc: what's open or chosen first, then out | person, distances estimated |
| Tab | hides and shows the menus in the same way, in the window as it is; not while writing, or with a menu or window open | person |
| Grid with the menus hidden | fills the window, 14 px from every edge; scrolled down, the images stay where they are | person (fills the height), 14 px as at the sides |
| The card after hiding them | the first time with Tab and the first time in zen mode, until it's been read; never again after that | person |
| Bending an arrow | by its middle dot, which can be caught up to 14 px away, also with the arrow tool on; or by the line itself when both ends are stuck to something, and then it goes through where it's held | person, distance estimated |
| How thick an arrow is | 2 px, or 1 to 16 px from its bar | person, range estimated |
| How big an arrow's head is | 3 times the line's thickness and 4.5 px more; an open one 7 px more | person, numbers estimated |
| Picking things up on the canvas | mostly a deeper shadow; 2% bigger at most and never more than 6 px in all, from the middle, so each edge is within 3 px of where it'll be; several close up a little round the one that's held, none drawn more than 10 px from its place; put down, they settle in 0.33 s, about 1 px past and back. Not with less motion, and nothing closes up on a frame or with arrows between | person (subtle, true to place, a hint of a bounce), numbers estimated |
| Cropping on the canvas | each edge goes anywhere on the picture, which stays put, 24 px at least; Shift keeps the shape; dragging moves only the picture, on the frame or beside it, never the frame | person, 24 px estimated |
| Checklists in documents | Enter: another box; Enter on an empty one, or Backspace at its start: ordinary writing; Tab and Shift+Tab: a step in and out | person (Enter), the rest estimated |
| Names on hover | none over images in the library or at the side of the canvas | person |
| Details | one panel for the library and for a picture opened large on the canvas; there its colours can also be put on the canvas | person |
