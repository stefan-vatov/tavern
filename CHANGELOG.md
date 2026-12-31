## [1.21.5](https://github.com/stefan-vatov/tavern/compare/1.21.4...1.21.5) (2026-12-31)

### Bug Fixes

- **editor:** guard one-line typing when the document has no editing command ([ce78767](https://github.com/stefan-vatov/tavern/commit/ce787670dffb554e344ba1445e05373b0c4967e3))
- **project-note:** ignore fenced code blocks when parsing ([a7cf743](https://github.com/stefan-vatov/tavern/commit/a7cf74329a532bc23f6a378f77b230c620843f36))

## [1.21.4](https://github.com/stefan-vatov/tavern/compare/1.21.3...1.21.4) (2026-12-31)

### Bug Fixes

- **parser:** share markdown fence rules across task actions ([6891c01](https://github.com/stefan-vatov/tavern/commit/6891c014031f2633b292256bb77930c827a52261))

## [1.21.3](https://github.com/stefan-vatov/tavern/compare/1.21.2...1.21.3) (2026-12-31)

### Bug Fixes

- **focus:** preserve crlf project frontmatter updates ([c7f05ef](https://github.com/stefan-vatov/tavern/commit/c7f05efb9afe699818a5dea15019a1ede76cc72e))
- **parser:** keep fenced project examples literal ([c2cead0](https://github.com/stefan-vatov/tavern/commit/c2cead023c267231c38880d66aaaf998f79386e7))

## [1.21.2](https://github.com/stefan-vatov/tavern/compare/1.21.1...1.21.2) (2026-12-31)

### Bug Fixes

- **project-focus:** preserve crlf line endings when editing focus ([9941c8a](https://github.com/stefan-vatov/tavern/commit/9941c8a7afa3d656addfe0e8a5200ce5dc1ace54))
- **project-note:** reject moving a task into its own descendants ([84b7520](https://github.com/stefan-vatov/tavern/commit/84b7520566b103c77786ee86601020c2d90a0f6f))

## [1.21.1](https://github.com/stefan-vatov/tavern/compare/1.21.0...1.21.1) (2026-12-07)

### Bug Fixes

- **drag:** let an open task editor take text dropped on it ([74307f5](https://github.com/stefan-vatov/tavern/commit/74307f580d46f5d1b12f2ce1115054da6d890051))
- **editor:** commit a composed line break once, as a space ([b9f90f8](https://github.com/stefan-vatov/tavern/commit/b9f90f892d6d7596c7f412e765f97f13c460e002))
- **editor:** keep undo history when a paste or drop brings line breaks ([f458d2f](https://github.com/stefan-vatov/tavern/commit/f458d2f024c9d73716069fbf6d931dab3b26f646))
- **keys:** let ctrl+enter and alt+enter on resting task text open the editor ([b078d1d](https://github.com/stefan-vatov/tavern/commit/b078d1de1bdff2869c632dad95938825ef1b88be))
- **layout:** save a divider width only when a drag or key press moved it ([ce31372](https://github.com/stefan-vatov/tavern/commit/ce31372a86408bcb3b5be18422b55c12648c798a))
- **search:** focus the project filter when it hides the task enter opened ([84798de](https://github.com/stefan-vatov/tavern/commit/84798dea230c3e574871e43138fe4349a57103cc))
- **theme:** fall back to the text colour where colour mixing is missing ([36d1319](https://github.com/stefan-vatov/tavern/commit/36d1319b7b3597dbe6b76a976d1943a1a1673d07))
- **theme:** keep links and card counts at 4.5:1 on hovered rows and cards ([2bf7376](https://github.com/stefan-vatov/tavern/commit/2bf7376c42d163a3af10837c949c22a663be6708))

# [1.21.0](https://github.com/stefan-vatov/tavern/compare/1.20.1...1.21.0) (2026-12-07)

### Bug Fixes

- **theme:** mix light-theme task links toward the text colour to reach 4.5:1 ([82be4aa](https://github.com/stefan-vatov/tavern/commit/82be4aa5aba242a2cab231acba1d0c9e7655279b))
- **theme:** raise placeholders, done rows and zero counts to 4.5:1 ([98c3a32](https://github.com/stefan-vatov/tavern/commit/98c3a32a6f7db8b6d39419b13d23551ecceb08a0))

### Features

- **editor:** wrap long tasks in a growing field that keeps them on one line ([fbb38e7](https://github.com/stefan-vatov/tavern/commit/fbb38e73bd3bc41d4bbc33135a4535445a3d6377))
- **layout:** remember the sidebar and log widths across reopens ([89f94de](https://github.com/stefan-vatov/tavern/commit/89f94de50eec2c10d20c19818270be613f6d291f))
- **search:** open a result's project with enter and focus its task there ([35ccdf9](https://github.com/stefan-vatov/tavern/commit/35ccdf93623e4c9e34544f07921c2393873df8e7))

## [1.20.1](https://github.com/stefan-vatov/tavern/compare/1.20.0...1.20.1) (2026-12-07)

### Bug Fixes

- **a11y:** name the focus queue and available tasks toggles by their titles ([f3032a1](https://github.com/stefan-vatov/tavern/commit/f3032a1b6c83c55b285d2fcd2ff5351b2b1d9e20))
- **a11y:** state the divider values from the start and as panes resize ([cbfb791](https://github.com/stefan-vatov/tavern/commit/cbfb7912d4a397fdf9a4b39de17e1b5331bdec8c))
- **copy:** give failed note writes a plain reason, and create log the notice pattern (K2) ([7160221](https://github.com/stefan-vatov/tavern/commit/7160221d0a7475c386c99cfdd3dcc758730f4725))
- **log:** clear a create log failure once the day's note exists ([85b6442](https://github.com/stefan-vatov/tavern/commit/85b6442fab97b86b4167c22dfbf4e66da0ff9635))
- **motion:** glide swapped rows whose task ids name their line (M2) ([921fdc4](https://github.com/stefan-vatov/tavern/commit/921fdc408ba34d3b97a0973f436abdb25aadb689))

# [1.20.0](https://github.com/stefan-vatov/tavern/compare/1.19.0...1.20.0) (2026-12-07)

### Bug Fixes

- **a11y:** name the log date by its long form and the bulk move by its visible text ([272fb90](https://github.com/stefan-vatov/tavern/commit/272fb90b7b668f1f53735c947e9c35dada94552d))
- **a11y:** name the search dialog and inline editor without echo tooltips ([675b445](https://github.com/stefan-vatov/tavern/commit/675b44593726a5d3c9222a6539e0cec6a88f0bbe))
- **board:** draw the section drop outline inside the section, level with its rows ([9767629](https://github.com/stefan-vatov/tavern/commit/9767629871d3da1a9a4de93249674ee4403c1ebc))
- **board:** keep sticky header covers on where scroll-state queries are missing ([97f6a8e](https://github.com/stefan-vatov/tavern/commit/97f6a8e9bd5b0da64092959a9d46451ccb1d09ec))
- **copy:** name the focus queue and the global queue consistently ([277ffd6](https://github.com/stefan-vatov/tavern/commit/277ffd61c5680346a7d5c506ee15a22d0b3ed879))
- **copy:** state failures with a reason and a next step under the configured name ([3094cbb](https://github.com/stefan-vatov/tavern/commit/3094cbb47b5086e17641468b7fb519f448d3e41f))
- **focus:** bring a restored keyboard focus out from under stuck headers ([4ad2c2a](https://github.com/stefan-vatov/tavern/commit/4ad2c2ac6b5f55ce93fb92aa14971460df0e869f))
- **layout:** switch to the drawer and stacked panes by the tavern view's own width ([9fdfdf8](https://github.com/stefan-vatov/tavern/commit/9fdfdf82266ffc4fbb8c6f291535ecee9c89656d))
- **log:** drop the year from the header date at the log's narrowest width ([ce2f187](https://github.com/stefan-vatov/tavern/commit/ce2f1879b14ee2f1a914792671ef47221e803334))
- **log:** keep the stuck heading's hairline within the row column ([399eec3](https://github.com/stefan-vatov/tavern/commit/399eec367eb6d8dba45614be0120d3fb2c68da82))
- **log:** show a header action's failure once, inside the content column ([a163d3c](https://github.com/stefan-vatov/tavern/commit/a163d3c20ab8ee2b46749ad00c81069578c4c6dd))
- **log:** space a plan-level heading from the rows of the section before it ([b58e3b3](https://github.com/stefan-vatov/tavern/commit/b58e3b38e59df71b4d61115d14f8cb7bc338800e))
- **menu:** keep a task menu's row in place through a background rebuild ([74fa08d](https://github.com/stefan-vatov/tavern/commit/74fa08dbebb551419145f7aa09a7f392cb4e4af5))
- **queue:** gather a queued parent's already-queued descendants into one block ([18fb796](https://github.com/stefan-vatov/tavern/commit/18fb796715af1c49829840555b73ade579b6a592))
- **queue:** give nested focus-queue rows no drag handle ([b251456](https://github.com/stefan-vatov/tavern/commit/b251456aeb21e357db88db0311f9235d95daed58))
- **queue:** land focus-queue drops where the drop line shows ([833f3cd](https://github.com/stefan-vatov/tavern/commit/833f3cd48354dd7210932f65231e161ea8cd88bb))
- **queue:** leave the queue item out of a done task's context menu ([e0a65d6](https://github.com/stefan-vatov/tavern/commit/e0a65d634488377877434cb79b9162c391872e5f))
- **queue:** show tasks queued through an ancestor as queued with no toggle of their own ([80f8af0](https://github.com/stefan-vatov/tavern/commit/80f8af0160ac2a18577cae4c479a8a334ff77158))
- **rows:** hide the nesting rails inside a dragged row's dashed slot ([6b9332c](https://github.com/stefan-vatov/tavern/commit/6b9332c7839156a18b6d64de377315af43efd38e))
- **rows:** toggle the queue once while q is held ([1f80070](https://github.com/stefan-vatov/tavern/commit/1f800700f7de4c53bff26950c0fcd6f3cfe462f2))
- **search:** close only the task menu when Escape is pressed in it ([06da5e8](https://github.com/stefan-vatov/tavern/commit/06da5e80b88213a2f85adf76c544916e13994461))
- **theme:** keep checked boxes and queued pills visible when the accent matches the page ([5f28529](https://github.com/stefan-vatov/tavern/commit/5f285295b6e78dfe3690599ce79ec015e08a0b3a))
- **toolbar:** keep the star and refresh buttons reachable on touch and in narrow views ([3873605](https://github.com/stefan-vatov/tavern/commit/38736056d335dcd8b9ed0334afd0871e260c3878))

### Features

- **layout:** let the keyboard move the sidebar and log dividers ([f6d049c](https://github.com/stefan-vatov/tavern/commit/f6d049cd37d6ddc6fd8fa89697abcc94abb9ef7e))
- **motion:** give compact buttons press feedback ([2cfb948](https://github.com/stefan-vatov/tavern/commit/2cfb9483dcbf26d912fb4732f5afceaa703f6cb6))
- **motion:** glide swapped rows when a reorder cannot keep its row in place ([6b91e34](https://github.com/stefan-vatov/tavern/commit/6b91e34d90031086dd14fedaac76dc971c6eea17))
- **motion:** highlight where a dropped, queued, moved or sent task lands ([477ed37](https://github.com/stefan-vatov/tavern/commit/477ed372fac9dc6049b9922d22af6868be632fa4))
- **motion:** show a failed task write on its row and name the task in the notice ([0bd1222](https://github.com/stefan-vatov/tavern/commit/0bd1222458bddba63608e367abc3bf63722e0fff))
- **motion:** strike, hold and collapse a completed row as one gesture ([47c670c](https://github.com/stefan-vatov/tavern/commit/47c670cf19dc6a64f80e5b8d28daf755b6f9e39b))
- **motion:** turn one chevron when a pointer collapses or expands a section ([0e0b166](https://github.com/stefan-vatov/tavern/commit/0e0b1663f893bdd3d7620982ce5ae491eb11ff02))

# [1.19.0](https://github.com/stefan-vatov/tavern/compare/1.18.0...1.19.0) (2026-12-06)

### Bug Fixes

- **a11y:** name filter and capture fields without echo tooltips ([e9e66c2](https://github.com/stefan-vatov/tavern/commit/e9e66c261b859eebf7db3973a4f41c161f949947))
- **board:** let stuck header covers take the clicks they paint over ([ecb5538](https://github.com/stefan-vatov/tavern/commit/ecb55382bffd5533ca7cfdcd4ffa541d2b7e2b8e))
- **board:** show the keyboard reorder arrows without moving the queue control ([428ad09](https://github.com/stefan-vatov/tavern/commit/428ad09a052231ebe0fc084fd6f41da3ae637190))
- **editor:** open a long task scrolled to the caret that was clicked ([15ebe86](https://github.com/stefan-vatov/tavern/commit/15ebe8682f25e6c85645f4735f466a1cba8ace8f))
- **log:** letter the Create log button at 4.5:1 for any accent ([246e9e8](https://github.com/stefan-vatov/tavern/commit/246e9e8a4c67e2366dc096c8b405d897a22408f5))
- **sidebar:** draw selected marks with the contrast-safe accent (F4) ([9813dd2](https://github.com/stefan-vatov/tavern/commit/9813dd29196fb999124b2f1c4083f704c009c3a9))
- **sidebar:** keep the rail's scroll and the clicked card through a rebuild (F1) ([1af0785](https://github.com/stefan-vatov/tavern/commit/1af078511be6491e8ab96817f17eb022de7c9a0a))
- **sidebar:** name section headers and New Project by their visible text (F2) ([a3ebdea](https://github.com/stefan-vatov/tavern/commit/a3ebdeab208900e8de87633c0b1fab2b0784fd13))

### Features

- **layout:** give every detail page the log's header shape ([081b4e6](https://github.com/stefan-vatov/tavern/commit/081b4e61f0ee70b51160dd99c56332d6be1c5322))
- **layout:** give the detail pane the larger share and a draggable log divider ([7b104f8](https://github.com/stefan-vatov/tavern/commit/7b104f8af8adc09c80d1416b1c4c19fca94ee438))
- **layout:** run the focused strip across both panes so their titles line up ([648b993](https://github.com/stefan-vatov/tavern/commit/648b993fcec22642cd7d9f805d208d9ab5dc23a0))
- **layout:** size row parts to their pane's own width (L9) ([0690021](https://github.com/stefan-vatov/tavern/commit/06900213955c9fbfcc39f9e612593792fce2f51d))
- **layout:** turn narrow navigation into a modal drawer with a jump to the log (L8, B15) ([fc96a40](https://github.com/stefan-vatov/tavern/commit/fc96a401e6ec9221f9fd1046f12cd45fe8565cd5))
- **log:** fold the log header into one row with grouped arrows and a today state ([ed27bc3](https://github.com/stefan-vatov/tavern/commit/ed27bc3082c411c03106a4ec16af0d3cccd57148))
- **log:** mark linked copies with the project they are linked to ([3b4bb7a](https://github.com/stefan-vatov/tavern/commit/3b4bb7a06c72191e3ce80d07332d8a27e1c04b52))
- **log:** scroll the log to the window edge and pin plan headings with a count ([5d1582a](https://github.com/stefan-vatov/tavern/commit/5d1582a637dea7545083528470db47f0646689f9))
- **log:** write real empty states for a missing day and a filter with no matches ([d5b576c](https://github.com/stefan-vatov/tavern/commit/d5b576cf7bdbab42d3da60e43a6ba9d9d673086d))

# [1.18.0](https://github.com/stefan-vatov/tavern/compare/1.17.0...1.18.0) (2026-12-06)

### Bug Fixes

- **layout:** keep drag handles and section toggles inside the window at 720px ([fe2fe51](https://github.com/stefan-vatov/tavern/commit/fe2fe512a37d698bf133267ddb33c26476e31e2c))
- **queue:** ignore the second click of a quick double click on remove ([a923be8](https://github.com/stefan-vatov/tavern/commit/a923be8f74374f375abd7101287c77e616d9cf25))
- **queue:** offer removal only on top-level focus-queue rows ([df6b7e4](https://github.com/stefan-vatov/tavern/commit/df6b7e4bab4f813743749dffe8b8ec9821dee2eb))
- **queue:** queue a parent's tree when one of its children is already queued ([7590661](https://github.com/stefan-vatov/tavern/commit/7590661a21b474b796c937f33708f1436d022fbd))
- **rows:** ignore q and alt+arrow while a task menu is open ([8e5d859](https://github.com/stefan-vatov/tavern/commit/8e5d8598e3aecbbe71791187de2ff36ddc05de54))
- **theme:** fall back to mixed accent text where relative colours are unsupported ([2f1b493](https://github.com/stefan-vatov/tavern/commit/2f1b493f70604bf037ab40bf73a01f76dd0aa16a))

### Features

- **editing:** open the inline editor on the resting text with the caret where clicked ([0e51694](https://github.com/stefan-vatov/tavern/commit/0e5169475a8c36628e82a5a8bc553c23cbd26bae))
- **rows:** drag the whole row and leave a dashed slot behind ([87af856](https://github.com/stefan-vatov/tavern/commit/87af856c98677b6251f334b0a520094ff30b9bdb))
- **rows:** draw one continuous nesting rail per ancestor level ([a2b5900](https://github.com/stefan-vatov/tavern/commit/a2b59006193d8b8b6a09caeadb03cb5554d907ef))
- **rows:** drop the repeated project name on nested available tasks ([560b6b9](https://github.com/stefan-vatov/tavern/commit/560b6b9bad61ea27cd203f4c8e1f52004b7fda59))
- **rows:** put the section count beside its title and keep headers sticky ([0982299](https://github.com/stefan-vatov/tavern/commit/0982299a2283990b1410f572c66b80460eba70d9))
- **rows:** quiet icon queue control with a queued pill and icon-only remove ([8cf1980](https://github.com/stefan-vatov/tavern/commit/8cf1980072beb0c09f15b135153b98fd29463293))
- **rows:** restyle project add-task fields as a quiet capture row ([50555b2](https://github.com/stefan-vatov/tavern/commit/50555b21a917f1d6f5f67ae847bac4fe429c536c))
- **rows:** show one drop line where a dragged task will land ([0ea6fa8](https://github.com/stefan-vatov/tavern/commit/0ea6fa804e2b95c87148d65df21b650952bd874c))
- **rows:** show reorder arrows only on keyboard focus and add move to the menu ([683095f](https://github.com/stefan-vatov/tavern/commit/683095fa5c9e12d42e42c992b99eec850659cb01))
- **rows:** wrap long task text to three lines with controls on the first line ([bd463c3](https://github.com/stefan-vatov/tavern/commit/bd463c33d1f44f2c928078be0c7024979562e532))

# [1.17.0](https://github.com/stefan-vatov/tavern/compare/1.16.1...1.17.0) (2026-12-06)

### Bug Fixes

- **sidebar:** keep counts on the current page legible for any accent ([2289087](https://github.com/stefan-vatov/tavern/commit/2289087a553cee30191e661d6c0a0a2c53fb1579))
- **sidebar:** keep focused cards clear of the sticky new project button ([f103fb5](https://github.com/stefan-vatov/tavern/commit/f103fb546368011f68ab9cc4dd9861e50c59487d))
- **theme:** keep the accent's hue and chroma in accent text ([a0a9bd0](https://github.com/stefan-vatov/tavern/commit/a0a9bd0df37a4560fe1d890d70794e3a15fa4217)), closes [#e0763c](https://github.com/stefan-vatov/tavern/issues/e0763c) [#e5c07b](https://github.com/stefan-vatov/tavern/issues/e5c07b) [#8ab4f8](https://github.com/stefan-vatov/tavern/issues/8ab4f8) [#00ff00](https://github.com/stefan-vatov/tavern/issues/00ff00)

### Features

- **sidebar:** mark focused projects with the star ([11cff26](https://github.com/stefan-vatov/tavern/commit/11cff26c6b3102fb6765e18acbbd75f99e10b516))
- **sidebar:** show the full name of a cut-off project on hover ([f492dac](https://github.com/stefan-vatov/tavern/commit/f492dac306bf1f34027e93e24701154778c7817b))
- **sidebar:** tell global queue and inbox apart and show unsorted work ([db2df8a](https://github.com/stefan-vatov/tavern/commit/db2df8ad4d597343efb6f96f1aa4a7b1c8ec6374))

## [1.16.1](https://github.com/stefan-vatov/tavern/compare/1.16.0...1.16.1) (2026-12-06)

### Bug Fixes

- **a11y:** ring links inside task text when they have keyboard focus ([caf1be4](https://github.com/stefan-vatov/tavern/commit/caf1be4f8f4371dc13612570ee1b381e5ce924de))
- **queue:** keep queued rows readable while a task is dragged over the queue ([b03023c](https://github.com/stefan-vatov/tavern/commit/b03023c0e25a0ba0c4de1d5fd98795e3a03d9d3b))
- **theme:** darken the focus star enough to read in light themes ([9d7ff3d](https://github.com/stefan-vatov/tavern/commit/9d7ff3d97f5c004dc96f4b89f4c927946064412b))
- **theme:** keep accent text legible for any accent colour ([2103c61](https://github.com/stefan-vatov/tavern/commit/2103c61cf7f576f106ae8d4de9351919bef3c2ce))

# [1.16.0](https://github.com/stefan-vatov/tavern/compare/1.15.0...1.16.0) (2026-12-06)

### Bug Fixes

- **a11y:** derive the focus ring from the theme accent ([8806317](https://github.com/stefan-vatov/tavern/commit/88063178dec46c133d834e6f61ebf0eaa7b8ffcb))
- **view:** keep the moved row in place when a vault refresh takes over ([9643ff7](https://github.com/stefan-vatov/tavern/commit/9643ff7d7898a392cf9784e1670b161af900b6eb))

### Features

- **theme:** take every colour from the active obsidian theme ([23b12df](https://github.com/stefan-vatov/tavern/commit/23b12df3961d98262f5cc6b9222597d10380adf6))
- **theme:** use the obsidian interface font ([8d5a2a9](https://github.com/stefan-vatov/tavern/commit/8d5a2a9f04b3c07a3a63fcd76fc1fafd7e5483bd))

# [1.15.0](https://github.com/stefan-vatov/tavern/compare/1.14.1...1.15.0) (2026-12-06)

### Bug Fixes

- **a11y:** add headings, landmarks and toggle states ([e6bee96](https://github.com/stefan-vatov/tavern/commit/e6bee96bf6f2cf44807625c3069ac8831ceb13fe))
- **a11y:** give every control, checkboxes included, a 2px focus ring ([c9651d9](https://github.com/stefan-vatov/tavern/commit/c9651d981fc2870b2884db373e686095c1ab72f8))
- **a11y:** keep keyboard focus through re-renders ([97b53cb](https://github.com/stefan-vatov/tavern/commit/97b53cb9002be4e55b1ffeb7b8384db99fd10b71))
- **daily:** keep today in its slot when the bulk move does not fit ([15b5973](https://github.com/stefan-vatov/tavern/commit/15b5973ca232443647f1813a3de76a3fea486b25))
- **menu:** keep the context-menu row marked through background rebuilds ([ec510f9](https://github.com/stefan-vatov/tavern/commit/ec510f97ac0f6deeab8fcaed42617e1711833fb8))
- **motion:** skip the detail entrance for keyboard navigation ([474d316](https://github.com/stefan-vatov/tavern/commit/474d3164f0fc685a551f630abecac522826d729f))
- **rows:** drop tooltips that repeat the visible task text ([de2fc69](https://github.com/stefan-vatov/tavern/commit/de2fc696d3edc91fa56f06375abd018c06a24735))
- **search:** open task search on intent and make it a real modal ([8679dec](https://github.com/stefan-vatov/tavern/commit/8679dec380cb6e20341213410c9da157bbab5572))
- **sidebar:** make the queue, inbox and project cards keyboard buttons ([c8f01e1](https://github.com/stefan-vatov/tavern/commit/c8f01e1e4144c9ad489fa094d93e9cf9a693e705))
- **view:** save and anchor scroll on the element that scrolls when stacked ([5ced459](https://github.com/stefan-vatov/tavern/commit/5ced45910cf26c1d64272222e47c7ad8e453f825))

### Features

- **rows:** move the focused task with alt+arrow and trim row tab stops ([30406a6](https://github.com/stefan-vatov/tavern/commit/30406a6ec4a2d7a23ae1102ea4195e3f1a1c85d9))
- **rows:** toggle the focus queue with q on the focused task row ([397f69b](https://github.com/stefan-vatov/tavern/commit/397f69b0f2da76748f73e103ab4214d5bb08aeda))

## [1.14.1](https://github.com/stefan-vatov/tavern/compare/1.14.0...1.14.1) (2026-12-06)

### Bug Fixes

- **editing:** give the field being typed in the only active ring ([9d37398](https://github.com/stefan-vatov/tavern/commit/9d37398a0cf403b96c795c700e450c900fb2cd1a))
- **log:** keep the today button clickable on hover ([506714d](https://github.com/stefan-vatov/tavern/commit/506714dcc984db4d37a39841e3ea0a78d4e62d58))
- **rows:** cap nesting indent so deep tasks keep their text ([76e5d92](https://github.com/stefan-vatov/tavern/commit/76e5d92720cb44eff1405531de462797a3c5c197))
- **sidebar:** keep the rail from shifting when a section collapses ([54f897d](https://github.com/stefan-vatov/tavern/commit/54f897d558a187543d5cdeccc88b7550eaab7823))
- **sidebar:** stop projects showing through below new project ([608376b](https://github.com/stefan-vatov/tavern/commit/608376b517ddd270f7bc2f437727ad34fa400d61))
- **view:** keep the clicked row under the pointer ([f94824a](https://github.com/stefan-vatov/tavern/commit/f94824aa3565a19dc95630f8e3e8098bc0397deb))
- **view:** keep the detail scroll position across rebuilds ([0c44157](https://github.com/stefan-vatov/tavern/commit/0c44157e4ef760994d5a28ec0d2117b4a16343dd))
- **view:** pluralize task and project counts ([c4ccc81](https://github.com/stefan-vatov/tavern/commit/c4ccc81c5341487dcb8de11bbca594fd142522ed))
- **view:** reorder the task menu and mark the row it acts on ([c5fa6c3](https://github.com/stefan-vatov/tavern/commit/c5fa6c34e5bd92154e342733944d79eee9a7e16d))
- **view:** stop flat lists from nesting unrelated tasks ([d6954a1](https://github.com/stefan-vatov/tavern/commit/d6954a17d05009e39a286b93f5fa168456c4c225))

# [1.14.0](https://github.com/stefan-vatov/tavern/compare/1.13.0...1.14.0) (2026-12-06)

### Bug Fixes

- **view:** edit focus queue tasks inline ([1bff47b](https://github.com/stefan-vatov/tavern/commit/1bff47ba903cac39dfad32169f715981bc72de68))

### Features

- **editing:** accept a task edit with plain enter ([71d43a7](https://github.com/stefan-vatov/tavern/commit/71d43a7e70d1bfbc91d2ab5f3c0bbc9dd6418143))

# [1.13.0](https://github.com/stefan-vatov/tavern/compare/1.12.0...1.13.0) (2026-12-06)

### Features

- **inbox:** create an inbox note in the first project folder ([6318dc5](https://github.com/stefan-vatov/tavern/commit/6318dc5fee62ee53c87b60dd675fe5346b7f3dc7))
- **inbox:** move an inbox task to a project from its context menu ([58e4c07](https://github.com/stefan-vatov/tavern/commit/58e4c07e5b87cd25afb18b1c1e2b1e3711568944))
- **sidebar:** drop inbox tasks on a project to send them to its backlog ([c67d298](https://github.com/stefan-vatov/tavern/commit/c67d2983d257f7b04b9ae1e66949abf275059710))
- **view:** open the inbox from the sidebar beside the captain's log ([8cb7cc0](https://github.com/stefan-vatov/tavern/commit/8cb7cc036f51eeb9f0386eec25e1e601daccf6b1))

# [1.12.0](https://github.com/stefan-vatov/tavern/compare/1.11.0...1.12.0) (2026-12-01)

### Features

- **sidebar:** drag projects between folder sections to move their notes ([5d09065](https://github.com/stefan-vatov/tavern/commit/5d09065eca615478ceeccb45a8c76997e80541e3))

# [1.11.0](https://github.com/stefan-vatov/tavern/compare/1.10.0...1.11.0) (2026-12-01)

### Bug Fixes

- **view:** show a clean new project error message ([9c14c5d](https://github.com/stefan-vatov/tavern/commit/9c14c5d900ce6edd3b193c8cf6eac27fffaf160e))

### Features

- **projects:** add focused frontmatter field with migration ([6d06eab](https://github.com/stefan-vatov/tavern/commit/6d06eabd6798b9cbe427bdcee91cbb5e3b09934b))
- **projects:** pin new project button and record focused projects in canon ([c8d0b52](https://github.com/stefan-vatov/tavern/commit/c8d0b524f0c777f0f1e6040d4c85c293314fd6fc))
- **view:** add focused strip, focus toggle and new project button ([c7410b0](https://github.com/stefan-vatov/tavern/commit/c7410b00ef6aa6b0f37d5f570333f732936b7667))

# [1.10.0](https://github.com/stefan-vatov/tavern/compare/1.9.4...1.10.0) (2026-11-21)

### Features

- move unresolved daily tasks to today from any day ([984a7ec](https://github.com/stefan-vatov/tavern/commit/984a7ec9ce524261c590983df8541231fc5056c6))

## [1.9.4](https://github.com/stefan-vatov/tavern/compare/1.9.3...1.9.4) (2026-10-27)

### Bug Fixes

- render internal links in task and note text ([2d1bd6f](https://github.com/stefan-vatov/tavern/commit/2d1bd6f64cbccc72a2d1eaa1f0503942b415291e))

## [1.9.3](https://github.com/stefan-vatov/tavern/compare/1.9.2...1.9.3) (2026-10-27)

### Bug Fixes

- carry daily tasks forward across gaps ([8d311d5](https://github.com/stefan-vatov/tavern/commit/8d311d58faddf591340b644bed1ec4201b8bb1ea))

## [1.9.2](https://github.com/stefan-vatov/tavern/compare/1.9.1...1.9.2) (2026-10-25)

### Performance Improvements

- keep task search responsive with prepared worker indexes ([a7c473b](https://github.com/stefan-vatov/tavern/commit/a7c473b5ceace7cf4513e7b9d47e70a119d1e0aa))

## [1.9.1](https://github.com/stefan-vatov/tavern/compare/1.9.0...1.9.1) (2026-10-25)

### Bug Fixes

- soften task and navigation hover feedback ([da3da05](https://github.com/stefan-vatov/tavern/commit/da3da05cbfe3f79af794477dc4352b62da365606))

# [1.9.0](https://github.com/stefan-vatov/tavern/compare/1.8.0...1.9.0) (2026-10-25)

### Bug Fixes

- keep captured daily tasks outside hidden notes ([ef69eba](https://github.com/stefan-vatov/tavern/commit/ef69ebae85c76f863db1f6a267d03dfc545f9864))

### Features

- send project task trees to captain's log ([bdbe071](https://github.com/stefan-vatov/tavern/commit/bdbe071167771d8e98558f0ca64718bbf920b13d))

# [1.8.0](https://github.com/stefan-vatov/tavern/compare/1.7.2...1.8.0) (2026-10-25)

### Bug Fixes

- merge backlog additions across every parent copy ([c1ce0c0](https://github.com/stefan-vatov/tavern/commit/c1ce0c01fcd226db96e062b06c03602034aa73b1))

### Features

- return daily task trees to project backlog ([224929a](https://github.com/stefan-vatov/tavern/commit/224929a173af2916578f03caa9275fbdf314466c))

## [1.7.2](https://github.com/stefan-vatov/tavern/compare/1.7.1...1.7.2) (2026-10-25)

### Bug Fixes

- keep task capture inputs available and hide log notes ([cd3b94b](https://github.com/stefan-vatov/tavern/commit/cd3b94b6880ae7f7a494853946e472dc89de37ec))
- preserve task filter focus during capture saves ([3275980](https://github.com/stefan-vatov/tavern/commit/3275980e01817a506ad71c7012d120ba84df9eca))

## [1.7.1](https://github.com/stefan-vatov/tavern/compare/1.7.0...1.7.1) (2026-10-25)

### Bug Fixes

- remove daily placeholder when carrying tasks forward ([a8f62e4](https://github.com/stefan-vatov/tavern/commit/a8f62e4129e05a15f2ebb8a5a7e8dc87e10360ae))

# [1.7.0](https://github.com/stefan-vatov/tavern/compare/1.6.1...1.7.0) (2026-10-25)

### Features

- carry unfinished daily task trees into new logs ([c6db783](https://github.com/stefan-vatov/tavern/commit/c6db783f646ad010f562be5edd640cada151ef8c))

## [1.6.1](https://github.com/stefan-vatov/tavern/compare/1.6.0...1.6.1) (2026-10-25)

### Bug Fixes

- create daily logs with templater templates ([f411f03](https://github.com/stefan-vatov/tavern/commit/f411f03bd69a9c548617f54a01392ef44df4165f))

# [1.6.0](https://github.com/stefan-vatov/tavern/compare/1.5.0...1.6.0) (2026-10-25)

### Features

- synchronize linked task trees and add deletion menus ([56892ab](https://github.com/stefan-vatov/tavern/commit/56892aba294870d561cff5f4b2ee5c4ee980b08b))

# [1.5.0](https://github.com/stefan-vatov/tavern/compare/1.4.3...1.5.0) (2026-10-24)

### Features

- add shared keyboard task editing ([733e533](https://github.com/stefan-vatov/tavern/commit/733e53346687fd058db3ef4df4b2cfa4f055e532))

## [1.4.3](https://github.com/stefan-vatov/tavern/compare/1.4.2...1.4.3) (2026-10-24)

### Bug Fixes

- match daily log drag and drop to project tasks ([42cec20](https://github.com/stefan-vatov/tavern/commit/42cec200f349b64cae99e1c63771da12e64eeb3c))

## [1.4.2](https://github.com/stefan-vatov/tavern/compare/1.4.1...1.4.2) (2026-10-24)

### Bug Fixes

- keep daily log updates stable and copy queue groups ([4c119bc](https://github.com/stefan-vatov/tavern/commit/4c119bc482e5ce026e30f9978a437f40ae939515))

## [1.4.1](https://github.com/stefan-vatov/tavern/compare/1.4.0...1.4.1) (2026-10-24)

### Bug Fixes

- validate prepared release files before publication ([a30d2b9](https://github.com/stefan-vatov/tavern/commit/a30d2b982258cd5599d60b09050d5a609b40fe5f))

# [1.4.0](https://github.com/stefan-vatov/tavern/compare/1.3.0...1.4.0) (2026-10-24)

### Bug Fixes

- format generated changelog before publishing releases ([4fecc0d](https://github.com/stefan-vatov/tavern/commit/4fecc0df106220714f0d7ff282e66d805edd5bf8))

### Features

- add linked daily log split view ([f48982d](https://github.com/stefan-vatov/tavern/commit/f48982d02754965da042fb3d0c091e54237780ee))

# [1.3.0](https://github.com/stefan-vatov/tavern/compare/1.2.0...1.3.0) (2026-10-24)

### Features

- refresh tavern ui and isolate background testing ([468d004](https://github.com/stefan-vatov/tavern/commit/468d004d108746d005049eb0754b0bf22a74e249))

# [1.2.0](https://github.com/stefan-vatov/tavern/compare/1.1.0...1.2.0) (2026-09-23)

### Features

- polish task interactions and motion ([64a773b](https://github.com/stefan-vatov/tavern/commit/64a773b9aded5ec938d7abe41d994273f2d88d16))

# [1.1.0](https://github.com/stefan-vatov/tavern/compare/1.0.5...1.1.0) (2026-09-22)

### Features

- open tavern in one reusable app window ([4e7c52a](https://github.com/stefan-vatov/tavern/commit/4e7c52a7cb222052d90a44af8f82f42fb66d8695))

## [1.0.5](https://github.com/stefan-vatov/tavern/compare/1.0.4...1.0.5) (2026-06-15)

### Bug Fixes

- resolve task ID collision bug in createTaskId (sectionIdx prefix for uniqueness); TDD regression test + comments ([3968c12](https://github.com/stefan-vatov/tavern/commit/3968c125b717123f560d7bcfef794e0383b02dfe))

## [1.0.4](https://github.com/stefan-vatov/tavern/compare/1.0.3...1.0.4) (2026-05-09)

### Bug Fixes

- preserve focus queue task trees ([4d076ad](https://github.com/stefan-vatov/tavern/commit/4d076adebe2dccfd012933c29cc4416f17977415))

## [1.0.3](https://github.com/stefan-vatov/tavern/compare/1.0.2...1.0.3) (2026-05-09)

### Bug Fixes

- persist collapsed task lists ([82dcbb3](https://github.com/stefan-vatov/tavern/commit/82dcbb3ec4d94e164d23fff6d48504a098115c4b))

## [1.0.2](https://github.com/stefan-vatov/tavern/compare/1.0.1...1.0.2) (2026-05-09)

### Bug Fixes

- render markdown task links ([9b91f4a](https://github.com/stefan-vatov/tavern/commit/9b91f4ad1d2c92a4040a441daee82e44e3665a3a))

# Changelog

## 1.0.1 (2026-05-09)

- Initial public BRAT-ready Tavern release.
- Includes the project note renderer, global task queue, task editing, nested task ordering, settings, and release automation.
