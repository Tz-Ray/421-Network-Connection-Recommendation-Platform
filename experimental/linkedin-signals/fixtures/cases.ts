/** Independent expected labels; the fixture generator must never call the detector. */
export const TARGET_ROLES = ['data engineer', 'product manager'];
export type FixtureCase = {
  id: string; connection: boolean; title: string; text: string; expected: string[]; roles: string[];
  frame?: boolean; storedTitle?: boolean; variant?: 'fallback'; personRole?: 'data' | 'product' | 'other';
};
export const CASES: FixtureCase[] = [
  { id: 'p01', connection: true, title: 'Senior Data Engineer', text: 'I am open to work and ready to build useful data systems.', expected: ['open_to_work', 'role_match'], roles: ['data engineer'] },
  { id: 'p02', connection: true, title: 'Operations Lead', text: "We’re hiring! Help our small operations team grow.", expected: ['hiring'], roles: [] },
  { id: 'p03', connection: true, title: 'Senior Product Manager', text: "Excited to share that I've joined a new product team.", expected: ['job_change', 'role_match'], roles: ['product manager'], personRole: 'product' },
  { id: 'p04', connection: true, title: 'Operations Associate', text: 'A quiet afternoon of planning and a good walk home.', expected: [], roles: [] },
  { id: 'p05', connection: false, title: 'Senior Data Engineer', text: "#OpenToWork. We're hiring. Starting a new position tomorrow.", expected: [], roles: [] },
  { id: 'p06', connection: true, title: 'data engineering lead', text: 'A quick update from my desk. Happy to connect.', frame: true, expected: ['open_to_work', 'role_match'], roles: ['data engineer'] },
  { id: 'p07', connection: true, title: 'Finance Analyst', text: 'I am not open to work. We are not hiring. I am not starting a new position.', expected: [], roles: [] },
  { id: 'p08', connection: true, title: 'Product Manager', text: 'Sharing a sketch from our latest planning session.', expected: ['role_match'], roles: ['product manager'], variant: 'fallback' },
  { id: 'p09', connection: true, title: 'UX Researcher', text: 'Looking for my next role. I enjoy making research useful.', expected: ['open_to_work'], roles: [] },
  { id: 'p10', connection: false, title: 'Operations Lead', text: 'Join my team! #hiring', expected: [], roles: [] },
  { id: 'p11', connection: true, title: 'Data Engineer', text: 'Join our team and help us improve our pipelines.', expected: ['hiring', 'role_match'], roles: ['data engineer'] },
  { id: 'p12', connection: true, title: 'Product Manager', text: 'My new role as a team lead starts this week.', expected: ['job_change', 'role_match'], roles: ['product manager'] },
  { id: 'p13', connection: true, title: 'Designer', text: 'My friend is open to work. Congratulations on your new role as a designer!', expected: [], roles: [] },
  { id: 'p14', connection: true, title: 'Recruiting Coordinator', text: 'Our group is hiring for a new project.', expected: ['hiring'], roles: [], variant: 'fallback' },
  { id: 'p15', connection: false, title: 'Analyst', text: 'I am open to new opportunities. #OpenToWork', expected: [], roles: [] },
  { id: 'p16', connection: true, title: 'Data Engineer', text: "I am open to new opportunities. We're hiring for our volunteer group. Starting a new position there this week.", expected: ['open_to_work', 'hiring', 'job_change', 'role_match'], roles: ['data engineer'] },
  { id: 'p17', connection: true, title: '', storedTitle: true, personRole: 'product', text: 'A few notes from a weekend spent making things.', expected: ['role_match'], roles: ['product manager'] },
  { id: 'p18', connection: true, title: 'Sales Director', text: 'Today I met a data engineer and a product manager at a workshop.', expected: [], roles: [] },
  { id: 'p19', connection: true, title: 'Product Marketing Manager', personRole: 'product', text: 'An update on our new launch materials.', expected: ['role_match'], roles: ['product manager'] },
  { id: 'p20', connection: false, title: 'data engineering lead', text: 'A new notebook and a fresh start.', frame: true, expected: [], roles: [] },
  { id: 'p21', connection: true, title: 'Finance Manager', text: 'We have a hiring freeze. Tips about #hiring can wait. I am no longer open to work.', expected: [], roles: [] },
  { id: 'p22', connection: true, title: 'Program Coordinator', text: 'Open to new opportunities in community programs.', expected: ['open_to_work'], roles: [] },
  { id: 'p23', connection: true, title: 'Design Lead', text: 'Starting a new position with a thoughtful design team.', expected: ['job_change'], roles: [] },
  { id: 'p24', connection: false, title: 'Product Manager', text: "Excited to share that I've joined a new team.", expected: [], roles: [] },
  { id: 'p25', connection: true, title: 'Senior Product Manager', text: 'We are currently hiring. Join my team!', expected: ['hiring', 'role_match'], roles: ['product manager'], variant: 'fallback' },
  {"id": "p26", "connection": true, "title": "Designer", "text": "Are you open to work?", "expected": [], "roles": []},
  {"id": "p27", "connection": true, "title": "Designer", "text": "Is anyone hiring?", "expected": [], "roles": []},
  {"id": "p28", "connection": true, "title": "Designer", "text": "Looking for a new role as a product manager.", "expected": ["open_to_work"], "roles": []},
  {"id": "p29", "connection": true, "title": "Designer", "text": "Seeking a new role as a data engineer.", "expected": ["open_to_work"], "roles": []},
  {"id": "p30", "connection": true, "title": "Designer", "text": "Does anyone know who is hiring data engineers?", "expected": [], "roles": []},
  {"id": "p31", "connection": true, "title": "Designer", "text": "So many AI teams are hiring", "expected": [], "roles": []},
  {"id": "p32", "connection": true, "title": "Designer", "text": "We're hiring a teammate for our data team.", "expected": ["hiring"], "roles": []},
  {"id": "p33", "connection": true, "title": "Designer", "text": "I can't wait to begin my new role as a designer", "expected": ["job_change"], "roles": []},
  {"id": "p34", "connection": true, "title": "Designer", "text": "My friend referred me and I am starting a new position", "expected": ["job_change"], "roles": []},
  {"id": "p35", "connection": true, "title": "Designer", "text": "You are open to work.", "expected": [], "roles": []},
  {"id": "p36", "connection": true, "title": "Designer", "text": "My colleague is starting a new position.", "expected": [], "roles": []},
  {"id": "p37", "connection": true, "title": "Designer", "text": "Our team is hiring.", "expected": ["hiring"], "roles": []},
  {"id": "p38", "connection": true, "title": "Ex-Amazon | Senior Data Engineer", "text": "A quiet update.", "expected": ["role_match"], "roles": ["data engineer"]},
  {"id": "p39", "connection": true, "title": "Designer", "text": "I am hoping for a new role as a designer.", "expected": [], "roles": []},
  {"id": "p40", "connection": true, "title": "Designer", "text": "I want a new role as a designer.", "expected": [], "roles": []},
  {"id": "p41", "connection": true, "title": "Designer", "text": "Looking for a new role.", "expected": ["open_to_work"], "roles": []},
];
export function expectedBadge(item: { connection: boolean; expected: string[]; roles: string[] }): string | null {
  if (!item.connection) return null;
  const labels: Record<string, string> = { open_to_work: 'Open to work', hiring: 'Hiring', job_change: 'New role' };
  return ['In your network', ...item.expected.filter(s => s !== 'role_match').map(s => labels[s]), ...(item.roles.length ? [`Matches: ${item.roles.join(', ')}`] : [])].join(' · ');
}
