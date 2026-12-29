// Writes the two phone forms from the same lists the code reads, so they can't drift apart: node scripts/forms.ts
import { writeFileSync } from 'node:fs'
import { ACTIONS, RATINGS } from '../lib/form.ts'
import { TYPES } from '../lib/item.ts'

type Field = {
  label: string
  hint?: string
  options?: string[]
  required?: boolean
  long?: boolean
  first?: boolean
}
const q = JSON.stringify // valid YAML
const field = (f: Field) =>
  [
    `  - type: ${f.options ? 'dropdown' : f.long ? 'textarea' : 'input'}`,
    `    id: ${f.label.toLowerCase().replaceAll(' ', '-')}`,
    '    attributes:',
    `      label: ${q(f.label)}`,
    ...(f.hint ? [`      description: ${q(f.hint)}`] : []),
    ...(f.options ? ['      options:', ...f.options.map((o) => `        - ${q(o)}`)] : []),
    ...(f.first ? ['      default: 0'] : []),
    ...(f.required ? ['    validations:', '      required: true'] : []),
  ].join('\n')
const form = (name: string, description: string, title: string, body: Field[], intro = '') =>
  `# Made by scripts/forms.ts. Change that file, not this one.\nname: ${q(name)}\ndescription: ${q(description)}\ntitle: ${q(title)}\nbody:\n${intro && `  - type: markdown\n    attributes:\n      value: ${q(intro)}\n`}${body.map(field).join('\n')}\n`

// These come first in the form: leaving the page later could lose what was typed.
const FIND = `**A title is enough:** the bot replies with matches to choose from.

To pick the exact one yourself, search here first, copy the page's address and come back:
[Books](https://openlibrary.org/) · [Films](https://www.themoviedb.org/search/movie) · [TV](https://www.themoviedb.org/search/tv) · [Games](https://www.igdb.com/search) · [Comics](https://comicvine.gamespot.com/search/)`
const DATES = '2026-12-24, 24/12/2026, 2026-12, 2026, today or yesterday.'
const PUBLIC = 'Everyone can read this, including older versions.'

export const FORMS = {
  '1-add.yml': form(
    'Add an item',
    'Only works for the owner of this site.',
    'Add: ',
    [
      { label: 'Type', options: Object.values(TYPES).map((t) => t.label), required: true },
      {
        label: 'Title or link',
        hint: 'For comics, add the volume number: Saga 1.',
        required: true,
      },
      { label: 'Season', hint: 'TV only. Just the number.' },
      {
        label: 'Status',
        options: ['In progress', 'Finished', 'Dropped', 'Ongoing game'],
        required: true,
      },
      { label: 'Started', hint: `Empty means today if it is in progress. ${DATES}` },
      { label: 'Finished or dropped', hint: 'Leave empty if it is in progress or you forget.' },
      { label: 'Rating', options: ['Not rated', ...RATINGS], first: true },
      { label: 'Favourite', options: ['No', 'Yes'], first: true },
      { label: 'Tags', hint: 'Separated by commas.' },
      { label: 'Review', hint: PUBLIC, long: true },
    ],
    FIND,
  ),
  '2-update.yml': form('Update an item', 'Only works for the owner of this site.', 'Update: ', [
    { label: 'Which item', hint: 'Its title, or a link to its page here.', required: true },
    { label: 'What happened', options: Object.keys(ACTIONS), required: true },
    { label: 'When', hint: `Empty means today. ${DATES}` },
    { label: 'Rating', options: ['No change', ...RATINGS], first: true },
    { label: 'Favourite', options: ['No change', 'Yes', 'No'], first: true },
    { label: 'Tags', hint: 'Replaces the old tags. Empty means no change.' },
    {
      label: 'Review',
      hint: `Replaces the old review. Empty means no change. ${PUBLIC}`,
      long: true,
    },
  ]),
}
if (import.meta.main)
  for (const [file, text] of Object.entries(FORMS))
    writeFileSync(`.github/ISSUE_TEMPLATE/${file}`, text)
