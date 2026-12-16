export const ROBOT_NAME = 'PersonalGarmentFitTool';

interface Rule { allow: boolean; path: string }

function rulesFor(text: string, agent: string): Rule[] {
  const groups: { agents: string[]; rules: Rule[] }[] = [];
  let open = false;
  for (const raw of text.split(/\r?\n/)) {
    const match = /^\s*([a-z-]+)\s*:\s*(.*?)\s*(?:#.*)?$/i.exec(raw);
    if (!match) continue;
    const key = match[1]!.toLowerCase();
    const value = match[2]!;
    if (key === 'user-agent') {
      if (!open) groups.push({ agents: [], rules: [] });
      groups.at(-1)!.agents.push(value.toLowerCase());
      open = true;
    } else if (key === 'allow' || key === 'disallow') {
      open = false;
      // An empty Disallow means nothing is off limits.
      if (value && groups.length) groups.at(-1)!.rules.push({ allow: key === 'allow', path: value });
    }
  }
  const named = groups.filter((g) => g.agents.some((a) => a !== '*' && agent.toLowerCase().includes(a)));
  return (named.length ? named : groups.filter((g) => g.agents.includes('*'))).flatMap((g) => g.rules);
}

const matches = (pattern: string, path: string): boolean => {
  const anchored = pattern.endsWith('$');
  const source = (anchored ? pattern.slice(0, -1) : pattern).split('*').map((s) => s.replace(/[.+?^${}()|[\]\\]/g, '\\$&')).join('.*');
  return new RegExp(`^${source}${anchored ? '$' : ''}`).test(path);
};

/** The longest matching rule wins, and Allow wins a tie. */
export function robotsAllow(text: string, path: string, agent = ROBOT_NAME): boolean {
  const hits = rulesFor(text, agent).filter((r) => matches(r.path, path)).sort((a, b) => b.path.length - a.path.length || Number(b.allow) - Number(a.allow));
  return hits[0]?.allow ?? true;
}
