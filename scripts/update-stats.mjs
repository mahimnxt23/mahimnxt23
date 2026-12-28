// Writes the terminal pictures with today's numbers from GitHub.
// Run: node scripts/update-stats.mjs <output folder>   (needs GH_TOKEN; the job's own read access is enough)
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';

const LOGIN = 'mahimnxt23';
// Merged pull requests in private repositories, counted by hand on 2026-12-29.
// The job has no access to private repositories, so it counts the public ones and adds this.
const PRIVATE_MERGED = 223;

const query = `query($login: String!, $search: String!) {
  user(login: $login) { contributionsCollection { contributionCalendar { totalContributions } } }
  search(query: $search, type: ISSUE) { issueCount }
}`;

const response = await fetch('https://api.github.com/graphql', {
  method: 'POST',
  headers: { authorization: `bearer ${process.env.GH_TOKEN}`, 'user-agent': 'profile-stats' },
  body: JSON.stringify({ query, variables: { login: LOGIN, search: `author:${LOGIN} is:pr is:merged is:public` } }),
  signal: AbortSignal.timeout(30_000),
});
const { data, errors } = await response.json();
if (!response.ok || errors) throw new Error(`GitHub answered ${response.status}: ${JSON.stringify(errors)}`);

const stats = {
  contributions: data.user.contributionsCollection.contributionCalendar.totalContributions,
  merged: data.search.issueCount + PRIVATE_MERGED,
};
// A zero means GitHub gave a bad answer. Stop, so the last good pictures stay online.
if (!(stats.contributions > 0 && data.search.issueCount > 0)) throw new Error(`Unlikely numbers: ${JSON.stringify(stats)}`);

// The letters in the pictures are shapes. Swap the digits, then move what follows on the same line.
function setNumber(svg, name, value) {
  const text = value.toLocaleString('en-US');
  let shift;
  svg = svg.replace(new RegExp(`<g ([^>]*data-stat="${name}"[^>]*)>(.*?)</g>`), (_, attributes, old) => {
    const step = Number(attributes.match(/data-step="(\d+)"/)[1]);
    const scale = Number(attributes.match(/scale\(([\d.]+)/)[1]);
    const glyphs = attributes.match(/data-glyphs="([^"]+)"/)[1].split(' ');
    shift = (text.length - old.match(/<use /g).length) * step * scale;
    const uses = [...text].map((char, i) => `<use href="#${glyphs['0123456789,'.indexOf(char)]}" x="${i * step}"/>`);
    return `<g ${attributes}>${uses.join('')}</g>`;
  });
  if (shift === undefined) throw new Error(`No place for "${name}" in the picture`);
  return svg.replace(/<g transform="translate\(([\d.]+) ([^>]*?data-after="([^"]+)")/g, (all, x, rest, after) =>
    after.split(' ').includes(name) ? `<g transform="translate(${+(Number(x) + shift).toFixed(2)} ${rest}` : all);
}

const out = process.argv[2];
if (!out) throw new Error('Name an output folder');
mkdirSync(out, { recursive: true });
for (const file of ['hero.svg', 'hero-phone.svg']) {
  let svg = readFileSync(new URL(`../assets/${file}`, import.meta.url), 'utf8');
  for (const [name, value] of Object.entries(stats)) svg = setNumber(svg, name, value);
  writeFileSync(`${out}/${file}`, svg);
}
console.log(stats);
