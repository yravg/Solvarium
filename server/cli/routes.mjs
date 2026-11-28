// HOD OD-Q2: the hosted API never runs a terminal or a folder picker; the local proxy is app/cliPty.mjs. Contract: docs/architecture/home-opendesign-cores.md#local-only-guard
import { HttpError } from '../auth.mjs';

const DETAIL = 'The CLI Terminal and folder picker run in Solvarium Desktop or on this computer (start.bat), not on a hosted server.';
const deny = () => { throw Object.assign(new HttpError(501, 'local_only'), { extra: { detail: DETAIL } }); };
export const LOCAL_ONLY = /^\/api\/(agents\/cli(\/.*)?|fs\/(pick-folder|grants|list|read))$/;
export const localOnlyRoutes = () => ['GET', 'POST', 'PUT', 'DELETE'].map(m => [m, LOCAL_ONLY, deny]);
