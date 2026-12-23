import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, '..');
const configPath = path.join(__dirname, 'config.json');
const outDir = path.join(__dirname, 'data');
const outFile = path.join(outDir, 'github.json');

const config = JSON.parse(await fs.readFile(configPath, 'utf8'));
const token = process.env.GITHUB_TOKEN || process.env.GH_TOKEN || '';

if (!token) {
  console.log('No GITHUB_TOKEN found. Skipping live GitHub GraphQL fetch (render.mjs will use sample data).');
  process.exit(0);
}

const query = `
query($login: String!) {
  user(login: $login) {
    login
    name
    followers { totalCount }
    repositories(first: 100, ownerAffiliations: OWNER, isFork: false, privacy: PUBLIC) {
      totalCount
      nodes {
        name
        stargazerCount
        languages(first: 10, orderBy: { field: SIZE, direction: DESC }) {
          edges {
            size
            node {
              name
              color
            }
          }
        }
      }
    }
    pullRequests(first: 1) { totalCount }
    issues(first: 1) { totalCount }
    contributionsCollection {
      totalCommitContributions
      restrictedContributionsCount
      totalPullRequestContributions
      totalIssueContributions
      totalRepositoryContributions
      contributionCalendar {
        totalContributions
        weeks {
          contributionDays {
            date
            contributionCount
            contributionLevel
          }
        }
      }
    }
  }
}
`;

const res = await fetch('https://api.github.com/graphql', {
  method: 'POST',
  headers: {
    'Authorization': `Bearer ${token}`,
    'Content-Type': 'application/json',
    'User-Agent': `${config.username}-profile-cards`
  },
  body: JSON.stringify({ query, variables: { login: config.username } })
});

if (!res.ok) {
  const txt = await res.text();
  throw new Error(`GitHub GraphQL API returned ${res.status}: ${txt}`);
}

const json = await res.json();
if (json.errors?.length) {
  throw new Error(`GitHub GraphQL errors: ${JSON.stringify(json.errors)}`);
}

const user = json.data?.user;
if (!user) {
  throw new Error(`User "${config.username}" not found.`);
}

const repos = user.repositories?.nodes ?? [];
const stars = repos.reduce((sum, r) => sum + (r.stargazerCount || 0), 0);

const langMap = new Map();
for (const repo of repos) {
  for (const edge of repo.languages?.edges ?? []) {
    const name = edge.node.name;
    const prev = langMap.get(name) || { name, size: 0, color: edge.node.color || '#8B5CF6' };
    prev.size += edge.size || 0;
    langMap.set(name, prev);
  }
}

const languages = [...langMap.values()]
  .sort((a, b) => b.size - a.size)
  .slice(0, 8);

const cc = user.contributionsCollection;
const calendar = cc.contributionCalendar;

const data = {
  fetchedAt: new Date().toISOString(),
  username: user.login,
  name: user.name || config.name,
  followers: user.followers?.totalCount ?? 0,
  stats: {
    commits: (cc.totalCommitContributions || 0) + (cc.restrictedContributionsCount || 0),
    prs: user.pullRequests?.totalCount ?? cc.totalPullRequestContributions ?? 0,
    issues: user.issues?.totalCount ?? cc.totalIssueContributions ?? 0,
    stars,
    repos: user.repositories?.totalCount ?? repos.length
  },
  languages,
  calendar: {
    totalContributions: calendar?.totalContributions ?? 0,
    weeks: calendar?.weeks ?? []
  }
};

await fs.mkdir(outDir, { recursive: true });
await fs.writeFile(outFile, JSON.stringify(data, null, 2), 'utf8');
console.log(`Saved GitHub data for ${user.login} to ${path.relative(rootDir, outFile)}`);
