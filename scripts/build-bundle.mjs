import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(__dirname, '..');

const appMeta = JSON.parse(fs.readFileSync(path.join(root, 'app.json'), 'utf8'));
const readJsonDir = (sub) => {
  const dir = path.join(root, sub);
  if (!fs.existsSync(dir)) return [];
  return fs
    .readdirSync(dir)
    .filter((f) => f.endsWith('.json'))
    .sort()
    .map((f) => JSON.parse(fs.readFileSync(path.join(dir, f), 'utf8')));
};

const collections = readJsonDir('collections');
const roles = JSON.parse(fs.readFileSync(path.join(root, 'rbac', 'roles.json'), 'utf8'));
const policies = JSON.parse(fs.readFileSync(path.join(root, 'rbac', 'policies.json'), 'utf8'));
const usersPath = path.join(root, 'rbac', 'users.json');
const users = fs.existsSync(usersPath) ? JSON.parse(fs.readFileSync(usersPath, 'utf8')) : [];
const sidebar = JSON.parse(fs.readFileSync(path.join(root, 'navigation', 'sidebar.json'), 'utf8'));
const flows = readJsonDir('flows').flat();

const seed = {};
const seedDir = path.join(root, 'seed');
if (fs.existsSync(seedDir)) {
  for (const f of fs.readdirSync(seedDir).filter((x) => x.endsWith('.json')).sort()) {
    seed[f.replace(/\.json$/, '')] = JSON.parse(fs.readFileSync(path.join(seedDir, f), 'utf8'));
  }
}

const manifest = {
  ...appMeta,
  schema: { collections },
  rbac: { roles, policies, users },
  navigation: { sidebar },
  flows,
  seed,
};

const distDir = path.join(root, 'dist');
fs.mkdirSync(distDir, { recursive: true });
const outJson = JSON.stringify(manifest, null, 2);
fs.writeFileSync(path.join(distDir, 'stratum-app.json'), outJson, 'utf8');
const hash = crypto.createHash('sha256').update(outJson).digest('hex').slice(0, 12);
fs.writeFileSync(path.join(distDir, `${appMeta.appId}-${appMeta.version}.stratum-app.json`), outJson, 'utf8');
console.log(
  `[${appMeta.appId}] Built dist/stratum-app.json (sha256:${hash}) — ${collections.length} collections, ${roles.length} roles, ${policies.length} policies, ${sidebar.length} menus, ${flows.length} flows, ${Object.keys(seed).length} seed sets`
);
