// Offline checks only. Never print credentials or contact the live database.
import { unstable_readConfig } from 'wrangler';

const config = unstable_readConfig({ config: 'wrangler.toml' });
const db = config.d1_databases.find(item => item.binding === 'DB');
const issues = [];
if (!db?.database_id || db.database_name?.endsWith('_dev')) {
  issues.push('DB is missing or points to a development database.');
}
if (config.vars.CASHFREE_MODE === 'sandbox') {
  issues.push('Cashfree supports test payments only. Do not take live payments.');
}
if (!config.r2_buckets.some(item => item.binding === 'STORAGE')) {
  issues.push('No STORAGE binding for catalog uploads.');
}
// Retire this blocker alongside the verified session and authorization implementation.
issues.push('Sign-in is simulated. Server authorization and customer isolation require verified identity.');
for (const issue of issues) console.error('BLOCKED:', issue);
console.log('Check deployed bindings, access controls and backup recovery separately.');
process.exitCode = issues.length ? 1 : 0;
