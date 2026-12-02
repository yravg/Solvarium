const PW = 'Correct-Horse-10';
const O = 'owner10@pdf10.test', X = 'stranger10@pdf10.test';
const ORG = '{org:PDF10 Org}';
const URL = `/api/orgs/${ORG}/reports/pdf`;

export default [
  { name: 's10 signup: owner', method: 'POST', path: '/api/auth/signup', as: 'o10', body: { email: O, password: PW, orgName: 'PDF10 Org', name: 'O10' }, expect: 200 },
  { name: 's10 signup: stranger', method: 'POST', path: '/api/auth/signup', as: 'x10', body: { email: X, password: PW, orgName: 'X10 Org', name: 'X10' }, expect: 200 },
  { name: 'pdf: stranger 404', method: 'POST', path: URL, as: 'x10', body: { html: '<p>hi</p>' }, expect: 404 },
  { name: 'pdf: blank html 400', method: 'POST', path: URL, as: 'o10', body: { html: '   ' }, expect: 400 },
  { name: 'pdf: render valid HTML to PDF', method: 'POST', path: URL, as: 'o10', body: { html: '<!doctype html><html><body><h1>Weekly Status</h1></body></html>', name: 'Weekly Status.html', landscape: true }, expect: 200 },
];
