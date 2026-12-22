/**
 * The journey: every tile, what it says, and where the road splits.
 *
 * The visitor names a problem on the first milestone. The tiles after it speak
 * about that problem, and the last one hands over a first message to send.
 * Visitors move forward, and each platform breaks up as they leave it.
 */

/** PLACEHOLDER: example.com never receives mail. Put the real address here before going live. */
export const CONTACT_EMAIL = 'hello@example.com'
export const mailto = (text: string) =>
  `mailto:${CONTACT_EMAIL}?subject=${encodeURIComponent('Can we talk?')}&body=${encodeURIComponent(text)}`

// ---------- What the visitor can choose ----------
export type Problem = 'typing' | 'answers' | 'outgrown' | 'other'
export type Route = 'ai' | 'software'

export const PROBLEMS: { id: Problem; label: string }[] = [
  { id: 'typing', label: 'Typing the same data twice' },
  { id: 'answers', label: 'Searching for answers' },
  { id: 'outgrown', label: 'Software that no longer fits' },
  { id: 'other', label: 'Something else' },
]

/** Up is the first route, down is the second. */
export const ROUTES: { id: Route; label: string; text: string }[] = [
  { id: 'ai', label: 'An AI solution', text: 'The work means reading, writing or answering questions.' },
  { id: 'software', label: 'Custom software', text: 'The work follows clear steps and needs a system that fits them.' },
]

export const PROBLEM_LINE: Record<Problem, string> = {
  typing: 'We type the same data into more than one place, and it takes too much of our time.',
  answers: 'We lose too much time searching for information we already have.',
  outgrown: 'Our software no longer fits the way we work.',
  other: 'Something in the way we work takes more time than it should.',
}
export const ROUTE_LINE: Record<Route, string> = {
  ai: 'I think an AI solution could help.',
  software: 'I think custom software could help.',
}

/** The visitor's first message, written from the choices made on the way. */
export const message = (problem: Problem, route: Route | null) =>
  ['Hello.', PROBLEM_LINE[problem], route && ROUTE_LINE[route], 'Can we talk about it?'].filter(Boolean).join(' ')

/** What is often behind each problem. Used on the road and on the website below it. */
export const CAUSE: Record<Problem, string> = {
  typing: 'The typing is what you notice. The cause is systems that do not share what they know.',
  answers: 'The answers exist. They are spread over inboxes, folders and people.',
  outgrown: 'The software was made for the way you used to work. Your business has moved on.',
  other: 'What you notice is often not where it starts. We follow it back until we find out.',
}

// ---------- The tiles ----------
type Copy = string | Record<Problem, string>
export const read = (copy: Copy, problem: Problem) => (typeof copy === 'string' ? copy : copy[problem])

type Tile = {
  title: string
  text: Copy
  /** Orange, and celebrates when the object lands on it. */
  milestone?: boolean
  /** What the visitor does here, besides moving on. */
  asks?: 'problem' | 'route'
  /** Shows the message as it stands, or hands it over. */
  message?: 'draft' | 'send'
}

const TRUNK: Tile[] = [
  {
    title: 'An ordinary day',
    text: 'The work gets done. It just takes longer than it should, and it has for a while.',
  },
  {
    title: 'You see the problem',
    text: 'What takes up too much of your day?',
    milestone: true,
    asks: 'problem',
  },
  {
    title: 'You work around it',
    text: {
      typing: 'You add one more spreadsheet. Now there is one more place to keep up to date.',
      answers: 'You ask the one person who knows. Today they are on holiday.',
      outgrown: 'You keep a list of the steps the system cannot do. New colleagues have to learn both.',
      other: 'You find a way through the week. On Monday it is back.',
    },
  },
  {
    title: 'It keeps costing you',
    text: {
      typing: 'A few minutes each time, many times a day. And one wrong number means doing it again.',
      answers: 'Work waits until somebody replies. Sometimes it goes ahead on a guess.',
      outgrown: 'Every new idea meets the same question: will the system allow it?',
      other: 'The time comes out of the work you would rather be doing.',
    },
  },
  {
    title: 'You look for help',
    text: 'You have enough tools to learn already. You want somebody who looks at how you work first.',
  },
  {
    title: 'You write to us',
    text: 'It does not need to be long or technical. This is enough:',
    milestone: true,
    message: 'draft',
  },
  {
    title: 'We listen first',
    text: 'You show us how the work is done today. We ask questions until we understand it.',
  },
  {
    title: 'We find the cause',
    text: CAUSE,
  },
  {
    title: 'The road splits',
    text: 'Which sounds closer to what you need? If the other one suits you better, we will tell you.',
    milestone: true,
    asks: 'route',
  },
]

const SOLVED: Tile = {
  title: 'The problem is solved',
  text: {
    typing: 'You enter it once, and it is everywhere it needs to be. To make this real, send us your first message.',
    answers: 'You ask, and the answer is there. To make this real, send us your first message.',
    outgrown: 'Your software works the way you do. To make this real, send us your first message.',
    other: 'Your time goes to the work that matters. To make this real, send us your first message.',
  },
  milestone: true,
  message: 'send',
}

const BRANCHES: Record<Route, Tile[]> = {
  ai: [
    {
      title: 'We try it on real work',
      text: 'We start small, with your own documents and questions. You see what it gets right and where it fails.',
    },
    {
      title: 'Your team decides',
      text: 'The AI prepares the work. Your people check it and have the last word.',
    },
    SOLVED,
  ],
  software: [
    {
      title: 'You use it early',
      text: 'The first version does the one thing you need most. You use it and tell us what to change.',
    },
    {
      title: 'It grows with you',
      text: 'We add the rest piece by piece, and connect it to the systems you want to keep.',
    },
    SOLVED,
  ],
}

// ---------- Where they lie ----------
/** x is left/right, z is towards the viewer. */
const SPACING = 3.6
/** How far each branch lies from the main road. Its first tile is straight above or below the split. */
export const SPREAD = 3

export type Stop = Tile & { x: number; z: number; step: number; route?: Route; next: number[] }

export const PATH: Stop[] = TRUNK.map((tile, i) => ({ ...tile, x: i * SPACING, z: 0, step: i, next: [i + 1] }))
export const FORK = TRUNK.length - 1
PATH[FORK].next = []
ROUTES.forEach(({ id }, side) => {
  BRANCHES[id].forEach((tile, i, all) => {
    const at = PATH.length
    if (i === 0) PATH[FORK].next.push(at)
    PATH.push({
      ...tile,
      x: (FORK + i) * SPACING,
      z: side ? SPREAD : -SPREAD,
      step: TRUNK.length + i,
      route: id,
      next: i < all.length - 1 ? [at + 1] : [],
    })
  })
})

/** Connectors, one for each step a visitor can take. */
export const LINKS = PATH.flatMap((stop, from) => stop.next.map((to) => ({ from, to })))
export const END_X = Math.max(...PATH.map((p) => p.x))
/** Steps from the start, for "stop 3 of 12". */
export const column = (i: number) => PATH[i].step
export const COLUMNS = column(PATH.length - 1) + 1
